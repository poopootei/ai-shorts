// 「穴あきチーズの満月」（channels/cooking 20261128-007）の舞台。型：拡大の画・断面・だんだん大きく。
// 温めた牛乳に酵素 → たんぱく質がつながって固まる（拡大）→ 切って混ぜ、水分が抜けて粒が締まる → 塩をまぶして寝かせる
// → 切ると穴だらけ（菌の二酸化炭素。拡大）→ 夜の野原で、大きく長く寝かせたチーズ（カメラは止める）→ 夜空にのぼって満月。
//   S0 チーズを作ります S1 牛乳に酵素 / S2 たんぱく質がつながって固まる / S3 まだ水っぽい S4 切って混ぜ、水分が抜ける
//   S5 型に詰めて塩、何か月も寝かせる / S6 切ると穴だらけ S7 菌の二酸化炭素が丸い穴に / S8 大きく長く寝かせる
//   S9 夜空にのぼったチーズ S10 今夜は満月
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, rng, cues, backOut,
  setupStage, place, steam, sparkles, mat, glossy, loadFont, tag, shots, pop, softDot,
} from './kit/core.js';
import { kitchen, stove, board, knife } from './kit/kitchen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 置き場所（1 = 約 10cm）
const POT = V(0, 0.4, 0.5);        // 鍋（コンロの上）
const WHEEL = V(7, 0.28, 0.8);      // 寝かせるチーズ（まな板の上）
const MICRO = V(40, 4, 0);          // 拡大の画
const OUT = V(2000, 0, 0);          // 夜の野原
const PASTE = 0xf6d46e, HOLE = 0xcf9a35, RIND = 0xe9b54a;

/** チーズの丸い面に穴を描いたテクスチャ（holes: [[x, y, r], ...] は -1〜1） */
function faceTexture(holes, { paste = '#f6d46e', hole = '#c8902e', size = 512 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = paste; g.fillRect(0, 0, size, size);
  for (const [x, y, r] of holes) {
    const cx = (x + 1) / 2 * size, cy = (1 - (y + 1) / 2) * size, rr = r / 2 * size;
    const gr = g.createRadialGradient(cx - rr * 0.25, cy - rr * 0.25, rr * 0.1, cx, cy, rr);
    gr.addColorStop(0, '#a8741f'); gr.addColorStop(0.8, hole); gr.addColorStop(1, 'rgba(200,144,46,0.2)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function holeList(seed, n, rMin, rMax, inside = 0.85) {
  const R = rng(seed), out = [];
  for (let i = 0; i < n * 6 && out.length < n; i++) {
    const r = R.range(rMin, rMax), a = R() * Math.PI * 2, d = Math.sqrt(R()) * (inside - r);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    if (out.every(([x2, y2, r2]) => Math.hypot(x - x2, y - y2) > r + r2 + 0.03)) out.push([x, y, r]);
  }
  return out;
}

/** 丸いチーズ（半径 1・厚さ th）。正面（+Z）と背面に穴の面。setHoles(k) で穴の大きさの段階（0〜2） */
function wheel(th = 0.55, seed = 1) {
  const g = new THREE.Group();
  const rind = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, th, 64, 1, true), new THREE.MeshStandardMaterial({ color: RIND, roughness: 0.6 }));
  rind.rotation.x = Math.PI / 2;
  const levels = [holeList(seed, 14, 0.04, 0.09), holeList(seed + 1, 12, 0.07, 0.16), holeList(seed + 2, 9, 0.1, 0.24)];
  const texs = levels.map((h) => faceTexture(h));
  const faceMat = new THREE.MeshStandardMaterial({ map: texs[0], roughness: 0.7, emissive: 0xfff0b0, emissiveIntensity: 0, emissiveMap: texs[0] });
  const front = new THREE.Mesh(new THREE.CircleGeometry(1, 64), faceMat); front.position.z = th / 2;
  const back = new THREE.Mesh(new THREE.CircleGeometry(1, 64), faceMat); back.position.z = -th / 2; back.rotation.y = Math.PI;
  g.add(rind, front, back);
  g.setHoles = (lv) => { const t = texs[Math.max(0, Math.min(2, Math.round(lv)))]; faceMat.map = t; faceMat.emissiveMap = t; faceMat.needsUpdate = true; };
  g.glow = (k) => { faceMat.emissiveIntensity = 0.9 * k; rind.material.emissive = new THREE.Color(0xfff0b0); rind.material.emissiveIntensity = 0.5 * k; };
  g.rind = rind; g.faceMat = faceMat;
  return g;
}

export async function build({ renderer, timing, W, H }) {
  const { S, end } = cues(timing);
  await loadFont('NotoSansJP-Black.otf');
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  camera.far = 1600; camera.updateProjectionMatrix();
  kitchen(scene);
  const R = rng(20261128007);

  // ---------- 鍋：牛乳 → 固まる → 切って混ぜる ----------
  const sv = stove(); sv.position.copy(POT).add(V(0, -0.4, 0)); scene.add(sv);
  const PR = 1.25;
  {
    const V2 = (x, y) => new THREE.Vector2(x, y);
    const prof = [V2(0.001, 0.0), V2(PR + 0.06, 0), V2(PR + 0.06, 1.1), V2(PR, 1.1), V2(PR, 0.05), V2(0.001, 0.05)];
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), mat(0xc5c9cf, { metalness: 0.75, roughness: 0.28, side: THREE.DoubleSide }));
    body.position.copy(POT); body.castShadow = true; scene.add(body);
  }
  const milk = new THREE.Mesh(new THREE.CircleGeometry(PR - 0.01, 64), new THREE.MeshPhysicalMaterial({ color: 0xfbfaf4, roughness: 0.3, clearcoat: 0.4 }));
  milk.rotation.x = -Math.PI / 2; scene.add(milk);
  const potSteam = steam(10, 41); potSteam.position.copy(POT).add(V(0, 1.2, 0)); scene.add(potSteam);
  // 酵素のびん（スポイト）と、しずく
  const dropper = new THREE.Group();
  {
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 16), new THREE.MeshPhysicalMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.5, roughness: 0.05 }));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), glossy(0x333338)); bulb.position.y = 0.5;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.25, 12), new THREE.MeshPhysicalMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.5 })); tip.rotation.x = Math.PI; tip.position.y = -0.52;
    dropper.add(glass, bulb, tip);
  }
  scene.add(dropper);
  const drip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), glossy(0xc9e2a0)); scene.add(drip);
  // 切った面の線と、粒（カード）
  const cutLines = new THREE.Group(); cutLines.position.copy(POT); scene.add(cutLines);
  for (let i = -4; i <= 4; i++) {
    const L = 2 * Math.sqrt(Math.max(0, PR * PR - (i * 0.27) ** 2));
    for (const rot of [0, Math.PI / 2]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(L, 0.01, 0.025), mat(0xd9d2bf)); l.position.set(0, 0, i * 0.27); l.rotation.y = rot;
      if (rot) l.position.set(i * 0.27, 0, 0);
      cutLines.add(l);
    }
  }
  const NC = 90;
  const curds = new THREE.InstancedMesh(new RoundedBoxGeometry(0.22, 0.22, 0.22, 2, 0.05), new THREE.MeshStandardMaterial({ color: 0xfdf8e8, roughness: 0.6 }), NC);
  curds.frustumCulled = false; scene.add(curds);
  const cData = Array.from({ length: NC }, () => {
    let x, z; do { x = R.range(-1.05, 1.05); z = R.range(-1.05, 1.05); } while (x * x + z * z > 1.05 * 1.05);
    return { x, z, ph: R() * 6, r: R() * 6 };
  });
  const spoon = new THREE.Group();
  {
    const sm = mat(0xd9dde2, { metalness: 0.85, roughness: 0.25 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), sm); b.rotation.x = Math.PI;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 2.2, 10), sm); s.position.y = 1.1;
    spoon.add(b, s);
  }
  scene.add(spoon);

  // ---------- 寝かせるチーズ（まな板の上）と、切った断面 ----------
  const bd = board(); bd.position.copy(WHEEL).add(V(0, -0.28, 0)); scene.add(bd);
  const w1 = wheel(0.55, 5); w1.scale.setScalar(0.85); w1.rotation.x = -Math.PI / 2; scene.add(w1);
  { const plain = faceTexture([]); w1.faceMat.map = plain; w1.faceMat.emissiveMap = plain; w1.setHoles = () => {}; }   // 切る前は、外から穴は見えない
  const NSALT = 60;
  const salt = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }), NSALT);
  salt.frustumCulled = false; scene.add(salt);
  const sData = Array.from({ length: NSALT }, () => ({ x: R.range(-0.6, 0.6), z: R.range(-0.6, 0.6), ph: R() }));
  // 半分に切ったチーズ（切り口に穴）
  const half = new THREE.Group(); half.position.copy(WHEEL); scene.add(half);
  {
    const th = 0.55 * 0.85, r = 0.85;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, th, 48, 1, false, Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: RIND, roughness: 0.6 }));
    body.position.y = th / 2; half.add(body);
    const holes = holeList(9, 16, 0.05, 0.13, 0.95).map(([x, y, rr]) => [x, y * 0.5, rr]);
    const tex = faceTexture(holes.map(([x, y, rr]) => [x, y, rr]));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, th), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    face.position.set(0, th / 2, 0.001); half.add(face);
    tex.repeat.set(1, 0.5); tex.offset.set(0, 0.25);
  }
  const kn = knife(); scene.add(kn);

  // ---------- 拡大の画 ----------
  const backMat = new THREE.MeshBasicMaterial({ color: 0x1d3a6b });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), backMat); back.position.copy(MICRO).add(V(0, 0, -3)); scene.add(back);
  // たんぱく質の粒がつながる
  const NM = 26;
  const micelles = Array.from({ length: NM }, (_, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), glossy(0xfdf6e0, { roughness: 0.5 }));
    const p = MICRO.clone().add(V(R.range(-1.6, 1.6), R.range(-2.2, 2.2), R.range(-0.5, 0.5)));
    m.position.copy(p); scene.add(m);
    return { m, p, ph: R() * 6 };
  });
  const links = [];
  micelles.forEach((a, i) => {
    micelles.forEach((b, j) => {
      if (j <= i || a.p.distanceTo(b.p) > 1.15) return;
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 8), glossy(0xffd447));
      scene.add(l); links.push({ l, a, b, dl: R() * 1.2 });
    });
  });
  // 菌が二酸化炭素を出し、泡が丸い穴になる
  const paste = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: PASTE, roughness: 0.8 }));
  paste.position.copy(MICRO).add(V(0, 0, -2.9)); scene.add(paste);
  const holeBig = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0xb98228 }));
  holeBig.position.copy(MICRO).add(V(0, 0.2, -2.8)); scene.add(holeBig);
  const NBAC = 9;
  const bacteria = Array.from({ length: NBAC }, (_, i) => {
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 6, 12), glossy(0x7cc26a));
    const a = (i / NBAC) * Math.PI * 2 + 0.3;
    const p = MICRO.clone().add(V(Math.cos(a) * 1.7, 0.2 + Math.sin(a) * 2.0, -2.6));
    b.position.copy(p); b.rotation.z = a; scene.add(b);
    return { b, p, a };
  });
  const NG = 40;
  const gas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, roughness: 0.2 }), NG);
  gas.frustumCulled = false; scene.add(gas);
  const gData = Array.from({ length: NG }, (_, i) => ({ src: i % NBAC, ph: R(), s: R.range(0.6, 1.3) }));

  // 札
  const tags = {
    enzyme: tag('酵素', 0.22, { bg: 0xffffff }),
    link: tag('たんぱく質がつながる', 0.2, { bg: 0xffd447 }),
    whey: tag('水分が抜ける', 0.14, { bg: 0xffffff }),
    months: tag('何か月も', 0.2, { bg: 0xffffff }),
    gas: tag('菌 → 二酸化炭素', 0.22, { bg: 0x7cc26a, fg: 0xffffff }),
  };
  tags.enzyme.position.copy(POT).add(V(-0.9, 2.0, 0.6));
  tags.link.position.copy(MICRO).add(V(0, 2.2, 0.8));
  tags.whey.position.copy(POT).add(V(0, 1.75, 0.9));
  tags.months.position.copy(WHEEL).add(V(0, 1.35, 0.6));
  tags.gas.position.copy(MICRO).add(V(0, 2.2, 0.8));
  Object.values(tags).forEach((g) => scene.add(g));

  // ---------- 夜の野原 → 満月 ----------
  {
    const c = document.createElement('canvas'); c.width = 16; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#060b1f'); gr.addColorStop(0.6, '#13224a'); gr.addColorStop(1, '#2b3f6e');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }));
    sky.position.copy(OUT); scene.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(560, 64), mat(0x1f3326, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.copy(OUT).add(V(0, 0.02, 0)); scene.add(ground);
    for (let i = 0; i < 12; i++) {   // 遠くの丘
      const h = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x15241c, { roughness: 1 }));
      h.position.copy(OUT).add(V(R.range(-260, 260), 0, R.range(-330, -220)));
      h.scale.set(R.range(60, 120), R.range(14, 34), R.range(30, 60)); scene.add(h);
    }
  }
  const starGeo = new THREE.BufferGeometry();
  {
    const pos = [];
    for (let i = 0; i < 500; i++) {
      const a = R.range(-1.2, 1.2), e = R.range(0.08, 1.2);
      pos.push(OUT.x + Math.sin(a) * 500 * Math.cos(e), 500 * Math.sin(e), OUT.z - Math.cos(a) * 500 * Math.cos(e));
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: true, transparent: true, map: softDot(), depthWrite: false });
  scene.add(new THREE.Points(starGeo, starMat));
  const house = (p, w, h, d) => {
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.2), mat(0x2c3446, { roughness: 0.9 })); b.position.y = h / 2;
    const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.6, 4), mat(0x232a3a, { roughness: 0.8 }));
    r.position.y = h + h * 0.3; r.rotation.y = Math.PI / 4; r.scale.set(1, 1, d / w);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.25, h * 0.25), new THREE.MeshBasicMaterial({ color: 0xffd98a })); win.position.set(w * 0.2, h * 0.55, d / 2 + 0.01);
    g.add(b, r, win);
  };
  for (let i = 0; i < 9; i++) house(OUT.clone().add(V((i % 2 ? 1 : -1) * R.range(14, 60), 0, R.range(-60, -20))), 6 + (i % 3), 5 + (i % 2), 6);
  const GROUND_W = OUT.clone().add(V(0, 0, -30));   // 大きくなるチーズの足もと
  const big = wheel(0.55, 21); scene.add(big);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot('rgba(255,236,170,0.9)'), transparent: true, depthWrite: false, opacity: 0 }));
  scene.add(halo);
  const moonLight = new THREE.PointLight(0xfff0c0, 0, 300, 1.2); scene.add(moonLight);
  const clouds = Array.from({ length: 3 }, (_, i) => {
    const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot('rgba(70,84,120,0.85)'), transparent: true, depthWrite: false }));
    c.scale.set(60, 12, 1); scene.add(c); return { c, y: 70 + i * 22, x0: -120 + i * 70, sp: 6 + i * 2 };
  });
  const CAM_OUT = OUT.clone().add(V(0, 6, 80)), LOOK_OUT = OUT.clone().add(V(0, 10, -30));
  const outTags = {};
  {
    const fwd = LOOK_OUT.clone().sub(CAM_OUT).normalize();
    for (const [k, txt] of [['y1', '1年'], ['y10', '10年']]) {
      const g = tag(txt, 0.6, { bg: 0xffffff });
      g.position.copy(CAM_OUT).add(fwd.clone().multiplyScalar(14)).add(V(0, 3.2, 0)); g.lookAt(CAM_OUT); scene.add(g); outTags[k] = g;
    }
  }

  // ---------- 段取り ----------
  const T = {
    drip: [S(1).start + 0.6, S(1).start + 1.6],
    link: [S(2).start + 0.4, S(2).end],
    cut: [S(3).start + 0.3, S(4).start + 0.6],
    stir: [S(4).start + 0.6, S(5).start],
    salt: [S(5).start + 0.4, S(5).start + 1.8],
    age: [S(5).start + 1.5, S(6).start],
    split: [S(6).start, S(6).start + 0.9],
    gas: [S(7).start + 0.2, S(7).end],
    grow: [S(8).start - 0.1, S(8).start + 0.9, S(8).start + 2.3],   // 外へ → 1年 → 10年
    rise: [S(9).start - 0.1, S(10).end],
  };
  const MC = (t) => [t, MICRO.clone().add(V(0, 0.2, 10.5)), MICRO.clone().add(V(0, 0.2, 0)), MICRO.clone().add(V(0, 0.2, 9.8)), MICRO.clone().add(V(0, 0.2, 0))];
  const cam = shots(camera, [
    [0, POT.clone().add(V(0.4, 3.3, 4.6)), POT.clone().add(V(0, 0.8, 0)), POT.clone().add(V(0.3, 3.1, 4.2)), POT.clone().add(V(0, 0.8, 0))],
    MC(S(2).start),
    [S(3).start, POT.clone().add(V(0.3, 3.6, 3.8)), POT.clone().add(V(0, 0.9, 0)), POT.clone().add(V(0.2, 3.4, 3.5)), POT.clone().add(V(0, 0.9, 0))],
    [S(5).start, WHEEL.clone().add(V(0.4, 2.2, 4.2)), WHEEL.clone().add(V(0, 0.4, 0)), WHEEL.clone().add(V(0.3, 2.0, 3.8)), WHEEL.clone().add(V(0, 0.4, 0))],
    [S(6).start, WHEEL.clone().add(V(0.2, 1.5, 3.6)), WHEEL.clone().add(V(0, 0.3, 0)), WHEEL.clone().add(V(0.1, 1.3, 3.2)), WHEEL.clone().add(V(0, 0.3, 0))],
    MC(S(7).start),
    [T.grow[0], CAM_OUT, LOOK_OUT, CAM_OUT, LOOK_OUT],   // 大きくなるところはカメラを止める
    [S(9).start, CAM_OUT, LOOK_OUT, CAM_OUT.clone().add(V(0, -2, 20)), LOOK_OUT.clone().add(V(0, 38, 0))],
    [S(10).start, CAM_OUT.clone().add(V(0, -2, 20)), LOOK_OUT.clone().add(V(0, 38, 0)), CAM_OUT.clone().add(V(0, -2, 28)), LOOK_OUT.clone().add(V(0, 44, 0))],
  ]);

  function update(t) {
    const outside = t >= T.grow[0];
    // 鍋
    {
      const fill = t < T.stir[0] ? 0.75 : lerp(0.75, 0.6, seg(t, T.stir[0], T.stir[1]));
      milk.position.copy(POT).add(V(0, fill, 0));
      const set = smooth(seg(t, S(2).start, S(3).start));
      milk.material.color.setHex(t < T.stir[0] ? (set > 0.5 ? 0xf8f3e2 : 0xfbfaf4) : 0xe3e2a6);   // 固まる → 黄緑の水分（ホエイ）
      milk.material.roughness = t >= S(3).start && t < T.stir[0] ? 0.15 : 0.35;
      const wob = t >= S(3).start && t < S(3).end ? Math.sin((t - S(3).start) * 14) * 0.02 * (1 - seg(t, S(3).start, S(3).end)) : 0;
      milk.scale.set(1 + wob, 1 - wob, 1);
      sv.flame(t, t < S(2).start || (t >= T.stir[0] && t < S(5).start) ? 0.5 : 0);
      potSteam.update(t, t < S(2).start || (t >= T.stir[0] && t < S(5).start) ? 0.6 : 0);
      // 酵素
      const dIn = easeOut(seg(t, S(1).start, S(1).start + 0.5)), dOut = easeIn(seg(t, S(1).end, S(1).end + 0.5));
      dropper.visible = t >= S(1).start && dOut < 1;
      dropper.position.copy(POT).add(V(0.3, 1.9 + 1.5 * (1 - dIn) + 1.5 * dOut, 0.1));
      const dk = ((t - T.drip[0]) / 0.5) % 1;
      drip.visible = t >= T.drip[0] && t < T.drip[1] + 0.4;
      drip.position.copy(dropper.position).add(V(0, -0.65 - dk * (1.9 - 0.65 - 0.75 + 0.0), 0));
      tags.enzyme.scale.setScalar(pop(t, S(1).start + 0.4, S(2).start - 0.2));
      // 切る線 → 粒
      const cutK = seg(t, T.cut[0], T.cut[1]);
      cutLines.visible = cutK > 0 && t < T.stir[0];
      cutLines.position.y = POT.y + 0.755;
      cutLines.children.forEach((l, i) => { l.visible = i / cutLines.children.length < cutK * 1.1; });
      const sk = seg(t, T.stir[0], T.stir[1]);
      cData.forEach((d, i) => {
        const shrink = 1 - 0.45 * smooth(sk);
        const a = d.ph + t * 1.2 * (t < S(5).start ? 1 : 0);
        const rr = Math.hypot(d.x, d.z), ang = Math.atan2(d.z, d.x) + (t - T.stir[0]) * 0.8 * (sk > 0 && sk < 1 ? 1 : 0);
        const p = POT.clone().add(V(Math.cos(ang) * rr, 0.64 + Math.sin(a + i) * 0.03, Math.sin(ang) * rr));
        place(curds, i, p, V(d.r, d.r + t * 0.5, 0), t >= T.stir[0] && t < S(5).start ? shrink : 0);
      });
      curds.instanceMatrix.needsUpdate = true;
      spoon.visible = t >= T.stir[0] && t < S(5).start;
      spoon.position.copy(POT).add(V(Math.cos(t * 2.2) * 0.6, 0.6, Math.sin(t * 2.2) * 0.5));
      spoon.rotation.z = 0.35;
      tags.whey.scale.setScalar(pop(t, T.stir[0] + 0.5, S(5).start - 0.2));
    }
    // 寝かせる → 切る
    {
      const age = smooth(seg(t, T.age[0], T.age[1]));
      w1.visible = t >= S(5).start - 0.2 && t < T.split[0] + 0.1;
      w1.position.copy(WHEEL).add(V(0, 0.55 * 0.85 / 2 - 0.28 + 0.28, 0));
      w1.rind.material.color.setHex(age > 0.5 ? 0xd99b32 : RIND);
      sData.forEach((d, i) => {
        const k = ((t - T.salt[0]) * 1.4 + d.ph) % 1;
        place(salt, i, WHEEL.clone().add(V(d.x, 1.6 - 1.3 * k, d.z)), V(0, 0, 0), t >= T.salt[0] && t < T.salt[1] ? 1 : 0);
      });
      salt.instanceMatrix.needsUpdate = true;
      tags.months.scale.setScalar(pop(t, T.age[0] - 0.4, S(6).start - 0.2));
      const sp = easeOut(seg(t, T.split[0] + 0.3, T.split[1]));
      half.visible = t >= T.split[0] + 0.1 && t < S(7).start + 0.5;
      half.rotation.x = -0.35 * sp;
      half.position.copy(WHEEL).add(V(0, -0.28 + 0.02, 0.15 * sp));
      kn.visible = t >= T.split[0] - 0.3 && t < T.split[0] + 0.8;
      kn.position.copy(WHEEL).add(V(0.9, lerp(1.2, 0.2, easeIn(seg(t, T.split[0] - 0.3, T.split[0] + 0.2))), 0));
    }
    // 拡大
    {
      const linkOn = t >= S(2).start && t < S(3).start, gasOn = t >= S(7).start && t < T.grow[0];
      backMat.color.setHex(0x1d3a6b);
      back.visible = linkOn; paste.visible = gasOn; holeBig.visible = gasOn;
      micelles.forEach((o) => { o.m.visible = linkOn; o.m.position.copy(o.p).add(V(Math.sin(t * 1.4 + o.ph) * 0.08 * (1 - seg(t, T.link[0], T.link[1])), Math.cos(t + o.ph) * 0.06, 0)); });
      links.forEach((o) => {
        const k = seg(t, T.link[0] + o.dl, T.link[0] + o.dl + 0.5);
        o.l.visible = linkOn && k > 0;
        const a = o.a.m.position, b = o.b.m.position;
        const mid = a.clone().lerp(b, 0.5 * k);
        const tip = a.clone().lerp(b, k);
        o.l.position.copy(a).lerp(tip, 0.5);
        o.l.scale.set(1, Math.max(0.001, a.distanceTo(tip)), 1);
        o.l.lookAt(b); o.l.rotateX(Math.PI / 2);
        void mid;
      });
      tags.link.scale.setScalar(pop(t, T.link[0] + 0.3, S(3).start - 0.2));
      const gk = smooth(seg(t, T.gas[0], T.gas[1]));
      holeBig.scale.setScalar(0.15 + 1.05 * gk);
      bacteria.forEach((o, i) => { o.b.visible = gasOn; o.b.position.copy(o.p).add(V(0, Math.sin(t * 2 + i) * 0.04, 0)); });
      gData.forEach((d, i) => {
        const src = bacteria[d.src].p;
        const k = ((t - T.gas[0]) * 0.7 + d.ph) % 1;
        const p = src.clone().lerp(holeBig.position, k); p.z = src.z + 0.15;
        place(gas, i, p, V(0, 0, 0), gasOn && t > T.gas[0] ? d.s * (1 - k * 0.6) : 0);
      });
      gas.instanceMatrix.needsUpdate = true;
      tags.gas.scale.setScalar(pop(t, S(7).start + 0.3, T.grow[0] - 0.1));
    }
    // 外：大きく寝かせる → 夜空の満月
    {
      const g1 = backOut(seg(t, T.grow[1], T.grow[1] + 0.6)), g2 = backOut(seg(t, T.grow[2], T.grow[2] + 0.7));
      const r = 1.2 + 4.8 * g1 + 8 * g2;
      big.visible = outside;
      big.setHoles(t < T.grow[1] ? 0 : t < T.grow[2] ? 1 : 2);
      const up = easeInOut(seg(t, T.rise[0], T.rise[1]));
      const baseP = GROUND_W.clone().add(V(0, r * 1.0, 0));
      const skyP = OUT.clone().add(V(0, 62, -150));
      big.position.copy(baseP).lerp(skyP, up).add(V(0, Math.max(0, t - T.rise[1]) * 1.2, 0));
      big.scale.setScalar(lerp(r, 22, up));
      big.rotation.set(0, Math.sin(t * 0.4) * 0.05 * (1 - up), 0);
      big.glow(0.18 + 0.82 * smooth(seg(t, S(9).start + 0.5, S(10).start + 0.8)));   // 夜でも見えるよう、少しだけ光らせておく
      halo.position.copy(big.position).add(V(0, 0, -2));
      halo.scale.setScalar(big.scale.x * 3.6);
      halo.material.opacity = 0.75 * smooth(seg(t, S(9).start + 0.8, S(10).start + 1.2));
      moonLight.position.copy(big.position).add(V(0, 0, 30));
      moonLight.intensity = 300 * smooth(seg(t, S(9).start, S(10).start + 1));
      starMat.opacity = outside ? 0.6 + 0.4 * Math.sin(t * 3) * 0.5 : 0;
      clouds.forEach((o) => { o.c.visible = outside; o.c.position.copy(OUT).add(V(o.x0 + t * o.sp - 100, o.y, -110)); });
      outTags.y1.scale.setScalar(pop(t, T.grow[1], T.grow[2] - 0.1));
      outTags.y10.scale.setScalar(pop(t, T.grow[2], S(9).start - 0.2));
      // 外は夜：日の光を弱く
      st.sun.intensity = outside ? 0.25 : 2.6;
      scene.environmentIntensity = outside ? 0.12 : 0.55;
    }
    st.bokeh.uniforms.aperture.value = outside ? 0.0000005 : 0.0006;
    st.focusOn(cam(t));
  }

  return { scene, camera, update, render: st.render };
}
