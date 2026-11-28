// 「温泉卵は65度」（channels/cooking 20261128-002）の舞台。料理の型の試作：失敗から直す・断面。
// 半分に切った鍋（手前を切り落とし、湯と卵が見える）で、100度・50度・65度を試し、卵を割って中を見せる。
// 最後は数を大きくしていき（1 → 炊飯器で10 → 温泉で100個）、1個たりない → サルが温泉卵を食べている（2026-11-28 オチを直した）。
//   S0 温泉卵を作ります S1 沸騰したお湯に / S2 10分でゆで卵 S3 黄身70度・白身80度 / S4 ぬるいお湯 S5 50度で30分は生
//   S6 そのあいだの65度 S7 黄身は固まりはじめ… / S8 保温ポットで30分 S9 とろりと完成
//   S10 数も増やせる S11 炊飯器で10個 / S12 温泉で100個 S13 あれ？ S14 1個たりない（となりの湯でサルが食べている）
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, rng, cues,
  setupStage, place, steam, sparkles, mat, glossy, loadFont, textPlane, tag, shots, arc, pop,
} from './kit/core.js';
import { kitchen, stove, bowl, egg, eggProfile } from './kit/kitchen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 置き場所（1 = 約 10cm）
const POT = V(0, 0.4, 0);                 // 鍋の底（外側）
const PR = 1.15, PH = 1.5, CUT = 0.42;    // 鍋の半径・高さ・手前を切り落とす位置（z）
const WH = 1.05;                          // 湯の深さ
const EGG_L = 0.3;
const EGG_IN = V(0, POT.y + 0.03 + 0.24, -0.05);   // 鍋の底に沈んだ卵の中心
const COUNTER_EGG = V(1.0, 0.24, 2.8);
const THERMOS = V(7.5, 0, -0.6);
const BOWL = V(11.5, 0, 2.2);
const RC = V(16, 0, 0);          // 炊飯器
const ON = V(60, 0, 0);          // 温泉

export async function build({ renderer, timing, W, H }) {
  const { S, end } = cues(timing);
  await loadFont('NotoSansJP-Black.otf');
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  kitchen(scene);
  const R = rng(20261128002);

  // ---------- 鍋（手前を切り落とした断面） ----------
  const sv = stove(); scene.add(sv);
  const pot = new THREE.Group(); pot.position.copy(POT); scene.add(pot);
  const a0 = Math.acos(CUT / PR), aLen = Math.PI * 2 - 2 * a0;
  const ww = Math.sqrt(PR * PR - CUT * CUT);
  {
    const V2 = (x, y) => new THREE.Vector2(x, y);
    const prof = [V2(0.001, 0.03), V2(PR, 0.03), V2(PR, PH), V2(PR + 0.06, PH), V2(PR + 0.06, 0), V2(0.001, 0)];
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 96, a0, aLen),
      mat(0xc5c9cf, { metalness: 0.75, roughness: 0.28, side: THREE.DoubleSide }));
    body.castShadow = true; body.receiveShadow = true;
    pot.add(body);
    const edge = mat(0x7d8288, { metalness: 0.5, roughness: 0.4 });
    for (const sx of [-1, 1]) {   // 切り口（壁）
      const e = new THREE.Mesh(new THREE.BoxGeometry(0.07, PH, 0.01), edge);
      e.position.set(sx * (ww + 0.03), PH / 2, CUT);
      pot.add(e);
      const hd = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.12, 0.3, 2, 0.05), mat(0x2a2a2e, { roughness: 0.5 }));
      hd.position.set(sx * (PR + 0.25), PH - 0.2, -0.1);
      pot.add(hd);
    }
    const eb = new THREE.Mesh(new THREE.BoxGeometry(ww * 2, 0.03, 0.01), edge);
    eb.position.set(0, 0.015, CUT); pot.add(eb);
  }
  // 湯（切り口の面と水面）
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false });
  const waterFace = new THREE.Mesh(new THREE.PlaneGeometry(ww * 2, WH), waterMat);
  waterFace.position.set(0, 0.03 + WH / 2, CUT);
  pot.add(waterFace);
  const topShape = new THREE.Shape();
  for (let i = 0; i <= 64; i++) {
    const f = a0 + (aLen * i) / 64;
    const x = (PR - 0.01) * Math.sin(f), y = -(PR - 0.01) * Math.cos(f);
    i ? topShape.lineTo(x, y) : topShape.moveTo(x, y);
  }
  const waterTopMat = new THREE.MeshPhysicalMaterial({ color: 0xb9dcff, transparent: true, opacity: 0.45, roughness: 0.05, clearcoat: 1, depthWrite: false });
  const waterTop = new THREE.Mesh(new THREE.ShapeGeometry(topShape, 32), waterTopMat);
  waterTop.rotation.x = -Math.PI / 2;
  waterTop.position.y = 0.03 + WH;
  pot.add(waterTop);
  // 泡（沸騰）
  const NB = 70;
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false }), NB);
  bubbles.frustumCulled = false;
  pot.add(bubbles);
  const bData = Array.from({ length: NB }, () => {
    let x, z;
    do { x = R.range(-PR + 0.15, PR - 0.15); z = R.range(-PR + 0.15, CUT - 0.08); } while (x * x + z * z > (PR - 0.15) ** 2);
    return { x, z, ph: R(), sp: R.range(0.8, 1.6), s: R.range(0.6, 1.3) };
  });
  // 温度計（鍋に立てる）
  const thermo = new THREE.Group();
  thermo.position.set(-0.78, 0.08, -0.2);
  thermo.rotation.z = -0.18;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.1, 16), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.05 }));
  tube.position.y = 1.05;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), glossy(0xe0302a));
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 12), glossy(0xe0302a));
  thermo.add(tube, bulb, column);
  pot.add(thermo);
  const setThermo = (temp) => {
    const h = 0.15 + (temp / 100) * 1.7;
    column.scale.y = h; column.position.y = h / 2;
  };
  // 湯気
  const potSteam = steam(14, 21); potSteam.position.set(POT.x, POT.y + PH - 0.2, POT.z - 0.3); scene.add(potSteam);

  // 温度の札（鍋の左上）・時間の札（右上）
  const TEMPS = { 100: 0xe8453c, 65: 0xf0a020, 60: 0x7aa8e0, 55: 0x5b8fd6, 50: 0x4a7fd0 };
  const tempTags = {};
  for (const [v, c] of Object.entries(TEMPS)) {
    const tg = tag(`${v}℃`, 0.32, { bg: c, fg: 0xffffff });
    tg.position.set(-0.62, POT.y + PH + 0.6, 0.6);
    scene.add(tg); tempTags[v] = tg;
  }
  const timeTag = { 10: tag('10分後', 0.27, { bg: 0xffffff }), 30: tag('30分後', 0.27, { bg: 0xffffff }) };
  for (const tg of Object.values(timeTag)) { tg.position.set(0.68, POT.y + PH + 0.6, 0.6); scene.add(tg); }
  // 卵の中の札（寄りの画）
  const yolkTag = tag('黄身 70℃で固まる', 0.075, { bg: 0xffd447 });
  const whiteTag = tag('白身 80℃で固まる', 0.075, { bg: 0xffffff });
  yolkTag.position.copy(EGG_IN).add(V(0, 0.33, 0.5));
  whiteTag.position.copy(EGG_IN).add(V(0, 0.47, 0.5));
  scene.add(yolkTag, whiteTag);

  // ---------- 卵（鍋に入れるもの） ----------
  const eg = egg(EGG_L);
  eg.rotation.z = Math.PI / 2;     // 長い軸を横に。断面は手前（+Z）
  scene.add(eg);
  // しぶき
  const ND = 26;
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 8, 6), glossy(0xdff0ff, { transparent: true, opacity: 0.8 }), ND);
  drops.frustumCulled = false; scene.add(drops);
  const dData = Array.from({ length: ND }, () => ({ a: R() * Math.PI * 2, v: R.range(0.6, 1.4), up: R.range(1.2, 2.4) }));

  // ---------- 保温ポット ----------
  const thermos = new THREE.Group(); thermos.position.copy(THERMOS); scene.add(thermos);
  {
    const V2 = (x, y) => new THREE.Vector2(x, y);
    const prof = [V2(0.001, 0), V2(0.6, 0), V2(0.62, 0.1), V2(0.62, 2.0), V2(0.5, 2.15), V2(0.5, 2.25), V2(0.44, 2.25), V2(0.44, 0.3), V2(0.001, 0.3)];
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), glossy(0x6cc3b5, { roughness: 0.3 }));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.63, 0.63, 0.25, 64, 1, true), mat(0xf4f1ea));
    band.position.y = 0.4;
    thermos.add(body, band);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.44, 48), glossy(0xb9dcff, { roughness: 0.05, transparent: true, opacity: 0.8 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 1.85;
    thermos.add(water);
  }
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 0.4, 64), glossy(0xf4f1ea, { roughness: 0.3 }));
  scene.add(lid);
  const thermosSteam = steam(8, 31); thermosSteam.position.copy(THERMOS).add(V(0, 2.0, 0)); thermosSteam.scale.setScalar(0.5); scene.add(thermosSteam);
  const eg2 = egg(EGG_L); scene.add(eg2);
  const potTag = tag('65℃のまま30分', 0.18, { bg: 0xf0a020, fg: 0xffffff });
  potTag.position.copy(THERMOS).add(V(0, 2.95, 0.6)); scene.add(potTag);

  // ---------- 器と温泉卵 ----------
  const bw = bowl(0.7, 0x2f3540, 0xc28a45); bw.position.copy(BOWL); scene.add(bw);
  bw.surface.position.y = 0.3;
  // 殻を割る卵（左右に分かれる）
  const prof = eggProfile(EGG_L);
  const shellM = mat(0xf3e7d6, { roughness: 0.55, side: THREE.DoubleSide });
  const half = (pts) => new THREE.Mesh(new THREE.LatheGeometry(pts, 48), shellM);
  const hA = half(prof.filter((p) => p.y <= 0.02)), hB = half(prof.filter((p) => p.y >= -0.02));
  const crackL = new THREE.Group(), crackR = new THREE.Group();
  hA.rotation.z = Math.PI / 2; hB.rotation.z = Math.PI / 2;   // 長い軸を横に（A は +X、B は -X）
  crackL.add(hB); crackR.add(hA);
  scene.add(crackL, crackR);
  const onsenWhite = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24),
    new THREE.MeshPhysicalMaterial({ color: 0xf7f3ea, roughness: 0.25, clearcoat: 0.8, transparent: true, opacity: 0.88 }));
  const onsenYolk = new THREE.Mesh(new THREE.SphereGeometry(0.135, 32, 16), glossy(0xf4a020, { roughness: 0.15, clearcoat: 1 }));
  scene.add(onsenWhite, onsenYolk);
  const bowlSteam = steam(8, 41); bowlSteam.position.copy(BOWL).add(V(0, 0.4, 0)); bowlSteam.scale.setScalar(0.45); scene.add(bowlSteam);
  const spark = sparkles(14, 9); spark.position.copy(BOWL).add(V(0, 0.5, 0)); spark.scale.setScalar(0.7); scene.add(spark);

  // ---------- 数を増やす：炊飯器（10個）と温泉（100個） ----------
  const shellMat = mat(0xf3e7d6, { roughness: 0.55 });
  const eggGeo = new THREE.LatheGeometry(eggProfile(EGG_L), 24);
  const rc = new THREE.Group(); rc.position.copy(RC); scene.add(rc);
  {
    const body = new THREE.Mesh(new RoundedBoxGeometry(3.0, 1.9, 2.8, 4, 0.5), glossy(0xf6f4ef, { roughness: 0.3 }));
    body.position.y = 0.95;
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.05, 1.2, 48, 1, true), mat(0x3b3d42, { metalness: 0.5, roughness: 0.35, side: THREE.DoubleSide }));
    inner.position.y = 1.35;
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.12, 48), glossy(0xbfe0f0, { roughness: 0.05, transparent: true, opacity: 0.75 }));
    water.rotation.x = -Math.PI / 2; water.position.y = 1.72;
    const panel = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.45, 0.1, 2, 0.08), mat(0x2b2d33, { roughness: 0.4 }));
    panel.position.set(0, 0.85, 1.42);
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), new THREE.MeshBasicMaterial({ color: 0xffb020 }));
    lamp.position.set(0.35, 0.85, 1.48);
    rc.add(body, inner, water, panel, lamp);
    const keepWarm = textPlane('保温', 0.16, { color: 0xffb020, file: 'NotoSansJP-Black.otf' });
    keepWarm.position.set(-0.15, 0.85, 1.48); rc.add(keepWarm);
  }
  const rcLid = new THREE.Group(); rcLid.position.set(0, 1.9, -1.3); rc.add(rcLid);   // ちょうつがいは奥
  {
    const l = new THREE.Mesh(new THREE.SphereGeometry(1.5, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), glossy(0xf6f4ef, { roughness: 0.3 }));
    l.scale.set(1, 0.3, 0.95); l.position.z = 1.3;
    rcLid.add(l);
  }
  const rcEggs = new THREE.InstancedMesh(eggGeo, shellMat, 10); rcEggs.frustumCulled = false; rc.add(rcEggs);
  const rcData = Array.from({ length: 10 }, (_, i) => {
    const a = i < 7 ? (i / 7) * Math.PI * 2 : (i / 3) * Math.PI * 2 + 0.5, d = i < 7 ? 0.72 : 0.25;
    return { p: V(Math.cos(a) * d, 1.76, Math.sin(a) * d), rot: V(Math.PI / 2, 0, a + R() * 0.5), dl: i * 0.07 };   // 水面から半分出す
  });
  const rcSteam = steam(10, 51); rcSteam.position.copy(RC).add(V(0, 1.7, 0)); rcSteam.scale.setScalar(0.7); scene.add(rcSteam);

  // 温泉（源泉に籠を下ろす）と、となりのぬるい湯（先客）
  {
    const c = document.createElement('canvas'); c.width = 16; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#6fb2ec'); gr.addColorStop(0.55, '#cfe8fb'); gr.addColorStop(1, '#eef6fb');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(70, 50), new THREE.MeshBasicMaterial({ map: tex }));
    sky.position.copy(ON).add(V(0, 20, -30)); scene.add(sky);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 60), mat(0x7a8f4e, { roughness: 0.95 }));   // 台所（x ≦ 20）にかからない幅
    ground.rotation.x = -Math.PI / 2; ground.position.copy(ON).add(V(0, 0.01, -10)); ground.receiveShadow = true; scene.add(ground);
    for (const [x, z, h, r] of [[-12, -24, 9, 8], [0, -27, 12, 11], [13, -24, 10, 9]]) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 32), mat(0x5d7a45, { roughness: 1 }));
      hill.position.copy(ON).add(V(x, h / 2, z)); scene.add(hill);
    }
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 1);
  const pool = (center, r, waterColor) => {
    const w = new THREE.Mesh(new THREE.CircleGeometry(r, 64), glossy(waterColor, { roughness: 0.05, transparent: true, opacity: 0.9 }));
    w.rotation.x = -Math.PI / 2; w.position.copy(center).add(V(0, 0.25, 0)); scene.add(w);
    const n = Math.round(r * 9);
    const rocks = new THREE.InstancedMesh(rockGeo, mat(0x8c8a86, { roughness: 0.9 }), n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      place(rocks, i, center.clone().add(V(Math.cos(a) * (r + 0.25), 0.2, Math.sin(a) * (r + 0.25))), V(R() * 3, R() * 3, R() * 3), R.range(0.8, 1.3));
    }
    rocks.castShadow = true; scene.add(rocks);
    const s = steam(14, Math.round(r * 13)); s.position.copy(center).add(V(0, 0.3, 0)); s.scale.setScalar(r * 0.9); scene.add(s);
    return s;
  };
  const SRC = ON.clone(), WARM = ON.clone().add(V(6.2, 0, 1.4));
  const srcSteam = pool(SRC, 3.0, 0x8fd3c7);
  const warmSteam = pool(WARM, 2.5, 0xa9e0e6);
  // 籠（4つ × 25個）と、竹の竿
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8.5, 16), mat(0x9db45a, { roughness: 0.6 }));
  pole.rotation.z = Math.PI / 2; pole.position.copy(SRC).add(V(0, 2.4, 0)); scene.add(pole);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.6, 16), mat(0x7a5a3a));
    post.position.copy(SRC).add(V(s * 3.9, 1.3, 0)); scene.add(post);
  }
  const basketM = mat(0xb08a52, { roughness: 0.9, side: THREE.DoubleSide });
  const NE = 100;
  const onsenEggs = new THREE.InstancedMesh(eggGeo, shellMat, NE); onsenEggs.frustumCulled = false; scene.add(onsenEggs);
  const oeData = [];
  for (let b = 0; b < 4; b++) {
    const x = (b - 1.5) * 1.75;
    const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.6, 0.6, 32, 1, true), basketM);
    bk.position.copy(SRC).add(V(x, 0.3, 0.2)); scene.add(bk);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 6), mat(0xe8dcc0));
    rope.position.copy(SRC).add(V(x, 1.5, 0.2)); scene.add(rope);
    for (let i = 0; i < 25; i++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 0.55;
      oeData.push({ p: SRC.clone().add(V(x + Math.cos(a) * d, 0.55 + R() * 0.25, 0.2 + Math.sin(a) * d)), rot: V(R() * 3, R() * 3, R() * 3), dl: R() });
    }
  }
  const srcSign = tag('源泉 65℃', 0.42, { bg: 0x6b4a2e, fg: 0xffffff });
  srcSign.position.copy(SRC).add(V(-2.2, 3.6, 0.6)); scene.add(srcSign);
  const warmSign = tag('こちらは40℃', 0.36, { bg: 0x6b4a2e, fg: 0xffffff });
  warmSign.position.copy(WARM).add(V(-0.4, 3.0, -0.6)); scene.add(warmSign);
  const countTag = { 1: tag('1個', 0.2, { bg: 0xf0a020, fg: 0xffffff }), 10: tag('10個', 0.45, { bg: 0xf0a020, fg: 0xffffff }), 100: tag('100個', 0.8, { bg: 0xe8453c, fg: 0xffffff }) };
  countTag[1].position.copy(BOWL).add(V(0.0, 1.0, -0.95));
  countTag[10].position.copy(RC).add(V(0, 3.4, 0.6));
  countTag[100].position.copy(SRC).add(V(1.6, 4.4, 0.8));
  for (const tg of Object.values(countTag)) scene.add(tg);

  // 1個たりない → となりの湯で、ニホンザル（親子）が温泉卵を食べている（2026-11-28 カピバラから替えた）
  // サル：赤い顔をまわりの毛が囲む、頭にタオル。手を口に寄せて、むいた温泉卵を食べる
  const monkey = (scale) => {
    const g = new THREE.Group(); g.scale.setScalar(scale);
    const fur = mat(0xa08b72, { roughness: 1 }), face = mat(0xe3857a, { roughness: 0.7 }), dark = mat(0x22170f, { roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), fur); body.scale.set(0.95, 0.8, 0.8); body.position.set(0, 0.15, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 32, 24), fur); head.position.set(0, 1.05, 0.1);
    const ruff = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.13, 12, 32), fur); ruff.position.set(0, 1.0, 0.6);
    const fc = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), face); fc.scale.set(0.95, 1.05, 0.45); fc.position.set(0, 1.0, 0.66);   // 赤い顔（頭より前に出す）
    g.add(body, head, ruff, fc);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), dark); eye.position.set(s * 0.14, 1.12, 0.83);
      const nos = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), dark); nos.position.set(s * 0.045, 0.97, 0.85);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), mat(0xd98b80, { roughness: 0.8 })); ear.scale.set(0.5, 1, 1); ear.position.set(s * 0.62, 1.07, 0.12);
      g.add(eye, nos, ear);
    }
    const towel = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.16, 0.6, 3, 0.07), mat(0xffffff, { roughness: 0.9 })); towel.position.set(0, 1.62, 0.05); towel.rotation.set(0.15, 0.3, -0.1);
    g.add(towel);
    // 右手（肩 → 手。手に物を持たせる）
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 6, 12), fur);
    const hand = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), mat(0x8a6a5a, { roughness: 0.8 }));
    hand.add(palm);
    g.add(arm, hand);
    const shoulder = V(0.5, 0.55, 0.3);
    g.setHand = (p) => {    // 手の位置（g の中の座標）。腕は肩から手へ
      hand.position.copy(p);
      const mid = shoulder.clone().add(p).multiplyScalar(0.5);
      arm.position.copy(mid);
      arm.quaternion.setFromUnitVectors(V(0, 1, 0), p.clone().sub(shoulder).normalize());
      arm.scale.set(1, p.distanceTo(shoulder) / 0.77, 1);
    };
    g.setHand(V(0.55, 0.3, 0.6));
    g.hand = hand; g.head = head;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  };
  const mom = monkey(1.25); mom.position.copy(WARM).add(V(-0.4, 0.0, 0.2)); mom.rotation.y = 0.15; scene.add(mom);
  const kid = monkey(0.75); kid.position.copy(WARM).add(V(1.25, 0.05, 0.75)); kid.rotation.y = -0.6; scene.add(kid);
  // 食べている温泉卵（むいた白身の中に黄身が少し見える）と、浮いている殻
  const eaten = new THREE.Group();
  {
    const w = new THREE.Mesh(new THREE.LatheGeometry(eggProfile(EGG_L * 0.85), 24), new THREE.MeshPhysicalMaterial({ color: 0xf8f5ee, roughness: 0.25, clearcoat: 0.8 }));
    const y = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), glossy(0xf4a020, { roughness: 0.15 })); y.position.set(0, 0.05, 0.13); y.scale.set(1, 1, 0.6);
    eaten.add(w, y); eaten.rotation.set(0.3, 0, 0.4);
  }
  mom.hand.add(eaten); eaten.position.set(0, 0.12, 0.08); eaten.scale.setScalar(1 / 1.25 * 1.1);
  const shells = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf3e7d6, { roughness: 0.55, side: THREE.DoubleSide }), 2);
  shells.frustumCulled = false; scene.add(shells);
  const tag99 = tag('99個？', 0.8, { bg: 0x5b8fd6, fg: 0xffffff });
  tag99.position.copy(SRC).add(V(1.6, 4.4, 0.8)); scene.add(tag99);
  const yuzu = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 16, 12), glossy(0xf2b020, { roughness: 0.4 }), 6);
  const yzData = Array.from({ length: 6 }, (_, i) => ({ a: (i / 6) * Math.PI * 2 + R(), d: R.range(1.2, 2.0), ph: R() * 6 }));
  scene.add(yuzu);

  // ---------- 段取りの時刻 ----------
  const T = {
    drop1: [S(1).start, S(1).start + 1.5],
    open1: S(2).start + 1.1,
    drop2: [S(4).start, S(4).start + 1.1],
    open2: S(5).start + 1.9,
    drop3: [S(6).start, S(6).start + 1.1],
    open3: S(7).start + 0.2,
    cool: [1e9, 1e9 + 1],   // お湯が冷める画は、オチを足したので使わない
    inPot: [S(8).start + 0.5, S(8).start + 1.4],
    lid: [S(8).start + 1.6, S(8).start + 2.2],
    crack: S(9).start + 0.05,
  };
  const close = (t) => [t, EGG_IN.clone().add(V(0, 0.12, 3.9)), EGG_IN, EGG_IN.clone().add(V(0, 0.1, 3.4)), EGG_IN];
  const WIDE0 = V(0, 2.7, 12.6), WIDE1 = V(0, 2.55, 11.8), WT = V(0, 1.25, 0.6);
  const cam = shots(camera, [
    [0, V(1.5, 1.5, 6.6), COUNTER_EGG.clone().add(V(0, 0.55, 0)), V(1.45, 1.45, 6.3), COUNTER_EGG.clone().add(V(0, 0.55, 0))],
    [S(0).start, V(1.45, 1.45, 6.3), COUNTER_EGG.clone().add(V(0, 0.55, 0)), WIDE0, WT],
    [S(1).start, WIDE0, WT, WIDE1, WT],
    close(S(2).start + 0.7),
    [S(4).start, WIDE0, WT, WIDE1, WT],
    close(S(5).start + 1.5),
    [S(6).start, WIDE0, WT, WIDE1, WT],
    close(S(7).start),
    [S(8).start, THERMOS.clone().add(V(0.3, 2.3, 7.4)), THERMOS.clone().add(V(0, 1.6, 0)), THERMOS.clone().add(V(0.2, 2.2, 6.6)), THERMOS.clone().add(V(0, 1.5, 0))],
    [S(9).start, BOWL.clone().add(V(0, 2.3, 3.0)), BOWL.clone().add(V(0, 0.7, 0)), BOWL.clone().add(V(0, 1.9, 2.4)), BOWL.clone().add(V(0, 0.35, 0))],
    [S(10).start, BOWL.clone().add(V(0, 1.9, 2.4)), BOWL.clone().add(V(0, 0.45, 0)), BOWL.clone().add(V(0, 2.6, 4.2)), BOWL.clone().add(V(0, 0.7, 0))],
    [S(11).start - 0.5, RC.clone().add(V(0, 5.2, 8.6)), RC.clone().add(V(0, 1.8, 0)), RC.clone().add(V(0, 5.0, 7.6)), RC.clone().add(V(0, 1.7, 0))],
    [S(12).start, ON.clone().add(V(0, 7.0, 23.0)), ON.clone().add(V(0, 1.4, 0)), ON.clone().add(V(0, 6.4, 21.0)), ON.clone().add(V(0, 1.3, 0))],
    [S(14).start - 0.2, ON.clone().add(V(0, 6.4, 21.0)), ON.clone().add(V(0, 1.3, 0)), ON.clone().add(V(5.6, 3.2, 10.8)), ON.clone().add(V(6.2, 1.3, 1.6))],   // 横へ振って、食べているサルを見せる
    [S(14).start + 1.1, ON.clone().add(V(5.6, 3.2, 10.8)), ON.clone().add(V(6.2, 1.3, 1.6)), ON.clone().add(V(5.8, 2.6, 8.6)), ON.clone().add(V(6.2, 1.4, 1.6))],
  ]);

  function update(t) {
    // 鍋の湯の温度と火
    let temp = 100;
    if (t >= S(4).start) temp = 50;
    if (t >= S(6).start) temp = 65;
    if (t >= T.cool[0]) temp = lerp(65, 55, easeInOut(seg(t, ...T.cool)));
    const shown = t >= T.cool[0] ? [65, 60, 55].reduce((a, b) => (Math.abs(b - temp) < Math.abs(a - temp) ? b : a)) : temp;
    for (const [v, tg] of Object.entries(tempTags)) {
      const on = Number(v) === shown && t < S(8).start;
      tg.visible = on;
      if (on) {   // 切り替わったときに、ぽんと出す
        const since = t >= T.cool[0] ? 0.4 : t - (temp === 100 ? -1 : temp === 50 ? S(4).start : S(6).start);
        tg.scale.setScalar(backPop(since));
      }
    }
    setThermo(temp);
    const boil = temp >= 99 ? 1 : temp >= 64 && t < T.cool[0] ? 0.12 : 0;
    sv.flame(t, t < T.cool[0] ? (temp >= 99 ? 1 : 0.45) : 0);
    potSteam.update(t, t < S(8).start ? (temp >= 99 ? 1 : temp >= 64 ? 0.45 : 0.15) * (t < T.cool[0] ? 1 : 1 - seg(t, ...T.cool) * 0.6) : 0);
    bData.forEach((b, i) => {
      const k = (t * 0.55 * b.sp + b.ph) % 1;
      const on = boil > 0 && (i / NB) < boil + 0.05 * (boil > 0 ? 1 : 0);
      place(bubbles, i, V(b.x + Math.sin(t * 3 + b.ph * 9) * 0.03, 0.06 + k * (WH - 0.06), b.z), V(0, 0, 0), on ? b.s * (0.5 + k) * (boil >= 1 ? 1 : 0.6) : 0);
    });
    bubbles.instanceMatrix.needsUpdate = true;
    // 時間の札
    timeTag[10].scale.setScalar(pop(t, S(2).start, S(4).start - 0.4));
    timeTag[30].scale.setScalar(pop(t, S(5).start + 1.1, S(6).start - 0.4));
    yolkTag.scale.setScalar(pop(t, S(3).start + 0.1, S(4).start - 0.4));
    whiteTag.scale.setScalar(pop(t, S(3).start + 1.4, S(4).start - 0.4));
    // 寄りの画では、湯の切り口を薄くして、卵を見やすく
    const near = camera.position.z < 6;
    waterMat.opacity = near ? 0.08 : 0.22;

    // 鍋の卵：落とす → 沈む → 割って中を見せる
    {
      const drop = (a, b) => {   // 上から湯へ。落ちる間に少し回る
        const k = seg(t, a, b);
        const p = V(EGG_IN.x, lerp(POT.y + PH + 1.6, EGG_IN.y, easeIn(Math.min(1, k * 1.25))), EGG_IN.z);
        if (k >= 0.8) p.y = EGG_IN.y + Math.sin((k - 0.8) / 0.2 * Math.PI) * 0.04;
        return p;
      };
      let p, openK = 0, w = 0, y = 0;
      if (t < T.drop1[0]) p = COUNTER_EGG.clone();
      else if (t < T.drop1[1]) {
        const k = seg(t, ...T.drop1);
        const above = V(EGG_IN.x, POT.y + PH + 1.2, EGG_IN.z);
        p = k < 0.55 ? arc(COUNTER_EGG, above, easeInOut(k / 0.55), 1.2) : V(above.x, lerp(above.y, EGG_IN.y, easeIn((k - 0.55) / 0.45)), above.z);
      } else if (t < T.drop2[0]) { p = EGG_IN.clone(); openK = seg(t, T.open1, T.open1 + 0.8); w = 1; y = 1; }
      else if (t < T.drop2[1]) p = drop(...T.drop2);
      else if (t < T.drop3[0]) { p = EGG_IN.clone(); openK = seg(t, T.open2, T.open2 + 0.8); }
      else if (t < T.drop3[1]) p = drop(...T.drop3);
      else if (t < S(8).start) {
        p = EGG_IN.clone(); openK = seg(t, T.open3, T.open3 + 0.8);
        const c = smooth(seg(t, T.open3 + 0.7, S(7).end));
        w = 0.5 * c; y = 0.5 * c;
      } else p = EGG_IN.clone();
      eg.position.copy(p);
      eg.visible = t < S(8).start;
      eg.rotation.x = t >= T.drop1[0] && t < T.drop1[1] ? seg(t, ...T.drop1) * Math.PI * 2 : 0;
      eg.open(openK); eg.cook(w, y);
      // しぶき（湯に入ったとき）
      const hits = [T.drop1[0] + (T.drop1[1] - T.drop1[0]) * 0.86, T.drop2[0] + (T.drop2[1] - T.drop2[0]) * 0.55, T.drop3[0] + (T.drop3[1] - T.drop3[0]) * 0.55];
      const h = hits.find((x) => t >= x && t < x + 0.6);
      dData.forEach((d, i) => {
        if (h === undefined) { place(drops, i, V(0, -5, 0), V(0, 0, 0), 0); return; }
        const q = (t - h) / 0.6;
        const r = d.v * q * 0.8;
        place(drops, i, V(POT.x + Math.cos(d.a) * r, POT.y + 0.03 + WH + d.up * q - 3.2 * q * q, POT.z - 0.1 + Math.sin(d.a) * r * 0.6), V(0, 0, 0), 1 - q * 0.5);
      });
      drops.instanceMatrix.needsUpdate = true;
    }

    // 保温ポット：卵を入れて、ふたを閉める
    {
      const top = THERMOS.clone().add(V(0, 2.25, 0));
      const k = seg(t, ...T.inPot);
      eg2.visible = t >= S(8).start && k < 1;
      eg2.position.copy(top.clone().add(V(0, lerp(1.6, -0.6, easeIn(k)), 0)));
      eg2.rotation.set(0, 0, 0.3);
      const lk = easeOut(seg(t, ...T.lid));
      lid.position.copy(top).add(V(lerp(0.9, 0, lk), lerp(1.4, 0.15, lk), lerp(0.4, 0, lk)));
      lid.rotation.z = lerp(0.6, 0, lk);
      thermosSteam.update(t, 1 - lk);
      potTag.scale.setScalar(pop(t, S(8).start + 2.3, S(9).start - 0.3));
    }

    // 器に割り入れる
    {
      const over = BOWL.clone().add(V(0, 0.95, 0));
      const ck = seg(t, T.crack, T.crack + 0.5);
      const show = t >= S(9).start - 0.3;
      crackL.visible = crackR.visible = show && t < T.crack + 1.4;
      for (const [g, s] of [[crackL, -1], [crackR, 1]]) {
        g.position.copy(over).add(V(s * easeOut(ck) * 0.32, easeIn(seg(t, T.crack + 0.7, T.crack + 1.4)) * 2.5, 0));
        g.rotation.z = s * easeOut(ck) * 1.1;   // 割れ口を下へ向ける
      }
      const fk = seg(t, T.crack + 0.25, T.crack + 0.75);
      const rest = BOWL.y + 0.36;
      const yy = lerp(over.y, rest, easeIn(fk));
      const settle = seg(t, T.crack + 0.75, T.crack + 2.0);
      const wob = Math.sin(settle * Math.PI * 6) * (1 - settle) * 0.18;
      onsenWhite.visible = onsenYolk.visible = fk > 0;
      const stretch = fk < 1 ? 1.7 : 1;
      onsenWhite.position.set(BOWL.x, yy, BOWL.z);
      onsenWhite.scale.set(0.42 / stretch * (1 + wob), 0.13 * stretch * (fk < 1 ? 1.4 : 1 - wob * 0.6), 0.38 * (1 + wob));
      onsenYolk.position.set(BOWL.x + 0.04, yy + (fk < 1 ? 0.05 : 0.1 - wob * 0.05), BOWL.z + 0.03);
      onsenYolk.scale.set(1 + wob * 0.6, 0.85 - wob * 0.4, 1 + wob * 0.6);
      bowlSteam.update(t, seg(t, T.crack + 0.8, T.crack + 1.8));
      spark.update(seg(t, S(9).start + 1.4, S(9).end + 0.8));
    }

    // 数を増やす：1個 → 炊飯器で10個 → 温泉で100個 → 先客
    {
      countTag[1].scale.setScalar(pop(t, S(10).start + 0.3, S(11).start - 0.2));
      const lk = easeOut(seg(t, S(11).start - 0.3, S(11).start + 0.4));
      rcLid.rotation.x = -lk * 1.25;
      rcData.forEach((d, i) => place(rcEggs, i, d.p, d.rot, pop(t, S(11).start + 0.3 + d.dl)));
      rcEggs.instanceMatrix.needsUpdate = true;
      rcSteam.update(t, t > S(11).start - 0.3 && t < S(12).start ? lk : 0);
      countTag[10].scale.setScalar(pop(t, S(11).start + 1.1, S(12).start - 0.1));
      oeData.forEach((d, i) => place(onsenEggs, i, d.p, d.rot, pop(t, S(12).start + 0.5 + d.dl * 1.2, Infinity, 0.25)));
      onsenEggs.instanceMatrix.needsUpdate = true;
      srcSign.scale.setScalar(pop(t, S(12).start + 0.2));
      warmSign.scale.setScalar(pop(t, S(14).start + 0.9));
      const on = t > S(12).start - 0.5;
      srcSteam.update(t, on ? 0.8 : 0);
      warmSteam.update(t, on ? 0.7 : 0);
      yzData.forEach((d, i) => place(yuzu, i, WARM.clone().add(V(Math.cos(d.a + t * 0.1) * d.d, 0.28 + Math.sin(t * 2 + d.ph) * 0.02, Math.sin(d.a + t * 0.1) * d.d)), V(0, 0, 0), 1));
      yuzu.instanceMatrix.needsUpdate = true;
      // 1個たりない：100個 → 99個？ → 横の湯で、サルが食べている
      countTag[100].scale.setScalar(pop(t, S(12).start + 1.4, S(13).start + 0.1));
      tag99.scale.setScalar(pop(t, S(13).start + 0.45));
      const chew = Math.max(0, Math.sin(t * 3.2));
      mom.setHand(V(0.22, 0.6 + 0.2 * chew, 0.85 + 0.08 * chew));
      mom.position.y = WARM.y + Math.sin(t * 1.4) * 0.03;
      kid.position.y = WARM.y + 0.05 + Math.sin(t * 1.4 + 1) * 0.03;
      kid.head.rotation.y = -0.3 + Math.sin(t * 0.9) * 0.1;
      kid.setHand(V(0.4, 0.35, 0.55));
      place(shells, 0, WARM.clone().add(V(0.3, 0.27, 1.6)), V(Math.PI, 0, 0.3), 1);
      place(shells, 1, WARM.clone().add(V(0.75, 0.27, 1.3)), V(Math.PI, 0.5, -0.2), 1);
      shells.instanceMatrix.needsUpdate = true;
    }

    const tgt = cam(t);
    st.focusOn(tgt);
  }

  // 札を「ぽん」と出す（since 秒たった大きさ）
  function backPop(since) {
    if (since < 0) return 0.0001;
    const k = clamp(since / 0.35);
    const c = 1.70158;
    return Math.max(0.0001, 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2));
  }

  return { scene, camera, update, render: st.render };
}
