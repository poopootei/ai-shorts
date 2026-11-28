// 「負けたい二人」（shortshort 20261128-001）の舞台。three.js（D-037）。
//
// 茶の間。机に将棋盤、手前から見て左に僕（young_man）、右に祖父（old_man）。どちらも椅子に座り、向かい合う。
// 1段落：将棋をしている。僕はわざと負けている（にやり）→ 祖父の笑顔。
// 2段落：僕が王様を前に出す → 祖父は取らずに自分の王様を逃がす。駒を差し出す → 祖父は目をつぶってそっぽを向く。
//        二人の王様が盤の上を逃げ回る（真上から）→ 時計が早回りし、窓が夕方になる。二人ともぐったり。
// 3段落：祖母（old_woman）がお盆にお茶を持って来て、盤をのぞいて笑う。「おじいさんもね…」で僕が照れる。
//        「でも二人とも…弱いだけ」で二人が驚き、しょんぼり。祖母は大笑い。最後の「チャンネル登録」で引きの画。
//
// 座標は three.js のまま（Y が上）。机の真ん中が原点、僕は -X、祖父は +X、カメラは +Z の側（手前）。
import { THREE, RoundedBoxGeometry, Keys, Animator, setFps, setupStage, lin, woodTexture, loadFont, textPlane } from './kit/core.js';
import { person, seat, stand, walk } from './kit/people.js';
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
    new THREE.MeshStandardMaterial({ map: woodTexture({ base: hex(light), grain: hex(dark), lines, seed }), roughness: 0.5 });
  const M = {
    tatami: wood([0.30, 0.30, 0.12], [0.46, 0.44, 0.20], 260, 3),
    edge: mat([0.05, 0.08, 0.05], 0.8),
    wall: mat([0.62, 0.52, 0.36], 0.95),
    wall_cut: mat([0.20, 0.16, 0.12], 0.9),
    pillar: wood([0.16, 0.08, 0.03], [0.30, 0.17, 0.07], 50, 5),
    furn: wood([0.12, 0.06, 0.02], [0.28, 0.15, 0.06], 70, 7),
    board: wood([0.48, 0.30, 0.08], [0.72, 0.50, 0.18], 40, 9),
    piece: wood([0.55, 0.36, 0.12], [0.80, 0.60, 0.28], 20, 11),
    shoji: mat([0.05, 0.05, 0.05], 0.8, { emissive: lin(1.0, 0.92, 0.75), emissiveIntensity: 1.1 }),
    lattice: mat([0.30, 0.18, 0.08], 0.6),
    clock: mat([0.92, 0.90, 0.85], 0.5),
    metal: mat([0.05, 0.05, 0.05], 0.35),
    tray: mat([0.25, 0.05, 0.04], 0.35),
    cup: mat([0.80, 0.78, 0.70], 0.3),
    tea: mat([0.25, 0.32, 0.08], 0.2),
    vase: mat([0.10, 0.18, 0.30], 0.3),
    leaf: mat([0.06, 0.20, 0.05], 0.7),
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

  // ---- 部屋 ------------------------------------------------------------------
  box([4.6, 0.1, 4.0], V(0, -0.05, 0.2), M.tatami, scene, 0);
  for (const z of [-0.6, 0.6]) box([4.6, 0.004, 0.03], V(0, 0.002, z), M.edge, scene, 0);   // 畳のへり
  box([4.62, 0.12, 4.02], V(0, -0.16, 0.2), M.wall_cut, scene, 0);
  // 壁は高めにして、見上げる画でも外が見えないようにする。右の壁は奥に出入り口（祖母が入ってくる）
  const WH = 3.6;
  box([4.75, WH, 0.15], V(0, WH / 2, -1.85), M.wall, scene, 0);        // 奥の壁
  box([0.15, WH, 4.0], V(-2.3, WH / 2, 0.2), M.wall, scene, 0);       // 左の壁
  box([0.15, WH, 3.0], V(2.3, WH / 2, 0.7), M.wall, scene, 0);        // 右の壁（手前側）
  box([0.15, WH - 2.0, 0.9], V(2.3, 2.0 + (WH - 2.0) / 2, -1.35), M.wall, scene, 0);   // 出入り口の上
  box([0.16, 2.0, 0.06], V(2.3, 1.0, -0.88), M.pillar, scene, 0);
  box([0.16, 2.0, 0.06], V(2.3, 1.0, -1.78), M.pillar, scene, 0);
  box([0.15, 2.4, 1.6], V(3.1, 1.2, -1.3), M.wall, scene, 0);   // 出入り口の向こう（廊下の壁）
  for (const x of [-2.2, 1.6]) box([0.12, 2.7, 0.12], V(x, 1.35, -1.75), M.pillar, scene, 0.005);   // 柱
  box([4.6, 0.08, 0.04], V(0, 0.04, -1.76), M.pillar, scene, 0);   // 畳寄せ
  box([4.6, 0.06, 0.06], V(0, 2.05, -1.76), M.pillar, scene, 0);   // 長押

  // 障子（奥の壁、左寄り）。外の光で明るい。夕方には色が変わる
  const SHOJI = V(-0.95, 1.2, -1.76);
  box([1.3, 1.6, 0.03], SHOJI, M.shoji, scene, 0);
  for (let k = 0; k <= 4; k++) box([0.02, 1.6, 0.04], V(SHOJI.x - 0.65 + 0.325 * k, SHOJI.y, SHOJI.z + 0.02), M.lattice, scene, 0);
  for (let k = 0; k <= 6; k++) box([1.3, 0.02, 0.04], V(SHOJI.x, SHOJI.y - 0.8 + 0.267 * k, SHOJI.z + 0.02), M.lattice, scene, 0);

  // 柱時計（奥の壁、右寄り）
  const CLOCK = V(0.95, 1.72, -1.74);
  const rim = rod(0.17, 0.05, CLOCK, M.furn); rim.rotation.x = PI / 2;
  const dial = rod(0.15, 0.052, V(CLOCK.x, CLOCK.y, CLOCK.z + 0.002), M.clock); dial.rotation.x = PI / 2;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * 2 * PI;
    box([0.008, 0.022, 0.004], V(CLOCK.x + Math.sin(a) * 0.125, CLOCK.y + Math.cos(a) * 0.125, CLOCK.z + 0.03), M.metal, scene, 0)
      .rotation.z = -a;
  }
  const handH = group(V(CLOCK.x, CLOCK.y, CLOCK.z + 0.034));
  const handM = group(V(CLOCK.x, CLOCK.y, CLOCK.z + 0.038));
  box([0.012, 0.075, 0.004], V(0, 0.032, 0), M.metal, handH, 0);
  box([0.008, 0.11, 0.004], V(0, 0.05, 0), M.metal, handM, 0);
  box([0.10, 0.30, 0.04], V(CLOCK.x, CLOCK.y - 0.33, CLOCK.z), M.furn, scene, 0.01);   // 振り子の箱

  // 棚と花びん（右奥）
  box([0.9, 0.6, 0.4], V(1.75, 0.3, -1.5), M.furn, scene, 0.015);
  rod(0.06, 0.24, V(1.6, 0.72, -1.5), M.vase, scene, 0.08);
  for (let k = 0; k < 3; k++) {
    const l = rod(0.008, 0.35, V(1.6 + 0.04 * (k - 1), 0.98, -1.5), M.leaf);
    l.rotation.z = 0.25 * (k - 1);
  }

  // 机と椅子
  const TOP = 0.72;
  scene.add(table(V(0, 0, 0), [0.8, 0.7], TOP, M.furn));
  const SEAT_X = 0.62;
  scene.add(chair(V(-SEAT_X, 0, 0), 0, M.furn), chair(V(SEAT_X, 0, 0), PI, M.furn));

  // 将棋盤（9×9 の線は板に描く）
  const BOARD_H = 0.06, BOARD_TOP = TOP + BOARD_H;
  box([0.42, BOARD_H, 0.42], V(0, TOP + BOARD_H / 2, 0), M.board, scene, 0.004);
  const CELL = 0.042, GRID = CELL * 9;
  {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.strokeStyle = 'rgba(20,10,5,0.95)';
    g.lineWidth = 4;
    for (let k = 0; k <= 9; k++) {
      const p = 4 + (504 / 9) * k;
      g.beginPath(); g.moveTo(p, 4); g.lineTo(p, 508); g.stroke();
      g.beginPath(); g.moveTo(4, p); g.lineTo(508, p); g.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(GRID, GRID),
      new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, roughness: 0.6 }));
    grid.rotation.x = -PI / 2;
    grid.position.set(0, BOARD_TOP + 0.0006, 0);
    grid.receiveShadow = true;
    scene.add(grid);
  }
  /** マス (i, j) の真ん中。i は僕の側（-X）から 0〜8、j は奥（-Z）から 0〜8 */
  const cell = (i, j, up = 0) => V(-GRID / 2 + CELL * (i + 0.5), BOARD_TOP + up, -GRID / 2 + CELL * (j + 0.5));

  // 駒（五角形。先が相手に向く）。mine は僕の駒
  const pieceShape = new THREE.Shape();
  [[-0.016, -0.018], [0.016, -0.018], [0.013, 0.010], [0, 0.018], [-0.013, 0.010]].forEach(([x, y], k) =>
    k ? pieceShape.lineTo(x, y) : pieceShape.moveTo(x, y));
  const pieceGeo = new THREE.ExtrudeGeometry(pieceShape, { depth: 0.007, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 1 });
  pieceGeo.rotateX(-PI / 2);   // 板の上に寝かせる。先は -Z
  const piece = (i, j, mine, label = null, big = 1) => {
    const g = group(cell(i, j));
    g.rotation.y = mine ? -PI / 2 : PI / 2;
    const m = add(new THREE.Mesh(pieceGeo, M.piece), g);
    m.position.y = 0.0012;
    g.scale.setScalar(big);
    if (label) {
      const tx = textPlane(label, 0.019, { color: lin(0.03, 0.02, 0.02) });
      tx.rotation.x = -PI / 2;
      tx.position.set(0, 0.0095, 0.002);
      g.add(tx);
    }
    return g;
  };
  const MINE = [[0, 0], [0, 1], [0, 3], [1, 5], [1, 3], [1, 7], [0, 8], [2, 0], [2, 1], [2, 2], [2, 6], [2, 7], [2, 8]];
  MINE.forEach(([i, j]) => piece(i, j, true));
  MINE.forEach(([i, j]) => piece(8 - i, 8 - j, false));
  const myKing = piece(0, 4, true, '玉', 1.15);
  const gpKing = piece(8, 4, false, '王', 1.15);
  const myRook = piece(1, 1, true, '飛', 1.05);

  // ---- 人形 --------------------------------------------------------------------
  const me = await person('young_man', 'me', { colors: { top: lin(0.10, 0.22, 0.12) } });
  const gp = await person('old_man', 'grandpa', { colors: { top: lin(0.30, 0.24, 0.16) } });
  const gm = await person('old_woman', 'grandma', { colors: { top: lin(0.35, 0.12, 0.18) } });
  scene.add(me.place, gp.place, gm.place);
  seat(me, V(-SEAT_X, 0, 0), 0);
  seat(gp, V(SEAT_X, 0, 0), PI);
  // 僕は +X を向く：右手が手前（+Z）。祖父は -X を向く：左手が手前
  const ME_HAND = 'R', GP_HAND = 'L';
  const head = (c, t = 0) => c.local([0.04, 0, c.eyeZ() - 0.04], t);
  const ME_HEAD = head(me), GP_HEAD = head(gp);

  // 祖母：右の外から、お盆を持って歩いてくる。止まるのは机の奥（手前を向く）
  const GM_FROM = V(2.9, 0, -1.33), GM_AT = V(0.12, 0, -0.78);
  stand(gm, GM_FROM, PI);
  gm.show(0, false);
  const carry = group(V(0.30, 0.93, 0), gm.place);   // お盆（手に持っているもの。祖母の向き基準で前）
  const trayParts = (parent) => {
    box([0.34, 0.018, 0.24], V(0, 0, 0), M.tray, parent, 0.006);
    for (const dz of [-0.06, 0.06]) {
      rod(0.028, 0.055, V(0, 0.037, dz), M.cup, parent, 0.022);
      rod(0.025, 0.002, V(0, 0.058, dz), M.tea, parent);
    }
  };
  trayParts(carry);
  carry.rotation.y = 0;
  const TRAY_AT = V(0.16, TOP + 0.009, -0.24);
  const placed = group(TRAY_AT);
  placed.rotation.y = PI / 2;
  trayParts(placed);
  anim.show(placed, 0, false);

  // ---- 光 ----------------------------------------------------------------------
  // Blender の W から：スポットは W/π、面光源は W/(π×面積)、点光源は W/(4π)。どれも 1/π をかける（runbook 3-3b）
  const LW = 1 / PI;
  const area = (pos, w, color, size, target) => {
    const l = new THREE.RectAreaLight(lin(...color), LW * w / (PI * size * size), size, size);
    l.position.copy(pos);
    l.lookAt(target);
    scene.add(l);
    return l;
  };
  const key = new THREE.SpotLight(lin(1.0, 0.93, 0.85), LW * 380 / PI, 0, 0.9, 1, 2);
  key.position.set(2.4, 3.6, 2.8);
  key.target.position.set(0, 0.8, -0.3);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 8;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.01;
  key.shadow.camera.near = 1; key.shadow.camera.far = 12;
  scene.add(key, key.target);
  const fill = area(V(-1.6, 2.0, 2.6), 160, [0.85, 0.9, 1.0], 2.5, V(0, 0.9, 0));
  const win = area(V(SHOJI.x, SHOJI.y, SHOJI.z + 0.1), 160, [1.0, 0.92, 0.75], 1.3, V(0, 0.8, 0.2));
  const ambient = new THREE.AmbientLight(0xffffff, PI);
  scene.add(ambient);
  ambient.color.copy(lin(0.03, 0.028, 0.025));

  // 一局に三時間：時計が早回りし、障子が夕方の色に
  const T7 = S[7].start;
  const EVE0 = T7 + 0.2, EVE1 = S[7].end;
  const fade = (a, b, apply) => anim.keys(a, apply).key(EVE0, a).key(EVE1, b);
  fade(1.1, 1.4, (v) => { M.shoji.emissiveIntensity = v; });
  fade(lin(1.0, 0.92, 0.75), lin(1.0, 0.45, 0.15), (c) => { M.shoji.emissive.copy(c); });
  fade(lin(1.0, 0.92, 0.75), lin(1.0, 0.5, 0.2), (c) => { win.color.copy(c); });
  fade(lin(1.0, 0.93, 0.85), lin(1.0, 0.72, 0.5), (c) => { key.color.copy(c); });
  const clockK = (turns, g, base) => anim.keys(base, (a) => { g.rotation.z = -a; }).key(0, base).key(EVE0, base).key(EVE1, base + 2 * PI * turns);
  clockK(0.25, handH, 2 * PI * (1 / 12));     // 1時 → 4時
  clockK(3, handM, 0);

  // ---- 動き：1段落 --------------------------------------------------------------
  for (const c of [me, gp, gm]) { c.turn('spine', 0); c.turn('neck', 0); c.blinks(0, DURATION); }
  me.turn('neck', 0, { pitch: 0.25 });
  gp.turn('neck', 0, { pitch: 0.25 });
  gp.expr(0.5, { smile: 0.3 });
  // 1文目：僕が駒をひとつ指す（右手）
  const pinch = { fingers: [0.5, 0, -1], thumb: [0, 1, 0] };
  const reachTo = (c, side, t, p, o = pinch) => c.reach(side, t, { world: p.clone().add(V(0, 0.035, 0)), ...o });
  reachTo(me, ME_HAND, S[0].start + 0.9, cell(2, 6));
  me.touch(ME_HAND, S[0].start + 1.9, { on: false });
  // 2文目：わざと負けている → にやり
  me.expr(S[1].start + 0.3, { smile: 0.8 });
  me.turn('neck', S[1].start + 0.3, { pitch: 0.05, yaw: 0.15 });
  // 3文目：祖父が喜ぶ（笑ってうなずく）
  gp.expr(S[2].start + 0.1, { smile: 1.0, blink: 0.5 });
  for (let k = 0; k < 2; k++) {
    gp.turn('neck', S[2].start + 0.4 + 0.5 * k, { pitch: 0.3 });
    gp.turn('neck', S[2].start + 0.65 + 0.5 * k, { pitch: 0.05 });
  }
  me.turn('neck', S[2].start + 0.2, { pitch: 0.15 });
  me.expr(S[2].start + 0.2, { smile: 0.5 });

  // ---- 動き：2段落 --------------------------------------------------------------
  // 様子がおかしい：首をかしげる
  const t3 = S[3].start;
  gp.expr(t3, { smile: 0.2, blink: 0 });
  me.expr(t3 + 0.3, { smile: 0.0 });
  me.turn('neck', t3 + 0.8, { pitch: 0.15, roll: -0.2 });
  me.turn('neck', S[3].end, { pitch: 0.15, roll: -0.2 });

  /** 駒を手で動かす（t0 につまみ、t1 に置く） */
  const hop = (k, t0, t1, from, to) => {
    k.hold(t0, 0.05);
    k.key(t0, from);
    k.key((t0 + t1) / 2, from.clone().lerp(to, 0.5).add(V(0, 0.03, 0)));
    k.key(t1, to);
  };
  const kMy = anim.keys(cell(0, 4), (p) => myKing.position.copy(p));
  const kGp = anim.keys(cell(8, 4), (p) => gpKing.position.copy(p));
  const kRook = anim.keys(cell(1, 1), (p) => myRook.position.copy(p));
  const handMove = (c, side, k, t, from, to, dur = 0.7) => {
    reachTo(c, side, t, from);
    reachTo(c, side, t + dur, to);
    hop(k, t, t + dur, from, to);
    c.touch(side, t + dur + 0.6, { on: false });
  };
  // 4文目：僕が王様を前に出す → 祖父は取らずに、自分の王様を逃がす
  const t4 = S[4].start;
  me.turn('neck', t4, { pitch: 0.3 });
  me.expr(t4, { smile: 0.3 });
  handMove(me, ME_HAND, kMy, t4 + 0.4, cell(0, 4), cell(3, 4), 0.9);
  gp.expr(t4 + 2.0, { surprise: 0.5, smile: 0 });
  gp.turn('neck', t4 + 2.0, { pitch: 0.35 });
  handMove(gp, GP_HAND, kGp, t4 + 3.4, cell(8, 4), cell(8, 2), 0.8);
  gp.expr(t4 + 4.4, { surprise: 0, smile: 0.2 });
  // 5文目：駒を差し出す → 祖父は目をつぶって、そっぽを向く
  const t5 = S[5].start;
  handMove(me, ME_HAND, kRook, t5 + 0.2, cell(1, 1), cell(5, 1), 0.8);
  gp.turn('neck', t5 + 1.8, { pitch: 0.05, yaw: 0.7 });   // 手前（カメラの側）へそっぽを向く
  gp.expr(t5 + 1.8, { blink: 1.0, smile: 0.3 });
  gp.turn('spine', t5 + 1.8, { yaw: 0.15 });
  // 6文目：王様が逃げ回る（真上から。手は使わず、交互にぴょんぴょん動く）
  const t6 = S[6].start;
  gp.turn('neck', t6 + 0.2, { pitch: 0.3 });
  gp.turn('spine', t6 + 0.2);
  gp.expr(t6 + 0.2, { blink: 0, smile: 0 });
  const MY_RUN = [[3, 4], [4, 3], [3, 2], [4, 5], [3, 6], [4, 4]];
  const GP_RUN = [[8, 2], [7, 2], [6, 4], [5, 5], [6, 3], [5, 3]];
  const STEP = (S[7].start + 0.8 - (t6 + 0.2)) / (MY_RUN.length * 2 - 1);
  for (let k = 1; k < MY_RUN.length; k++) {
    const a = t6 + 0.2 + STEP * (2 * k - 2), b = a + STEP;
    hop(kMy, a, a + STEP * 0.8, cell(...MY_RUN[k - 1]), cell(...MY_RUN[k]));
    hop(kGp, b, b + STEP * 0.8, cell(...GP_RUN[k - 1]), cell(...GP_RUN[k]));
  }
  // 7文目：三時間。二人ともぐったり
  me.turn('spine', T7 + 1.6, { pitch: 0.12 });
  gp.turn('spine', T7 + 1.6, { pitch: 0.12 });
  me.expr(T7 + 1.6, { sad: 0.7, blink: 0.4 });
  gp.expr(T7 + 1.6, { sad: 0.7, blink: 0.4 });

  // ---- 動き：3段落 --------------------------------------------------------------
  const t8 = S[8].start;
  const W0 = t8 - 0.2, W1 = t8 + 2.2;
  gm.show(W0 - 0.1, true);
  const trayHands = (t) => {
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      gm.reach(side, t, { local: [0.28, s * 0.15, 0.92], fingers: [1, 0, -0.2], thumb: [0, 0, 1] });
    }
  };
  trayHands(0);
  walk(gm, W0, W1, GM_AT, { freeArms: [] });
  gm.face(W1 + 0.5, -PI / 2);   // 手前（+Z）を向く
  trayHands(W1 + 0.5);
  // お盆を机に置く
  const T_PUT = W1 + 1.1;
  gm.turn('spine', T_PUT, { pitch: 0.4 });
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    gm.reach(side, T_PUT, { world: TRAY_AT.clone().add(V(s * -0.15, 0.02, 0)), fingers: [1, 0, -0.4], thumb: [0, 0, 1] });
  }
  anim.show(carry, 0, true);   // 最初のキーより前は最初のキーの値なので、先に「見える」を打つ
  anim.show(carry, T_PUT + 0.05, false);
  anim.show(placed, T_PUT + 0.05, true);
  for (const side of ['L', 'R']) gm.hang(side, T_PUT + 0.6);
  // 盤をのぞいて笑う
  gm.turn('spine', T_PUT + 0.7, { pitch: 0.3 });
  gm.turn('neck', T_PUT + 0.7, { pitch: 0.35 });
  gm.expr(S[8].end - 0.6, { smile: 1.0 });
  me.turn('spine', t8 + 0.8);
  gp.turn('spine', t8 + 0.8);
  me.expr(t8 + 0.8, { sad: 0, blink: 0 });
  gp.expr(t8 + 0.8, { sad: 0, blink: 0 });
  me.turn('neck', t8 + 2.6, { pitch: -0.05, yaw: 0.6 });   // 祖母を見上げる
  gp.turn('neck', t8 + 2.6, { pitch: -0.05, yaw: -0.6 });
  // 9文目：「おじいさんもね…」
  const t9 = S[9].start;
  gm.turn('spine', t9, { pitch: 0.1 });
  gm.turn('neck', t9, { pitch: 0.1, yaw: -0.25 });
  gm.talk(t9 + 0.1, S[9].end - 0.1);
  gp.expr(t9 + 1.5, { smile: 0.4, sad: 0.3 });
  gp.turn('neck', t9 + 1.5, { pitch: 0.4, yaw: -0.2 });
  // 10文目：僕が照れる
  const t10 = S[10].start;
  me.expr(t10, { smile: 0.8, blink: 0.6 });
  me.turn('neck', t10 + 0.2, { pitch: 0.35, yaw: 0.1, roll: 0.15 });
  gm.turn('neck', t10 + 1.2, { pitch: 0.1, yaw: 0.25 });
  // 11文目：「でも二人とも、ほんとうは弱いだけでしょう…」
  const t11 = S[11].start;
  gm.talk(t11 + 0.1, S[11].end - 0.1);
  gm.expr(t11 + 0.1, { smile: 0.8 });
  me.expr(t11 + 1.8, { smile: 0, blink: 0, surprise: 1.0, open: 0.5 });
  gp.expr(t11 + 1.8, { smile: 0, sad: 0, surprise: 1.0, open: 0.5 });
  me.turn('neck', t11 + 1.8, { pitch: -0.1, yaw: 0.55 });
  gp.turn('neck', t11 + 1.8, { pitch: -0.1, yaw: -0.55 });
  // 負け方まで下手：二人ともしょんぼり、顔を見合わせる。祖母は大笑い
  const tSad = t11 + 3.4;
  me.expr(tSad, { surprise: 0, open: 0, sad: 0.9 });
  gp.expr(tSad, { surprise: 0, open: 0, sad: 0.9 });
  me.turn('neck', tSad, { pitch: 0.2, yaw: 0 });
  gp.turn('neck', tSad, { pitch: 0.2, yaw: 0 });
  me.turn('spine', tSad, { pitch: 0.1 });
  gp.turn('spine', tSad, { pitch: 0.1 });
  gm.expr(S[11].end, { smile: 1.0, blink: 0.8, open: 0.4 });
  for (let k = 0; k < 4; k++) {
    gm.turn('spine', S[11].end + 0.1 + 0.35 * k, { pitch: 0.18 });
    gm.turn('spine', S[11].end + 0.27 + 0.35 * k, { pitch: 0.05 });
  }

  // ---- カメラ ------------------------------------------------------------------
  const gmHead = head(gm, T_PUT + 2.0);
  const SHOTS = {
    wide: [V(1.9, 1.75, 2.9), V(0, 0.85, -0.2)],
    wide_in: [V(1.3, 1.45, 2.0), V(0, 0.9, -0.1)],
    me_face: [ME_HEAD.clone().add(V(0.95, 0.0, 0.55)), ME_HEAD.clone().add(V(0, -0.08, 0))],
    me_face2: [ME_HEAD.clone().add(V(0.85, 0.05, 0.75)), ME_HEAD.clone().add(V(0, -0.06, 0))],
    gp_face: [GP_HEAD.clone().add(V(-0.95, 0.0, 0.55)), GP_HEAD.clone().add(V(0, -0.08, 0))],
    board_me: [V(-0.15, 1.38, 0.78), V(0.0, BOARD_TOP, 0)],   // 手が駒を動かすのが見える
    board_gp: [V(0.15, 1.38, 0.78), V(0.0, BOARD_TOP, 0)],
    board_top: [V(0.0, 1.42, 0.06), V(0.0, BOARD_TOP, 0)],
    board_top2: [V(0.04, 1.30, 0.12), V(0.0, BOARD_TOP, 0)],
    clock: [V(0.75, 1.55, -0.85), CLOCK.clone()],
    tired: [V(0.0, 1.35, 1.75), V(0, 0.95, 0)],
    enter: [V(2.0, 1.55, 1.4), V(1.0, 1.0, -1.0)],   // 祖父の陰にならない向き
    front: [V(0.0, 1.45, 1.85), V(0.0, 1.0, -0.35)],
    gm_face: [gmHead.clone().add(V(0.2, -0.12, 1.1)), gmHead.clone().add(V(0, -0.1, 0))],
    gm_low: [gmHead.clone().add(V(-0.35, -0.3, 1.25)), gmHead.clone().add(V(0, -0.15, 0))],
    pair: [V(0.0, 1.25, 1.35), V(0.0, 1.0, 0.0)],
    far: [V(0.4, 1.9, 3.6), V(0.0, 0.95, -0.4)],
  };
  const CUT = 'cut';
  const CUTS = [
    [0.0, 'wide'], [S[0].start + 0.6, 'wide_in'],
    [S[0].start + 0.7, 'board_me', CUT], [S[0].end, 'board_me'],
    [S[1].start, 'me_face', CUT], [S[1].end, 'me_face'],
    [S[2].start, 'gp_face', CUT], [S[2].end, 'gp_face'],
    [S[3].start, 'me_face2', CUT], [S[3].end, 'me_face2'],
    [S[4].start, 'board_me', CUT], [S[4].start + 2.2, 'board_me'],
    [S[4].start + 2.3, 'gp_face', CUT], [S[4].start + 3.2, 'gp_face'],
    [S[4].start + 3.3, 'board_gp', CUT], [S[4].end, 'board_gp'],
    [S[5].start, 'board_me', CUT], [S[5].start + 1.5, 'board_me'],
    [S[5].start + 1.6, 'gp_face', CUT], [S[5].end, 'gp_face'],
    [S[6].start, 'board_top', CUT], [S[7].start + 0.1, 'board_top2'],
    [S[7].start + 0.2, 'clock', CUT], [S[7].start + 1.4, 'clock'],
    [S[7].start + 1.5, 'tired', CUT], [S[7].end + 0.2, 'tired'],
    [S[8].start - 0.3, 'enter', CUT], [T_PUT - 0.3, 'front'],
    [T_PUT + 0.8, 'front'],
    [S[9].start - 0.2, 'gm_face', CUT], [S[9].end, 'gm_face'],
    [S[10].start, 'me_face', CUT], [S[10].end, 'me_face'],
    [S[11].start, 'gm_low', CUT], [S[11].start + 1.7, 'gm_low'],
    [S[11].start + 1.8, 'pair', CUT], [S[11].end, 'pair'],
    [S[12].start, 'far', CUT], [DURATION, 'far'],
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
      for (const c of [me, gp, gm]) c.update(t);
      camera.position.copy(camPos.at(t));
      const tg = camTgt.at(t);
      camera.lookAt(tg);
      st.focusOn(tg);
    },
    render: st.render,
  };
}
