// 「お餅の気球」（channels/cooking 20261128-006）の舞台。型：断面・失敗から直す・だんだん大きく。
// 網で焼くと膨らむ → 断面（中の水が湯気になり、皮を内側から押す）→ 冷めるとカチカチ → 弱火でじっくり
// → 強火で急ぐと破れてしぼむ → 網を離してゆっくり → 大きなお餅（カメラは止める）→ 外で特大のお餅が、網ごと気球になって空へ。
//   S0 お餅を焼きます S1 網で膨らむ / S2 湯気が皮を押す（断面） / S3 冷めるとカチカチ S4 でんぷんが固まり直す S5 弱火でじっくり
//   S6 強火で急ぐと破れてしぼむ S7 網を離してゆっくり / S8 大きくても大丈夫 S9 もっと大きく膨らむ
//   S10 もっと大きなお餅を焼くと S11 湯気は空気より軽い / S12 網ごと浮かんでお正月の空へ S13 お餅の気球です
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, rng, cues, backOut,
  setupStage, place, steam, sparkles, mat, glossy, loadFont, tag, shots, pop,
} from './kit/core.js';
import { kitchen, stove, plate } from './kit/kitchen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 置き場所（1 = 約 10cm）
const STOVE = V(0, 0, 0.5);          // 焼くところ
const GRILL_Y = 0.62;                // 網の高さ（コンロの上）
const HARD = V(-5.5, 0, 1.0);        // 冷めたお餅（皿の上）
const BIG = V(7, 0, 0.5);            // 大きなお餅を焼くコンロ
const MICRO = V(40, 4, 0);           // 断面の画
const OUT = V(2000, 0, 0);           // 外（台所から遠くに置く）

/** お餅の焼き色（白地に薄い焦げ目） */
function mochiTexture(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, 256, 256);
  const R = rng(seed);
  for (let i = 0; i < 26; i++) {
    const x = R() * 256, y = R() * 256, r = 8 + R() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(196,132,64,0.55)'); gr.addColorStop(1, 'rgba(196,132,64,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 切り餅（幅 w・高さ h・奥行き d）と、上に膨らむところ。puff(k) で膨らむ（0〜1、1 で丸く大きく）。
 * balloon(k) で、膨らみが大きな球になる（気球）。底の中心が原点 */
function mochi(w, h, d, seed = 1) {
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ map: mochiTexture(seed), roughness: 0.55, clearcoat: 0.2, sheen: 0.4 });
  const base = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.25), m);
  base.position.y = h / 2; base.castShadow = true;
  const skinMat = new THREE.MeshPhysicalMaterial({ color: 0xfffbf2, roughness: 0.45, clearcoat: 0.3, sheen: 0.5 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), skinMat);   // 上半分（膨らみ）
  dome.castShadow = true;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), skinMat);   // 気球になったとき
  ball.castShadow = true; ball.visible = false;
  const ooze = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skinMat);   // 破れて、こぼれた中身
  ooze.visible = false;
  g.add(base, dome, ball, ooze);
  g.puff = (k, burst = 0) => {
    const kk = Math.max(0, k);
    const sx = w * 0.46 * (0.5 + 0.5 * smooth(kk * 2)), sz = d * 0.46 * (0.5 + 0.5 * smooth(kk * 2));
    const sy = h * (0.3 + 1.6 * kk) * (1 - burst * 0.8);
    dome.visible = kk > 0.01; ball.visible = false;
    dome.scale.set(sx * (1 + burst * 0.15), Math.max(0.001, sy), sz * (1 + burst * 0.15));
    dome.position.y = h * 0.92;
    ooze.visible = burst > 0.01;
    ooze.scale.set(w * 0.2 * burst, h * 0.35 * burst, d * 0.25 * burst);
    ooze.position.set(w * 0.5, h * 0.75, 0);
  };
  g.balloon = (k) => {   // 0 → 1 で、膨らみが大きな球（気球）に
    dome.visible = false; ball.visible = true; ooze.visible = false;
    const r = lerp(w * 0.46, w * 0.95, k), ry = lerp(h * 1.9, w * 1.0, k);
    ball.scale.set(r, ry, lerp(d * 0.46, w * 0.95, k));
    ball.position.y = h * 0.92 + ry * 0.85 * k;
  };
  g.base = base; g.dome = dome;
  g.puff(0);
  return g;
}

/** 焼き網（幅 s。上面が y = 0） */
function grill(s, wires = 13) {
  const g = new THREE.Group();
  const m = mat(0xb8bcc2, { metalness: 0.85, roughness: 0.3 });
  const r = s * 0.008;
  for (let i = 0; i < wires; i++) {
    const x = -s / 2 + (s * i) / (wires - 1);
    const a = new THREE.Mesh(new THREE.CylinderGeometry(r, r, s, 6), m); a.rotation.x = Math.PI / 2; a.position.set(x, -r, 0); g.add(a);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, s, 6), m); b.rotation.z = Math.PI / 2; b.position.set(0, -r * 3, x); g.add(b);
  }
  const frame = new THREE.Mesh(new THREE.TorusGeometry(s * 0.7, r * 2.2, 6, 4), m);
  frame.rotation.set(Math.PI / 2, 0, Math.PI / 4); frame.scale.set(1, 1, 1); frame.position.y = -r * 2; g.add(frame);
  return g;
}

export async function build({ renderer, timing, W, H }) {
  const { S, end } = cues(timing);
  await loadFont('NotoSansJP-Black.otf');
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  camera.far = 1600; camera.updateProjectionMatrix();
  kitchen(scene);
  const R = rng(20261128006);

  // ---------- 台所：コンロと網と切り餅 ----------
  const sv = stove(); sv.position.copy(STOVE); scene.add(sv);
  const net = grill(1.9); scene.add(net);
  const MW = 0.62, MHh = 0.17, MD = 0.48;
  const m1 = mochi(MW, MHh, MD, 11); scene.add(m1);
  const st1 = steam(10, 21); scene.add(st1);
  // 冷めたお餅（皿の上で、箸でつつく）
  const pl = plate(1.2); pl.position.copy(HARD); scene.add(pl);
  const hard = mochi(MW, MHh, MD, 12); hard.position.copy(HARD).add(V(0, 0.12, 0)); hard.rotation.y = 0.4; scene.add(hard);
  hard.base.material = hard.base.material.clone(); hard.base.material.color.setHex(0xe8e2d4); hard.base.material.roughness = 0.9;
  const sticks = new THREE.Group();
  for (const dz of [-0.05, 0.05]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 2.3, 10), mat(0x8a4b2a, { roughness: 0.5 }));
    c.position.set(0, 1.15, dz); sticks.add(c);
  }
  scene.add(sticks);
  // 大きなお餅（2つ目のコンロ）
  const sv2 = stove(); sv2.position.copy(BIG); scene.add(sv2);
  const net2 = grill(2.6); net2.position.copy(BIG).add(V(0, GRILL_Y, 0)); scene.add(net2);
  const m2 = mochi(MW * 2.6, MHh * 1.8, MD * 2.6, 13); m2.position.copy(BIG).add(V(0, GRILL_Y, 0)); scene.add(m2);
  const st2 = steam(12, 23); st2.position.copy(BIG).add(V(0, GRILL_Y + 1.2, 0)); st2.scale.setScalar(1.6); scene.add(st2);

  // ---------- 断面：中の水が湯気になり、皮を内側から押す ----------
  {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: 0x2a3550 }));
    back.position.copy(MICRO).add(V(0, 0, -4)); scene.add(back);
  }
  const CW = 4.4, CH = 1.1;
  const cut = new THREE.Group(); cut.position.copy(MICRO).add(V(0, -1.6, 0)); scene.add(cut);
  const cutMat = new THREE.MeshStandardMaterial({ color: 0xf7f1e3, roughness: 0.7 });
  const skinTop = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, false, 0, Math.PI), cutMat);   // 膨らむ皮（半分の筒を断面として）
  skinTop.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(CW, CH, 0.6), cutMat); slab.position.y = CH / 2; cut.add(slab);
  const skin = new THREE.Mesh(new THREE.TorusGeometry(1, 0.11, 12, 48, Math.PI), new THREE.MeshStandardMaterial({ color: 0xf0e3c8, roughness: 0.6 }));
  cut.add(skin);
  const pocket = new THREE.Mesh(new THREE.CircleGeometry(1, 48, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x7d8fbf }));
  cut.add(pocket);
  const ND = 40;
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 10, 8), glossy(0x5aa7f0), ND); drops.frustumCulled = false; cut.add(drops);
  const dData = Array.from({ length: ND }, () => ({ x: R.range(-CW / 2 + 0.3, CW / 2 - 0.3), y: R.range(0.2, CH - 0.15), ph: R(), s: R.range(0.7, 1.2) }));
  const NS = 36;
  const puffs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, roughness: 1, depthWrite: false }), NS);
  puffs.frustumCulled = false; cut.add(puffs);
  const sData = Array.from({ length: NS }, () => ({ a: R() * Math.PI, r: R.range(0.1, 0.9), ph: R(), s: R.range(0.6, 1.5) }));
  const upArrows = [-0.9, 0, 0.9].map((x) => {
    const a = new THREE.Group();
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 10), glossy(0xff8a3c)); s.position.y = 0.25;
    const hd = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 14), glossy(0xff8a3c)); hd.position.y = 0.6;
    a.add(s, hd); a.position.set(x, 0, 0.35); cut.add(a); return a;
  });

  // 札
  const tags = {
    steam: tag('水 → 湯気', 0.26, { bg: 0xffffff }),
    push: tag('皮を内側から押す', 0.22, { bg: 0xff8a3c, fg: 0xffffff }),
    hard: tag('カチカチ', 0.2, { bg: 0x5b8fd6, fg: 0xffffff }),
    low: tag('弱火でじっくり', 0.15, { bg: 0xffffff }),
    burst: tag('強火：破れる', 0.16, { bg: 0xe8453c, fg: 0xffffff }),
    far: tag('網を離す', 0.18, { bg: 0xffffff }),
    big: tag('大', 0.3, { bg: 0xffffff }),
  };
  tags.steam.position.copy(MICRO).add(V(0, 1.5, 0.5));
  tags.push.position.copy(MICRO).add(V(0, 1.5, 0.5));
  tags.hard.position.copy(HARD).add(V(0, 0.95, 0.4));
  tags.low.position.copy(STOVE).add(V(0, 1.35, 0.6));
  tags.burst.position.copy(STOVE).add(V(0, 1.35, 0.6));
  tags.far.position.copy(STOVE).add(V(0, 1.75, 0.6));
  tags.big.position.copy(BIG).add(V(0, 2.5, 0.8));
  Object.values(tags).forEach((g) => scene.add(g));

  // ---------- 外：特大のお餅 → 気球 ----------
  {
    const c = document.createElement('canvas'); c.width = 16; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#2f7fd8'); gr.addColorStop(0.6, '#86bff0'); gr.addColorStop(1, '#e4f2fc');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide }));
    sky.position.copy(OUT); scene.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(560, 64), mat(0x9fae7a, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.copy(OUT).add(V(0, 0.02, 0)); scene.add(ground);
  }
  const house = (p, w, h, d, wall, roof) => {
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.2), mat(wall, { roughness: 0.8 })); b.position.y = h / 2;
    const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.6, 4), mat(roof, { roughness: 0.6 }));
    r.position.y = h + h * 0.3; r.rotation.y = Math.PI / 4; r.scale.set(1, 1, d / w);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.25, h * 0.25), mat(0xbfe2ff, { roughness: 0.1 })); win.position.set(w * 0.2, h * 0.55, d / 2 + 0.01);
    g.add(b, r, win);
    return g;
  };
  for (let i = 0; i < 22; i++) {
    const a = R.range(0.2, Math.PI - 0.2) + Math.PI, rr = R.range(40, 120);
    const p = OUT.clone().add(V(Math.cos(a) * rr * 1.3, 0, Math.sin(a) * rr - 10));
    house(p, 7 + (i % 3), 6 + (i % 2), 7, [0xf6efe2, 0xeee6d6, 0xf1e1c6][i % 3], [0xc2563c, 0x4d6fa8, 0x6a8a3e, 0x8a5a3a][i % 4]);
  }
  // たき火と、大きな網（4本の脚）
  const FIRE = OUT.clone();
  const logs = new THREE.Group(); logs.position.copy(FIRE); scene.add(logs);
  for (let i = 0; i < 6; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 9, 10), mat(0x6b4426, { roughness: 0.9 }));
    l.rotation.set(Math.PI / 2 - 0.25, (i / 6) * Math.PI * 2, 0); l.position.y = 1.2; logs.add(l);
  }
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9 });
  const flames = Array.from({ length: 14 }, (_, i) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4, 10), fireMat);
    const a = (i / 14) * Math.PI * 2, r = i % 2 ? 1.2 : 2.4;
    f.position.copy(FIRE).add(V(Math.cos(a) * r, 2.5, Math.sin(a) * r)); scene.add(f); return f;
  });
  const fireLight = new THREE.PointLight(0xff9a40, 0, 60, 1.5); fireLight.position.copy(FIRE).add(V(0, 4, 3)); scene.add(fireLight);
  const GN = 8.5;   // 大きな網の高さ
  const legs = [];
  for (const [x, z] of [[-11, -9], [11, -9], [-11, 9], [11, 9]]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, GN, 10), mat(0x6e6e72, { metalness: 0.6, roughness: 0.4 }));
    l.position.copy(FIRE).add(V(x, GN / 2, z)); scene.add(l); legs.push(l);
  }
  const giant = new THREE.Group(); giant.position.copy(FIRE).add(V(0, GN, 0)); scene.add(giant);
  const bigNet = grill(24, 15); giant.add(bigNet);
  const mg = mochi(16, 4.2, 12.5, 14); giant.add(mg);
  const gSteam = steam(16, 27); gSteam.position.copy(FIRE).add(V(0, GN + 14, 0)); gSteam.scale.setScalar(9); scene.add(gSteam);
  const gSpark = sparkles(16, 29); scene.add(gSpark);
  // 凧（お正月の空）
  const kite = new THREE.Group();
  {
    const shape = new THREE.Shape(); shape.moveTo(0, 3); shape.lineTo(2, 0); shape.lineTo(0, -3.4); shape.lineTo(-2, 0); shape.closePath();
    const body = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0xe8453c, side: THREE.DoubleSide }));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide })); dot.position.z = 0.02;
    kite.add(body, dot);
    for (let i = 0; i < 6; i++) {
      const tl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.9), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xffd447 : 0xe8453c, side: THREE.DoubleSide }));
      tl.position.set(0, -3.6 - i * 1.0, 0); kite.add(tl); kite[`t${i}`] = tl;
    }
  }
  kite.position.copy(OUT).add(V(-26, 70, -40)); kite.scale.setScalar(1.6); scene.add(kite);
  const outTags = {
    huge: tag('特大', 0.7, { bg: 0xffffff }),
    light: tag('湯気は空気より軽い', 0.42, { bg: 0xff8a3c, fg: 0xffffff }),
  };
  const CAM_OUT = OUT.clone().add(V(0, 12, 112)), LOOK_OUT = OUT.clone().add(V(0, 16, 0));
  {
    const fwd = LOOK_OUT.clone().sub(CAM_OUT).normalize();
    for (const [k, dy] of [['huge', 3.0], ['light', 3.0]]) {
      outTags[k].position.copy(CAM_OUT).add(fwd.clone().multiplyScalar(16)).add(V(0, dy, 0));
      outTags[k].lookAt(CAM_OUT); scene.add(outTags[k]);
    }
  }

  // ---------- 段取り ----------
  const T = {
    puff1: [S(1).start + 0.3, S(1).end + 0.3],
    poke: [S(3).start + 0.2, S(4).end],
    lowPuff: [S(5).start + 0.3, S(6).start - 0.1],
    hotPuff: [S(6).start + 0.4, S(6).start + 1.6],
    burst: [S(6).start + 1.6, S(6).start + 2.2],
    lift: [S(7).start, S(7).start + 0.8],
    slowPuff: [S(7).start + 0.8, S(8).start - 0.1],
    bigPuff: [S(9).start + 0.2, S(9).end + 0.3],
    gPuff: [S(10).start + 0.5, S(11).end],
    gLift: [S(12).start, end],
  };
  const near = (dy = 0.3) => STOVE.clone().add(V(0, GRILL_Y + dy, 0));
  const cam = shots(camera, [
    [0, STOVE.clone().add(V(0.6, 2.0, 3.8)), near(0.1), STOVE.clone().add(V(0.5, 1.8, 3.4)), near(0.15)],
    [S(2).start, MICRO.clone().add(V(0, 0.2, 10.5)), MICRO.clone().add(V(0, -0.2, 0)), MICRO.clone().add(V(0, 0.1, 9.8)), MICRO.clone().add(V(0, -0.1, 0))],
    [S(3).start, HARD.clone().add(V(0.4, 1.6, 3.6)), HARD.clone().add(V(0, 0.35, 0)), HARD.clone().add(V(0.3, 1.4, 3.2)), HARD.clone().add(V(0, 0.35, 0))],
    [S(5).start, STOVE.clone().add(V(0.6, 2.0, 4.6)), near(0.15), STOVE.clone().add(V(0.4, 1.8, 4.2)), near(0.2)],
    [S(7).start, STOVE.clone().add(V(0.4, 2.3, 4.8)), near(0.5), STOVE.clone().add(V(0.3, 2.2, 4.5)), near(0.55)],
    [S(8).start, BIG.clone().add(V(0, 3.4, 7.2)), BIG.clone().add(V(0, GRILL_Y + 0.9, 0)), BIG.clone().add(V(0, 3.4, 7.2)), BIG.clone().add(V(0, GRILL_Y + 0.9, 0))],   // 止める
    [S(10).start - 0.1, CAM_OUT, LOOK_OUT, CAM_OUT, LOOK_OUT],   // 止める
    [S(12).start, CAM_OUT, LOOK_OUT, CAM_OUT.clone().add(V(0, -4, 40)), LOOK_OUT],
    [S(13).start, CAM_OUT.clone().add(V(0, -4, 40)), LOOK_OUT, CAM_OUT.clone().add(V(0, -5, 60)), LOOK_OUT],
  ]);

  function update(t) {
    // 台所のお餅（1つを、焼き方を変えて使い回す）
    {
      const lift = easeInOut(seg(t, T.lift[0], T.lift[1]));
      const gy = GRILL_Y + 0.55 * lift;
      net.position.copy(STOVE).add(V(0, gy, 0));
      m1.position.copy(STOVE).add(V(0, gy, 0));
      let k = 0, burst = 0, strong = 0.6;
      if (t < S(2).start) k = 0.85 * easeOut(seg(t, T.puff1[0], T.puff1[1]));
      else if (t >= S(5).start && t < S(6).start) k = 0.55 * smooth(seg(t, T.lowPuff[0], T.lowPuff[1]));
      else if (t >= S(6).start && t < S(7).start) {
        strong = 1.9;
        k = 1.05 * easeIn(seg(t, T.hotPuff[0], T.hotPuff[1]));
        burst = easeOut(seg(t, T.burst[0], T.burst[1]));
      } else if (t >= S(7).start) k = 0.9 * smooth(seg(t, T.slowPuff[0], T.slowPuff[1]));
      if (t >= S(5).start && t < S(5).start + 0.3) k = 0;
      // 破れたら、横に白い中身がこぼれる
      m1.puff(k * (1 - burst * 0.6), burst);
      m1.rotation.y = 0.3;
      const fire = t < S(2).start || (t >= S(5).start && t < S(8).start);
      sv.flame(t, fire ? strong : 0);
      st1.position.copy(m1.position).add(V(0, 0.6, 0));
      st1.update(t, fire && k > 0.2 ? 1 : 0);
      tags.low.scale.setScalar(pop(t, S(5).start + 0.3, S(6).start - 0.2));
      tags.burst.scale.setScalar(pop(t, T.burst[0], S(7).start - 0.2));
      tags.far.scale.setScalar(pop(t, T.lift[0] + 0.2, S(8).start - 0.2));
    }
    // 冷めたお餅を、箸でつつく
    {
      const on = t >= S(3).start - 0.3 && t < S(5).start;
      sticks.visible = on;
      const tap = Math.abs(Math.sin((t - T.poke[0]) * Math.PI * 2.2));
      sticks.position.copy(HARD).add(V(0.2, 0.32 + 0.35 * tap, 0));
      sticks.rotation.z = -0.35;
      hard.position.y = HARD.y + 0.12 + (tap < 0.12 && t > T.poke[0] && t < T.poke[1] ? 0.02 : 0);
      tags.hard.scale.setScalar(pop(t, S(3).start + 0.4, S(5).start - 0.3));
    }
    // 断面
    {
      const k = smooth(seg(t, S(2).start + 0.3, S(2).end - 0.3));
      const R0 = 0.55 + 1.0 * k;
      const top = CH;
      pocket.scale.set(R0 * 1.15, R0 * 0.75, 1); pocket.position.set(0, top - 0.05, 0.31);
      skin.scale.set(R0 * 1.15 + 0.1, R0 * 0.75 + 0.1, 1); skin.position.set(0, top - 0.05, 0.29);
      dData.forEach((d, i) => {
        const turn = seg(t, S(2).start + 0.3 + d.ph * 2.0, S(2).start + 0.8 + d.ph * 2.0);
        place(drops, i, V(d.x * (1 - turn * 0.5), d.y + turn * 0.5, 0.33), V(0, 0, 0), (1 - turn) * d.s + 0.0001);
      });
      drops.instanceMatrix.needsUpdate = true;
      sData.forEach((d, i) => {
        const a = d.a + Math.sin(t * 2 + d.ph * 6) * 0.2;
        const r = d.r * R0;
        const p = V(Math.cos(a) * r * 1.1, top - 0.05 + Math.sin(a) * r * 0.7, 0.34);
        place(puffs, i, p, V(0, 0, 0), k > 0.05 ? d.s * (0.6 + 0.4 * k) : 0);
      });
      puffs.instanceMatrix.needsUpdate = true;
      upArrows.forEach((a, i) => { a.scale.setScalar(pop(t, S(2).start + 2.0 + i * 0.1, S(3).start - 0.2)); a.position.y = top + R0 * 0.75 - 0.3; });
      tags.steam.scale.setScalar(pop(t, S(2).start + 0.3, S(2).start + 1.9));
      tags.push.scale.setScalar(pop(t, S(2).start + 2.0, S(3).start - 0.2));
    }
    // 大きなお餅（カメラは止めたまま膨らむ）
    {
      const k = easeOut(seg(t, T.bigPuff[0], T.bigPuff[1]));
      m2.puff(k); m2.rotation.y = 0.2;
      sv2.flame(t, t >= S(8).start - 0.2 && t < S(10).start ? 0.6 : 0);
      st2.update(t, k > 0.2 && t < S(10).start ? 1 : 0);
      tags.big.scale.setScalar(pop(t, S(8).start + 0.3, S(10).start - 0.2));
    }
    // 外：特大 → 気球
    {
      const k = easeOut(seg(t, T.gPuff[0], T.gPuff[1]));
      const bk = easeInOut(seg(t, S(11).start, S(12).start + 0.6));
      if (bk > 0) mg.balloon(bk); else mg.puff(k);
      const up = seg(t, T.gLift[0], T.gLift[1]);
      const rise = 70 * easeIn(up) * 0.4 + 42 * up;   // ふわりと、だんだん速く
      giant.position.copy(FIRE).add(V(Math.sin(t * 0.7) * 1.5 * up, GN + rise, 0));
      giant.rotation.z = Math.sin(t * 0.9) * 0.05 * up;
      flames.forEach((f, i) => { f.scale.set(1, 0.8 + 0.3 * Math.sin(t * 9 + i * 1.3), 1); f.visible = t >= S(10).start - 0.2; });
      fireLight.intensity = t >= S(10).start - 0.2 ? 40 : 0;
      gSteam.position.copy(giant.position).add(V(0, 20 + 10 * bk, 0));
      gSteam.update(t, k > 0.3 && up < 0.3 ? 1 : 0);
      gSpark.position.copy(giant.position).add(V(0, 18, 8)); gSpark.scale.setScalar(12);
      gSpark.update(seg(t, S(13).start - 0.2, S(13).start + 1.4));
      outTags.huge.scale.setScalar(pop(t, S(10).start + 0.3, S(11).start - 0.2));
      outTags.light.scale.setScalar(pop(t, S(11).start + 0.1, S(12).start - 0.1));
      kite.position.x = OUT.x - 26 + Math.sin(t * 0.5) * 3;
      kite.rotation.z = Math.sin(t * 1.3) * 0.12;
      for (let i = 0; i < 6; i++) kite[`t${i}`].position.x = Math.sin(t * 3 + i * 0.8) * 0.25 * i;
    }
    // 外は遠くと手前の札の両方を見せるので、ぼかさない
    st.bokeh.uniforms.aperture.value = t >= S(10).start - 0.1 ? 0.0000005 : 0.0006;
    let tgt = cam(t);
    if (t >= S(12).start) {   // 浮かんだ気球を追う
      const k = easeInOut(seg(t, S(12).start, S(12).start + 1.2));
      tgt = tgt.clone().lerp(giant.position.clone().add(V(0, 12, 0)), k);
      camera.lookAt(tgt);
    }
    st.focusOn(tgt);
  }

  return { scene, camera, update, render: st.render };
}
