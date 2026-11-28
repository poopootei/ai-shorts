// 「ふわとろオムライス」（channels/cooking 20261128-001）の舞台。three.js 版。
// 工程は文の時刻（timing.json）に合わせる。S(i) = i 番目の文、P(i) = i 番目の段落。
//   P0 S0 玉ねぎと鶏肉を切る / P1 S1 バターで炒め、ご飯を入れる / P2 S2 ケチャップ S3 混ぜる S4 お皿へ
//   P3 S5 バター・溶き卵 S6 ふちが固まったら混ぜて半熟 / P4 S7 ライスをのせて包む / P5 S8 お皿に返し、ケチャップで完成
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, backOut, rng, cues, track,
  setupStage, place, steam, sparkles, mat, glossy,
} from './kit/core.js';
import { kitchen, board, knife, pan, stove, plate, bowl, ketchupBottle, butter, pieces, grains, stream } from './kit/kitchen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 置き場所（1 = 約 10cm）
const BOARD = V(-4.4, 0, 0.7);
const PAN = V(0, 0.4, 0);            // フライパンの置き場所（コンロの五徳の上）
const FLOOR = PAN.y + 0.12;          // フライパンの内側の底
const PLATE = V(4.0, 0, 0.9);
const PLATE_TOP = 0.12;
const RICE_BOWL = V(-5.6, 0, -2.2);
const EGG_BOWL = V(-3.0, 0, -2.4);
const KETCHUP = V(-1.7, 0, -2.6);
const BUTTER_DISH = V(-4.3, 0, -2.5);

const C = {
  onionRaw: new THREE.Color(0xf7f3ea), onionCooked: new THREE.Color(0xe9cf8e),
  chickenRaw: new THREE.Color(0xf0a596), chickenCooked: new THREE.Color(0xe7c296),
  rice: new THREE.Color(0xfbf8f0), riceRed: new THREE.Color(0xd9542f),
  eggRaw: new THREE.Color(0xf2a612), eggSet: new THREE.Color(0xf7cf45),
};

export async function build({ renderer, timing, W, H }) {
  const { S, P, end } = cues(timing);
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  kitchen(scene);
  const R = rng(20261128);

  // ---------- 道具 ----------
  const bd = board(); bd.position.copy(BOARD); scene.add(bd);
  const kn = knife(); scene.add(kn);
  const sv = stove(); scene.add(sv);
  const pn = pan(1.6); scene.add(pn);
  const pl = plate(1.9); pl.position.copy(PLATE); scene.add(pl);
  const riceBowl = bowl(0.85, 0xf2efe8); scene.add(riceBowl);
  const riceInBowl = new THREE.Mesh(new THREE.SphereGeometry(0.72, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfbf8f0, { roughness: 0.7 }));
  riceInBowl.scale.y = 0.55; riceInBowl.position.y = 0.42; riceBowl.add(riceInBowl);
  const eggBowl = bowl(0.85, 0xe9eef2, 0xf3b52a); scene.add(eggBowl);
  const kb = ketchupBottle(); scene.add(kb);
  const dish = plate(0.75); dish.position.copy(BUTTER_DISH); scene.add(dish);
  const b1 = butter(); const b2 = butter(); scene.add(b1, b2);

  // 玉ねぎ（丸ごと）と鶏肉（かたまり）
  const onion = new THREE.Group();
  const onionBody = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), glossy(0xe0a35a, { roughness: 0.45, clearcoat: 0.4 }));
  onionBody.scale.set(1, 0.88, 1);
  const onionTip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 12), mat(0xb98245));
  onionTip.position.y = 0.55;
  onion.add(onionBody, onionTip);
  onion.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(onion);
  const chicken = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.4, 0.85, 4, 0.16), glossy(0xf0a596, { roughness: 0.4, clearcoat: 0.5 }));
  chicken.castShadow = chicken.receiveShadow = true;
  scene.add(chicken);

  const ONION_AT = BOARD.clone().add(V(0.75, 0.28, -0.25));
  const CHICKEN_AT = BOARD.clone().add(V(-0.85, 0.28, 0.2));

  // ---------- 具（小さく切ったもの） ----------
  const NO = 70, NC = 34, NG = 4200;
  const onionBits = pieces(NO, 0.17, C.onionRaw, { roughness: 0.3 });
  const chickenBits = pieces(NC, 0.24, C.chickenRaw, { roughness: 0.45 });
  const rice = grains(NG);
  scene.add(onionBits, chickenBits, rice);

  // それぞれの粒の「行き先」を先に決めておく
  const inPan = (r) => { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 1.25; return [Math.cos(a) * d, Math.sin(a) * d]; };
  const dome = (r, ax, ay, az) => {        // 半球（楕円）の表面近く
    const u = r() * Math.PI * 2, v = Math.acos(1 - r() * 0.98), k = 0.86 + 0.14 * r();
    return V(Math.cos(u) * Math.sin(v) * ax * k, Math.cos(v) * ay * k, Math.sin(u) * Math.sin(v) * az * k);
  };
  const mk = (n, pileAt, pileR, kind) => Array.from({ length: n }, (_, i) => {
    const [px, pz] = inPan(R);
    const pile = pileAt ? pileAt.clone().add(V(R.range(-pileR, pileR), R.range(0, 0.15), R.range(-pileR * 0.7, pileR * 0.7))) : null;
    return {
      kind, pile, px, pz, py: R.range(0.02, kind === 'g' ? 0.18 : 0.14),
      rot: V(R() * 6.3, R() * 6.3, R() * 6.3), ph: R() * 6.3, k: R(),
      dome: dome(R, 1.0, 0.72, 1.0), oval: dome(R, 0.5, 0.44, 1.0),
      appear: R(), mixRate: 0.6 + 0.8 * R(), delay: R(),
    };
  });
  const onionData = mk(NO, ONION_AT.clone().add(V(0.25, 0, 0.15)), 0.45, 'o');
  const chickenData = mk(NC, CHICKEN_AT.clone().add(V(-0.15, 0, 0.3)), 0.4, 'c');
  const riceData = mk(NG, null, 0, 'g');

  // 卵（極座標の網目。広がる・ふちから固まる・半熟の山・くるりと包む）
  const RINGS = 40, SEGS = 128;
  const eggGeo = new THREE.BufferGeometry();
  const base = [];
  const pos = new Float32Array((RINGS * SEGS + 1) * 3);
  const col = new Float32Array((RINGS * SEGS + 1) * 3);
  base.push([0, 0]);
  for (let r = 1; r <= RINGS; r++) for (let s = 0; s < SEGS; s++) {
    const a = (s / SEGS) * Math.PI * 2, d = r / RINGS;
    base.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  const idx = [];
  for (let s = 0; s < SEGS; s++) idx.push(0, 1 + s, 1 + ((s + 1) % SEGS));
  for (let r = 1; r < RINGS; r++) for (let s = 0; s < SEGS; s++) {
    const a = 1 + (r - 1) * SEGS + s, b = 1 + (r - 1) * SEGS + ((s + 1) % SEGS);
    const c = a + SEGS, d = b + SEGS;
    idx.push(a, c, b, b, c, d);
  }
  eggGeo.setIndex(idx);
  eggGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  eggGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const eggMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide, sheen: 0.3 });
  const egg = new THREE.Mesh(eggGeo, eggMat);
  egg.castShadow = egg.receiveShadow = true;
  const eggRoot = new THREE.Group();   // 返すときに、卵ごと動かす
  eggRoot.add(egg);
  scene.add(eggRoot);

  // 包んだあとのオムライス（返す途中で、こちらに替える）
  const omuGeo = new THREE.SphereGeometry(1, 96, 48);
  {
    const p = omuGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const taper = Math.pow(1 - z * z, 0.12);      // 両端を少しとがらせる（木の葉の形）
      p.setXYZ(i, x * 0.72 * taper, (y < 0 ? y * 0.25 : y) * 0.46 * taper, z * 1.25);
    }
    omuGeo.computeVertexNormals();
  }
  const omu = new THREE.Mesh(omuGeo, glossy(0xf5b520, { roughness: 0.32, clearcoat: 0.7, sheen: 0.4, sheenColor: new THREE.Color(0xfff0b0) }));
  omu.castShadow = omu.receiveShadow = true;
  omu.position.y = 0.0;
  scene.add(omu);
  const OMU_TOP = (x, z) => 0.46 * Math.pow(Math.max(0, 1 - z * z / (1.25 * 1.25)), 0.12) * Math.sqrt(Math.max(0, 1 - (x * x) / (0.72 * 0.72) - (z * z) / (1.25 * 1.25)));

  // ケチャップのソース（広がる山）と、仕上げの線
  const blob = new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glossy(0xc8231a, { roughness: 0.12 }));
  blob.castShadow = true; scene.add(blob);
  const pts = [];
  for (let i = 0; i <= 120; i++) {
    const k = i / 120, z = lerp(0.82, -0.82, k), x = Math.sin(k * Math.PI * 7) * 0.26 * Math.sin(Math.PI * clamp(k * 1.05));
    pts.push(V(x, OMU_TOP(x, z) + 0.035, z));
  }
  const lineGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 360, 0.055, 10, false);
  const line = new THREE.Mesh(lineGeo, glossy(0xc61f17, { roughness: 0.1, clearcoat: 1 }));
  line.castShadow = true;
  const parsley = pieces(40, 0.05, 0x3f8a3a, { roughness: 0.7 });
  const parsData = Array.from({ length: 40 }, () => ({ x: R.range(-0.45, 0.45), z: R.range(-0.95, 0.95), rot: V(R() * 6, R() * 6, R() * 6), d: R() }));
  const garnish = new THREE.Group(); garnish.add(line, parsley);
  scene.add(garnish);

  // 注ぐ筋・へら・菜箸・湯気・きらめき
  const kStream = stream(0xc8231a); const eStream = stream(0xf3b52a);
  scene.add(kStream, eStream);
  const spatula = new THREE.Group();
  {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.6, 12), mat(0xc79a62));
    h.position.y = 1.3;
    const bl = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.05, 0.5, 2, 0.03), mat(0xc79a62));
    bl.position.y = 0.0;
    spatula.add(h, bl);
    spatula.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  scene.add(spatula);
  const chop = new THREE.Group();
  for (const dx of [-0.05, 0.05]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 2.6, 8), mat(0x8a5a35));
    c.position.set(dx, 1.3, 0); c.castShadow = true; chop.add(c);
  }
  scene.add(chop);
  const panSteam = steam(10, 11); scene.add(panSteam);
  const plateSteam = steam(14, 12); plateSteam.position.copy(PLATE).add(V(0, 0.4, 0)); scene.add(plateSteam);
  const spark = sparkles(14, 9); spark.position.copy(PLATE).add(V(0, 0.8, 0)); scene.add(spark);

  // ---------- 段取りの時刻 ----------
  const T = {
    chopOnion: [S(0).start, lerp(S(0).start, S(0).end, 0.55)],
    chopChicken: [lerp(S(0).start, S(0).end, 0.55), S(0).end + 0.1],
    butter1: [S(1).start - 0.4, S(1).start + 0.1],
    melt1: [S(1).start + 0.1, S(1).start + 1.0],
    toPan: [S(1).start + 0.2, S(1).start + 1.2],
    fry: [S(1).start + 1.1, S(1).end - 0.9],
    riceBowl: [S(1).end - 1.6, S(1).end - 1.0],
    riceFall: [S(1).end - 1.0, S(1).end + 0.1],
    ketchupIn: [S(2).start - 0.5, S(2).start],
    squeeze: [S(2).start + 0.1, S(2).end + 0.1],
    ketchupOut: [S(2).end + 0.2, S(2).end + 0.8],
    mix: [S(3).start, S(3).end],
    toPlate: [S(4).start + 0.2, S(4).start + 1.2],
    butter2: [P(3).start - 0.5, P(3).start],
    melt2: [P(3).start, P(3).start + 0.8],
    eggIn: [P(3).start + 0.4, P(3).start + 1.0],
    pour: [P(3).start + 1.1, S(5).end - 0.3],
    spread: [P(3).start + 1.2, S(5).end],
    set: [S(6).start - 0.6, S(6).end - 0.4],
    curd: [lerp(S(6).start, S(6).end, 0.35), S(6).end],
    toEgg: [S(7).start, S(7).start + 1.0],
    foldL: [S(7).start + 1.1, S(7).start + 1.9],
    foldR: [S(7).start + 1.7, S(7).end],
    flip: [S(8).start + 0.3, S(8).start + 1.3],
    draw: [S(8).start + 1.7, S(8).start + 3.0],
    garnish: [S(8).start + 3.0, S(8).start + 3.4],
    done: [S(8).end - 1.4, end],
  };

  // ---------- カメラ ----------
  const shot = (t, p, q) => [t, { p, q }];
  const shots = [
    shot(0, V(-4.2, 10.5, 9.5), V(-4.2, 0.2, -0.8)),
    shot(S(0).start - 0.1, V(-4.3, 6.4, 6.4), V(-4.3, 0.4, 0.4)),
    shot(S(0).end, V(-4.3, 5.6, 5.4), V(-4.3, 0.4, 0.5)),
    shot(S(1).start + 0.6, V(-0.6, 6.4, 6.4), V(-0.4, 0.5, 0.2)),
    shot(S(1).end, V(0, 5.8, 5.6), V(0, 0.5, 0.2)),
    shot(S(3).start, V(0, 5.3, 4.8), V(0, 0.5, 0.1)),
    shot(S(3).end, V(0.4, 5.0, 4.6), V(0, 0.5, 0.1)),
    shot(S(4).start + 0.6, V(2.0, 7.4, 7.6), V(2.0, 0.3, 0.4)),
    shot(S(4).end, V(2.0, 7.4, 7.6), V(2.0, 0.3, 0.4)),
    shot(P(3).start + 0.3, V(0, 5.6, 5.4), V(0, 0.5, 0.1)),
    shot(S(5).end, V(0, 5.0, 4.6), V(0, 0.5, 0.1)),
    shot(S(6).end, V(0, 4.6, 4.2), V(0, 0.5, 0.1)),
    shot(S(7).start + 0.4, V(2.0, 7.0, 7.2), V(2.0, 0.3, 0.4)),
    shot(S(7).start + 1.0, V(0, 4.6, 4.4), V(0, 0.5, 0.1)),
    shot(S(7).end, V(0, 4.8, 4.6), V(0, 0.5, 0.1)),
    shot(S(8).start + 0.3, V(2.0, 6.6, 7.0), V(2.0, 0.3, 0.4)),
    shot(S(8).start + 1.6, V(4.0, 5.4, 5.4), V(4.0, 0.4, 0.8)),
    shot(S(8).start + 3.2, V(4.0, 4.6, 4.6), V(4.0, 0.4, 0.8)),
    shot(end, V(5.6, 2.8, 4.6), V(4.0, 0.55, 0.8)),
  ];
  const camAt = (t) => {
    let i = 1;
    while (i < shots.length - 1 && t > shots[i][0]) i++;
    const [t0, a] = shots[i - 1], [t1, b] = shots[i];
    const k = easeInOut(seg(t, t0, t1));
    return { p: a.p.clone().lerp(b.p, k), q: a.q.clone().lerp(b.q, k) };
  };

  // ---------- 小物の動き ----------
  /** from → to へ弧を描いて運ぶ（高さ lift） */
  const arc = (from, to, k, lift = 1.5) => from.clone().lerp(to, k).add(V(0, Math.sin(Math.PI * k) * lift, 0));
  const tmp = new THREE.Vector3(), rot0 = new THREE.Euler();

  const panSurface = (t) => {
    // 炒めるあいだだけ、フライパンをゆする
    const fry = seg(t, ...T.fry) > 0 && seg(t, ...T.fry) < 1 ? 1 : 0;
    return { dx: fry * Math.sin(t * 14) * 0.06, tilt: 0 };   // 傾けると底が具やバターを隠すので、横にゆするだけ
  };

  function placeBits(mesh, data, t, colorFn) {
    const cP = new THREE.Color();
    const toPan = seg(t, ...T.toPan);
    const fryK = seg(t, ...T.fry);
    const mixK = seg(t, ...T.mix);
    const plateK = seg(t, ...T.toPlate);
    const eggK = seg(t, ...T.toEgg);
    const hidden = t > T.foldR[1] + 0.05;
    const shake = panSurface(t);
    data.forEach((d, i) => {
      let p, scale = 1, rot = d.rot;
      // 鍋の中での位置（混ぜると回る）
      const ang = easeInOut(mixK) * Math.PI * 3.2 * d.mixRate;
      const rr = Math.hypot(d.px, d.pz), a0 = Math.atan2(d.pz, d.px) + ang;
      const r2 = clamp(rr + 0.12 * Math.sin(ang * 0.8 + d.ph) * (mixK > 0 && mixK < 1 ? 1 : 0), 0.05, 1.28);
      const toss = (fryK > 0 && fryK < 1 ? Math.pow(Math.max(0, Math.sin(t * 7 + d.ph)), 6) * 0.35 : 0)
        + (mixK > 0 && mixK < 1 ? Math.abs(Math.sin(ang * 2 + d.ph)) * 0.08 : 0);
      const inPanP = V(PAN.x + shake.dx + Math.cos(a0) * r2, FLOOR + d.py + toss, PAN.z + Math.sin(a0) * r2);
      const onPlate = V(PLATE.x, PLATE_TOP, PLATE.z).add(d.dome);
      const onEgg = V(PAN.x, FLOOR + 0.04, PAN.z).add(d.oval);
      if (d.kind === 'g') {
        // ご飯：お椀から落ちてくる
        const fk = seg(t, lerp(T.riceFall[0], T.riceFall[1] - 0.35, d.appear), lerp(T.riceFall[0], T.riceFall[1] - 0.35, d.appear) + 0.35);
        if (fk <= 0) { scale = 0; p = inPanP; }
        else {
          const from = V(PAN.x + 0.35 + d.px * 0.15, FLOOR + 2.0, PAN.z - 0.2 + d.pz * 0.15);
          p = from.lerp(inPanP, easeIn(fk));
        }
      } else {
        // 具：まな板の上に切ったぶんだけ現れ、鍋へ運ばれる
        const [c0, c1] = d.kind === 'o' ? T.chopOnion : T.chopChicken;
        const ak = seg(t, lerp(c0, c1, d.appear * 0.9), lerp(c0, c1, d.appear * 0.9) + 0.15);
        scale = backOut(ak);
        const tk = seg(t, lerp(T.toPan[0], T.toPan[1] - 0.5, d.delay), lerp(T.toPan[0], T.toPan[1] - 0.5, d.delay) + 0.5);
        p = tk <= 0 ? d.pile.clone() : arc(d.pile, inPanP, easeInOut(tk), 2.2);
      }
      if (plateK > 0) p = arc(inPanP, onPlate, easeInOut(clamp(plateK * 1.15 - d.delay * 0.15)), 1.6);
      if (eggK > 0) p = arc(onPlate, onEgg, easeInOut(clamp(eggK * 1.15 - d.delay * 0.15)), 1.6);
      if (hidden) scale = 0;
      place(mesh, i, p, rot, scale);
      if (colorFn) mesh.setColorAt(i, colorFn(d, cP));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function updateEgg(t) {
    const spread = easeOut(seg(t, ...T.spread));
    const setK = seg(t, ...T.set);
    const curdK = seg(t, ...T.curd);
    const fl = easeInOut(seg(t, ...T.foldL)), fr = easeInOut(seg(t, ...T.foldR));
    const Rmax = 1.42 * spread;
    egg.visible = spread > 0.001;
    const xf = 0.58, h = 0.5, Lh = Math.PI * Math.sqrt((xf * xf + h * h) / 2); // 楕円の半周の長さ（近似）
    const c = new THREE.Color();
    for (let i = 0; i < base.length; i++) {
      const [u, v] = base[i];
      const d = Math.hypot(u, v);
      let x = u * Rmax, z = v * Rmax * 0.92, y = FLOOR + 0.03;
      // 流し込んだ直後の波と、半熟の山
      y += Math.sin(d * 18 - t * 9) * 0.02 * (1 - seg(t, T.spread[0] + 0.5, T.spread[1] + 0.8)) * spread;
      const curd = (Math.sin(u * 9.1 + 1.3) * Math.sin(v * 8.3 + 0.4) + Math.sin(u * 15.7 + v * 11.9) * 0.5);
      y += Math.max(0, curd) * 0.11 * curdK * (1 - smooth((d - 0.55) / 0.3));
      // くるりと包む（左右のふちを、ご飯の山の上へ巻く）
      const side = x > 0 ? fr : fl;
      const ax = Math.abs(x);
      if (ax > xf && side > 0) {
        const zc = clamp(1 - (z * z) / (1.25 * 1.25), 0.3, 1);
        const a = xf * Math.sqrt(zc) + 0.02, hh = h * Math.sqrt(zc) + (x > 0 ? 0.04 : 0);
        const s = ax - xf;
        const phiS = (s / Lh) * Math.PI;
        const alpha = side * Math.min(phiS, Math.PI * 0.62) + 1e-4;
        let px, py;
        if (phiS <= alpha) { px = a * Math.cos(phiS); py = hh * Math.sin(phiS); }
        else {
          const ex = a * Math.cos(alpha), ey = hh * Math.sin(alpha);
          const tx = -a * Math.sin(alpha), ty = hh * Math.cos(alpha), tl = Math.hypot(tx, ty);
          const rest = s - (alpha / Math.PI) * Lh;
          px = ex + (tx / tl) * rest; py = ey + (ty / tl) * rest;
        }
        x = Math.sign(x) * px;
        y = FLOOR + 0.04 + py;
        z = z * lerp(1, 0.82, side);
      }
      pos[i * 3] = PAN.x + x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = PAN.z + z;
      // ふちから固まる（色が淡くなる）
      const setAt = 1 - setK * 1.1;
      const k = smooth((d - setAt) / 0.18) * setK + curdK * 0.35;
      c.copy(C.eggRaw).lerp(C.eggSet, clamp(k));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    eggGeo.attributes.position.needsUpdate = true;
    eggGeo.attributes.color.needsUpdate = true;
    eggGeo.computeVertexNormals();
  }

  function update(t) {
    const cam = camAt(t);
    camera.position.copy(cam.q).addScaledVector(cam.p.clone().sub(cam.q), 1.3);
    camera.lookAt(cam.q);
    // 字幕（画面の 63% あたり）に料理が隠れないよう、絵を少し上へずらす
    camera.setViewOffset(W, H, 0, H * 0.08, W, H);
    st.focusOn(cam.q);

    // コンロの火
    sv.flame(t, smooth(seg(t, T.butter1[0] - 0.5, T.butter1[0])) * (1 - smooth(seg(t, S(8).start + 1.4, S(8).start + 2.0))));
    const sh = panSurface(t);

    // フライパン：返すときに皿の上へ傾ける
    const fk = seg(t, T.flip[0] - 0.5, T.flip[1] + 0.6);
    const lift = Math.sin(Math.PI * fk);
    pn.position.set(PAN.x + sh.dx + lift * 2.2, PAN.y + lift * 1.4, PAN.z + lift * 0.5);
    pn.rotation.set(0, 0, sh.tilt - lift * 0.9);

    // 包丁：切っているあいだ、トントンと上下しながら横へ進む
    const chopping = (a, b, at, w) => {
      const k = seg(t, a, b);
      if (k <= 0 || k >= 1) return null;
      return V(at.x + 0.3 - k * w, at.y + 0.1 + Math.abs(Math.sin(t * Math.PI * 4.5)) * 0.55, at.z);
    };
    const kp = chopping(...T.chopOnion, ONION_AT, 1.0) || chopping(...T.chopChicken, CHICKEN_AT, 1.1);
    if (kp) { kn.position.copy(kp).add(V(0.9, 0, 0)); kn.rotation.set(0, 0.15, -0.08); }
    else { kn.position.copy(BOARD).add(V(0.3, 0.3, 1.15)); kn.rotation.set(Math.PI / 2, 0, 0.05); }

    // 玉ねぎと鶏肉のかたまりは、切るにつれて小さくなる
    const oK = seg(t, ...T.chopOnion), cK = seg(t, ...T.chopChicken);
    onion.position.copy(ONION_AT).add(V(-oK * 0.4, 0.3 * (1 - oK), 0));
    onion.scale.setScalar(Math.max(0.0001, 1 - oK));
    onion.visible = oK < 0.99;
    chicken.position.copy(CHICKEN_AT).add(V(-cK * 0.4, 0.2 * (1 - cK), 0));
    chicken.scale.set(Math.max(0.001, 1 - cK), Math.max(0.001, 1 - cK * 0.6), 1);
    chicken.visible = cK < 0.99;

    // バター（皿からフライパンへ飛んで、溶ける）
    const putButter = (b, slot, [a0, a1], [m0, m1]) => {
      const k = seg(t, a0, a1);
      const from = BUTTER_DISH.clone().add(V(slot, 0.14, 0));
      const to = V(PAN.x + 0.2, FLOOR, PAN.z + 0.1);
      b.position.copy(k <= 0 ? from : arc(from, to, easeInOut(k), 1.8));
      b.rotation.set(0, slot * 2 + k * 3, 0);
      b.melt(seg(t, m0, m1));
      b.visible = t < (b === b1 ? T.mix[0] : T.spread[0] + 0.6);
    };
    putButter(b1, -0.25, T.butter1, T.melt1);
    putButter(b2, 0.25, T.butter2, T.melt2);

    // ご飯のお椀：フライパンの上で傾けて、戻す
    {
      const go = seg(t, ...T.riceBowl), back = seg(t, T.riceFall[1], T.riceFall[1] + 0.6);
      const over = V(PAN.x + 0.9, FLOOR + 2.0, PAN.z - 0.4);
      riceBowl.position.copy(back > 0 ? arc(over, RICE_BOWL, easeInOut(back), 1) : arc(RICE_BOWL, over, easeInOut(go), 1.5));
      const tip = seg(t, T.riceFall[0] - 0.2, T.riceFall[0] + 0.2) * (1 - back);
      riceBowl.rotation.set(0, 0, easeInOut(tip) * 2.0);
      riceInBowl.visible = t < T.riceFall[0] + 0.3;
    }

    // ケチャップ：上で逆さにして、しぼる
    {
      const go = seg(t, ...T.ketchupIn), back = seg(t, ...T.ketchupOut);
      const over = V(PAN.x + 0.2, FLOOR + 3.0, PAN.z);
      const drawK = seg(t, ...T.draw);
      const drawOver = V(PLATE.x, 2.9, PLATE.z);
      const dGo = seg(t, T.draw[0] - 0.6, T.draw[0]), dBack = seg(t, T.draw[1] + 0.1, T.draw[1] + 0.7);
      let p, flip;
      if (dGo > 0) {
        // 仕上げの線：線の先についていく
        const tip = pts[Math.min(pts.length - 1, Math.floor(drawK * (pts.length - 1)))];
        const atTip = V(PLATE.x + tip.x, PLATE_TOP + 0.13 + OMU_TOP(tip.x, tip.z) + 2.65, PLATE.z + tip.z);
        p = dBack > 0 ? arc(atTip, KETCHUP, easeInOut(dBack), 1) : arc(KETCHUP, drawK > 0 ? atTip : drawOver, easeInOut(dGo), 1.5);
        flip = (1 - dBack) * smooth(dGo);
      } else {
        p = back > 0 ? arc(over, KETCHUP, easeInOut(back), 1) : arc(KETCHUP, over, easeInOut(go), 1.5);
        flip = (1 - back) * smooth(go);
      }
      kb.position.copy(p);
      kb.rotation.set(0, 0, flip * Math.PI);
      kb.scale.set(1 + 0.08 * Math.sin(t * 20) * seg(t, ...T.squeeze) * (t < T.squeeze[1] ? 1 : 0), 1, 1);
      const sq = seg(t, ...T.squeeze);
      const from = kb.position.clone().add(V(0, -2.45, 0));
      kStream.set(from, V(PAN.x + 0.2, FLOOR + 0.35, PAN.z), sq > 0 && sq < 1 ? 0.07 : 0);
    }
    // 鍋の中のケチャップの山（しぼると大きくなり、混ぜると消える）
    {
      const grow = easeOut(seg(t, ...T.squeeze)), gone = smooth(seg(t, T.mix[0], lerp(...T.mix, 0.7)));
      const s = grow * (1 - gone);
      blob.visible = s > 0.01;
      blob.position.set(PAN.x + 0.2, FLOOR + 0.25, PAN.z);
      blob.scale.set(s, s * 0.45, s);
    }
    // へら（混ぜる）
    {
      const k = seg(t, T.mix[0] - 0.3, T.mix[1] + 0.3);
      spatula.visible = k > 0 && k < 1;
      const a = t * 5.5;
      spatula.position.set(PAN.x + Math.cos(a) * 0.65, FLOOR + 0.3 + (1 - Math.sin(Math.PI * k)) * 2, PAN.z + Math.sin(a) * 0.55);
      spatula.rotation.set(0.5, -a, 0.35);
    }

    // 具とご飯
    const mixK = seg(t, ...T.mix), fryK = seg(t, ...T.fry);
    placeBits(onionBits, onionData, t, (d, c) => c.copy(C.onionRaw).lerp(C.onionCooked, smooth(fryK * 1.3 - d.k * 0.3)).lerp(C.riceRed, smooth(mixK * 1.4 - d.k * 0.4) * 0.35));
    placeBits(chickenBits, chickenData, t, (d, c) => c.copy(C.chickenRaw).lerp(C.chickenCooked, smooth(fryK * 1.2 - d.k * 0.2)).lerp(C.riceRed, smooth(mixK * 1.4 - d.k * 0.4) * 0.3));
    placeBits(rice, riceData, t, (d, c) => c.copy(C.rice).lerp(C.riceRed, smooth(mixK * 1.5 - d.delay * 0.5)));

    // 溶き卵：お椀を傾けて、一気に流し込む
    {
      const go = seg(t, ...T.eggIn), back = seg(t, T.pour[1], T.pour[1] + 0.6);
      const over = V(PAN.x - 0.9, FLOOR + 1.9, PAN.z - 0.3);
      eggBowl.position.copy(back > 0 ? arc(over, EGG_BOWL, easeInOut(back), 1) : arc(EGG_BOWL, over, easeInOut(go), 1.5));
      const tip = seg(t, T.pour[0] - 0.3, T.pour[0] + 0.1) * (1 - back);
      eggBowl.rotation.set(0, 0, -easeInOut(tip) * 1.9);
      eggBowl.surface.visible = t < T.pour[1];
      const pk = seg(t, ...T.pour);
      eStream.set(over.clone().add(V(0.75, 0.1, 0)), V(PAN.x - 0.1, FLOOR + 0.05, PAN.z), pk > 0 && pk < 1 ? 0.12 * Math.sin(Math.PI * clamp(pk * 1.3)) + 0.02 : 0);
    }
    // 菜箸（半熟にする）
    {
      const k = seg(t, T.curd[0] - 0.3, T.curd[1] + 0.2);
      chop.visible = k > 0 && k < 1;
      const a = t * 7;
      chop.position.set(PAN.x + Math.cos(a) * 0.4, FLOOR + 0.05 + (1 - Math.sin(Math.PI * k)) * 2, PAN.z + Math.sin(a * 1.3) * 0.35);
      chop.rotation.set(0.35, 0, -0.3);
    }
    updateEgg(t);

    // 返す：卵ごとフライパンから皿へ、くるりと半回転。途中（横向きのとき）で、形の整ったオムライスに替える。
    // 回す中心 pivot は、鍋ではオムライスの中心の 0.15 上、皿では 0.15 下（半回転で上下が入れ替わる）
    {
      const kk = easeInOut(seg(t, ...T.flip));
      const D = 0.15, OMU_C = 0.1;
      const p0 = V(PAN.x, FLOOR + OMU_C + D, PAN.z), p1 = V(PLATE.x, PLATE_TOP + 0.13 - D, PLATE.z);
      const pivot = p0.clone().lerp(p1, kk).add(V(0, Math.sin(Math.PI * kk) * 2.4, 0));
      eggRoot.position.copy(pivot);
      eggRoot.rotation.set(0, 0, -kk * Math.PI);
      egg.position.copy(p0).negate();          // 卵の網目は世界の座標で作っているので、pivot を原点に戻す
      egg.visible = egg.visible && kk < 0.5;
      omu.visible = kk >= 0.5;
      const sk = seg(t, T.flip[1], T.flip[1] + 0.5);
      const settle = 1 - 0.1 * Math.sin(sk * Math.PI * 2) * (1 - sk);   // 着地で少しつぶれて戻る
      omu.position.copy(pivot).add(V(0, -D, 0).applyEuler(eggRoot.rotation));
      omu.rotation.set(0, 0, eggRoot.rotation.z + Math.PI);
      omu.scale.set(1, settle, 1);
    }
    // 仕上げのケチャップの線と、パセリ
    {
      const k = seg(t, ...T.draw);
      garnish.position.set(PLATE.x, PLATE_TOP + 0.13, PLATE.z);   // オムライスの中心の高さ（返すところの p1 + D）
      line.visible = k > 0;
      const segs = Math.floor(360 * k);
      line.geometry.setDrawRange(0, segs * 10 * 6);
      const gk = seg(t, ...T.garnish);
      parsData.forEach((d, i) => {
        const q = clamp(gk * 1.4 - d.d * 0.4);
        const y = OMU_TOP(d.x, d.z) + 0.04 + (1 - easeIn(q)) * 1.5;
        place(parsley, i, V(d.x, y, d.z), d.rot, q > 0 ? 1 : 0);
      });
      parsley.instanceMatrix.needsUpdate = true;
    }

    // 湯気ときらめき
    panSteam.position.set(pn.position.x, FLOOR + 0.2, pn.position.z);
    panSteam.update(t, 0.6 * seg(t, T.fry[0], T.fry[0] + 1) * (1 - seg(t, T.flip[0], T.flip[0] + 0.5)));
    plateSteam.update(t, seg(t, T.flip[1], T.flip[1] + 1));
    spark.update(seg(t, ...T.done));
  }

  return { scene, camera, update, render: st.render };
}
