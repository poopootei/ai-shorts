// 「雲のパンケーキ」（channels/cooking 20261128-003）の舞台。料理の型の試作：架空の材料を本物の技で。
// 雲（架空）を、スフレパンケーキの本物の手順と理屈（卵白の泡、弱火と蒸し焼き）で焼く。
// 理屈は「拡大」の画（水の粒・泡の膜・泡が割れる）で見せる。最後に、軽すぎて浮き、窓から出ていく。
//   S0 雲をちぎってきた S1 パンケーキを作る / S2 フライパンで消えた S3 雲は水の粒 / S4 泡を閉じこめる物 S5 卵白 S6 泡の膜
//   S7 砂糖・泡立て・雲を混ぜて焼く S8 ぺちゃんこ / S9 強火だと泡が割れる / S10 弱火・水・ふた / S11 ふたを開けると
//   S12 あれ？ S13 浮いてる
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, rng, cues,
  setupStage, place, steam, sparkles, mat, glossy, loadFont, tag, shots, arc, pop, backOut,
} from './kit/core.js';
import { kitchen, stove, pan, plate, bowl, stream } from './kit/kitchen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

const PAN = V(0, 0.4, 0), FLOOR = PAN.y + 0.12;
const BOWL = V(-3.6, 0, 0.8);
const CPLATE = V(2.5, 0, 2.6);
const WIN = V(1.5, 5.2, -5.96);                 // 窓（奥の壁）
const MICRO = V(40, 5, 0);                      // 「拡大」の画の置き場所
const TOWN = V(200, 0, 0);                      // 外（家と空。オチ）

/** 雲（白い玉の集まり）。puff(t) でふわふわ動く */
function cloud(seed = 1, n = 11) {
  const g = new THREE.Group();
  const r = rng(seed);
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: new THREE.Color(0xdfe9ff), emissiveIntensity: 0.25, transparent: true });
  const balls = [];
  for (let i = 0; i < n; i++) {
    const s = r.range(0.28, 0.5) * (i === 0 ? 1.3 : 1);
    const b = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m);
    const p = V(r.range(-0.75, 0.75), r.range(-0.12, 0.3) * (1 - Math.abs(i / n - 0.5)), r.range(-0.35, 0.35));
    b.position.copy(p); b.scale.setScalar(s);
    g.add(b); balls.push({ b, p, s, ph: r() * 6 });
  }
  g.mat = m;
  g.puff = (t) => balls.forEach((o) => o.b.scale.setScalar(o.s * (1 + 0.05 * Math.sin(t * 2.2 + o.ph))));
  return g;
}

/** 泡立て器（持ち手が +Y） */
function whisk() {
  const g = new THREE.Group();
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.4, 16), mat(0xe8e2d6, { roughness: 0.4 }));
  h.position.y = 1.55;
  g.add(h);
  const wm = mat(0xd7dbe0, { metalness: 0.8, roughness: 0.25 });
  for (let i = 0; i < 6; i++) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.014, 6, 32, Math.PI), wm);
    w.rotation.set(0, (i / 6) * Math.PI, Math.PI);
    w.scale.set(1, 2.4, 1);
    w.position.y = 0.85;
    g.add(w);
  }
  return g;
}

/** ふくらんだパンケーキ（上がこんがり）。高さ h */
function pancake(r = 0.85, h = 0.6) {
  const g = new THREE.Group();
  // 横は丸くふくらみ、上下の角は丸い（スフレパンケーキ）。上と下はこんがり
  const pts = [], rc = h * 0.42;
  for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI / 2; pts.push(new THREE.Vector2(r - rc + Math.cos(a) * rc, rc + Math.sin(a) * rc)); }
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push(new THREE.Vector2(r - rc + Math.cos(a) * rc * 1.04, h - rc + Math.sin(a) * rc)); }
  pts.unshift(new THREE.Vector2(0.001, 0)); pts.push(new THREE.Vector2(0.001, h));
  const side = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), mat(0xf7e9c8, { roughness: 0.85 }));
  const top = new THREE.Mesh(new THREE.SphereGeometry(r - rc * 0.55, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xcf8f46, { roughness: 0.55 }));
  top.scale.y = 0.16; top.position.y = h - 0.035;
  const bot = new THREE.Mesh(new THREE.CircleGeometry(r - rc * 0.6, 48), mat(0xb97836, { roughness: 0.6 }));
  bot.rotation.x = Math.PI / 2; bot.position.y = 0.004;
  g.add(side, top, bot);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export async function build({ renderer, timing, W, H }) {
  const { S, end } = cues(timing);
  await loadFont('NotoSansJP-Black.otf');
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  camera.far = 400; camera.updateProjectionMatrix();   // 外の空（半径 150）まで描く
  kitchen(scene);
  const R = rng(20261128003);

  // ---------- 窓（空） ----------
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#5aa7ef'); gr.addColorStop(1, '#bfe2ff');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [x, y, s] of [[60, 170, 30], [90, 160, 38], [125, 172, 28], [190, 80, 22], [212, 74, 28], [236, 84, 20]]) { g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.2), new THREE.MeshBasicMaterial({ map: tex }));
    sky.position.copy(WIN); scene.add(sky);
    const fm = mat(0xf4f1ea, { roughness: 0.5 });
    for (const [w, h, x, y] of [[3.9, 0.18, 0, 1.68], [3.9, 0.18, 0, -1.68], [0.18, 3.5, -1.88, 0], [0.18, 3.5, 1.88, 0], [0.1, 3.2, 0, 0]]) {
      const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.16, 2, 0.04), fm);
      b.position.copy(WIN).add(V(x, y, 0.08)); b.castShadow = true; scene.add(b);
    }
  }

  // ---------- 道具 ----------
  const sv = stove(); scene.add(sv);
  const pn = pan(1.6); pn.position.copy(PAN); pn.rotation.y = Math.PI; scene.add(pn);   // 持ち手は左（お皿とぶつけない）
  const cp = plate(1.1); cp.position.copy(CPLATE); scene.add(cp);
  const bw = bowl(1.0, 0xf1ede6, 0xf4efd8); bw.position.copy(BOWL); scene.add(bw);
  bw.surface.material.transparent = true; bw.surface.material.opacity = 0.75;
  const wk = whisk(); scene.add(wk);
  const foam = new THREE.Mesh(new THREE.SphereGeometry(0.88, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfffdf7, { roughness: 0.9 }));
  foam.position.copy(BOWL).add(V(0, 0.5, 0)); scene.add(foam);
  const sugarCup = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.45, 32), glossy(0xf4f4f4, { roughness: 0.2 }));
  scene.add(sugarCup);
  const sugarStream = stream(0xffffff); scene.add(sugarStream);
  const waterCup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.4, 32), glossy(0xbfe0ff, { roughness: 0.05, transparent: true, opacity: 0.7 }));
  scene.add(waterCup);
  const waterStream = stream(0xbfe0ff); scene.add(waterStream);
  const batterStream = stream(0xfaf3e2); scene.add(batterStream);
  // 雲（1つ目は消える。2つ目は卵白に混ぜる）
  const cl1 = cloud(3); scene.add(cl1);
  const cl2 = cloud(7, 9); scene.add(cl2);
  // フライパンの中：焼く生地（ふくらんだ山）と、仕上がったパンケーキ
  const batter = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfaf3e2, { roughness: 0.85 }));
  batter.castShadow = true; scene.add(batter);
  const cakes = new THREE.Group();
  const pc1 = pancake(0.85, 0.5), pc2 = pancake(0.8, 0.46);
  pc2.position.y = 0.53; pc2.rotation.y = 0.5;
  const butterPat = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.12, 0.26, 3, 0.04), glossy(0xf7e08a, { roughness: 0.3 }));
  butterPat.position.y = 1.06; butterPat.rotation.y = 0.4;
  cakes.add(pc1, pc2, butterPat); scene.add(cakes);
  // ふた（ガラス）
  const lid = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.75, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.28, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }));
  dome.scale.y = 0.5;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mat(0x2a2a2e));
  knob.position.y = 0.9;
  lid.add(dome, knob); scene.add(lid);
  const panSteam = steam(14, 5); panSteam.position.set(PAN.x, FLOOR, PAN.z); scene.add(panSteam);
  const burst = steam(16, 8); burst.position.set(PAN.x, FLOOR, PAN.z); scene.add(burst);
  const spark = sparkles(14, 9); spark.position.set(PAN.x, FLOOR + 1.0, PAN.z); scene.add(spark);

  // ---------- 拡大の画 ----------
  const micro = new THREE.Group(); micro.position.copy(MICRO); scene.add(micro);
  const backdropMat = new THREE.MeshBasicMaterial({ color: 0x1d3a6b });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), backdropMat);
  backdrop.position.z = -6; micro.add(backdrop);
  const microLight = new THREE.PointLight(0xffffff, 40, 30, 1.5); microLight.position.set(2, 3, 6); micro.add(microLight);
  const ND = 60;
  const dropsM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 24, 16), glossy(0xbfe3ff, { roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85 }), ND);
  dropsM.frustumCulled = false; micro.add(dropsM);
  const dData = Array.from({ length: ND }, () => ({ p: V(R.range(-1.6, 1.6), R.range(-2.6, 2.6), R.range(-2, 1)), s: R.range(0.5, 1.3), ph: R() * 6 }));
  const NBB = 24;
  const bubbleMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, roughness: 0.05, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.3, depthWrite: false, side: THREE.DoubleSide });
  const bubblesM = [];
  for (let i = 0; i < NBB; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), bubbleMat);
    const col = i % 4, row = Math.floor(i / 4);
    const p = V((col - 1.5) * 0.95 + (row % 2) * 0.47 + R.range(-0.08, 0.08), (row - 2.5) * 0.82 + R.range(-0.08, 0.08), R.range(-0.3, 0.3));
    b.position.copy(p); micro.add(b);
    bubblesM.push({ b, p, s: R.range(0.42, 0.55), pop: R.range(0, 1.4) });
  }
  // 泡の膜（たんぱく質）を、泡のまわりの細い輪で見せる
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9 });
  const rings = bubblesM.map(({ b }) => { const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 48), ringMat); b.add(r); return r; });
  const tags = {
    drop: tag('雲を拡大：小さな水の粒', 0.13, { bg: 0xffffff }),
    film: tag('たんぱく質の膜が泡を包む', 0.13, { bg: 0xffd447 }),
    pop: tag('強火：泡がふくらんで割れる', 0.13, { bg: 0xe8453c, fg: 0xffffff }),
    low: tag('弱火で蒸し焼き', 0.15, { bg: 0xffffff }),
  };
  for (const k of ['drop', 'film', 'pop']) { tags[k].position.copy(MICRO).add(V(0, 1.05, 2.6)); scene.add(tags[k]); }
  tags.low.position.set(PAN.x, FLOOR + 1.75, PAN.z + 1.4); scene.add(tags.low);

  // ---------- 外：家ほどの入道雲 → 空の雲ぜんぶ（オチ。2026-11-28） ----------
  {
    const c = document.createElement('canvas'); c.width = 16; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#3d8fe0'); gr.addColorStop(0.5, '#8cc6f5'); gr.addColorStop(1, '#dff0fc');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }));
    sky.position.copy(TOWN); scene.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(140, 64), mat(0x86a95a, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.copy(TOWN).add(V(0, 0.01, 0)); scene.add(ground);
  }
  const house = (p, w, h, d, wall, roof) => {
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.2), mat(wall, { roughness: 0.8 })); b.position.y = h / 2;
    const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.6, 4), mat(roof, { roughness: 0.6 }));
    r.position.y = h + h * 0.3; r.rotation.y = Math.PI / 4; r.scale.set(1, 1, d / w);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.18, h * 0.45), mat(0x7a4e2e)); door.position.set(-w * 0.2, h * 0.225, d / 2 + 0.01);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.25, h * 0.25), mat(0xbfe2ff, { roughness: 0.1 })); win.position.set(w * 0.2, h * 0.55, d / 2 + 0.01);
    g.add(b, r, door, win);
    return g;
  };
  house(TOWN.clone(), 6, 5, 5, 0xf6efe2, 0xc2563c);   // パンケーキを焼いた家
  const town = [[-11, -6, 0xeee6d6, 0x4d6fa8], [10, -16, 0xf1e1c6, 0x6a8a3e], [-20, -18, 0xf6efe2, 0xb84a3a], [18, -6, 0xe9e2d8, 0x8a5a3a],
    [-8, -22, 0xf2e9da, 0x3d6a8c], [24, -24, 0xf6efe2, 0xc2563c], [-28, -8, 0xeee6d6, 0x6a8a3e], [3, -30, 0xf1e1c6, 0xb84a3a]];
  town.forEach(([x, z, w, r], i) => house(TOWN.clone().add(V(x, 0, z)), 5 + (i % 3), 4 + (i % 2), 5, w, r));
  // 家ほどの入道雲と、それを焼いた大きなパンケーキ
  const GIANT = TOWN.clone().add(V(7.5, 0, -3));
  const bigCloud = cloud(17, 14); bigCloud.position.copy(GIANT).add(V(0, 8, 0)); bigCloud.scale.setScalar(5.5); scene.add(bigCloud);
  const giant = new THREE.Group(); giant.position.copy(GIANT); scene.add(giant);
  for (let i = 0; i < 3; i++) { const pc = pancake(0.85, 0.5); pc.position.y = i * 0.53; pc.rotation.y = i * 0.7; giant.add(pc); }
  const gb = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.12, 0.26, 3, 0.04), glossy(0xf7e08a, { roughness: 0.3 })); gb.position.y = 1.6; giant.add(gb);
  const giantSpark = sparkles(16, 31); giantSpark.position.copy(GIANT).add(V(0, 6, 2)); giantSpark.scale.setScalar(6); scene.add(giantSpark);
  const giantSteam = steam(14, 33); giantSteam.position.copy(GIANT).add(V(0, 7, 0)); giantSteam.scale.setScalar(4); scene.add(giantSteam);
  // 空の雲（あとで、ぜんぶパンケーキに）
  const SKY_N = 16;
  const skyItems = Array.from({ length: SKY_N }, (_, i) => {
    const p = TOWN.clone().add(V(R.range(-14, 18), R.range(14, 40), R.range(-30, -6)));
    const c = cloud(40 + i, 9); c.position.copy(p); c.scale.setScalar(R.range(2.2, 3.6)); scene.add(c);
    const pk = new THREE.Group(); const n = 1 + (i % 3);
    for (let k = 0; k < n; k++) { const pc = pancake(0.85, 0.5); pc.position.y = k * 0.53; pc.rotation.y = k * 0.9; pk.add(pc); }
    const bt = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.12, 0.26, 3, 0.04), glossy(0xf7e08a, { roughness: 0.3 })); bt.position.y = n * 0.53 + 0.05; pk.add(bt);
    pk.position.copy(p); scene.add(pk);
    return { c, pk, p, s: c.scale.x * 0.95, dl: R() * 1.6, ph: R() * 6, tilt: R.range(-0.25, 0.25) };
  });

  // ---------- 段取り ----------
  const T = {
    toPan: [S(2).start, S(2).start + 0.9],
    vanish: [S(2).start + 1.0, S(2).start + 2.4],
    whiskA: [S(5).start - 0.2, S(6).start + 0.3],
    sugar: [1e9, 1e9 + 1],   // 砂糖は、オチを足したので読まない
    whiskB: [S(7).start - 0.3, S(7).start + 0.6],
    fold: [S(7).start - 0.2, S(7).start + 0.6],
    pour: [S(7).start + 0.7, S(7).start + 1.2],
    flat: [S(7).start + 1.3, S(7).end + 0.2],
    pour2: [S(9).start - 0.1, S(9).start + 0.4],
    water: [S(9).start + 0.9, S(9).start + 1.6],
    lidOn: [S(9).start + 1.9, S(9).start + 2.6],
    lidOff: [S(10).start, S(10).start + 0.6],
    rise: 1e9,
    fly: [1e9, 1e9 + 1],   // 使わない（Infinity だと seg が NaN になる）
  };
  const MC = (t) => [t, MICRO.clone().add(V(0, 0, 8.2)), MICRO, MICRO.clone().add(V(0, 0, 7.2)), MICRO];
  const panAt = (y = 0.6) => V(PAN.x, FLOOR + y, PAN.z);
  const cam = shots(camera, [
    [0, V(2.7, 1.9, 7.4), CPLATE.clone().add(V(0, 0.9, 0)), V(2.65, 1.85, 7.0), CPLATE.clone().add(V(0, 0.9, 0))],
    [S(0).start, V(2.65, 1.85, 7.0), CPLATE.clone().add(V(0, 0.9, 0)), V(2.0, 3.1, 10.6), V(1.6, 1.5, 1.0)],
    [S(1).start, V(2.0, 3.1, 10.6), V(1.6, 1.5, 1.0), V(1.8, 2.9, 10.0), V(1.5, 1.2, 1.1)],
    [S(2).start, V(0.6, 2.7, 6.4), panAt(0.5), V(0.4, 2.4, 5.6), panAt(0.4)],
    MC(S(3).start),
    [S(4).start, BOWL.clone().add(V(0, 3.0, 5.4)), BOWL.clone().add(V(0, 0.6, 0)), BOWL.clone().add(V(0, 2.8, 4.8)), BOWL.clone().add(V(0, 0.6, 0))],
    MC(S(6).start),
    [S(7).start - 0.3, BOWL.clone().add(V(0, 3.0, 5.2)), BOWL.clone().add(V(0, 0.7, 0)), BOWL.clone().add(V(0.4, 2.8, 4.8)), BOWL.clone().add(V(0.2, 0.7, 0))],
    [T.pour[0], V(-0.3, 2.4, 5.6), panAt(0.4), V(0, 1.9, 4.4), panAt(0.2)],
    MC(S(8).start),
    [S(9).start, V(0, 3.0, 6.6), panAt(0.6), V(0, 2.8, 6.0), panAt(0.6)],
    [S(10).start, V(0, 2.4, 6.0), panAt(0.6), V(0, 2.2, 5.4), panAt(0.6)],
    [S(11).start, TOWN.clone().add(V(3.5, 7, 42)), TOWN.clone().add(V(3.5, 6.5, 0)), TOWN.clone().add(V(3.5, 7.5, 38)), TOWN.clone().add(V(3.5, 7.0, 0))],
    [S(12).start, TOWN.clone().add(V(3.5, 7.5, 38)), TOWN.clone().add(V(3.5, 7.0, 0)), TOWN.clone().add(V(2.5, 12, 80)), TOWN.clone().add(V(2.5, 19, 0))],
    [S(12).start + 3.0, TOWN.clone().add(V(2.5, 12, 80)), TOWN.clone().add(V(2.5, 19, 0)), TOWN.clone().add(V(2.5, 12.5, 82)), TOWN.clone().add(V(2.5, 19.5, 0))],
  ]);

  function update(t) {
    sv.flame(t, t < S(8).start ? 1 : t < S(9).start ? 0 : t < S(10).start ? 0.3 : 0);
    // 雲1：お皿でふわふわ → フライパンへ → じゅっと消える
    {
      cl1.puff(t);
      const k = seg(t, ...T.toPan), v = seg(t, ...T.vanish);
      cl1.position.copy(arc(CPLATE.clone().add(V(0, 0.75 + Math.sin(t * 1.5) * 0.06, 0)), panAt(0.45), easeInOut(k), 1.2));
      cl1.scale.setScalar(0.85 * (1 - easeIn(v)) + 0.0001);
      cl1.visible = v < 1;
      burst.update(t, Math.sin(Math.PI * seg(t, T.vanish[0], T.vanish[1] + 0.8)) * 2.2);
    }
    // 卵白を泡立てる（泡が育つ）・砂糖・雲を混ぜる・フライパンへ流す
    {
      const wkOn = (t > T.whiskA[0] && t < T.whiskA[1]) || (t > T.whiskB[0] && t < T.fold[1]);
      wk.visible = wkOn;
      const a = t * 14;
      wk.position.copy(BOWL).add(V(Math.cos(a) * 0.25, 0.35, Math.sin(a) * 0.18));
      wk.rotation.set(0.25 * Math.sin(a), 0, 0.3);
      const grow = easeOut(seg(t, ...T.whiskA)) * 0.75 + easeOut(seg(t, ...T.whiskB)) * 0.25;
      const poured = seg(t, ...T.pour);
      foam.scale.set(0.95, Math.max(0.01, grow * 0.8 * (1 - poured * 0.9)), 0.95);
      foam.visible = grow > 0.01;
      bw.surface.visible = grow < 0.3;
      bw.rotation.z = -Math.sin(Math.PI * poured) * 0.0;
      const sk = seg(t, ...T.sugar);
      sugarCup.visible = sk > 0 && sk < 1;
      const over = BOWL.clone().add(V(0.6, 1.9, 0));
      sugarCup.position.copy(over); sugarCup.rotation.z = Math.sin(Math.PI * sk) * 1.8;
      sugarStream.set(over.clone().add(V(-0.25, 0, 0)), BOWL.clone().add(V(0.15, 0.7, 0)), sk > 0.15 && sk < 0.85 ? 0.04 : 0);
      // 雲2：窓のほうから、ボウルに入って混ざる
      cl2.puff(t);
      const fk = seg(t, ...T.fold);
      cl2.visible = t > S(7).start && fk < 1;
      cl2.position.copy(arc(BOWL.clone().add(V(2.2, 2.4, -1)), BOWL.clone().add(V(0, 0.9, 0)), easeInOut(clamp(fk * 1.6)), 0.4));
      cl2.scale.setScalar(0.6 * (1 - smooth(clamp(fk * 1.6 - 0.6))) + 0.0001);
      batterStream.set(panAt(3.2).add(V(-0.3, 0, 0)), panAt(0.3), poured > 0.1 && poured < 0.9 ? 0.16 : 0);   // 上のボウルから流す（ボウルは画の外）
    }
    // フライパンの生地：ふくらむ → しぼむ（強火）。作り直し → 蒸し焼き → ふるふる → 浮く
    {
      const g1 = easeOut(seg(t, T.pour[0] + 0.2, T.pour[1] + 0.3));
      const fl = easeInOut(seg(t, ...T.flat));
      const g2 = easeOut(seg(t, ...T.pour2));
      let sy = 0, sr = 0;
      if (t < S(9).start - 0.2) { sy = g1 * lerp(0.7, 0.13, fl); sr = g1 * lerp(1.0, 1.2, fl); }
      else if (t < T.lidOff[0]) { sy = g2 * lerp(0.7, 0.95, seg(t, T.lidOn[1], T.lidOff[0])); sr = g2; }
      batter.visible = sy > 0.01 && t < T.lidOff[0];
      batter.scale.set(sr, sy, sr);
      batter.position.copy(panAt(0));
      batter.material.color.setHex(fl > 0.5 && t < S(9).start ? 0xe9c58a : 0xfaf3e2);
      // 仕上がり
      cakes.visible = t >= T.lidOff[0];
      const wob = seg(t, T.lidOff[0] + 0.3, S(11).start);
      const jig = Math.sin(wob * Math.PI * 9) * (1 - wob) * 0.12;
      cakes.scale.set(1 - jig * 0.5, 1 + jig, 1 - jig * 0.5);
      const up = easeIn(seg(t, T.rise, T.rise + 0.6)) * 0.25;
      const fk = seg(t, ...T.fly);
      const base = panAt(0.02 + up);
      const p = base.clone().lerp(WIN.clone().add(V(0, -0.3, 0.3)), easeInOut(fk));
      p.x += Math.sin(fk * Math.PI * 2) * 0.4 * fk;
      cakes.position.copy(p);
      cakes.rotation.set(Math.sin(t * 2.2) * 0.12 * seg(t, T.rise, T.rise + 0.5), t * 0.6 * seg(t, ...T.fly), Math.sin(t * 1.7) * 0.1 * seg(t, T.rise, T.rise + 0.5));
      cakes.visible = cakes.visible && fk < 0.995;
      const shrink = 1 - 0.35 * smooth(clamp(fk * 1.2 - 0.2));
      cakes.scale.multiplyScalar(shrink);
      spark.update(seg(t, S(10).start + 0.6, S(11).start));
      // 水・ふた
      const wkk = seg(t, ...T.water);
      waterCup.visible = wkk > 0 && wkk < 1;
      const wOver = panAt(1.6).add(V(0.9, 0, 0.3));
      waterCup.position.copy(wOver); waterCup.rotation.z = Math.sin(Math.PI * wkk) * 1.7;
      waterStream.set(wOver.clone().add(V(-0.2, 0, 0)), panAt(0.05).add(V(0.9, 0, 0.3)), wkk > 0.2 && wkk < 0.8 ? 0.035 : 0);
      const on = easeOut(seg(t, ...T.lidOn)), off = easeIn(seg(t, ...T.lidOff));
      lid.visible = on > 0 && off < 1;
      lid.position.copy(panAt(0.05)).add(V(lerp(2.2, 0, on) + off * 2.4, lerp(1.6, 0, on) + off * 1.4, 0));
      lid.rotation.z = lerp(0.5, 0, on) - off * 0.5;
      panSteam.update(t, t > T.water[0] && t < T.lidOff[1] + 0.6 ? 1 : 0.15 * (t > T.pour[1] && t < S(9).start ? 1 : 0));
      tags.low.scale.setScalar(pop(t, T.lidOn[1], S(10).start - 0.2));
    }
    // 拡大の画
    {
      const dropsOn = t >= S(3).start && t < S(4).start;
      dData.forEach((d, i) => place(dropsM, i, d.p.clone().add(V(Math.sin(t * 0.8 + d.ph) * 0.1, Math.cos(t * 0.6 + d.ph) * 0.12, 0)), V(0, 0, 0), dropsOn ? d.s : 0));
      dropsM.instanceMatrix.needsUpdate = true;
      const filmOn = t >= S(6).start && t < S(7).start, popOn = t >= S(8).start && t < S(9).start;
      backdropMat.color.setHex(popOn ? 0x6b2418 : 0x1d3a6b);
      bubblesM.forEach((o, i) => {
        let s = o.s;
        if (popOn) {
          const k = t - S(8).start - 0.4;
          s *= 1 + 0.25 * smooth(clamp(k / (0.5 + o.pop * 0.8)));
          if (k > 0.5 + o.pop * 0.8) s = 0;
        }
        o.b.visible = (filmOn || popOn) && s > 0;
        o.b.scale.setScalar(Math.max(0.0001, s));
        o.b.position.copy(o.p).add(V(Math.sin(t + i) * 0.02, Math.cos(t * 1.3 + i) * 0.02, 0));
        rings[i].visible = filmOn;
      });
      tags.drop.scale.setScalar(pop(t, S(3).start + 0.3, S(4).start - 0.3));
      tags.film.scale.setScalar(pop(t, S(6).start + 0.5, S(7).start - 0.3));
      tags.pop.scale.setScalar(pop(t, S(8).start + 0.3, S(9).start - 0.3));
    }

    // 外：家ほどの入道雲を焼く → 空の雲が、ぜんぶパンケーキに
    {
      const bake = seg(t, S(11).start + 1.2, S(11).start + 2.2);
      bigCloud.puff(t);
      bigCloud.visible = bake < 1;
      bigCloud.scale.setScalar(5.5 * (1 - easeIn(bake)) + 0.0001);
      const gk = easeOut(seg(t, S(11).start + 1.5, S(11).start + 2.4));
      giant.visible = gk > 0;
      const gw = Math.sin(seg(t, S(11).start + 2.4, S(11).start + 3.6) * Math.PI * 5) * (1 - seg(t, S(11).start + 2.4, S(11).start + 3.6)) * 0.08;
      giant.scale.set(5 * gk * (1 - gw * 0.5), 5 * gk * (1 + gw), 5 * gk * (1 - gw * 0.5));
      giantSpark.update(seg(t, S(11).start + 2.0, S(11).start + 3.2));
      giantSteam.update(t, t > S(11).start + 2.0 ? 1 : 0);
      skyItems.forEach((o) => {
        const k = seg(t, S(12).start + 0.5 + o.dl, S(12).start + 1.1 + o.dl);
        const drift = V(Math.sin(t * 0.3 + o.ph) * 0.6, Math.sin(t * 0.5 + o.ph) * 0.3, 0);
        o.c.puff(t);
        o.c.visible = k < 1;
        o.c.position.copy(o.p).add(drift);
        o.c.scale.setScalar(o.s * (1 - easeIn(k)) + 0.0001);
        const pk = backOut(k);
        o.pk.visible = k > 0;
        o.pk.position.copy(o.p).add(drift).add(V(0, -0.6 * o.s, 0));
        o.pk.scale.setScalar(Math.max(0.0001, pk * o.s * 1.4));
        o.pk.rotation.set(o.tilt, t * 0.2 + o.ph, o.tilt * 0.5);
      });
    }

    let tgt = cam(t);
    if (t >= T.fly[0]) {    // 浮いたパンケーキを追う
      const k = easeInOut(seg(t, T.fly[0], T.fly[0] + 0.8));
      const look = tgt.clone().lerp(cakes.position, k);
      camera.lookAt(look);
      tgt = look;
    }
    st.focusOn(tgt);
  }

  return { scene, camera, update, render: st.render };
}
