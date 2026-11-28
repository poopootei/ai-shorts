// 「ため息の値段」（shortshort 20261126-001）の舞台。three.js 版（Blender の scripts/blender/20261126-001.py を移したもの。D-037）。
//
// 断面の小さな店（床と壁2枚）。奥の壁に瓶の棚、右にカウンター。店番のおばあさん（old_woman）と私（young_woman）。
// 1段落：瓶を受け取り、ため息を吹きこむ（瓶の中のもやが育って光る）→ 百円玉が3枚。
// 2段落：服の色を変えて何日も通う → 棚に私の瓶が増える。誰が買うのかと聞き、おばあさんが笑う。
// 3段落：私が出ていき、店は夜に（時計が早回り）→ スーツの私が棚の前にいる → 瓶を取ると、名前と「3000円」の札。
//
// 座標は Blender の頃の数字をそのまま書き、B(x, y, z)（Z が上）で three.js（Y が上）に直す。
// 向き（facing）と人形の向き基準の座標 (前, 左, 上) は、Blender の頃と同じ数字。
import { THREE, RoundedBoxGeometry, Keys, Animator, setFps, setupStage, lin, woodTexture, loadFont, textPlane } from './kit/core.js';
import { person, stand, walk } from './kit/people.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

const PI = Math.PI;
const B = (x, y, z) => new THREE.Vector3(x, z, -y);              // Blender の座標 → three.js
const BS = (x, y, z) => [x, z, y];                              // Blender の大きさ → three.js
const hex = (c) => '#' + lin(...c).getHexString();              // リニアの RGB → canvas の色

export async function build({ renderer, timing, W, H, fps, log }) {
  setFps(fps);
  RectAreaLightUniformsLib.init();
  await loadFont('KleeOne-SemiBold.ttf');
  const S = Object.fromEntries(timing.sentences.map((s) => [s.index, s]));
  const DURATION = timing.duration;
  const st = setupStage({ renderer, W, H, background: lin(0.02, 0.02, 0.03), tone: 'agx-mhc', exposure: 1.5, lights: false, env: 0,
    fov: 2 * Math.atan(18 / 32) * 180 / PI, maxblur: 0.02, lens: { mm: 32, fstop: 4 } });
  const { scene, camera } = st;
  const anim = new Animator();

  // ---- 材質 ------------------------------------------------------------------
  const mat = (c, rough = 0.6, o = {}) => new THREE.MeshStandardMaterial({ color: lin(...c), roughness: rough, ...o });
  const glow = (c, rough, e, s) => mat(c, rough, { emissive: lin(...e), emissiveIntensity: s });
  const wood = (dark, light, lines = 80) =>
    new THREE.MeshStandardMaterial({ map: woodTexture({ base: hex(light), grain: hex(dark), lines, seed: lines }), roughness: 0.45 });
  const glass = (tint = [0.75, 0.88, 0.85], alpha = 0.32) => new THREE.MeshPhysicalMaterial({
    color: lin(...tint), roughness: 0.08, transparent: true, opacity: alpha, depthWrite: false });
  const M = {
    floor: wood([0.16, 0.09, 0.04], [0.34, 0.20, 0.09], 90),
    wall: mat([0.62, 0.55, 0.44], 0.95),
    wall_cut: mat([0.24, 0.21, 0.18], 0.9),
    shelf: wood([0.20, 0.11, 0.05], [0.40, 0.24, 0.11], 60),
    counter: wood([0.24, 0.13, 0.06], [0.46, 0.28, 0.13], 70),
    frame: mat([0.88, 0.85, 0.78], 0.5),
    window: glow([0.05, 0.05, 0.05], 0.6, [1.0, 0.82, 0.55], 1.2),
    sign: mat([0.10, 0.07, 0.04], 0.7),
    glass: glass(),
    mist: glow([0.85, 0.95, 1.0], 1.0, [0.75, 0.90, 1.0], 1.6),
    cork: mat([0.45, 0.30, 0.16], 0.9),
    label: mat([0.93, 0.91, 0.84], 0.8),
    coin: mat([0.70, 0.68, 0.62], 0.25, { metalness: 0.6 }),
    clock: mat([0.92, 0.90, 0.85], 0.5),
    metal: mat([0.06, 0.06, 0.06], 0.35),
    shade: glow([0.95, 0.85, 0.65], 0.6, [1.0, 0.72, 0.42], 2.5),
    register: mat([0.12, 0.20, 0.16], 0.5),
  };

  // ---- 形 --------------------------------------------------------------------
  const add = (o, parent = scene) => { o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  /** Blender の box と同じ：大きさ・置き場所は Blender の座標 */
  const box = (size, loc, m, parent = scene, bevel = 0.01) => {
    const [x, y, z] = BS(...size);
    const g = bevel ? new RoundedBoxGeometry(x, y, z, 3, Math.min(bevel, x / 2, y / 2, z / 2)) : new THREE.BoxGeometry(x, y, z);
    const o = add(new THREE.Mesh(g, m), parent);
    o.position.copy(B(...loc));
    return o;
  };
  /** 縦（Blender の Z）の円柱 */
  const rod = (r, depth, loc, m, parent = scene) => {
    const o = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 32), m), parent);
    o.position.copy(B(...loc));
    return o;
  };
  const group = (loc = [0, 0, 0], parent = scene) => { const g = new THREE.Group(); g.position.copy(B(...loc)); parent.add(g); return g; };
  const text = (body, size, loc, color, parent = scene, maxWidth = null) => {
    const o = textPlane(body, size, { color: lin(...color), maxWidth });
    o.position.copy(B(...loc));
    parent.add(o);
    return o;
  };

  // ---- 部屋 ------------------------------------------------------------------
  box([4.6, 4.6, 0.2], [0, 0, -0.1], M.floor, scene, 0);
  box([4.62, 4.62, 0.12], [0, 0, -0.27], M.wall_cut, scene, 0);
  box([4.6, 0.2, 2.9], [0, 2.1, 1.45], M.wall, scene, 0);
  box([0.2, 4.8, 2.9], [-2.3, -0.1, 1.45], M.wall, scene, 0);
  box([4.62, 0.22, 0.04], [0, 2.1, 2.92], M.wall_cut, scene, 0);
  box([0.22, 4.82, 0.04], [-2.3, -0.1, 2.92], M.wall_cut, scene, 0);
  box([4.6, 0.03, 0.1], [0, 1.985, 0.05], M.frame, scene, 0);
  box([0.03, 4.6, 0.1], [-2.185, -0.1, 0.05], M.frame, scene, 0);
  box([0.06, 1.2, 1.3], [-2.19, -0.4, 1.6], M.frame);
  box([0.06, 1.06, 1.16], [-2.17, -0.4, 1.6], M.window, scene, 0);
  box([0.07, 0.04, 1.16], [-2.16, -0.4, 1.6], M.frame, scene, 0);

  // 棚（奥の壁。左寄り）
  const SHELF_X0 = -1.95, SHELF_X1 = 0.15, SHELF_Y = 1.76;
  const SHELF_Z = [0.55, 0.95, 1.35, 1.75];
  const SHELF_D = 0.32;
  const sx = (SHELF_X0 + SHELF_X1) / 2, sw = SHELF_X1 - SHELF_X0;
  SHELF_Z.forEach((z) => box([sw, SHELF_D, 0.03], [sx, SHELF_Y, z], M.shelf, scene, 0.004));
  [SHELF_X0, sx, SHELF_X1].forEach((x) => box([0.03, SHELF_D, 1.95], [x, SHELF_Y, 0.975], M.shelf, scene, 0.004));
  box([sw, 0.02, 1.95], [sx, SHELF_Y + SHELF_D / 2, 0.975], M.shelf, scene, 0);

  // 看板「ため息 買い取ります」
  box([1.5, 0.04, 0.34], [sx, 1.99, 2.3], M.sign);
  text('ため息　買い取ります', 0.17, [sx, 1.965, 2.3], [0.95, 0.90, 0.78], scene, 1.36);   // 看板の幅 1.5 の内側

  // カウンター
  const CX = 1.05, CY = 0.45, CTOP = 0.95;
  box([0.5, 1.4, CTOP], [CX, CY, CTOP / 2], M.counter);
  box([0.58, 1.48, 0.04], [CX, CY, CTOP + 0.02], M.shelf, scene, 0.006);
  box([0.26, 0.24, 0.16], [CX + 0.05, CY + 0.5, CTOP + 0.12], M.register, scene, 0.02);
  const TOP = CTOP + 0.04;

  // 吊りランプ
  rod(0.006, 0.7, [CX - 0.1, 0.3, 2.55], M.metal);
  const shade = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.24, 0.2, 48, 1, true), M.shade));
  shade.material.side = THREE.DoubleSide;
  shade.material.shadowSide = THREE.DoubleSide;
  shade.position.copy(B(CX - 0.1, 0.3, 2.12));

  // 時計
  const CLOCK = [CX, 1.985, 2.05];
  const rim = rod(0.2, 0.04, CLOCK, M.metal); rim.rotation.x = PI / 2;
  const face = rod(0.18, 0.045, [CLOCK[0], CLOCK[1] - 0.003, CLOCK[2]], M.clock); face.rotation.x = PI / 2;
  const handH = group([CLOCK[0], CLOCK[1] - 0.03, CLOCK[2]]);
  const handM = group([CLOCK[0], CLOCK[1] - 0.035, CLOCK[2]]);
  box([0.016, 0.006, 0.10], [0, 0, 0.045], M.metal, handH, 0);
  box([0.010, 0.006, 0.15], [0, 0, 0.07], M.metal, handM, 0);

  // ---- 瓶 --------------------------------------------------------------------
  const BOTTLE_H = 0.15, BOTTLE_R = 0.04;
  /** 瓶。原点は瓶の真ん中（持つところ）、縦が +Y。mist はもやの量（0〜1） */
  const bottle = (loc = [0, 0, 0], { mist = 0, cork = true, label = false, parent = scene, mistMat = M.mist } = {}) => {
    const root = group(loc, parent);
    rod(BOTTLE_R, BOTTLE_H * 0.72, [0, 0, -BOTTLE_H * 0.14], M.glass, root);
    rod(BOTTLE_R * 0.45, BOTTLE_H * 0.28, [0, 0, BOTTLE_H * 0.36], M.glass, root);
    const c = cork ? rod(BOTTLE_R * 0.5, 0.025, [0, 0, BOTTLE_H * 0.5 + 0.005], M.cork, root) : null;
    const m = add(new THREE.Mesh(new THREE.SphereGeometry(BOTTLE_R * 0.8, 24, 16), mistMat), root);
    m.position.copy(B(0, 0, -BOTTLE_H * 0.14));
    m.castShadow = false;
    const s = Math.max(mist, 0.001);
    m.scale.set(s, s * 1.3, s);
    if (label) rod(BOTTLE_R + 0.002, 0.045, [0, 0, -BOTTLE_H * 0.14], M.label, root);
    return { root, mist: m, cork: c };
  };
  const SLOTS = Array.from({ length: 15 }, (_, k) => SHELF_X0 + 0.12 + 0.14 * k).filter((x) => Math.abs(x - sx) > 0.05);
  SHELF_Z.slice(0, 3).forEach((z, zi) => SLOTS.forEach((x, k) => {
    if (zi === 1 && k < 6) return;
    if ((k * 7 + zi * 3) % 5 === 0) return;
    bottle([x, SHELF_Y - 0.02, z + 0.015 + BOTTLE_H / 2], { mist: 0.55 + 0.35 * ((k * 13 + zi * 7) % 5) / 4 });
  }));
  const MINE_Z = SHELF_Z[1] + 0.015 + BOTTLE_H / 2;
  const mine = Array.from({ length: 6 }, (_, k) => bottle([SLOTS[k], SHELF_Y - 0.03, MINE_Z], { mist: 0.9, label: true }).root);
  const PICK = 2;

  // ---- 人形 --------------------------------------------------------------------
  const me = await person('young_woman', 'me', { colors: { top: lin(0.08, 0.16, 0.40) } });
  const ob = await person('old_woman', 'shopkeeper', { colors: { top: lin(0.30, 0.12, 0.10) } });
  scene.add(me.place, ob.place);
  stand(me, B(0.40, 0.20, 0), -0.3);
  stand(ob, B(1.45, 0.32, 0), PI + 0.3);
  const ME_HAND = 'R', OB_HAND = 'L';
  const ME_EYE = me.eyeZ(), OB_EYE = ob.eyeZ();

  const give = bottle([0, 0, 0], { cork: false });
  ob.hold(give.root, OB_HAND);
  const mistMine = M.mist.clone();
  const minePack = bottle([0, 0, 0], { mistMat: mistMine });
  me.hold(minePack.root, ME_HAND);
  const put = bottle([CX - 0.16, 0.25, TOP + BOTTLE_H / 2], { mist: 0.9 });
  const coins = [0, 1, 2].map((k) => rod(0.013, 0.003, [CX - 0.17 + 0.035 * k, 0.02 + 0.01 * k, TOP + 0.0015], M.coin));
  // 最後に手に取る瓶（名前と値札つき）
  const last = bottle([0, 0, 0], { mist: 0.9 });
  rod(BOTTLE_R + 0.002, 0.045, [0, 0, -BOTTLE_H * 0.02], M.label, last.root);
  me.hold(last.root, ME_HAND, { thumb: 0.07 });
  const nameText = text('ゆい', 0.028, [0, BOTTLE_R + 0.004, -BOTTLE_H * 0.02], [0.05, 0.04, 0.04], last.root);
  nameText.rotation.y = PI;
  const tag = group([0, BOTTLE_R * 0.5, BOTTLE_H * 0.32], last.root);
  box([0.075, 0.003, 0.042], [-0.045, 0.012, -0.03], M.label, tag, 0);
  const string = rod(0.0015, 0.04, [-0.012, 0.006, -0.01], M.metal, tag); string.rotation.z = -0.9;
  const tagText = text('3000円', 0.021, [-0.045, 0.0145, -0.03], [0.05, 0.04, 0.04], tag);
  tagText.rotation.y = PI;

  for (const o of [minePack.root, last.root, ...coins, ...mine, put.root]) anim.show(o, 0, false);

  // ---- 光 ----------------------------------------------------------------------
  // Blender の光の強さ（W）から：スポット（面光源の代わり）は W/π、面光源は W/(π×面積)、点光源は W/(4π)。
  // Blender の W は three.js より π 倍明るく出るので、どれも LW = 1/π をかける（並べて見て合わせた）
  const LW = 1 / PI;
  const area = (pos, w, color, size, target) => {
    const l = new THREE.RectAreaLight(lin(...color), LW * w / (PI * size * size), size, size);
    l.position.copy(B(...pos));
    l.lookAt(B(...target));
    scene.add(l);
    return l;
  };
  const key = new THREE.SpotLight(lin(1.0, 0.93, 0.85), LW * 420 / PI, 0, 0.9, 1, 2);
  key.position.copy(B(2.6, -3.2, 3.4));
  key.target.position.copy(B(0.3, 0.6, 1.0));
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 8;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.01;
  key.shadow.camera.near = 1; key.shadow.camera.far = 12;
  scene.add(key, key.target);
  const fill = area([-1.2, -3.0, 2.2], 180, [0.85, 0.9, 1.0], 2.5, [-0.4, 1.0, 1.0]);
  const win = area([-2.0, -0.4, 1.6], 140, [1.0, 0.85, 0.6], 1.2, [0.0, 0.4, 0.8]);
  const shelfGlow = area([sx, 1.2, 2.3], 30, [0.75, 0.88, 1.0], 1.6, [sx, SHELF_Y, 1.0]);
  const pend = new THREE.PointLight(lin(1.0, 0.75, 0.48), LW * 70 / (4 * PI), 0, 2);
  pend.position.copy(B(CX - 0.1, 0.3, 2.0));
  pend.castShadow = true;   // 笠の影（笠より上の時計や壁は暗い。Blender の EEVEE と同じ）
  pend.shadow.mapSize.set(1024, 1024);
  pend.shadow.camera.near = 0.02;
  pend.shadow.bias = -0.002;
  scene.add(pend);

  // 昼 → 夜（3段落の初め、私が出ていったあと）
  const NIGHT0 = S[8].start + 1.0, NIGHT1 = S[9].start;
  const fade = (day, night, apply) => anim.keys(day, apply).key(NIGHT0, day).key(NIGHT1, night);
  fade(key.intensity, LW * 25 / PI, (v) => { key.intensity = v; });
  fade(fill.intensity, fill.intensity * 6 / 180, (v) => { fill.intensity = v; });
  fade(win.intensity, 0, (v) => { win.intensity = v; });
  fade(pend.intensity, LW * 120 / (4 * PI), (v) => { pend.intensity = v; });
  fade(shelfGlow.intensity, shelfGlow.intensity * 90 / 30, (v) => { shelfGlow.intensity = v; });
  fade(1.2, 0.6, (v) => { M.window.emissiveIntensity = v; });
  fade(lin(1.0, 0.82, 0.55), lin(0.10, 0.16, 0.45), (c) => { M.window.emissive.copy(c); });
  // 背景の色 = Blender の world の色。まわりからの光もこの色（一様な明るさ L の空は、AmbientLight の π×L）
  const ambient = new THREE.AmbientLight(0xffffff, PI);
  scene.add(ambient);
  fade(lin(0.02, 0.02, 0.03), lin(0.004, 0.006, 0.015), (c) => { scene.background.copy(c); ambient.color.copy(c); });

  // ---- 動き：1段落（瓶を受け取り、ため息を吹きこむ）------------------------------------
  me.show(0, true);
  for (const c of [me, ob]) { c.turn('spine', 0); c.turn('neck', 0); c.blinks(0, DURATION); }
  me.expr(S[0].start, { sad: 0.6 });

  const HAND_OVER = B(CX - 0.12, 0.22, TOP + 0.12);
  const tGive = S[1].start;
  ob.turn('spine', tGive);
  ob.reach(OB_HAND, tGive + 0.9, { world: HAND_OVER });
  ob.turn('spine', tGive + 0.9, { pitch: 0.25 });
  ob.expr(tGive + 0.5, { smile: 0.7 });
  me.reach(ME_HAND, tGive + 1.6, { world: B(CX - 0.12 - 0.1, 0.22, TOP + 0.12) });
  const T_SWAP = tGive + 1.9;
  anim.show(give.root, T_SWAP, false);
  anim.show(minePack.root, T_SWAP, true);
  anim.show(minePack.cork, T_SWAP, false);
  ob.hang(OB_HAND, T_SWAP + 0.8);
  ob.turn('spine', T_SWAP + 0.8);
  const T_MOUTH = T_SWAP + 1.0;
  me.reach(ME_HAND, T_MOUTH, { local: [0.26, -0.06, ME_EYE - 0.17] });
  me.turn('neck', T_MOUTH, { pitch: 0.12 });
  const SIGH0 = T_MOUTH + 0.2, SIGH1 = S[1].end;
  me.expr(SIGH0, { blink: 0.7, open: 0.5, sad: 0.3 });
  // ため息：口から物は出さない（白い玉は「気持ち悪い」でボツ。2026-11-26）。目を閉じて肩を落とす → 瓶の中のもやが育って光る
  me.turn('spine', SIGH0, { pitch: -0.08 });
  me.turn('spine', SIGH1 - 0.6, { pitch: 0.08 });
  me.turn('neck', SIGH1 - 0.6, { pitch: 0.18 });
  me.expr(SIGH1 - 0.6, { blink: 1.0, open: 0.25, sad: 0.4 });
  const mk = anim.keys(1.6, (v) => { mistMine.emissiveIntensity = v; });
  for (const [t, v] of [[SIGH0, 0.8], [SIGH1 - 0.5, 1.6], [SIGH1 - 0.1, 6.0], [S[2].start + 0.6, 1.6]]) mk.key(t, v);
  const glowMine = new THREE.PointLight(lin(0.7, 0.88, 1.0), 0, 0, 2);
  glowMine.position.copy(B(0, 0, -BOTTLE_H * 0.14));
  minePack.root.add(glowMine);
  const gk = anim.keys(0, (v) => { glowMine.intensity = LW * v / (4 * PI); });
  for (const [t, v] of [[SIGH0, 0], [SIGH1 - 0.5, 0.5], [SIGH1 - 0.1, 3.0], [S[2].start + 0.6, 0]]) gk.key(t, v);
  anim.keys(0.001, (s) => { minePack.mist.scale.set(s, s * 1.3, s); }).key(SIGH0, 0.001).key(SIGH1, 0.9);

  // 2文目：ふたを閉め、カウンターに置くと、百円玉が3枚
  const t2 = S[2].start;
  anim.show(minePack.cork, t2 + 0.3, true);
  me.expr(t2 + 0.3, { blink: 0, open: 0, sad: 0, smile: 0.5 });
  me.turn('neck', t2 + 0.3);
  me.turn('spine', t2 + 0.5);
  me.reach(ME_HAND, t2 + 1.2, { world: B(CX - 0.26, 0.25, TOP + BOTTLE_H / 2 + 0.01) });
  anim.show(minePack.root, t2 + 1.3, false);
  anim.show(put.root, t2 + 1.3, true);
  me.hang(ME_HAND, t2 + 2.0);
  ob.reach(OB_HAND, t2 + 1.6, { world: B(CX - 0.08, 0.06, TOP + 0.06), fingers: [1, 0, -0.3] });
  ob.turn('spine', t2 + 1.6, { pitch: 0.2 });
  coins.forEach((c, k) => anim.show(c, t2 + 1.9 + 0.45 * k, true));
  ob.hang(OB_HAND, S[2].end - 0.2);
  ob.turn('spine', S[2].end - 0.2);

  // ---- 動き：2段落（何日も通う。棚に私の瓶が増える）------------------------------------
  const t3 = S[3].start;
  anim.show(put.root, t3, false);
  coins.forEach((c) => anim.show(c, t3, false));
  const DAYS = [
    [t3, [0.45, 0.06, 0.08], { sad: 1.0, smile: 0.0 }],
    [S[3].start + 1.9, [0.10, 0.30, 0.16], { sad: 1.0 }],
    [S[4].start, [0.55, 0.45, 0.30], { sad: 0.4 }],
    [S[4].start + 1.8, [0.30, 0.45, 0.65], { sad: 0.0, smile: 1.0 }],
  ];
  me.dress(0, 'top', lin(0.08, 0.16, 0.40));
  for (const [t, c, faceV] of DAYS) { me.dress(t, 'top', lin(...c)); me.expr(t + 3 / 30, faceV, 3 / 30); }
  mine.forEach((o, k) => anim.show(o, t3 + 0.3 + 1.25 * k, true));
  me.turn('spine', S[4].start + 1.8);
  me.turn('spine', S[4].start + 2.6, { pitch: -0.1 });

  const t5 = S[5].start;
  me.turn('spine', t5, { pitch: -0.1 });
  me.turn('spine', t5 + 0.6);
  me.expr(t5, { smile: 0.2 });
  me.turn('neck', t5 + 0.3);
  me.turn('neck', t5 + 1.2, { roll: 0.18 });
  me.talk(t5 + 0.1, S[5].end - 0.1);
  me.turn('neck', S[6].start + 0.5, { roll: 0.18 });
  me.turn('neck', S[6].start + 1.2);
  const t6 = S[6].start;
  ob.turn('spine', t6);
  ob.turn('spine', t6 + 0.6, { pitch: 0.15 });
  ob.expr(t6, { smile: 0.3 });
  ob.talk(t6 + 0.1, S[6].end - 0.1);
  const t7 = S[7].start;
  ob.expr(t7 + 0.2, { smile: 1.0, blink: 0.6 });
  for (let k = 0; k < 3; k++) {
    ob.turn('neck', t7 + 0.3 + 0.45 * k, { pitch: 0.15 });
    ob.turn('neck', t7 + 0.5 + 0.45 * k, { pitch: -0.05 });
  }
  ob.turn('neck', S[7].end);
  ob.turn('spine', S[7].end);
  ob.expr(S[7].end + 0.3, { blink: 0, smile: 0.4 });
  me.expr(t7 + 0.4, { smile: 0.0 });

  // ---- 動き：3段落（行かなくなる → 夜 → 棚の前に立っている）---------------------------------
  const t8 = S[8].start;
  me.expr(t8 + 0.2, { smile: 0.6 });
  walk(me, t8 + 0.6, t8 + 2.6, B(-0.9, -1.6, 0));
  const T_GONE = t8 + 3.3;
  me.show(T_GONE, false);
  ob.turn('neck', S[9].start);
  ob.turn('neck', S[9].start + 1.0, { pitch: 0.45 });
  ob.expr(S[9].start + 1.0, { blink: 1.0, smile: 0.0 });
  const clockK = (turns, g) => anim.keys(0, (a) => { g.rotation.z = -a; }).key(0, 0).key(S[9].start, 0).key(S[9].end + 0.2, 2 * PI * turns);
  clockK(0.75, handH);
  clockK(9, handM);

  const t10 = S[10].start;
  const T_BACK = t10 + 1.0;
  const STAND_AT = [SLOTS[PICK] + 0.05, SHELF_Y - 0.62];
  me.jump(T_BACK, B(STAND_AT[0], STAND_AT[1], 0), PI / 2);
  me.show(T_BACK, true);
  me.dress(T_BACK, 'top', lin(0.035, 0.035, 0.045));
  me.dress(T_BACK, 'bottom', lin(0.03, 0.03, 0.04));
  me.expr(T_BACK, { smile: 0.0, sad: 0.5, blink: 0.0 }, 1 / 30);
  for (const side of ['L', 'R']) me.hang(side, T_BACK);
  me.turn('neck', T_BACK);
  ob.turn('neck', t10 + 2.0, { pitch: 0.45 });
  ob.turn('neck', t10 + 2.8);
  ob.expr(t10 + 2.8, { blink: 0.0, smile: 0.8 });

  const t11 = S[11].start;
  const pickAt = mine[PICK].position;   // three.js の座標
  me.reach(ME_HAND, t11 + 0.6, { world: pickAt.clone().add(new THREE.Vector3(-0.03, 0, 0.10)) });
  me.turn('spine', t11 + 0.6, { pitch: 0.1 });
  const T_TAKE = t11 + 0.8;
  anim.show(mine[PICK], T_TAKE, false);
  anim.show(last.root, T_TAKE, true);
  const T_TURN = t11 + 1.6;
  me.face(T_TURN, -PI / 2 + 0.25);
  me.turn('spine', T_TURN);
  me.reach(ME_HAND, T_TURN + 0.4, { local: [0.30, -0.04, ME_EYE - 0.44] });
  me.turn('neck', T_TURN + 0.4, { pitch: 0.35 });
  me.expr(S[12].start + 0.5, { sad: 0.0, surprise: 1.0, open: 0.6, blink: 0.0 });
  me.turn('neck', S[12].start + 0.9, { pitch: 0.15 });

  // ---- カメラ ------------------------------------------------------------------
  const SHOTS = {
    wide: [[2.4, -4.6, 2.7], [-0.2, 0.9, 1.25]],
    wide_in: [[1.9, -3.7, 2.2], [0.3, 0.6, 1.2]],
    counter: [[0.95, -2.1, 1.55], [0.95, 0.3, 1.2]],
    me_face: [[1.25, -0.95, 1.5], [0.55, 0.2, ME_EYE - 0.44]],
    sigh: [[1.4, -1.2, 1.3], [0.62, 0.12, ME_EYE - 0.50]],
    coins: [[0.75, -0.55, 1.35], [0.88, 0.12, 0.98]],
    day: [[1.75, -1.65, 1.35], [-0.15, 0.75, ME_EYE - 0.62]],
    shelf_mine: [[-0.95, 0.55, 1.2], [-1.25, 1.8, 1.05]],
    talk: [[0.75, -1.75, 1.5], [0.85, 0.3, Math.min(ME_EYE, OB_EYE) - 0.42]],
    ob_face: [[0.35, -0.85, 1.45], [1.42, 0.35, OB_EYE - 0.42]],
    night: [[1.4, -3.4, 2.1], [0.2, 1.2, 1.4]],
    clock: [[0.75, 0.6, 1.75], [CX, 1.95, 2.0]],
    back: [[-0.2, -0.5, 1.55], [STAND_AT[0], SHELF_Y, 1.2]],
  };
  const CUT = 'cut';
  const CUTS = [
    [0.0, 'wide'], [S[0].end, 'wide_in'],
    [S[1].start, 'counter'], [S[1].start + 1.8, 'counter'],
    [S[1].start + 2.6, 'sigh'], [S[1].end, 'sigh'],
    [S[2].start + 0.8, 'coins'], [S[2].end, 'coins'],
    [S[3].start, 'day', CUT], [S[4].start - 0.1, 'day'],
    [S[4].start, 'shelf_mine', CUT], [S[4].start + 1.7, 'shelf_mine'],
    [S[4].start + 1.8, 'me_face', CUT], [S[5].start, 'me_face'],
    [S[5].start + 0.8, 'talk'], [S[6].start - 0.1, 'talk'],
    [S[6].start + 0.6, 'ob_face'], [S[7].end, 'ob_face'],
    [S[8].start + 0.5, 'wide_in'], [S[9].start - 0.3, 'night'],
    [S[9].start + 0.8, 'clock'], [S[9].end, 'clock'],
    [S[10].start + 0.4, 'night'], [S[10].start + 2.2, 'back'],
    [S[11].start + 0.9, 'back'],
  ];
  const camPos = new Keys(new THREE.Vector3()), camTgt = new Keys(new THREE.Vector3());
  const camKey = (t, [p, q]) => { camPos.key(t, B(...p)); camTgt.key(t, B(...q)); };
  let prev = null;
  for (const [t, name, cut] of CUTS) {
    if (cut && prev) camKey(t - 1 / fps, SHOTS[prev]);
    camKey(t, SHOTS[name]);
    prev = name;
  }
  // ふり向いたあと：瓶の名前 → 値札 → 顔（人形の位置から計算する）
  const tR = T_TURN + 0.6;
  me.update(tR);
  scene.updateMatrixWorld(true);
  const bw = last.root.getWorldPosition(new THREE.Vector3());
  const fw = me.local([1, 0, 0], tR).sub(me.local([0, 0, 0], tR));
  const head = me.local([0.05, 0, ME_EYE], tR);
  const up = (z) => new THREE.Vector3(0, z, 0);
  const REVEAL = [
    [T_TURN + 0.8, bw.clone().addScaledVector(fw, 0.6).add(up(0.12)), bw.clone().add(up(0.09))],
    [S[12].start, bw.clone().addScaledVector(fw, 0.45).add(up(0.10)), bw.clone().add(up(0.08))],
    [S[12].start + 0.9, head.clone().addScaledVector(fw, 0.95).add(up(-0.15)), bw.clone().lerp(head, 0.2)],
    [DURATION, head.clone().addScaledVector(fw, 1.15).add(up(-0.12)), bw.clone().lerp(head, 0.15)],
  ];
  for (const [t, p, q] of REVEAL) { camPos.key(t, p); camTgt.key(t, q); }

  return {
    scene, camera,
    update(t) {
      anim.update(t);
      me.update(t);
      ob.update(t);
      camera.position.copy(camPos.at(t));
      const tg = camTgt.at(t);
      camera.lookAt(tg);
      st.focusOn(tg);
    },
    render: st.render,
  };
}
