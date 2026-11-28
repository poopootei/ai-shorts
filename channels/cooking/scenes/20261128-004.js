// 「マンガ肉を作る」（channels/cooking 20261128-004）の舞台。料理の型の試作：子どものころのあこがれを本物の技で。
// 鶏のかたまり → 黒こげで中は生（断面）→ ひき肉を骨（手羽元）に巻く → 縮んで外れる → 塩で練る → たこ糸・オーブン
// → 巻いて焼いてを重ね、1段ごとに大きく → あこがれの大きさでガブッ。切り口に年輪（巻いた層）→ あと99口（2026-11-28 オチを直した 2回目）。
//   S0 あこがれの肉 S1 鶏肉で / S2 かたまりは黒こげで中は生 / S3 ひき肉に S4 手羽元を両はしに、ひき肉で包む
//   S5 縮んで外れる S6 塩で練るとくっつく / S7 たこ糸・オーブン・もう一周 / S8 巻いて焼いてまた巻いて S9 ひと回りずつ大きく
//   S10 あこがれの大きさに S11 いただきます S12 ガブッ S13 あと99口
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, rng, cues,
  setupStage, place, steam, sparkles, mat, glossy, loadFont, tag, shots, arc, pop, lin, woodTexture,
} from './kit/core.js';
import { kitchen, board, stove, pan, plate, bowl, pieces } from './kit/kitchen.js';
import { person, stand } from './kit/people.js';
import { table } from './kit/room.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const BOARD = V(-3.0, 0, 1.2), BTOP = 0.28;
const PAN = V(0, 0.4, 0), FLOOR = PAN.y + 0.12;
const BOWL = V(-3.4, 0, -1.9);
const OVEN = V(5.2, 0, -1.6);
const PLATE = V(10.5, 0, 2.6);   // オーブンの画に入らない所
const DINE = V(-30, 0, 0);       // 食べる人の置き場所（台所から離す）
const BODY_L = 1.6, BODY_R = 0.82; // 肉の半分の長さ・太さ（作るときの大きさ）
const K = 0.62;                    // 置くときの縮尺（骨の端から端で約 30cm）

const COL = {
  raw: new THREE.Color(0xf0a7a0), seared: new THREE.Color(0xc98049), done: new THREE.Color(0x8a4520),
  burnt: new THREE.Color(0x2a1a12),
};

/** マンガ肉（骨が X 軸。真ん中が原点）。setColor(c)・twine(k) */
function mangaMeat(ghost = false) {
  const g = new THREE.Group();
  const boneM = ghost ? new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.85 }) : glossy(0xf4ecdc, { roughness: 0.35 });
  const bones = [];
  for (const s of [-1, 1]) {
    const b = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.3, 16), boneM);
    rod.rotation.z = Math.PI / 2; rod.position.x = s * 1.75;
    b.add(rod);
    for (const dz of [-0.12, 0.12]) {
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), boneM);
      k.position.set(s * 2.42, 0, dz); b.add(k);
    }
    g.add(b); bones.push(b);
  }
  const bodyM = ghost
    ? new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: new THREE.Color(0xff8a1a), emissiveIntensity: 0.9, transparent: true, opacity: 0.8 })
    : glossy(COL.raw.getHex(), { roughness: 0.45, clearcoat: 0.6 });
  const geo = new THREE.SphereGeometry(1, 64, 32);
  {   // 少しでこぼこにする
    const p = geo.attributes.position, r = rng(7);
    const bumps = Array.from({ length: 14 }, () => [V(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).normalize(), r.range(0.02, 0.05)]);
    for (let i = 0; i < p.count; i++) {
      const v = V(p.getX(i), p.getY(i), p.getZ(i));
      let k = 1; for (const [d, a] of bumps) k += a * Math.max(0, v.dot(d) - 0.7) * 3;
      p.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    geo.computeVertexNormals();
  }
  const body = new THREE.Mesh(geo, bodyM);
  body.scale.set(BODY_L, BODY_R, BODY_R);
  g.add(body);
  // たこ糸
  const rings = [];
  const twineM = mat(0xf6f1e4, { roughness: 0.8 });
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.55;
    const r = BODY_R * Math.sqrt(Math.max(0.05, 1 - (x / BODY_L) ** 2)) + 0.02;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 8, 48), twineM);
    ring.rotation.y = Math.PI / 2; ring.position.x = x;
    g.add(ring); rings.push(ring);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !ghost; o.receiveShadow = !ghost; } });
  g.body = body; g.bones = bones; g.bodyM = bodyM;
  g.setColor = (c) => bodyM.color.copy(c);
  g.twine = (k0, k1 = Infinity, t) => rings.forEach((r, i) => {
    const a = pop(t, k0 + i * 0.22, k1 + i * 0.08, 0.3);
    r.visible = a > 0.001; r.scale.setScalar(Math.max(0.0001, lerp(1.6, 1, Math.min(1, a))) * (a > 0 ? 1 : 0));
  });
  g.twine(Infinity, Infinity, 0);
  return g;
}

export async function build({ renderer, timing, W, H }) {
  const { S, end } = cues(timing);
  await loadFont('NotoSansJP-Black.otf');
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  kitchen(scene);
  const R = rng(20261128004);

  // ---------- 道具 ----------
  const bd = board(); bd.position.copy(BOARD); scene.add(bd);
  const sv = stove(); scene.add(sv);
  const pn = pan(1.9); pn.position.copy(PAN); pn.rotation.y = Math.PI / 2; scene.add(pn);   // 持ち手は奥
  const pl = plate(2.2); pl.position.copy(PLATE); scene.add(pl);
  const bw = bowl(1.15, 0xe9eef2); bw.position.copy(BOWL); scene.add(bw);
  // オーブン（窓から中が見える）
  const oven = new THREE.Group(); oven.position.copy(OVEN); scene.add(oven);
  const OV = { w: 3.0, h: 1.9 };
  {
    const sm = mat(0x2d2f34, { roughness: 0.4, metalness: 0.3 });
    const box = (w, h, d, x, y, z, m = sm) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.05), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; oven.add(o); };
    box(4.0, 0.25, 3.0, 0, 2.6, 0); box(4.0, 0.25, 3.0, 0, 0.12, 0);
    box(0.25, 2.6, 3.0, -1.88, 1.36, 0); box(0.25, 2.6, 3.0, 1.88, 1.36, 0); box(4.0, 2.6, 0.2, 0, 1.36, -1.4);
    box(4.0, 0.3, 0.12, 0, 2.38, 1.46); box(4.0, 0.3, 0.12, 0, 0.36, 1.46);
    box(0.32, 2.4, 0.12, -1.84, 1.36, 1.46); box(0.32, 2.4, 0.12, 1.84, 1.36, 1.46);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 16), mat(0xc9ccd2, { metalness: 0.8, roughness: 0.2 }));
    handle.rotation.z = Math.PI / 2; handle.position.set(0, 2.38, 1.65); oven.add(handle);
  }
  const ovenIn = mat(0x3a2a22, { roughness: 0.7, side: THREE.BackSide, emissive: new THREE.Color(0xff7a20), emissiveIntensity: 0 });
  const cav = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.0, 2.7), ovenIn); cav.position.set(0, 1.36, 0); oven.add(cav);
  const ovenGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.9), new THREE.MeshPhysicalMaterial({ color: 0x20150f, transparent: true, opacity: 0.35, roughness: 0.05, clearcoat: 1, depthWrite: false }));
  ovenGlass.position.set(0, 1.36, 1.42); oven.add(ovenGlass);
  const ovenLight = new THREE.PointLight(0xff9a40, 0, 8, 1.5); ovenLight.position.set(0, 2.0, 0.3); oven.add(ovenLight);
  const rack = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.03, 2.4), mat(0x9aa0a6, { metalness: 0.8, roughness: 0.3 }));
  rack.position.set(0, 0.62, 0); oven.add(rack);

  // ---------- 肉 ----------
  const ghost = mangaMeat(true); scene.add(ghost);
  const ghostSpark = sparkles(12, 4); scene.add(ghostSpark);
  const chunk = new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.0, 1.5, 4, 0.3), glossy(COL.raw.getHex(), { roughness: 0.45, clearcoat: 0.5 }));
  chunk.castShadow = chunk.receiveShadow = true; chunk.scale.setScalar(K); scene.add(chunk);
  // 黒こげのかたまりの断面（手前が外れる）
  const cut = new THREE.Group(); scene.add(cut);
  const cutBack = new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.0, 0.75, 4, 0.3), mat(COL.burnt.getHex(), { roughness: 0.8 }));
  cutBack.position.z = -0.375;
  const cutFront = new THREE.Mesh(new RoundedBoxGeometry(2.4, 1.0, 0.75, 4, 0.3), mat(COL.burnt.getHex(), { roughness: 0.8, transparent: true }));
  cutFront.position.z = 0.375;
  const crust = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.92), mat(0x3b2416, { roughness: 0.9 }));
  crust.position.z = 0.002;
  const rawIn = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.5, 0.01, 2, 0.004), glossy(0xf28f8a, { roughness: 0.3 }));
  rawIn.position.z = 0.006;
  cut.add(cutBack, cutFront, crust, rawIn);
  cut.scale.setScalar(K);
  const crustTag = tag('外：黒こげ', 0.16, { bg: 0x3b2416, fg: 0xffffff });
  const rawTag = tag('なか：生', 0.16, { bg: 0xf28f8a, fg: 0xffffff });
  scene.add(crustTag, rawTag);
  // ひき肉（まな板の山 → 骨のまわりへ）
  const NM = 220;
  const mince = pieces(NM, 0.16, COL.raw, { roughness: 0.5 }); scene.add(mince);
  const mData = Array.from({ length: NM }, (_, i) => {
    const u = R() * Math.PI * 2, v = Math.acos(R.range(-1, 1));
    const onBody = V(Math.cos(u) * Math.sin(v) * BODY_L, Math.cos(v) * BODY_R, Math.sin(u) * Math.sin(v) * BODY_R).multiplyScalar(R.range(0.85, 1.0) * K);
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * 0.9;
    return { pile: V(Math.cos(a) * d, R.range(0, 0.45) * (1 - d), Math.sin(a) * d * 0.7), onBody, rot: V(R() * 6, R() * 6, R() * 6), dl: R(), fall: V(R.range(-1.5, 1.5), 0, R.range(-1, 1)) };
  });
  const mm = mangaMeat(); mm.scale.setScalar(K); scene.add(mm);
  // ボウルで練る肉と塩
  const knead = new THREE.Mesh(new THREE.SphereGeometry(0.9, 48, 24), glossy(COL.raw.getHex(), { roughness: 0.5 }));
  knead.castShadow = true; scene.add(knead);
  const NS = 40;
  const salt = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 0.035), mat(0xffffff, { roughness: 0.3 }), NS);
  salt.frustumCulled = false; scene.add(salt);
  const sData = Array.from({ length: NS }, () => ({ x: R.range(-0.5, 0.5), z: R.range(-0.4, 0.4), dl: R() * 0.6 }));
  // 温度計と札
  const probe = new THREE.Group();
  {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 12), mat(0xd7dbe0, { metalness: 0.8, roughness: 0.2 }));
    rod.position.y = 0.7;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.12, 32), mat(0xf2f2f0));
    head.position.y = 1.45;
    probe.add(rod, head);
  }
  scene.add(probe);
  const tags = {
    salt: tag('塩で練ると、くっつく', 0.17, { bg: 0xffffff }),
    oven: tag('200℃で40分', 0.24, { bg: 0xf08a24, fg: 0xffffff }),
    core: tag('中心が75℃で1分以上', 0.2, { bg: 0xe8453c, fg: 0xffffff }),
  };
  tags.salt.position.copy(BOWL).add(V(0, 2.3, 0.6));
  tags.oven.position.copy(OVEN).add(V(0, 3.25, 1.4));
  tags.core.position.copy(OVEN).add(V(0, 2.95, 1.9));
  scene.add(tags.salt, tags.oven, tags.core);
  const panSteam = steam(14, 3); panSteam.position.set(PAN.x, FLOOR, PAN.z); scene.add(panSteam);
  const smoke = steam(16, 13); smoke.position.set(PAN.x, FLOOR, PAN.z); scene.add(smoke);
  smoke.children.forEach((s) => s.material.color.setHex(0x55504a));
  const plSteam = steam(12, 23); plSteam.position.copy(PLATE).add(V(0, 0.6, 0)); scene.add(plSteam);
  const spark = sparkles(16, 9); spark.position.copy(PLATE).add(V(0, 1.4, 0)); spark.scale.setScalar(1.4); scene.add(spark);

  // ---------- 食べる人と、あこがれの大きさのマンガ肉（オチ。2026-11-28 2回目） ----------
  const ym = await person('young_man', 'eater', { height: 17, colors: { top: lin(0.12, 0.3, 0.62) } });
  scene.add(ym.place);
  stand(ym, DINE, -Math.PI / 2);     // カメラ（+Z）を向く
  const eye = ym.eyeZ();
  const dineBack = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), mat(0xf1e6d6, { roughness: 0.9 }));
  dineBack.position.copy(DINE).add(V(0, 12, -8)); scene.add(dineBack);
  const dineFloor = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), mat(0xc9a27a, { roughness: 0.8 }));
  dineFloor.rotation.x = -Math.PI / 2; dineFloor.position.copy(DINE).add(V(0, 0.01, 8)); scene.add(dineFloor);
  const dineLight = new THREE.DirectionalLight(0xfff2e0, 2.2); dineLight.position.copy(DINE).add(V(6, 20, 18)); dineLight.target.position.copy(DINE).add(V(0, 9, 3));
  scene.add(dineLight, dineLight.target);
  const TOP_H = 7.4;
  const TABLE = DINE.clone().add(V(0, 0, 4.5));
  scene.add(table(TABLE, [13, 5], TOP_H, mat(0xffffff, { map: woodTexture({ base: '#b9875a', grain: '#8e6240', seed: 3, lines: 50 }), roughness: 0.6 })));
  const bigPlate = plate(5.2); bigPlate.position.copy(TABLE).add(V(0.4, TOP_H, 0)); scene.add(bigPlate);
  const FINAL_S = 3.4;                               // 最後の大きさ（最初の何倍か）
  const LW = BODY_L * K * FINAL_S, RW = BODY_R * K * FINAL_S;
  const BIG = TABLE.clone().add(V(0.4, TOP_H + 0.2 + RW * 0.92, 0));
  const big = mangaMeat(); big.scale.setScalar(K * FINAL_S); big.position.copy(BIG); scene.add(big);
  big.setColor(COL.done); big.bodyM.clearcoat = 1; big.bodyM.roughness = 0.3;
  big.twine(1e9, 1e9, 0);
  // かじった所：先を平面で切り（clipping）、切り口に年輪（巻いた層）の板を置く
  renderer.localClippingEnabled = true;
  const biteP = new THREE.Plane(V(1, 0, 0), 1e6);
  big.bodyM.clippingPlanes = [biteP];
  const BITE_X = BIG.x - LW + RW * 0.6;
  const capR = RW * Math.sqrt(1 - ((BITE_X - BIG.x) / LW) ** 2);
  const ringTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    const fr = [1, 2.65 / 3.4, 2.0 / 3.4, 1.45 / 3.4, 1 / 3.4];   // 巻いた層の境目（外から）
    fr.forEach((f, i) => {
      g.fillStyle = i === 0 ? '#7a3e1a' : '#9a5a2a';   // 層の焼き目
      g.beginPath(); g.arc(256, 256, 250 * f, 0, Math.PI * 2); g.fill();
      g.fillStyle = i % 2 ? '#f0d3b4' : '#e8c6a2';     // 鶏のひき肉の断面
      g.beginPath(); g.arc(256, 256, 250 * f - (i === 0 ? 16 : 7), 0, Math.PI * 2); g.fill();
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const cap = new THREE.Mesh(new THREE.CircleGeometry(capR, 64), mat(0xffffff, { map: ringTex, roughness: 0.55 }));
  cap.rotation.y = -Math.PI / 2; cap.position.set(BITE_X + 0.01, BIG.y, BIG.z); cap.visible = false; scene.add(cap);
  const crumbs = pieces(24, 0.22, COL.done, { roughness: 0.6 }); scene.add(crumbs);
  const cData = Array.from({ length: 24 }, () => ({ v: V(R.range(-2.2, -0.6), R.range(0.6, 2.2), R.range(-1.2, 1.2)), rot: V(R() * 6, R() * 6, R() * 6) }));
  const bigSpark = sparkles(16, 19); bigSpark.position.copy(BIG).add(V(0, 2.5, 1)); bigSpark.scale.setScalar(3); scene.add(bigSpark);
  const bigSteam = steam(10, 29); bigSteam.position.copy(BIG).add(V(1.5, 0.3, 0.5)); bigSteam.scale.setScalar(1.4);   // 顔にかからないように scene.add(bigSteam);
  const restTag = tag('あと99口', 1.05, { bg: 0xe8453c, fg: 0xffffff });
  restTag.position.copy(DINE).add(V(0, 17.6, 6)); scene.add(restTag);

  // ---------- 段取り ----------
  const T = {
    toPan: [S(2).start, S(2).start + 0.8],
    burn: [S(2).start + 0.8, S(2).start + 3.2],
    cut: S(2).start + 3.3,
    mince: [S(3).start + 0.1, S(3).start + 1.2],
    bones: S(4).start + 0.2,
    wrap: [S(4).start + 1.4, S(4).start + 3.0],
    body: [S(4).start + 2.7, S(4).start + 3.3],
    toPan2: [S(5).start, S(5).start + 0.6],
    shrink: [S(5).start + 0.9, S(5).end + 0.2],
    salt: [S(6).start + 0.1, S(6).start + 0.8],
    knead: [S(6).start + 0.7, S(6).end + 0.3],
    twine: S(7).start + 0.2,
    toOven: S(7).start + 1.4,
    outOven: S(7).start + 3.2,
    unTwine: S(7).start + 3.1,
    bite: S(12).start + 0.1,
  };
  // 巻く（大きくなる）と焼く（色が変わる）を重ねる。0秒博士のように、1段ごとに大きく
  const WRAPS = [
    [S(7).start + 3.3, S(7).end + 0.1, 1.0, 1.45],
    [S(8).start + 0.8, S(8).start + 1.4, 1.45, 2.0],
    [S(9).start, S(9).start + 0.6, 2.0, 2.65],
    [S(9).start + 1.3, S(9).start + 1.9, 2.65, FINAL_S],
  ];
  const BAKES = [[S(8).start, S(8).start + 0.7], [S(8).start + 1.5, S(8).end + 0.1], [S(9).start + 0.7, S(9).start + 1.2], [S(9).start + 2.0, S(9).end + 0.3]];
  const sizeAt = (t) => WRAPS.reduce((s, [a, b, f, to]) => (t >= a ? lerp(f, to, easeOut(seg(t, a, b))) : s), 1);
  const colorAt = (t) => {   // 最後に巻いたら生の色、焼いたらこんがり
    let c = COL.done.clone();
    for (let i = 0; i < WRAPS.length; i++) {
      if (t >= WRAPS[i][0]) c = COL.raw.clone();
      if (t >= BAKES[i][0]) c = COL.raw.clone().lerp(COL.done, smooth(seg(t, ...BAKES[i])));
    }
    return c;
  };
  const GROW = V(1.5, 0, 6.0);
  const layerTags = WRAPS.map((w, i) => {
    const tg = tag(`${i + 2}周め`, [0.45, 0.62, 0.85, 1.1][i], { bg: 0xf08a24, fg: 0xffffff });
    tg.position.copy(GROW).add(V(0, BODY_R * K * w[3] * 2 + 0.6 + i * 0.5, 0.5)); scene.add(tg);
    return tg;
  });
  const growLight = new THREE.PointLight(0xff8a30, 0, 30, 1.2); growLight.position.copy(GROW).add(V(0, 4, 3)); scene.add(growLight);
  const growSteam = steam(14, 37); growSteam.position.copy(GROW).add(V(0, 0.6, 0)); scene.add(growSteam);

  const BAT = BOARD.clone().add(V(0, BTOP + BODY_R * K, 0));
  const panAt = (y) => V(PAN.x, FLOOR + y, PAN.z);
  const IN_OVEN = OVEN.clone().add(V(0, 0.65 + BODY_R * K, 0));
  const B = (x, y, z) => BOARD.clone().add(V(x, y, z));
  const G = (x, y, z) => GROW.clone().add(V(x, y, z));
  const D = (x, y, z) => DINE.clone().add(V(x, y, z));
  const tip = V(BITE_X, BIG.y, BIG.z);
  const cam = shots(camera, [
    [0, B(0.2, 3.6, 11.5), B(0, 1.4, 0), B(0.2, 3.5, 11.0), B(0, 1.35, 0)],
    [S(1).start, B(0.3, 2.6, 8.6), B(0, 0.5, 0), B(0.3, 2.5, 8.2), B(0, 0.5, 0)],
    [S(2).start, V(0, 4.0, 13.0), panAt(0.5), V(0, 3.6, 12.0), panAt(0.5)],
    [T.cut - 0.2, V(0, 2.0, 7.0), panAt(0.32), V(0, 1.9, 6.4), panAt(0.32)],
    [S(3).start, B(0.2, 3.8, 10.5), B(0, 0.6, 0), B(0.2, 3.6, 9.6), B(0, 0.6, 0)],
    [S(5).start, V(0, 3.6, 11.0), panAt(0.5), V(0, 3.3, 10.0), panAt(0.5)],
    [S(6).start, BOWL.clone().add(V(0, 3.6, 9.5)), BOWL.clone().add(V(0, 0.9, 0)), BOWL.clone().add(V(0, 3.4, 8.8)), BOWL.clone().add(V(0, 0.9, 0))],
    [S(7).start, B(0.2, 2.6, 8.4), BAT, B(0.1, 2.4, 7.6), BAT],
    [T.toOven, OVEN.clone().add(V(0, 3.0, 13.5)), OVEN.clone().add(V(0, 1.6, 0)), OVEN.clone().add(V(0, 2.8, 12.2)), OVEN.clone().add(V(0, 1.5, 0))],
    // 巻いて焼いては、カメラを止めて撮る（肉だけが大きくなっていくのが分かるように）
    [T.outOven, G(0.6, 6.0, 22.0), G(0, 2.1, 0), G(0.6, 6.3, 23.5), G(0, 2.3, 0)],
    [S(10).start, D(0.3, 11.5, 36), D(0.3, 9.6, 2), D(0.3, 11.2, 33), D(0.3, 9.8, 2)],
    [S(12).start, tip.clone().add(V(-5.2, 2.0, 7.0)), tip.clone().add(V(0.4, 0, 0)), tip.clone().add(V(-4.6, 1.8, 6.2)), tip.clone().add(V(0.4, 0, 0))],
    [S(13).start - 0.1, D(0.3, 11.0, 34), D(0.3, 10.2, 2), D(0.3, 11.6, 37), D(0.3, 10.6, 2)],
  ]);

  // 食べる人の動き
  ym.blinks(0, end);
  ym.expr(S(10).start, { smile: 1 });
  ym.turn('spine', S(11).start);
  ym.turn('spine', S(11).start + 0.6, { pitch: 0.3 });
  ym.expr(S(11).start, { smile: 1, open: 0.7 });
  ym.expr(T.bite, { smile: 0.6, open: 1 });
  ym.expr(T.bite + 0.25, { smile: 1, open: 0 });
  ym.turn('spine', T.bite + 0.6, { pitch: 0.05 });
  ym.talk(T.bite + 0.4, end - 0.2, 5, 0.5);   // もぐもぐ

  function update(t) {
    sv.flame(t, (t > T.toPan[1] && t < S(3).start) || (t > T.toPan2[1] && t < S(6).start) ? 1 : 0);
    // あこがれ（光る肉の幻）
    {
      const k = pop(t, 0.0, S(1).start - 0.2, 0.5);
      ghost.visible = k > 0.001;
      ghost.position.copy(BOARD).add(V(0, 2.0 + Math.sin(t * 2) * 0.08, -0.3));
      ghost.rotation.set(0.15, Math.sin(t * 0.8) * 0.2, 0.08);
      ghost.scale.setScalar(0.55 * k);
      ghostSpark.position.copy(ghost.position);
      ghostSpark.update(((t * 0.5) % 1) * (t < S(1).start ? 1 : 0));
    }
    // かたまり → フライパンで黒こげ → 断面
    {
      const k = seg(t, ...T.toPan);
      chunk.visible = t < T.cut;
      chunk.position.copy(arc(BOARD.clone().add(V(0, BTOP + 0.5 * K, 0)), panAt(0.5 * K), easeInOut(k), 1.4));
      const b = smooth(seg(t, ...T.burn));
      chunk.material.color.copy(COL.raw).lerp(COL.seared, clamp(b * 2)).lerp(COL.burnt, clamp(b * 2 - 1));
      smoke.update(t, t > T.burn[0] && t < S(3).start ? 1.6 * b : 0);
      cut.visible = t >= T.cut && t < S(3).start;
      cut.position.copy(panAt(0.5 * K));
      const o = easeOut(seg(t, T.cut + 0.3, T.cut + 1.1));
      cutFront.position.set(0, o * 0.25, 0.375 + o * 1.0);
      cutFront.material.opacity = 1 - smooth(clamp(o * 1.4 - 0.3));
      cutFront.visible = o < 0.99;
      crustTag.position.copy(panAt(0.5 * K)).add(V(-0.4, 0.58, 0.4));
      rawTag.position.copy(panAt(0.5 * K)).add(V(0.35, -0.01, 0.4));
      crustTag.scale.setScalar(pop(t, T.cut + 1.0, S(3).start - 0.3));
      rawTag.scale.setScalar(pop(t, T.cut + 1.6, S(3).start - 0.3));
    }
    // ひき肉の山 → 骨のまわりに巻く
    {
      const appear = seg(t, ...T.mince), wrap = seg(t, ...T.wrap);
      const show = t >= T.mince[0] && t < T.body[1];
      mData.forEach((d, i) => {
        if (!show || appear < d.dl * 0.8) { place(mince, i, V(0, -5, 0), d.rot, 0); return; }
        const s = Math.min(1, (appear - d.dl * 0.8) * 5);
        const p0 = BOARD.clone().add(V(0, BTOP + 0.08, 0)).add(d.pile);
        const p1 = BAT.clone().add(d.onBody);
        const w = easeInOut(clamp(wrap * 1.5 - d.dl * 0.5));
        place(mince, i, arc(p0, p1, w, 0.6), d.rot, s);
      });
      mince.instanceMatrix.needsUpdate = true;
    }
    // マンガ肉：置き場所・大きさ・色
    {
      let p = BAT.clone(), sc = 1, vis = false, col = COL.raw, bodyOn = 1, bonesOn = 1, size = 1, ry = 0;
      if (t >= T.bones && t < T.toPan2[0]) {
        vis = true; bodyOn = smooth(seg(t, ...T.body));
        bonesOn = pop(t, T.bones);
      } else if (t >= T.toPan2[0] && t < S(6).start) {
        vis = true;
        p = arc(BAT, panAt(BODY_R * K * 0.8), easeInOut(seg(t, ...T.toPan2)), 1.2);
        const sh = smooth(seg(t, ...T.shrink));
        sc = 1 - 0.28 * sh;
        col = COL.raw.clone().lerp(COL.seared, sh * 0.6);
      } else if (t >= S(7).start && t < T.toOven) {
        vis = true;
      } else if (t >= T.toOven && t < T.outOven) {
        vis = true; p = IN_OVEN.clone();
        col = COL.raw.clone().lerp(COL.done, smooth(seg(t, T.toOven + 0.3, T.outOven - 0.2)));
      } else if (t >= T.outOven && t < S(10).start) {
        vis = true; size = sizeAt(t); col = colorAt(t); ry = 0.85;
        p = GROW.clone().add(V(0, BODY_R * K * size * 0.95, 0));
      }
      mm.visible = vis;
      mm.position.copy(p);
      mm.scale.setScalar(K * size);
      mm.rotation.set(0, ry, 0);
      mm.body.visible = bodyOn > 0.01;
      mm.body.scale.set(BODY_L * sc * Math.max(0.01, bodyOn), BODY_R * sc * Math.max(0.01, bodyOn), BODY_R * sc * Math.max(0.01, bodyOn));
      mm.bones.forEach((b) => b.scale.setScalar(Math.max(0.0001, bonesOn)));
      mm.setColor(col);
      mm.bodyM.clearcoat = t >= T.outOven ? 0.9 : 0.5;
      mm.twine(T.twine, T.unTwine, t);
      // 縮んで、ぼろぼろ外れる（かけらがフライパンへ落ちる）
      const sh = seg(t, ...T.shrink);
      if (t >= T.shrink[0] && t < S(6).start) {
        mData.forEach((d, i) => {
          if (i % 4) { place(mince, i, V(0, -5, 0), d.rot, 0); return; }
          const q = clamp(sh * 1.6 - d.dl * 0.6);
          const from = panAt(BODY_R * K * 0.8).add(d.onBody.clone().multiplyScalar(0.8));
          const to = panAt(0.06).add(d.fall);
          place(mince, i, q > 0 ? arc(from, to, easeIn(q), 0.3) : from, d.rot, q > 0 ? 1.2 : 0);
          mince.setColorAt(i, COL.raw.clone().lerp(COL.seared, 0.6));
        });
        mince.instanceMatrix.needsUpdate = true; mince.instanceColor.needsUpdate = true;
      }
      panSteam.update(t, t > T.toPan2[1] && t < S(6).start ? 0.8 : 0);
      // 巻いて焼いて：焼いている間はオレンジの光と湯気、巻くたびに「〇周め」
      const baking = BAKES.some(([a, b]) => t >= a && t < b);
      growLight.intensity = baking ? 12 : 0;
      growLight.position.copy(GROW).add(V(0, 2 + size * 1.2, 2 + size));
      growSteam.scale.setScalar(size * 0.9);
      growSteam.update(t, baking ? 1.2 : 0);
      layerTags.forEach((tg, i) => tg.scale.setScalar(pop(t, WRAPS[i][0] + 0.1, (WRAPS[i + 1] ? WRAPS[i + 1][0] : S(10).start) - 0.15)));
    }
    // ボウルで塩を入れて練る
    {
      const on = t >= S(6).start && t < S(7).start;
      knead.visible = on;
      const k = seg(t, ...T.knead);
      const sq = Math.sin(k * Math.PI * 7) * (k > 0 && k < 1 ? 1 : 0);
      knead.position.copy(BOWL).add(V(0, 0.75 + sq * 0.05, 0));
      knead.scale.set(1 + sq * 0.15, 0.55 - sq * 0.1, 1 - sq * 0.1);
      knead.rotation.y = k * 4;
      knead.material.color.copy(COL.raw).lerp(new THREE.Color(0xf6c6bd), smooth(k));
      sData.forEach((d, i) => {
        const q = clamp((seg(t, ...T.salt) - d.dl * 0.5) * 2);
        place(salt, i, BOWL.clone().add(V(d.x, lerp(2.4, 1.15, easeIn(q)), d.z)), V(q * 3, q * 2, 0), on && q > 0 && q < 1 ? 1 : 0);
      });
      salt.instanceMatrix.needsUpdate = true;
      tags.salt.scale.setScalar(pop(t, S(6).start + 0.9, S(7).start - 0.3));
    }
    // オーブン（1周め）
    {
      const on = t >= T.toOven && t < T.outOven;
      ovenIn.emissiveIntensity = on ? 0.55 + 0.08 * Math.sin(t * 5) : 0;
      ovenLight.intensity = on ? 6 : 0;
      tags.oven.scale.setScalar(pop(t, T.toOven + 0.3, T.toOven + 1.3));
      tags.core.scale.setScalar(pop(t, T.toOven + 1.4, T.outOven - 0.15));
      const pk = easeOut(seg(t, T.toOven + 1.3, T.toOven + 1.7));
      probe.visible = t >= T.toOven + 1.3 && t < T.outOven;
      probe.position.copy(IN_OVEN).add(V(0.2, lerp(1.6, BODY_R * K * 0.2, pk), 0.1));
      probe.rotation.z = -0.35;
    }
    // あこがれの大きさ：ガブッ → 年輪 → あと99口
    {
      const bitten = t >= T.bite;
      biteP.constant = bitten ? -BITE_X : 1e6;
      cap.visible = bitten;
      const ck = seg(t, T.bite, T.bite + 0.6);
      cData.forEach((d, i) => place(crumbs, i, tip.clone().add(d.v.clone().multiplyScalar(easeOut(ck))).add(V(0, -3 * ck * ck, 0)), d.rot, ck > 0 && ck < 1 ? 1 : 0));
      crumbs.instanceMatrix.needsUpdate = true;
      bigSpark.update(seg(t, S(10).start + 0.2, S(11).start));
      bigSteam.update(t, t >= S(10).start ? 0.6 : 0);
      restTag.scale.setScalar(pop(t, S(13).start + 0.2));
    }
    plSteam.update(t, 0);
    spark.update(0);

    ym.update(t);
    const tgt = cam(t);
    st.focusOn(tgt);
  }

  return { scene, camera, update, render: st.render };
}
