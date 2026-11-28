// 「片づける泥棒」（shortshort 20261128-002）の舞台。three.js（D-037）。
//
// アパートの2部屋の断面（手前の壁なし）。左が私の部屋（young_woman）、仕切りの壁をはさんで右がとなりの部屋（young_man）。
// 泥棒は出さない。メモ・合鍵・きらめきだけで「来た」ことを見せる。
// 1段落：帰ると部屋がきらきら片づいている → 机にメモ（真上から読める）→ 首をかしげる。
// 2段落：カレンダーがめくれ、服が変わる（週に一度）→ 冷蔵庫を開けるとおかず → 笑顔。
//        夜、机でメモを書く（真上から）→ 合鍵を横に置く。
// 3段落：次の週、合鍵は机のまま、メモが替わっている（真上から）→ しょんぼり。
//        翌月：カメラが右へ動き、となりの部屋がきらきら片づいていて、となりの人が首をかしげる → 2部屋の引きの画。
//
// 座標は three.js（Y が上）。手前（カメラの側）が +Z、奥の壁が -Z。
import { THREE, RoundedBoxGeometry, Keys, Animator, setFps, setupStage, lin, woodTexture, loadFont, textPlane, sparkles, seg } from './kit/core.js';
import { person, stand, walk } from './kit/people.js';
import { chair, table } from './kit/room.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';

const PI = Math.PI;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hex = (c) => '#' + lin(...c).getHexString();

export async function build({ renderer, timing, W, H, fps }) {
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
  const wood = (dark, light, lines = 80, seed = 1) =>
    new THREE.MeshStandardMaterial({ map: woodTexture({ base: hex(light), grain: hex(dark), lines, seed }), roughness: 0.35 });
  const M = {
    floor: wood([0.22, 0.12, 0.05], [0.42, 0.26, 0.12], 90, 2),
    floor2: wood([0.20, 0.13, 0.07], [0.38, 0.27, 0.15], 90, 4),
    wall: mat([0.66, 0.62, 0.52], 0.95),
    wall2: mat([0.50, 0.58, 0.64], 0.95),
    cut: mat([0.18, 0.16, 0.14], 0.9),
    furn: wood([0.14, 0.07, 0.03], [0.32, 0.18, 0.08], 70, 7),
    white: mat([0.85, 0.85, 0.82], 0.4),
    inside: mat([0.92, 0.94, 0.96], 0.5, { emissive: lin(0.8, 0.9, 1.0), emissiveIntensity: 0.25 }),
    window: mat([0.05, 0.05, 0.05], 0.6, { emissive: lin(0.75, 0.88, 1.0), emissiveIntensity: 1.2 }),
    frame: mat([0.88, 0.86, 0.80], 0.5),
    door: mat([0.30, 0.20, 0.12], 0.6),
    paper: mat([0.95, 0.93, 0.86], 0.85),
    key: mat([0.75, 0.60, 0.25], 0.25, { metalness: 0.8 }),
    rug: mat([0.40, 0.12, 0.10], 0.95),
    rug2: mat([0.12, 0.22, 0.35], 0.95),
    pot: mat([0.55, 0.25, 0.12], 0.7),
    leaf: mat([0.08, 0.25, 0.07], 0.7),
    metal: mat([0.06, 0.06, 0.06], 0.35),
    shade: mat([0.95, 0.85, 0.65], 0.6, { emissive: lin(1.0, 0.75, 0.45), emissiveIntensity: 0 }),
    cal: mat([0.95, 0.95, 0.93], 0.8),
    calTop: mat([0.70, 0.10, 0.08], 0.6),
    books: [mat([0.45, 0.10, 0.08]), mat([0.10, 0.25, 0.40]), mat([0.70, 0.60, 0.20]), mat([0.15, 0.35, 0.15])],
    food: [mat([0.85, 0.55, 0.15], 0.5), mat([0.25, 0.55, 0.18], 0.5), mat([0.75, 0.25, 0.15], 0.5), mat([0.90, 0.85, 0.60], 0.5)],
    lid: mat([0.55, 0.75, 0.90], 0.3, { transparent: true, opacity: 0.85 }),
  };

  // ---- 形 --------------------------------------------------------------------
  const add = (o, parent = scene) => { o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  const box = (size, pos, m, parent = scene, bevel = 0.01) => {
    const g = bevel ? new RoundedBoxGeometry(...size, 3, Math.min(bevel, ...size.map((s) => s / 2))) : new THREE.BoxGeometry(...size);
    const o = add(new THREE.Mesh(g, m), parent);
    o.position.copy(pos);
    return o;
  };
  const rod = (r, h, pos, m, parent = scene, r2 = r) => {
    const o = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, 32), m), parent);
    o.position.copy(pos);
    return o;
  };
  const group = (pos = V(0, 0, 0), parent = scene) => { const g = new THREE.Group(); g.position.copy(pos); parent.add(g); return g; };

  // ---- 部屋（2つ）------------------------------------------------------------------
  const WH = 4.4, BACK = -1.6, PART = 0.3, LEFT = -2.45, RIGHT = 2.95;
  box([PART - LEFT, 0.1, 3.4], V((LEFT + PART) / 2, -0.05, 0.1), M.floor, scene, 0);
  box([RIGHT - PART, 0.1, 3.4], V((PART + RIGHT) / 2, -0.05, 0.1), M.floor2, scene, 0);
  box([RIGHT - LEFT + 0.1, 0.12, 3.42], V((LEFT + RIGHT) / 2, -0.16, 0.1), M.cut, scene, 0);
  box([RIGHT - LEFT + 0.3, 3.0, 3.5], V((LEFT + RIGHT) / 2, -1.72, 0.1), M.cut, scene, 0);   // 下の階（引きの画で下が抜けないように）
  box([RIGHT - LEFT + 0.3, 0.2, 3.5], V((LEFT + RIGHT) / 2, WH + 0.1, 0.1), M.cut, scene, 0);   // 天井の断面
  box([PART - LEFT, WH, 0.12], V((LEFT + PART) / 2, WH / 2, BACK - 0.06), M.wall, scene, 0);
  box([RIGHT - PART, WH, 0.12], V((PART + RIGHT) / 2, WH / 2, BACK - 0.06), M.wall2, scene, 0);
  box([0.14, WH, 3.4], V(PART, WH / 2, 0.1), M.cut, scene, 0);                 // 仕切りの壁（断面）
  box([0.12, WH, 3.4], V(RIGHT, WH / 2, 0.1), M.wall2, scene, 0);
  // 左の壁と玄関（z 0.25〜1.15 が開いている）
  box([0.12, WH, 1.85], V(LEFT, WH / 2, BACK + 0.92), M.wall, scene, 0);
  box([0.12, WH, 0.65], V(LEFT, WH / 2, 1.475), M.wall, scene, 0);
  box([0.12, WH - 2.05, 0.9], V(LEFT, 2.05 + (WH - 2.05) / 2, 0.7), M.wall, scene, 0);
  box([0.12, 2.3, 1.4], V(LEFT - 0.7, 1.15, 0.7), M.cut, scene, 0);           // 玄関の外（暗い廊下）
  const DOOR_HINGE = V(LEFT + 0.02, 0, 1.15);
  const door = group(DOOR_HINGE);
  box([0.05, 2.0, 0.9], V(0, 1.0, -0.45), M.door, door, 0.01);
  rod(0.02, 0.05, V(0.05, 1.0, -0.82), M.metal, door).rotation.z = PI / 2;
  anim.keys(1.2, (a) => { door.rotation.y = a; }).key(1.6, 1.2).key(S[0].start + 1.4, 0);   // 開いていた扉が閉まる

  // 私の部屋：机（奥の壁）・窓・冷蔵庫・カレンダー・本棚・ラグ・鉢
  const TOP = 0.72;
  const DESK = V(-0.75, 0, -1.25);
  scene.add(table(DESK, [1.0, 0.55], TOP, M.furn));
  scene.add(chair(V(-1.25, 0, -0.75), PI / 2 + 0.7, M.furn));
  const WIN = V(-0.75, 1.65, BACK + 0.01);
  box([1.0, 0.85, 0.05], WIN, M.frame, scene, 0.01);
  box([0.9, 0.75, 0.05], V(WIN.x, WIN.y, WIN.z + 0.01), M.window, scene, 0);
  box([0.03, 0.75, 0.06], V(WIN.x, WIN.y, WIN.z + 0.015), M.frame, scene, 0);
  // 机のスタンド
  const LAMP = V(-0.35, TOP, -1.38);
  rod(0.07, 0.02, V(LAMP.x, LAMP.y + 0.01, LAMP.z), M.metal);
  rod(0.008, 0.38, V(LAMP.x, LAMP.y + 0.2, LAMP.z), M.metal);
  const lampShade = rod(0.04, 0.12, V(LAMP.x, LAMP.y + 0.4, LAMP.z + 0.03), M.shade, scene, 0.10);
  lampShade.material.side = THREE.DoubleSide;
  // 冷蔵庫（中が見えるように、箱を板で作る）。扉は左の蝶番で手前に開く
  const FR = V(-1.95, 0, -1.25), FW = 0.56, FH = 1.3, FD = 0.56;
  box([FW, 0.04, FD], V(FR.x, 0.06, FR.z), M.white, scene, 0.005);
  box([FW, 0.04, FD], V(FR.x, FH - 0.02, FR.z), M.white, scene, 0.005);
  box([FW, FH, 0.03], V(FR.x, FH / 2, FR.z - FD / 2 + 0.015), M.white, scene, 0);
  for (const s of [-1, 1]) box([0.03, FH, FD], V(FR.x + s * (FW / 2 - 0.015), FH / 2, FR.z), M.white, scene, 0);
  box([FW - 0.06, FH - 0.1, 0.01], V(FR.x, FH / 2, FR.z - FD / 2 + 0.035), M.inside, scene, 0);
  for (const y of [0.45, 0.85]) box([FW - 0.06, 0.015, FD - 0.06], V(FR.x, y, FR.z), M.frame, scene, 0);
  // 作り置きのおかず（ふたつきの容器）
  const food = [];
  [[0.45, -0.14], [0.45, 0.0], [0.45, 0.14], [0.85, -0.12], [0.85, 0.08], [0.1, -0.1], [0.1, 0.1]].forEach(([y, dx], k) => {
    const g = group(V(FR.x + dx, y + 0.0075, FR.z + 0.05));
    box([0.12, 0.06, 0.12], V(0, 0.03, 0), M.food[k % 4], g, 0.01);
    box([0.125, 0.012, 0.125], V(0, 0.066, 0), M.lid, g, 0.004);
    food.push(g);
  });
  const fdoor = group(V(FR.x - FW / 2, 0, FR.z + FD / 2));
  box([FW, FH, 0.05], V(FW / 2, FH / 2, 0.025), M.white, fdoor, 0.02);
  box([0.025, 0.35, 0.03], V(FW - 0.06, 0.95, 0.065), M.metal, fdoor, 0.01);
  const T_FRIDGE = S[4].start + 1.9;
  anim.keys(0, (a) => { fdoor.rotation.y = a; }).key(T_FRIDGE, 0).key(T_FRIDGE + 0.7, -1.2).key(S[5].end, -1.2).key(S[5].end + 0.6, 0);
  // カレンダー（めくれて日付が進む）
  const CAL = V(-1.4, 1.85, BACK + 0.02);
  box([0.34, 0.44, 0.01], CAL, M.cal, scene, 0.003);
  box([0.34, 0.08, 0.012], V(CAL.x, CAL.y + 0.18, CAL.z + 0.001), M.calTop, scene, 0);
  const DAYS = ['1', '8', '15', '22', '29'];
  const T3 = S[3].start;
  const calNums = DAYS.map((d) => {
    const tx = textPlane(d, 0.22, { color: lin(0.05, 0.05, 0.05) });
    tx.position.set(CAL.x, CAL.y - 0.04, CAL.z + 0.012);
    scene.add(tx);
    return tx;
  });
  const calT = [0, T3 + 0.4, T3 + 1.1, T3 + 1.8, T3 + 2.5];
  calNums.forEach((tx, k) => { anim.show(tx, 0, k === 0); anim.show(tx, calT[k], true); if (k < 4) anim.show(tx, calT[k + 1], false); });
  // 本棚・鉢・ラグ
  box([0.5, 1.1, 0.3], V(-0.05, 0.55, BACK + 0.16), M.furn, scene, 0.01);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) {
    box([0.05, 0.22, 0.2], V(-0.05 - 0.17 + 0.065 * k, 0.24 + 0.34 * r, BACK + 0.2), M.books[(k + r) % 4], scene, 0.005);
  }
  rod(0.12, 0.25, V(-0.3, 0.125, -1.0), M.pot, scene, 0.09);
  const plant = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), M.leaf));
  plant.position.set(-0.3, 0.45, -1.0);
  box([1.4, 0.01, 1.0], V(-1.0, 0.005, -0.2), M.rug, scene, 0);

  // となりの部屋（右）：机・窓・本棚・鉢・ラグ
  const NB = 1.6;
  scene.add(table(V(NB - 0.3, 0, -1.25), [0.9, 0.55], TOP, M.furn));
  const WIN2 = V(NB - 0.3, 1.65, BACK + 0.01);
  box([1.0, 0.85, 0.05], WIN2, M.frame, scene, 0.01);
  box([0.9, 0.75, 0.05], V(WIN2.x, WIN2.y, WIN2.z + 0.01), M.window, scene, 0);
  box([0.6, 1.4, 0.3], V(2.5, 0.7, BACK + 0.16), M.furn, scene, 0.01);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) {
    box([0.05, 0.22, 0.2], V(2.5 - 0.2 + 0.065 * k, 0.24 + 0.34 * r, BACK + 0.2), M.books[(k + 2 * r) % 4], scene, 0.005);
  }
  rod(0.12, 0.25, V(0.65, 0.125, -1.2), M.pot, scene, 0.09);
  const plant2 = add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), M.leaf));
  plant2.position.set(0.65, 0.44, -1.2);
  box([1.3, 0.01, 1.0], V(1.6, 0.005, -0.1), M.rug2, scene, 0);

  // ---- メモと合鍵 ----------------------------------------------------------------
  /** 机に置いた紙のメモ。lines は上から。文字は手前（+Z）から読める */
  const memo = (pos, lines, size = 0.0115, rot = 0) => {
    const g = group(pos);
    g.rotation.y = rot;
    box([0.17, 0.002, 0.13], V(0, 0.001, 0), M.paper, g, 0);
    lines.forEach((ln, k) => {
      const tx = textPlane(ln, size, { color: lin(0.03, 0.03, 0.06), maxWidth: 0.15 });
      tx.rotation.x = -PI / 2;
      tx.position.set(0, 0.0025, -0.04 + (0.08 / Math.max(1, lines.length - 1)) * k);
      g.add(tx);
    });
    return g;
  };
  const MEMO_AT = V(-0.85, TOP + 0.001, -1.2);
  const memo1 = memo(MEMO_AT, ['盗む物がなかったので', '掃除をしておきました', '泥棒より'], 0.0125, 0.05);
  const memo2 = memo(MEMO_AT, ['いつもありがとう', '窓は危ないので', 'これを使ってください'], 0.0125, -0.04);
  const memo3 = memo(MEMO_AT, ['鍵をもらっては', 'もう泥棒ではありません', 'お世話になりました'], 0.012, 0.03);
  const KEY_AT = V(-0.69, TOP + 0.004, -1.2);
  const keyG = group(KEY_AT);
  {
    const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 12, 32), M.key), keyG);
    ring.rotation.x = PI / 2;
    box([0.05, 0.004, 0.008], V(0.04, 0, 0), M.key, keyG, 0.001);
    for (const dx of [0.05, 0.058]) box([0.004, 0.004, 0.008], V(dx, 0, 0.007), M.key, keyG, 0);
    keyG.rotation.y = 0.5;
  }
  const t6 = S[6].start;
  const T_WRITE0 = t6 + 0.6, T_WRITE1 = S[6].end + 0.3;
  const T_KEY = S[8].start + 0.9;
  const T_NEXT = S[9].start;
  anim.show(memo1, 0, true); anim.show(memo1, S[3].start, false);
  anim.show(memo2, 0, false); anim.show(memo2, T_WRITE0 + 0.4, true); anim.show(memo2, T_NEXT, false);
  anim.show(memo3, 0, false); anim.show(memo3, T_NEXT, true);
  anim.show(keyG, 0, false); anim.show(keyG, T_KEY, true);
  anim.show(fdoor, 0, true);
  food.forEach((f) => { anim.show(f, 0, false); anim.show(f, S[4].start, true); });

  // きらめき（片づいた部屋）
  const sparkleAt = (pos, t0, t1, seed, scale = 0.35) => {
    const g = sparkles(10, seed);
    g.position.copy(pos);
    g.scale.setScalar(scale);
    scene.add(g);
    anim.add((t) => g.update(seg(t, t0, t1)));
    return g;
  };
  const t0 = S[0].start;
  sparkleAt(V(-1.0, 0.15, -0.3), t0 + 1.2, t0 + 3.0, 3);
  sparkleAt(V(-0.75, TOP + 0.1, -1.2), t0 + 1.6, t0 + 3.4, 5, 0.25);
  sparkleAt(V(-1.9, 0.6, -0.6), t0 + 2.0, t0 + 3.6, 7, 0.3);
  sparkleAt(V(-0.8, 0.12, 0.2), S[4].start, S[4].start + 1.6, 9);
  sparkleAt(V(-1.6, 0.12, -0.3), S[4].start + 0.3, S[4].start + 1.9, 11);
  sparkleAt(V(FR.x, 0.7, FR.z + 0.4), T_FRIDGE + 0.6, T_FRIDGE + 2.2, 13, 0.25);
  const t11 = S[11].start;
  sparkleAt(V(1.2, 0.15, -0.2), t11 + 0.6, t11 + 2.4, 15);
  sparkleAt(V(NB - 0.3, TOP + 0.1, -1.2), t11 + 1.0, t11 + 2.8, 17, 0.25);
  sparkleAt(V(2.3, 0.15, 0.3), S[12].start + 0.4, S[12].start + 2.2, 19);

  // ---- 人形 --------------------------------------------------------------------
  const TOPS = { day1: lin(0.35, 0.10, 0.10), w2: lin(0.12, 0.25, 0.45), w3: lin(0.55, 0.45, 0.15), w4: lin(0.20, 0.40, 0.25), night: lin(0.45, 0.42, 0.55) };
  const me = await person('young_woman', 'me', { colors: { top: TOPS.day1 } });
  const nb = await person('young_man', 'neighbor', { colors: { top: lin(0.12, 0.12, 0.14) } });
  scene.add(me.place, nb.place);
  const FACE_BACK = PI / 2, FACE_FRONT = -PI / 2;
  stand(me, V(-2.2, 0, 0.7), 0);
  const NB_AT = V(1.35, 0, -0.35);
  stand(nb, NB_AT, FACE_FRONT);
  nb.show(0, false);
  nb.show(t11 - 0.6, true);
  for (const c of [me, nb]) { c.turn('spine', 0); c.turn('neck', 0); c.blinks(0, DURATION); }
  const head = (c, t) => c.local([0.04, 0, c.eyeZ() - 0.04], t);
  const hangBoth = (c, t) => { c.hang('L', t); c.hang('R', t); };

  // 1段落：入ってくる → 驚く → 机へ → メモを読む → 首をかしげる
  me.expr(0, { smile: 0 });
  walk(me, t0 + 0.2, t0 + 1.4, V(-1.55, 0, 0.45));
  me.expr(t0 + 1.6, { surprise: 1.0, open: 0.5 });
  me.turn('neck', t0 + 1.8, { yaw: 0.35, pitch: -0.05 });
  me.turn('neck', t0 + 2.6, { yaw: -0.25, pitch: 0.05 });
  const DESK_AT = V(-0.8, 0, -0.68);
  const t1 = S[1].start;
  me.turn('neck', t1);
  me.expr(t1, { surprise: 0.3, open: 0 });
  walk(me, t1 - 0.1, t1 + 1.4, DESK_AT);
  me.face(t1 + 1.9, FACE_BACK);
  me.turn('neck', t1 + 2.2, { pitch: 0.45 });
  me.turn('spine', t1 + 2.2, { pitch: 0.2 });
  const t2 = S[2].start;
  const T_PUZZLE = S[2].end - 1.6;
  me.turn('spine', T_PUZZLE - 0.4);
  me.turn('neck', T_PUZZLE - 0.4);
  me.face(T_PUZZLE, FACE_FRONT);
  me.turn('neck', T_PUZZLE + 0.3, { roll: 0.25 });
  me.expr(T_PUZZLE + 0.3, { surprise: 0, sad: 0.2 });

  // 2段落：週に一度（服が変わる）→ 冷蔵庫 → 笑顔
  const t3 = S[3].start;
  me.turn('neck', t3 + 0.3);
  [[T3 + 0.4, TOPS.w2], [T3 + 1.1, TOPS.w3], [T3 + 1.8, TOPS.w4], [T3 + 2.5, TOPS.day1]].forEach(([t, c]) => me.dress(t, 'top', c));
  me.expr(t3 + 0.5, { sad: 0, smile: 0.3 });
  const FR_AT = V(FR.x + 0.7, 0, -0.6);   // 冷蔵庫の右前に立つ（カメラから中が見えるように）
  const t4 = S[4].start;
  walk(me, t4 + 0.1, t4 + 1.2, FR_AT);
  me.face(t4 + 1.5, 2.57);   // 冷蔵庫の取っ手のほう
  const HANDLE = V(FR.x + FW / 2 - 0.06, 0.95, FR.z + FD / 2 + 0.07);
  me.reach('R', T_FRIDGE, { world: HANDLE, fingers: [1, 0, 0], thumb: [0, 0, 1] });
  me.hang('R', T_FRIDGE + 0.9);
  me.expr(T_FRIDGE + 0.6, { smile: 0.6, surprise: 0.4, open: 0.3 });
  me.turn('spine', T_FRIDGE + 0.8, { pitch: 0.15 });
  const t5 = S[5].start;
  me.turn('spine', t5);
  me.face(t5 + 0.4, FACE_FRONT);
  me.expr(t5 + 0.4, { smile: 1.0, surprise: 0, open: 0.2, blink: 0.5 });
  for (let k = 0; k < 2; k++) {   // うれしくて、はずむ
    me.turn('spine', t5 + 0.7 + 0.4 * k, { pitch: -0.08 });
    me.turn('spine', t5 + 0.9 + 0.4 * k, { pitch: 0.04 });
  }
  me.turn('neck', t5 + 0.7, { roll: 0.15 });

  // 夜：机でメモを書く → 合鍵を置く
  me.jump(t6, DESK_AT, FACE_BACK);
  me.dress(t6, 'top', TOPS.night);
  me.expr(t6, { smile: 0.4, blink: 0, open: 0 });
  me.turn('spine', t6, { pitch: 0.3 });
  me.turn('neck', t6, { pitch: 0.4 });
  const PEN = (k) => MEMO_AT.clone().add(V(-0.03 + 0.03 * (k % 3), 0.03, -0.02 + 0.015 * Math.floor(k / 3)));
  me.reach('R', T_WRITE0, { world: PEN(0), fingers: [0.3, 0, -1], thumb: [-1, 0, 0] });
  for (let k = 1; k < 7; k++) {
    const t = T_WRITE0 + ((T_WRITE1 - T_WRITE0) * k) / 7;
    me.reach('R', t, { world: PEN(k), fingers: [0.3, 0, -1], thumb: [-1, 0, 0], kind: 'LINEAR' });
  }
  me.hang('R', S[7].start + 0.8);
  me.reach('R', T_KEY - 0.4, { world: KEY_AT.clone().add(V(0, 0.06, 0.03)), fingers: [0.3, 0, -1], thumb: [-1, 0, 0] });
  me.reach('R', T_KEY, { world: KEY_AT.clone().add(V(0, 0.035, 0.02)), fingers: [0.3, 0, -1], thumb: [-1, 0, 0] });
  me.hang('R', T_KEY + 0.6);
  me.expr(T_KEY + 0.3, { smile: 0.8 });
  me.turn('neck', T_KEY + 0.6, { pitch: 0.2 });
  me.turn('spine', T_KEY + 0.6, { pitch: 0.05 });

  // 3段落：次の週。合鍵は机のまま、メモが替わっている → しょんぼり
  me.dress(T_NEXT, 'top', TOPS.w2);
  me.jump(T_NEXT, DESK_AT.clone().add(V(0.05, 0, 0.12)), FACE_BACK);
  me.expr(T_NEXT, { smile: 0.2 });
  me.turn('spine', T_NEXT + 0.6, { pitch: 0.25 });
  me.turn('neck', T_NEXT + 0.6, { pitch: 0.45 });
  const t10 = S[10].start;
  const T_SAD = S[10].end - 1.6;
  me.turn('spine', T_SAD - 0.3);
  me.turn('neck', T_SAD - 0.3);
  me.face(T_SAD, FACE_FRONT);
  me.expr(T_SAD + 0.2, { smile: 0, sad: 1.0 });
  me.turn('neck', T_SAD + 0.4, { pitch: 0.3 });
  // 翌月：私は机のそばで仕切りの壁のほうを見る（となりの声に気づく）
  me.dress(t11, 'top', TOPS.w3);
  me.turn('neck', S[12].start + 1.5, { yaw: 0.8, pitch: 0 });   // 手前向きなので、左（+X）が仕切りの壁
  me.expr(S[12].start + 1.5, { sad: 0, surprise: 0.8, open: 0.4 });

  // となりの人：首をかしげる → 部屋を見回して話す
  nb.expr(t11, { surprise: 0.3 });
  nb.turn('neck', t11 + 1.2, { roll: -0.3 });
  nb.turn('neck', t11 + 2.4, { roll: -0.3, yaw: 0.3 });
  const t12 = S[12].start;
  nb.turn('neck', t12 + 0.2, { roll: -0.15 });
  nb.talk(t12 + 0.1, S[12].end - 0.1);
  nb.expr(t12 + 0.2, { surprise: 0.5, smile: 0.2 });
  nb.reach('R', t12 + 0.8, { local: [0.3, -0.35, 1.0], fingers: [0.5, -0.5, 0.3], thumb: [0, 0, 1] });   // 手を広げて部屋を示す
  nb.hang('R', S[12].end + 0.3);

  // ---- 光 ----------------------------------------------------------------------
  const LW = 1 / PI;
  const area = (pos, w, color, size, target) => {
    const l = new THREE.RectAreaLight(lin(...color), LW * w / (PI * size * size), size, size);
    l.position.copy(pos);
    l.lookAt(target);
    scene.add(l);
    return l;
  };
  const key = new THREE.SpotLight(lin(1.0, 0.94, 0.86), LW * 520 / PI, 0, 0.95, 1, 2);
  key.position.set(1.2, 3.8, 3.4);
  key.target.position.set(0, 0.6, -0.8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 8;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.01;
  key.shadow.camera.near = 1; key.shadow.camera.far = 14;
  scene.add(key, key.target);
  const fill = area(V(-1.5, 2.2, 3.0), 200, [0.85, 0.9, 1.0], 3.0, V(-0.5, 0.9, -0.5));
  const win = area(V(WIN.x, WIN.y, WIN.z + 0.1), 120, [0.85, 0.92, 1.0], 1.0, V(-0.75, 0.8, 0.2));
  area(V(WIN2.x, WIN2.y, WIN2.z + 0.1), 120, [0.85, 0.92, 1.0], 1.0, V(1.3, 0.8, 0.2));
  const lamp = new THREE.PointLight(lin(1.0, 0.75, 0.45), 0, 0, 2);
  lamp.position.set(LAMP.x, LAMP.y + 0.33, LAMP.z + 0.05);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.camera.near = 0.02;
  lamp.shadow.bias = -0.002;
  scene.add(lamp);
  const ambient = new THREE.AmbientLight(0xffffff, PI);
  ambient.color.copy(lin(0.03, 0.03, 0.03));
  scene.add(ambient);
  // 夜（6〜8文目）。私の部屋だけ暗くし、スタンドをつける
  const N0 = t6 - 0.05, N1 = t6, D0 = T_NEXT - 0.05, D1 = T_NEXT;
  const night = (day, nightV, apply) => anim.keys(day, apply).key(N0, day, 'CONSTANT').key(N1, nightV, 'CONSTANT').key(D0, nightV, 'CONSTANT').key(D1, day);
  night(key.intensity, LW * 60 / PI, (v) => { key.intensity = v; });
  night(fill.intensity, fill.intensity * 0.12, (v) => { fill.intensity = v; });
  night(win.intensity, 0, (v) => { win.intensity = v; });
  night(0, LW * 90 / (4 * PI), (v) => { lamp.intensity = v; });
  night(0, 2.5, (v) => { M.shade.emissiveIntensity = v; });
  night(lin(0.75, 0.88, 1.0), lin(0.06, 0.08, 0.22), (c) => { M.window.emissive.copy(c); });

  // ---- カメラ ------------------------------------------------------------------
  // 字幕は画面の高さ 45% に出るので、メモ・カレンダーは画面の下のほうに映す（注視点を奥・上へずらす）
  const memoCam = (g) => [g.position.clone().add(V(0.0, 0.36, 0.13)), g.position.clone().add(V(0, 0, -0.1))];
  const meFace = (t, side = 0.25) => { const h = head(me, t); return [h.clone().add(V(side, -0.05, 1.05)), h.clone().add(V(0, -0.1, 0))]; };
  const nbHead = head(nb, t11 + 1);
  const SHOTS = {
    wide: [V(-1.0, 1.75, 3.3), V(-1.05, 0.95, -0.6)],
    door: [V(-0.6, 1.45, 2.0), V(-1.85, 1.05, 0.5)],
    desk: [V(0.15, 1.75, 0.55), V(-0.85, 0.85, -1.0)],   // 横から（背中で机を隠さない）
    memo1: memoCam(memo1),
    memo2: memoCam(memo2),
    memo3: memoCam(memo3),
    keyTop: [MEMO_AT.clone().lerp(KEY_AT, 0.5).add(V(0, 0.58, 0.06)), MEMO_AT.clone().lerp(KEY_AT, 0.45).add(V(0, 0, -0.13))],
    puzzle: meFace(T_PUZZLE + 0.5),
    cal: [V(-1.3, 1.75, -0.6), CAL.clone().add(V(0, 0.2, 0))],
    fridge: [V(-1.55, 1.35, 0.85), V(-1.98, 0.72, -1.05)],
    happy: meFace(t5 + 0.8, -0.2),
    night: [V(0.25, 1.7, 0.35), V(-0.8, 0.85, -1.1)],
    sad: meFace(T_SAD + 0.5),
    pan0: [V(-0.6, 1.6, 2.6), V(-0.6, 1.0, -0.7)],
    nb: [nbHead.clone().add(V(-0.2, -0.05, 1.3)), nbHead.clone().add(V(0, -0.15, 0))],
    both: [V(0.25, 1.7, 5.0), V(0.25, 1.1, -0.5)],
  };
  const CUT = 'cut';
  const CUTS = [
    [0.0, 'door'], [S[0].start + 1.5, 'door'], [S[0].end, 'wide'],
    [S[1].start + 0.9, 'desk'],
    [S[2].start - 0.1, 'memo1', CUT], [T_PUZZLE - 0.1, 'memo1'],
    [T_PUZZLE, 'puzzle', CUT], [S[2].end + 0.3, 'puzzle'],
    [S[3].start, 'cal', CUT], [S[3].end, 'cal'],
    [S[4].start, 'wide', CUT], [T_FRIDGE - 0.4, 'fridge'], [S[4].end, 'fridge'],
    [S[5].start + 0.3, 'happy', CUT], [S[5].end, 'happy'],
    [S[6].start, 'night', CUT], [S[6].end, 'night'],
    [S[7].start, 'memo2', CUT], [S[7].end, 'memo2'],
    [S[8].start, 'keyTop', CUT], [S[8].end + 0.3, 'keyTop'],
    [S[9].start, 'desk', CUT], [S[9].start + 1.4, 'desk'],
    [S[9].start + 1.5, 'keyTop', CUT], [S[9].end, 'keyTop'],
    [S[10].start, 'memo3', CUT], [T_SAD - 0.1, 'memo3'],
    [T_SAD, 'sad', CUT], [S[10].end + 0.2, 'sad'],
    [S[11].start, 'pan0', CUT], [S[11].start + 1.6, 'nb'], [S[12].start + 1.0, 'nb'],
    [S[12].start + 1.2, 'both', CUT], [DURATION, 'both'],
  ];
  const camPos = new Keys(new THREE.Vector3()), camTgt = new Keys(new THREE.Vector3());
  const camKey = (t, [p, q]) => { camPos.key(t, p); camTgt.key(t, q); };
  let prev = null;
  for (const [t, name, cut] of CUTS) {
    if (cut && prev) camKey(t - 1 / fps, SHOTS[prev]);
    camKey(t, SHOTS[name]);
    prev = name;
  }

  return {
    scene, camera,
    update(t) {
      anim.update(t);
      me.update(t);
      nb.update(t);
      camera.position.copy(camPos.at(t));
      const tg = camTgt.at(t);
      camera.lookAt(tg);
      st.focusOn(tg);
    },
    render: st.render,
  };
}
