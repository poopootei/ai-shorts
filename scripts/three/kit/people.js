// 人形（自前の assets/3d/characters/own_*.glb。D-031）を three.js で動かす部品。
// Blender の scripts/blender/kit.py の Character / stand / seat / walk を移したもの（D-037）。
//
// 座標：three.js の世界は Y が上。人形の「向き基準」の座標は Blender の頃と同じ (前, 左, 上)（m）で、
// 原点は置き場所（足もと）。向き facing はラジアンで、0 で +X、増えると左回り（上から見て +X → -Z）。
// 動かし方も Blender の頃と同じで、t 秒にキーを打っていく（core.js の Keys）。手足は行き先へ IK で届かせ、
// 胴・首・頭は turn で回す。毎コマ update(t) で、休みの姿勢から姿を組み立て直す（前のコマに頼らない）。
// Mixamo の動き（play / bake）は、投稿済みの舞台で使っていなかったので、まだ移していない。
import { THREE, Keys, FPS, HOLD, rng, lin } from './core.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** 自前の人形：キー → [ファイル, 身長 m] */
export const PEOPLE = {
  young_man: ['own_young_man.glb', 1.72],
  young_woman: ['own_young_woman.glb', 1.60],
  old_man: ['own_old_man.glb', 1.66],
  old_woman: ['own_old_woman.glb', 1.52],
};
/** 表情（形状キー）。0〜1 で混ぜる。open は口を開ける（口パクにも使う） */
export const EXPRESSIONS = ['blink', 'smile', 'open', 'surprise', 'angry', 'sad'];

// 骨の名前（Mixamo と同じ）。{s} は Left / Right（人形から見た左右）
const BONE = {
  hips: 'Hips', spine: 'Spine2', neck: 'Neck', head: 'Head', head_top: 'HeadTop_End',
  upper_arm: '{s}Arm', lower_arm: '{s}ForeArm', hand: '{s}Hand',
  upper_leg: '{s}UpLeg', lower_leg: '{s}Leg', foot: '{s}Foot',
  finger: '{s}HandIndex1', thumb: '{s}HandThumb2',
};
// 骨の先端 = 次の関節（Blender の _fix_tails と同じ）
const TAIL = { upper_arm: 'lower_arm', lower_arm: 'hand', hand: 'finger', upper_leg: 'lower_leg', lower_leg: 'foot', head: 'head_top' };
const SIDES = { L: 'Left', R: 'Right' };

// 向き基準 (前, 左, 上) ↔ 置き場所の中の three.js の座標（前 = +X、左 = -Z、上 = +Y）
export const L2P = (v) => V(v[0], v[2], -v[1]);
export const P2L = (p) => [p.x, -p.z, p.y];
const AX = { fwd: V(1, 0, 0), left: V(0, 0, -1), up: V(0, 1, 0) };

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();

/** bone を、世界の向きで from → to に回す（親の向きはそのまま） */
function rotateToward(bone, from, to) {
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
  const dq = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(dq.multiply(world)));
  bone.updateMatrixWorld(true);
}

/** 2本の骨（上・下）の先（end）を target に届かせる。ひじ・ひざは pole の側に曲げる */
function solveTwoBone(up, lo, end, target, pole, l1, l2) {
  const A = up.getWorldPosition(new THREE.Vector3());
  const d = target.clone().sub(A);
  const dist = THREE.MathUtils.clamp(d.length(), 1e-4, (l1 + l2) * 0.999);
  const n = d.normalize();
  const cosA = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const pp = pole.clone().sub(A);
  const u = pp.sub(n.clone().multiplyScalar(pp.dot(n)));
  if (u.lengthSq() < 1e-10) u.copy(lo.getWorldPosition(new THREE.Vector3()).sub(A)).sub(n.clone().multiplyScalar(n.dot(u)));
  u.normalize();
  const E = A.clone().addScaledVector(n, l1 * cosA).addScaledVector(u, l1 * sinA);
  rotateToward(up, lo.getWorldPosition(new THREE.Vector3()).sub(A), E.clone().sub(A));
  const B = lo.getWorldPosition(new THREE.Vector3());
  rotateToward(lo, end.getWorldPosition(new THREE.Vector3()).sub(B), target.clone().sub(B));
}

export class Character {
  constructor(gltf, name, height) {
    this.name = name;
    this.place = new THREE.Group();     // 置き場所と向き（キーで動く）
    this.root = new THREE.Group();      // 大きさと向きの合わせ（動かさない）
    this.place.add(this.root);
    this.root.add(gltf.scene);
    this.meshes = [];
    gltf.scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true;
        o.frustumCulled = false;   // 骨で動くので、休みの姿勢の範囲で切らない
        this.meshes.push(o);
        if (o.morphTargetInfluences) o.morphTargetInfluences.fill(0);   // ふだんの顔
      }
    });
    const find = (n) => {
      const b = gltf.scene.getObjectByName(n);
      if (!b) throw new Error(`${name}: 骨 ${n} がありません`);
      return b;
    };
    this.bones = {};
    for (const [key, pat] of Object.entries(BONE)) {
      if (pat.includes('{s}')) for (const s of ['L', 'R']) this.bones[`${key}.${s}`] = find(pat.replace('{s}', SIDES[s]));
      else this.bones[key] = find(pat);
    }
    this.all = [];
    gltf.scene.traverse((o) => { if (o.isBone) this.all.push({ b: o, q: o.quaternion.clone(), p: o.position.clone() }); });

    // glTF の人形は前が +Z。前を +X にする（足のかかと → つま先で確かめる）
    this.root.rotation.y = Math.PI / 2;
    this.root.updateMatrixWorld(true);
    const fwd = V(0, 0, 0);
    for (const s of ['L', 'R']) {
      const foot = this.bones[`foot.${s}`];
      const toe = foot.children.find((c) => c.isBone);
      if (toe) fwd.add(toe.getWorldPosition(V(0, 0, 0)).sub(foot.getWorldPosition(V(0, 0, 0))));
    }
    fwd.y = 0;
    if (fwd.lengthSq() > 1e-8) this.root.rotation.y -= Math.atan2(-fwd.z, fwd.x);
    this.root.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(this.root, true);
    this.scale = height / (box.max.y - box.min.y);
    this.root.scale.setScalar(this.scale);
    this.root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(this.root, true);
    this.root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    this.root.updateMatrixWorld(true);

    // 休みの姿勢の測りもの（置き場所の中の座標）
    this.restPos = {};
    this.restQ = {};
    for (const [k, b] of Object.entries(this.bones)) {
      this.restPos[k] = b.getWorldPosition(V(0, 0, 0));
      this.restQ[k] = b.getWorldQuaternion(new THREE.Quaternion());
    }
    const len = (a, b) => this.restPos[a].distanceTo(this.restPos[b]);
    this.lengths = {};
    for (const s of ['L', 'R']) {
      this.lengths[`arm.${s}`] = [len(`upper_arm.${s}`, `lower_arm.${s}`), len(`lower_arm.${s}`, `hand.${s}`)];
      this.lengths[`leg.${s}`] = [len(`upper_leg.${s}`, `lower_leg.${s}`), len(`lower_leg.${s}`, `foot.${s}`)];
    }
    // 手の骨の中で、指先と親指がどちらにあるか
    this.handAxes = {};
    for (const s of ['L', 'R']) {
      const qi = this.restQ[`hand.${s}`].clone().invert();
      const h = this.restPos[`hand.${s}`];
      const f = this.restPos[`finger.${s}`].clone().sub(h);
      const handLen = f.length() / this.scale;
      f.applyQuaternion(qi).normalize();
      const th = this.restPos[`thumb.${s}`].clone().sub(h).applyQuaternion(qi);
      th.sub(f.clone().multiplyScalar(th.dot(f))).normalize();
      this.handAxes[s] = { f, t: th, b: f.clone().cross(th), len: handLen };
    }

    // キー
    this.pos = new Keys(V(0, 0, 0));
    this.facing = new Keys(0);
    this.vis = new Keys(1);
    this.limbs = {};     // 'arm.L' → { target: Keys(置き場所の中の座標), pole }
    this.aims = {};      // 'L' → Keys(手の向き。置き場所の中の Quaternion)
    this.turns = {};     // 'spine' → Keys([pitch, yaw, roll])
    this.morph = {};     // 'smile' → Keys(0)
    this.colors = {};    // 材質の名前 → Keys(Color)
    this.held = [];
    this.dims = {};
  }

  bone(key, side) { return this.bones[side ? `${key}.${side}` : key]; }

  /** 休みの姿勢での骨の付け根（tail なら先端）。向き基準 (前, 左, 上) の配列 */
  rest(key, side = null, tail = false) {
    const k = tail ? TAIL[key] : key;
    return P2L(this.restPos[side && k !== 'head_top' ? `${k}.${side}` : k]);
  }
  /** 目の高さ（m）。頭の骨の 35% のところ */
  eyeZ() { const a = this.rest('head')[2], b = this.rest('head', null, true)[2]; return a + (b - a) * 0.35; }

  // 置き場所 --------------------------------------------------------------
  /** pos（世界の座標。Vector3）に置き、facing を向く（キーではなく、ふだんの値） */
  put(pos, facing) {
    this.pos.init = [pos.x, pos.y, pos.z];
    this.facing.init = [facing];
  }
  _frame(t) {
    const p = this.pos.at(t), a = this.facing.raw(t)[0];
    return { p, f: V(Math.cos(a), 0, -Math.sin(a)), l: V(-Math.sin(a), 0, -Math.cos(a)) };
  }
  /** 向き基準の座標 → t 秒の世界の座標 */
  local(v, t = 0) {
    const { p, f, l } = this._frame(t);
    return p.clone().addScaledVector(f, v[0]).addScaledVector(l, v[1]).add(V(0, v[2], 0));
  }
  /** 世界の座標 → t 秒の向き基準の座標 */
  toLocal(world, t = 0) {
    const { p, f, l } = this._frame(t);
    const d = world.clone().sub(p);
    return [d.dot(f), d.dot(l), d.y];
  }
  /** t 秒に、別の場所・向きへぱっと移す（場面の切り替え）。pos は世界の座標（y は今のまま） */
  jump(t, pos = null, facing = null) {
    const tp = t - 1 / FPS;
    this.pos.key(tp, this.pos.raw(tp), 'CONSTANT');
    this.facing.key(tp, this.facing.raw(tp), 'CONSTANT');
    const cur = this.pos.raw(tp);
    this.pos.key(t, pos ? [pos.x, cur[1], pos.z] : cur);
    this.facing.key(t, facing ?? this.facing.raw(tp)[0]);
  }
  /** t 秒までに向きを変える（今の向きから近いほうへ回る） */
  face(t, facing, kind = 'BEZIER') {
    const cur = this.facing.raw(t)[0];
    const want = cur + ((((facing - cur + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    this.facing.hold(t, HOLD, kind);
    this.facing.key(t, want, kind);
  }
  /** t 秒から見せる／隠す */
  show(t, on) { this.vis.key(t, on ? 1 : 0, 'CONSTANT'); }

  // 手足 ------------------------------------------------------------------
  /** 手（'arm'）か足（'leg'）を行き先に届かせる。target と pole は向き基準 */
  ik(limb, side, target, pole) {
    this.limbs[`${limb}.${side}`] = { target: new Keys(L2P(target)), pole: L2P(pole) };
  }
  /** 手・足の行き先を動かす（local は向き基準、world は世界の座標） */
  move(limb, side, t, { local = null, world = null, kind = 'BEZIER', hold = true } = {}) {
    const L = this.limbs[`${limb}.${side}`];
    const loc = local ?? this.toLocal(world, t);
    if (hold) L.target.hold(t, HOLD, kind);
    L.target.key(t, L2P(loc), kind);
  }
  /** 手の向きを決める。fingers（指先の向き）と thumb（親指の向き）は向き基準 */
  orient(side, t, fingers, thumb, kind = 'BEZIER') {
    if (!this.aims[side]) this.aims[side] = new Keys(new THREE.Quaternion());
    const y = L2P(fingers).normalize();
    const th = L2P(thumb);
    th.sub(y.clone().multiplyScalar(th.dot(y))).normalize();
    const want = new THREE.Matrix4().makeBasis(y, th, y.clone().cross(th));
    const ax = this.handAxes[side];
    const have = new THREE.Matrix4().makeBasis(ax.f, ax.t, ax.b);
    const q = new THREE.Quaternion().setFromRotationMatrix(want.multiply(have.transpose()));
    this.aims[side].hold(t, HOLD, kind);
    this.aims[side].key(t, q, kind);
  }
  /** 手を世界の座標（または向き基準の座標）へ伸ばす */
  reach(side, t, { world = null, local = null, fingers = [1, 0, 0], thumb = [0, 0, 1], kind = 'BEZIER' } = {}) {
    const loc = local ?? this.toLocal(world, t);
    this.move('arm', side, t, { local: loc, kind });
    this.orient(side, t, fingers, thumb, kind);
  }
  /** 手を体の横に下げる（立っているとき） */
  hang(side, t) { this.reach(side, t, { local: hangLocal(this, side), fingers: [0.15, 0, -1], thumb: [1, 0, 0] }); }
  /** 手を物にのせる（on）／ひざに戻す（座っているとき）。手のひらは下 */
  touch(side, t, { wrist = null, fingersAt = null, on = true } = {}) {
    const inward = side === 'L' ? [0, -1, 0] : [0, 1, 0];
    let fingers;
    if (on) {
      const w = this.toLocal(wrist, t);
      const f = this.toLocal(fingersAt, t);
      fingers = [f[0] - w[0], f[1] - w[1], f[2] - w[2]];
      this.move('arm', side, t, { local: w });
    } else {
      fingers = [0.12, 0, -0.03];
      this.move('arm', side, t, { local: lap(this, side) });
    }
    this.orient(side, t, fingers, inward);
  }
  /** 物を手に持たせる。物は「握る軸」を +Y（three.js の上）に、指先の向きを -Z にして、握る所を原点に作っておく。
   *  thumb / along は握る所からのずれ（m。親指の向き・指先の向き） */
  hold(obj, side, { thumb = 0, along = 0 } = {}) {
    const ax = this.handAxes[side];
    const hand = this.bone('hand', side);
    const m = new THREE.Matrix4().makeBasis(ax.f.clone().cross(ax.t), ax.t, ax.f.clone().negate());
    obj.quaternion.setFromRotationMatrix(m);
    obj.position.copy(ax.f).multiplyScalar(ax.len * 0.55 + along / this.scale).addScaledVector(ax.t, thumb / this.scale);
    obj.scale.setScalar(1 / this.scale);
    hand.add(obj);
    return obj;
  }

  // 回す ------------------------------------------------------------------
  /** 胴・首・頭を向き基準で回す。pitch > 0 で前にかがむ、yaw > 0 で左を向く、roll > 0 で右に首をかしげる */
  turn(key, t, { pitch = 0, yaw = 0, roll = 0 } = {}) {
    if (!this.turns[key]) this.turns[key] = new Keys([0, 0, 0]);
    this.turns[key].hold(t);
    this.turns[key].key(t, [pitch, yaw, roll]);
  }

  // 表情・色 ---------------------------------------------------------------
  _morph(name) {
    if (!EXPRESSIONS.includes(name)) throw new Error(`表情 ${name} はありません（${EXPRESSIONS.join(' / ')}）`);
    if (!this.morph[name]) this.morph[name] = new Keys(0);
    return this.morph[name];
  }
  /** t 秒までに表情を変える（ease 秒かけて）。例：expr(t, { smile: 1 })。書かなかった表情はそのまま */
  expr(t, values, ease = 6 / 30) {
    for (const [name, v] of Object.entries(values)) {
      const k = this._morph(name);
      if (!k.length) k.key(Math.max(0, t - ease), 0);
      else k.hold(t, ease);
      k.key(t, v);
    }
  }
  /** t 秒にまばたきを1回 */
  blink(t) {
    const k = this._morph('blink'), f = 1 / FPS;
    for (const [dt, v] of [[-2 * f, 0], [0, 1], [f, 1], [4 * f, 0]]) k.key(Math.max(0, t + dt), v);
  }
  /** t0〜t1 秒のあいだ、ときどきまばたきする */
  blinks(t0, t1, every = 3.2, seed = 0) {
    const r = rng(seed || [...this.name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 65536);
    let t = t0 + r.range(0.3, 1.0) * every;
    while (t < t1 - 5 / FPS) { this.blink(t); t += r.range(0.6, 1.4) * every; }
  }
  /** t0〜t1 秒のあいだ口をぱくぱくさせる（rate は1秒に開く回数） */
  talk(t0, t1, rate = 7, amount = 0.8) {
    const k = this._morph('open');
    const r = rng(Math.round(t0 * 1000) + this.name.length * 977);
    const step = Math.max(2, Math.floor(FPS / rate / 2)) / FPS;
    k.key(Math.max(0, t0 - 1 / FPS), 0);
    let t = t0, up = true;
    while (t < t1) { k.key(t, up ? amount * r.range(0.55, 1.0) : r.range(0, 0.15)); t += step; up = !up; }
    k.key(t1, 0);
  }
  _materials(name) {
    const out = new Set();
    for (const o of this.meshes) for (const m of [o.material].flat()) if (m && m.name.split('.')[0] === name) out.add(m);
    return [...out];
  }
  /** 材質（skin / hair / brow / top / inner / bottom / shoes / detail / eye / mouth …）の色を変える。color は lin() */
  recolor(name, color) {
    if (!this.colors[name]) this.colors[name] = new Keys(color);
    else this.colors[name].init = [color.r, color.g, color.b];
  }
  /** t 秒から、材質 name の色をぱっと変える（服を着替える） */
  dress(t, name, color) {
    if (!this.colors[name]) {
      const m = this._materials(name)[0];
      this.colors[name] = new Keys(m ? m.color.clone() : color);
    }
    const k = this.colors[name];
    if (!k.length) k.key(0, k.init, 'CONSTANT');
    k.key(t, color, 'CONSTANT');
  }

  // 毎コマ ------------------------------------------------------------------
  update(t) {
    this.place.visible = this.vis.raw(t)[0] > 0.5;
    const p = this.pos.at(t);
    this.place.position.copy(p);
    this.place.rotation.set(0, this.facing.raw(t)[0], 0);
    for (const [name, k] of Object.entries(this.colors)) {
      const c = k.at(t);
      for (const m of this._materials(name)) m.color.copy(c);
    }
    for (const o of this.meshes) {
      if (!o.morphTargetDictionary) continue;
      for (const [name, k] of Object.entries(this.morph)) {
        const i = o.morphTargetDictionary[name];
        if (i !== undefined) o.morphTargetInfluences[i] = k.raw(t)[0];
      }
    }
    if (!this.place.visible) return;
    for (const r of this.all) { r.b.quaternion.copy(r.q); r.b.position.copy(r.p); }
    // 胴・首・頭（休みの姿勢の向きを基準に、向き基準の軸で回す）
    for (const [key, k] of Object.entries(this.turns)) {
      const [pitch, yaw, roll] = k.raw(t);
      const q = new THREE.Quaternion().setFromAxisAngle(AX.left, pitch)
        .multiply(_q.setFromAxisAngle(AX.up, yaw)).multiply(_q2.setFromAxisAngle(AX.fwd, roll));
      const Rw = this.restQ[key];
      const delta = Rw.clone().invert().multiply(q).multiply(Rw);
      this.bones[key].quaternion.multiply(delta);
    }
    this.place.updateMatrixWorld(true);
    const pq = this.place.getWorldQuaternion(new THREE.Quaternion());
    for (const [id, L] of Object.entries(this.limbs)) {
      const [limb, side] = id.split('.');
      const names = limb === 'arm' ? ['upper_arm', 'lower_arm', 'hand'] : ['upper_leg', 'lower_leg', 'foot'];
      const [up, lo, end] = names.map((n) => this.bone(n, side));
      const [l1, l2] = this.lengths[id];
      const target = this.place.localToWorld(L.target.at(t));
      const pole = this.place.localToWorld(L.pole.clone());
      solveTwoBone(up, lo, end, target, pole, l1, l2);
    }
    for (const [side, k] of Object.entries(this.aims)) {
      const hand = this.bone('hand', side);
      const want = pq.clone().multiply(k.at(t));
      const parent = hand.parent.getWorldQuaternion(new THREE.Quaternion());
      hand.quaternion.copy(parent.invert().multiply(want));
    }
    this.place.updateMatrixWorld(true);
  }
}

const _loader = new GLTFLoader();
/** 自前の人形（PEOPLE のキー）を読み込む。colors で服などの色を変える（例：{ top: lin(0.2, 0.3, 0.6) }） */
export async function person(key, name = key, { height = null, colors = {} } = {}) {
  const [file, h] = PEOPLE[key];
  const gltf = await _loader.loadAsync(`/assets/3d/characters/${file}`);
  const c = new Character(gltf, name, height ?? h);
  for (const [m, col] of Object.entries(colors)) c.recolor(m, col);
  return c;
}

/** 立たせる：足を腰の真下の床に、手を体の横に下げる。pos は世界の座標 */
export function stand(c, pos, facing) {
  c.put(pos, facing);
  const hip = c.rest('upper_leg', 'L'), knee = c.rest('lower_leg', 'L'), ankle = c.rest('lower_leg', 'L', true);
  const half = Math.abs(hip[1] - c.rest('upper_leg', 'R')[1]) / 2;
  const sh = c.rest('upper_arm', 'L'), elbow = c.rest('lower_arm', 'L'), wrist = c.rest('hand', 'L');
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  c.dims = { thigh: dist(knee, hip), hip_half: half, ankle_z: ankle[2], knee_z: knee[2], hip_z: hip[2],
    sh_y: Math.abs(sh[1]), sh_z: sh[2], arm_len: dist(elbow, sh) + dist(wrist, elbow), drop: 0 };
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const y = s * half;
    c.ik('leg', side, [0, y, ankle[2]], [0.6, y * 1.3, knee[2]]);
    c.ik('arm', side, hangLocal(c, side), [-0.4, s * 5 * half, sh[2] - 0.3]);
    c.hang(side, 0);
  }
}

/** 椅子に座らせる：体を下げ、足をひざの真下の床に、手をひざの上に置く */
export function seat(c, pos, facing, seatH = 0.46) {
  c.put(pos, facing);
  const hip = c.rest('upper_leg', 'L'), knee = c.rest('lower_leg', 'L'), ankle = c.rest('lower_leg', 'L', true);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const thigh = dist(knee, hip);
  const half = Math.abs(hip[1] - c.rest('upper_leg', 'R')[1]) / 2;
  const drop = hip[2] - (seatH + 0.06);
  c.pos.init[1] -= drop;
  c.dims = { thigh, shin: dist(ankle, knee), drop, seat_h: seatH, hip_half: half };
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const y = s * half;
    c.ik('leg', side, [thigh * 0.95, y * 1.1, drop + 0.07], [thigh + 0.6, y * 1.3, drop + seatH + 0.3]);
    c.ik('arm', side, [thigh * 0.55, y * 1.4, drop + seatH + 0.16], [-0.4, y * 5, drop + seatH + 0.3]);
    c.touch(side, 0, { on: false });
  }
  return drop;
}

/** 座っているときの、手をひざの上に置く行き先（向き基準） */
export function lap(c, side) {
  const d = c.dims, s = side === 'L' ? 1 : -1;
  return [d.thigh * 0.55, s * d.hip_half * 1.4, d.drop + d.seat_h + 0.16];
}

/** 立っているとき、手を体の横に下げた行き先（向き基準）。ひじを少し曲げる */
export function hangLocal(c, side, fwd = 0) {
  const d = c.dims, s = side === 'L' ? 1 : -1;
  return [0.03 + fwd, s * (d.sh_y + 0.03), d.sh_z - d.arm_len * 0.9];
}

/** t0〜t1 秒に、今の場所から to（世界の座標。x と z を使う）まで歩く。歩幅 stride（m、1歩） */
export function walk(c, t0, t1, to, { stride = 0.6, lift = 0.07, swing = 0.12, freeArms = ['L', 'R'], turn = 0.4 } = {}) {
  const start = c.pos.at(t0);
  const end = V(to.x, start.y, to.z);
  const d = end.clone().sub(start);
  const dist = d.length();
  if (dist < 1e-4) return;
  const facing = Math.atan2(-d.z, d.x);
  c.face(t0 - turn, c.facing.raw(t0 - turn)[0]);
  c.face(t0, facing);
  c.face(t1, facing);
  c.pos.key(t0, start, 'LINEAR');
  c.pos.key(t1, end);
  const n = Math.max(1, Math.round(dist / stride));
  const step = dist / n, dt = (t1 - t0) / n;
  const half = c.dims.hip_half, z0 = c.dims.ankle_z - c.dims.drop;
  const body = (t) => dist * Math.min(Math.max((t - t0) / (t1 - t0), 0), 1);
  const keyFoot = (side, t, along, up = 0) => {
    const y = side === 'L' ? half : -half;
    c.move('leg', side, t, { local: [along - body(t), y, z0 + up], kind: 'LINEAR', hold: false });
  };
  const feet = { L: 0, R: 0 }, order = ['L', 'R'];
  for (const s of order) keyFoot(s, t0, 0);
  for (let k = 0; k < n; k++) {
    const side = order[k % 2], other = order[(k + 1) % 2];
    const ta = t0 + k * dt, tb = t0 + (k + 1) * dt;
    const land = Math.min(dist, (k + 1) * step + step / 2);
    keyFoot(side, ta, feet[side]);
    keyFoot(side, (ta + tb) / 2, (feet[side] + land) / 2, lift);
    keyFoot(side, tb, land);
    keyFoot(other, ta, feet[other]);
    keyFoot(other, tb, feet[other]);
    feet[side] = land;
    for (const arm of freeArms) {
      const back = arm === side ? -swing : swing;
      c.reach(arm, tb, { local: hangLocal(c, arm, back), fingers: [0.15, 0, -1], thumb: [1, 0, 0] });
    }
  }
  const last = order[(n - 1) % 2], trail = order[n % 2];
  const te = t1 + dt * 0.7;
  keyFoot(trail, t1, feet[trail]);
  keyFoot(trail, (t1 + te) / 2, (feet[trail] + dist) / 2, lift);
  keyFoot(trail, te, dist);
  keyFoot(last, te, dist);
  for (const arm of freeArms) c.reach(arm, te, { local: hangLocal(c, arm), fingers: [0.15, 0, -1], thumb: [1, 0, 0] });
}

export { lin };
