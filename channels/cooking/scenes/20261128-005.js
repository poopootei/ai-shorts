// 「赤富士のかき氷」（channels/cooking 20261128-005）の舞台。型：失敗から直す・断面・だんだん大きく。
// にごった氷（外から凍る → 空気が真ん中へ）→ 箱で上から凍らせて透明に → 冷たすぎてガリガリ → 少し置いてふわふわ。
// 最後は外で、削った氷の山が 1杯 → 10個 → 100個と大きくなり（カメラは止める）、空からイチゴのシロップ → 朝日の赤富士。
//   S0 かき氷を作ります S1 冷凍庫の氷から / S2 真ん中が白くにごる S3 外から凍る→空気が真ん中へ（断面）
//   S4 箱に入れて上から凍らせる S5 空気が下へ→透明 / S6 出したばかりはガリガリ S7 冷たすぎて粗く割れる
//   S8 少し置くとふわふわ / S9 一杯じゃ足りない S10 10個・100個で山 / S11 シロップを空から S12 赤富士
import {
  THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, easeIn, easeInOut, seg, rng, cues, backOut,
  setupStage, place, sparkles, mat, glossy, loadFont, tag, shots, pop,
} from './kit/core.js';
import { kitchen } from './kit/kitchen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 置き場所（1 = 約 10cm）
const BLOCK = V(0, 0.62, 0.6);      // にごった氷（断面を見せる）
const BOX = V(6.5, 0.1, 0);         // 上から凍らせる箱（底の板の厚さ 0.1 だけ上げて、台の上に置く。台と同じ高さの面はちらつく）
const SHAVE = V(13, 0, 0.5);        // 削るところ（器の中心）
const OUT = V(2000, 0, 0);          // 外（台所から遠くに置く）
const MTN = OUT.clone().add(V(0, 0, -260));   // 山のふもとの中心
const MH = 60, MR = 90;             // 山の高さ・すその半径

/** 富士山の形（すそが広がり、上が平ら）。かき氷の山にも使う。高さ 1・すその半径 1 */
function fujiProfile(n = 40) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const y = i / n;
    pts.push(new THREE.Vector2(0.09 + 0.91 * Math.pow(1 - y, 1.5), y));
  }
  pts.push(new THREE.Vector2(0.06, 0.985), new THREE.Vector2(0.0, 0.97));   // 頂上の浅いくぼみ
  return pts;   // すそ → 上の順（外から見て表になる）
}

/** かき氷の器の山（丸いドーム）。高さ 1・半径 1 */
function domeProfile(n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.max(0.0, Math.cos(a)), Math.sin(a)));
  }
  return pts;
}

export async function build({ renderer, timing, W, H }) {
  const { S, end } = cues(timing);
  await loadFont('NotoSansJP-Black.otf');
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  camera.far = 2400; camera.updateProjectionMatrix();
  kitchen(scene);
  const R = rng(20261128005);

  const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.38, roughness: 0.08,
    clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  const cloudyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, roughness: 1, depthWrite: false, flatShading: true });
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x8fc4ff, transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false });
  const bubbleGeo = new THREE.SphereGeometry(0.035, 8, 6);
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const arrowMat = glossy(0x3c8de8);
  const arrow = (len = 0.5) => {   // 矢印（-Y 向き）
    const g = new THREE.Group();
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 10), arrowMat); s.position.y = len / 2 + 0.12;
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 14), arrowMat); h.rotation.x = Math.PI; h.position.y = 0.11;
    g.add(s, h);
    return g;
  };

  // ---------- 1. にごった氷（断面：外から凍る → 空気が真ん中へ） ----------
  const B = 1.1;
  const block = new THREE.Group(); block.position.copy(BLOCK); scene.add(block);
  const shell = new THREE.Mesh(new RoundedBoxGeometry(B, B, B, 3, 0.08), iceMat); block.add(shell);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 2), cloudyMat); core.scale.set(1, 0.85, 1); block.add(core);
  const NB = 90;
  const bubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, NB); bubbles.frustumCulled = false; block.add(bubbles);
  const bData = Array.from({ length: NB }, () => {
    const p = V(R.range(-0.45, 0.45), R.range(-0.45, 0.45), R.range(-0.45, 0.45));
    const c = p.clone().normalize().multiplyScalar(R.range(0, 0.28));
    return { p, c, s: R.range(0.6, 1.3) };
  });
  const inArrows = [];
  for (const [dir, rot] of [[V(1, 0, 0), [0, 0, -Math.PI / 2]], [V(-1, 0, 0), [0, 0, Math.PI / 2]], [V(0, 1, 0), [0, 0, 0]], [V(0, 0, 1), [Math.PI / 2, 0, 0]]]) {
    const a = arrow(0.4); a.rotation.set(...rot); a.position.copy(dir.clone().multiplyScalar(B / 2 + 0.75));
    block.add(a); inArrows.push(a);
  }

  // ---------- 2. 箱で上から凍らせる（手前を切った箱） ----------
  const BW = 1.6, BH = 1.5, BD = 1.4;
  const box = new THREE.Group(); box.position.copy(BOX); scene.add(box);
  {
    const wall = mat(0x2f7fc0, { roughness: 0.6 });
    const t = 0.1;
    const parts = [[BW + 2 * t, t, BD + t, 0, -t / 2, -t / 2], [t, BH, BD + t, -BW / 2 - t / 2, BH / 2, -t / 2], [t, BH, BD + t, BW / 2 + t / 2, BH / 2, -t / 2],
      [BW + 2 * t, BH, t, 0, BH / 2, -BD / 2 - t / 2]];
    for (const [w, h, d, x, y, z] of parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall); m.position.set(x, y, z); m.castShadow = true; box.add(m); }
    const inner = mat(0xe9f2f8, { roughness: 0.8 });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), inner); back.position.set(0, BH / 2, -BD / 2 + 0.001); box.add(back);
  }
  const WD = 1.2;   // 水の深さ
  const boxWater = new THREE.Mesh(new THREE.BoxGeometry(BW - 0.02, 1, BD - 0.02), waterMat); box.add(boxWater);
  const boxIce = new THREE.Mesh(new THREE.BoxGeometry(BW - 0.02, 1, BD - 0.02), new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.5, roughness: 0.05, clearcoat: 1, depthWrite: false })); box.add(boxIce);
  const NB2 = 70;
  const bubbles2 = new THREE.InstancedMesh(bubbleGeo, bubbleMat, NB2); bubbles2.frustumCulled = false; box.add(bubbles2);
  const b2 = Array.from({ length: NB2 }, () => ({ x: R.range(-0.7, 0.7), y: R.range(0.15, WD), z: R.range(-0.6, 0.6), s: R.range(0.6, 1.3) }));
  const downArrows = [-0.45, 0.45].map((x) => { const a = arrow(0.45); a.position.set(x, BH + 0.35, 0.2); box.add(a); return a; });
  // 透明な氷（箱から出す）と、にごった下の部分
  const clear = new THREE.Mesh(new RoundedBoxGeometry(BW - 0.06, 0.9, BD - 0.06, 3, 0.06),
    new THREE.MeshPhysicalMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.5, roughness: 0.02, clearcoat: 1, depthWrite: false }));
  scene.add(clear);
  const clearSpark = sparkles(12, 51); scene.add(clearSpark);

  // ---------- 3. 削る（台の上で氷を回し、刃で削る） ----------
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe9ff, transparent: true, opacity: 0.35, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  const cup = (() => {   // かき氷の器（脚のあるガラス）
    const V2 = (x, y) => new THREE.Vector2(x, y);
    const pts = [V2(0, 0.01), V2(0.55, 0.01), V2(0.55, 0.06), V2(0.14, 0.12), V2(0.12, 0.45), V2(0.9, 0.75), V2(1.25, 1.05), V2(1.2, 1.07), V2(0.85, 0.8), V2(0, 0.62)];
    return new THREE.Mesh(new THREE.LatheGeometry(pts, 64), glassMat);
  })();
  cup.position.copy(SHAVE); scene.add(cup);
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true });
  const mound = new THREE.Mesh(new THREE.LatheGeometry(domeProfile(), 48), snowMat.clone());
  {
    const pos = mound.geometry.attributes.position;
    mound.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
  }
  mound.position.copy(SHAVE).add(V(0, 0.7, 0)); scene.add(mound);
  // 削る台：柱2本と上の板。氷はその下で回る
  const rig = new THREE.Group(); rig.position.copy(SHAVE); scene.add(rig);
  {
    const red = glossy(0xd23b3b, { roughness: 0.4 });
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new RoundedBoxGeometry(0.22, 4.4, 0.22, 2, 0.05), red); p.position.set(sx * 1.75, 2.2, -0.9); rig.add(p); }
    const top = new THREE.Mesh(new RoundedBoxGeometry(3.9, 0.3, 0.6, 2, 0.08), red); top.position.set(0, 4.45, -0.9); rig.add(top);
    const arm = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.2, 1.0, 2, 0.05), red); arm.position.set(0, 4.45, -0.4); rig.add(arm);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.03, 0.5), mat(0xdfe5ea, { metalness: 0.9, roughness: 0.2 }));
    blade.position.set(0, 2.62, 0); rig.add(blade);
    const plateTop = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.2), mat(0x9aa3ab, { metalness: 0.6, roughness: 0.4 }));
    plateTop.position.set(0, 2.6, -0.15); rig.add(plateTop);
  }
  const spinIce = new THREE.Mesh(new RoundedBoxGeometry(1.2, 1.1, 1.2, 3, 0.06),
    new THREE.MeshPhysicalMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.45, roughness: 0.02, clearcoat: 1, depthWrite: false }));
  spinIce.position.copy(SHAVE).add(V(0, 3.25, 0)); scene.add(spinIce);
  const wet = new THREE.Mesh(new RoundedBoxGeometry(1.24, 1.14, 1.24, 3, 0.07),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0, roughness: 0, clearcoat: 1, depthWrite: false }));
  wet.position.copy(spinIce.position); scene.add(wet);
  // 粗いかけら（ガリガリ）と、細かい雪（ふわふわ）
  const NC = 26;
  const chunks = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.13, 0), new THREE.MeshPhysicalMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.7, roughness: 0.1 }), NC);
  chunks.frustumCulled = false; scene.add(chunks);
  const cData = Array.from({ length: NC }, () => ({ ph: R(), vx: R.range(-1.3, 1.3), vz: R.range(-0.6, 0.9), r: R.range(0, 6), s: R.range(0.6, 1.4) }));
  const NF = 160;
  const flakes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 6, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), NF);
  flakes.frustumCulled = false; scene.add(flakes);
  const fData = Array.from({ length: NF }, () => ({ ph: R(), x: R.range(-0.55, 0.55), z: R.range(-0.4, 0.4), s: R.range(0.6, 1.4) }));

  // 札
  const tags = {
    cloudy: tag('真ん中が白い', 0.2, { bg: 0xffffff }),
    outside: tag('空気が真ん中へ', 0.19, { bg: 0x3c8de8, fg: 0xffffff }),
    top: tag('上から凍らせる', 0.2, { bg: 0x3c8de8, fg: 0xffffff }),
    clear: tag('透明な氷！', 0.24, { bg: 0xffffff }),
    cold: tag('−18℃：ガリガリ', 0.24, { bg: 0x3c8de8, fg: 0xffffff }),
    soft: tag('−3℃：ふわふわ', 0.24, { bg: 0xffffff }),
    one: tag('1杯', 0.3, { bg: 0xffffff }),
  };
  tags.cloudy.position.copy(BLOCK).add(V(0, 0.95, 0.7));
  tags.outside.position.copy(BLOCK).add(V(0, 1.15, 0.7));
  tags.top.position.copy(BOX).add(V(0, BH + 1.25, 0.5));
  tags.clear.position.copy(BOX).add(V(0, 3.2, 0.6));
  tags.cold.position.copy(SHAVE).add(V(0.3, 1.0, 2.3));   // 字幕より下
  tags.soft.position.copy(SHAVE).add(V(-0.1, 0.8, 2.3));
  tags.one.position.copy(SHAVE).add(V(1.6, 2.2, 0.8));
  Object.values(tags).forEach((g) => scene.add(g));

  // ---------- 4. 外：削った氷の山 → 赤富士 ----------
  const skyCanvas = document.createElement('canvas'); skyCanvas.width = 16; skyCanvas.height = 256;
  {
    const g = skyCanvas.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#5f7fc4'); gr.addColorStop(0.55, '#c9b8d8'); gr.addColorStop(0.8, '#ffd6b0'); gr.addColorStop(1, '#fff1dc');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas); skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat); sky.position.copy(OUT); scene.add(sky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(800, 64), mat(0x6f8f52, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.copy(OUT).add(V(0, 0.02, 0)); scene.add(ground);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 64), glossy(0x5d8fc8, { roughness: 0.1 }));
  lake.rotation.x = -Math.PI / 2; lake.scale.set(110, 35, 1); lake.position.copy(OUT).add(V(-20, 0.05, -70)); scene.add(lake);
  const house = (p, w, h, d, wall, roof) => {
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.2), mat(wall, { roughness: 0.8 })); b.position.y = h / 2;
    const r = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.6, 4), mat(roof, { roughness: 0.6 }));
    r.position.y = h + h * 0.3; r.rotation.y = Math.PI / 4; r.scale.set(1, 1, d / w);
    g.add(b, r);
    return g;
  };
  for (let i = 0; i < 14; i++) {
    const x = (i % 2 ? 1 : -1) * R.range(22, 70), z = R.range(-30, 10);
    house(OUT.clone().add(V(x, 0, z)), 7 + (i % 3), 6 + (i % 2), 7, [0xf6efe2, 0xeee6d6, 0xf1e1c6][i % 3], [0xc2563c, 0x4d6fa8, 0x6a8a3e, 0x8a5a3a][i % 4]);
  }
  for (let i = 0; i < 26; i++) {   // まわりの低い山
    const h = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x557a45, { roughness: 1 }));
    const side = i % 2 ? 1 : -1;
    h.position.copy(OUT).add(V(side * R.range(150, 420), 0, R.range(-420, -200)));
    h.scale.set(R.range(60, 110), R.range(18, 40), R.range(40, 70));
    scene.add(h);
  }
  const mtn = new THREE.Mesh(new THREE.LatheGeometry(fujiProfile(60), 96), snowMat.clone());
  {
    const pos = mtn.geometry.attributes.position;
    mtn.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3));
  }
  mtn.position.copy(MTN); scene.add(mtn);
  const WHITE = new THREE.Color(0xffffff), RED = new THREE.Color(0xd8263a);
  /** 上から k（0〜1）の高さまでを赤くする（シロップ）。器の山にも使う */
  const syrupTo = (mesh, k) => {
    const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const edge = 1 - k * 1.05;
      c.copy(WHITE).lerp(RED, smooth((y - edge) / 0.08 + 0.5));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  };
  // 大きなスプーン（かき氷だと分かるように、山に刺さる）
  const spoon = new THREE.Group();
  {
    const sm = mat(0xd9dde2, { metalness: 0.85, roughness: 0.25 });
    const bowlS = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), sm);
    bowlS.scale.set(0.5, 0.18, 0.8); bowlS.rotation.x = Math.PI;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.2, 12), sm); stem.position.set(0, 0, 2.6); stem.rotation.x = Math.PI / 2;
    spoon.add(bowlS, stem);
  }
  spoon.scale.setScalar(9); spoon.rotation.set(-0.9, 0.5, 0.2);
  spoon.position.copy(MTN).add(V(14, 42, 14)); spoon.rotation.set(-0.6, 0.6, 0); scene.add(spoon);
  // 空のシロップの瓶と、流れ
  const bottle = new THREE.Group();
  {
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.92 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3, 32), red);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.8, 1, 24), red); neck.position.y = 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.4, 24), glossy(0xffffff)); cap.position.y = 2.6;
    const label = new THREE.Mesh(new THREE.CylinderGeometry(1.01, 1.01, 1.2, 32, 1, true), mat(0xfff4e0)); label.position.y = -0.1;
    bottle.add(body, neck, cap, label);
  }
  bottle.scale.setScalar(9); scene.add(bottle);
  const flow = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16), new THREE.MeshPhysicalMaterial({ color: 0xd0142c, roughness: 0.1, clearcoat: 1 }));
  scene.add(flow);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(14, 32, 16), new THREE.MeshBasicMaterial({ color: 0xffa64d, fog: false }));
  scene.add(sun);
  const sunLight = new THREE.DirectionalLight(0xffa060, 0); sunLight.position.copy(MTN).add(V(-200, 60, 300)); sunLight.target = mtn; scene.add(sunLight);
  const mtnSpark = sparkles(18, 77, 0xffe2c0); mtnSpark.position.copy(MTN).add(V(0, MH * 0.75, 30)); mtnSpark.scale.setScalar(26); scene.add(mtnSpark);
  // 外の札（カメラの前に置く）
  const CAM_OUT = OUT.clone().add(V(0, 10, 200)), LOOK_OUT = MTN.clone().add(V(0, 45, 0));
  const fwd = LOOK_OUT.clone().sub(CAM_OUT).normalize();
  const outTag = (txt, size, o) => { const g = tag(txt, size, o); g.position.copy(CAM_OUT).add(fwd.clone().multiplyScalar(14)).add(V(0, 2.0, 0)); g.lookAt(CAM_OUT); scene.add(g); return g; };
  const outTags = { ten: outTag('10個', 0.6, { bg: 0xffffff }), hundred: outTag('100個', 0.6, { bg: 0xffffff }), mtn: outTag('山になった', 0.5, { bg: 0xffffff }) };

  // ---------- 段取り ----------
  const GROW = [S(10).start - 0.4, S(10).start + 0.2, S(10).start + 1.4, S(10).end + 0.2];   // 外へ → 10個 → 100個 → 山
  const T = {
    freeze: [S(3).start + 0.2, S(3).end],
    topFreeze: [S(4).start + 0.6, S(5).start + 1.6],
    lift: [S(5).start + 1.2, S(5).start + 2.4],
    coarse: [S(6).start + 0.8, S(8).start - 0.2],
    wet: [S(8).start + 0.1, S(8).start + 1.2],
    fine: [S(8).start + 1.2, S(9).end + 0.3],
    pour: [S(11).start + 0.6, S(11).start + 1.4],
    red: [S(11).start + 1.2, S(12).start + 1.0],
    dawn: [S(11).end - 0.3, end],
  };
  const cam = shots(camera, [
    [0, BLOCK.clone().add(V(0.9, 1.4, 5.6)), BLOCK.clone().add(V(0, 0.1, 0)), BLOCK.clone().add(V(0.7, 1.2, 4.8)), BLOCK.clone().add(V(0, 0.1, 0))],
    [S(2).start, BLOCK.clone().add(V(0.4, 1.1, 5.2)), BLOCK.clone().add(V(0, 0.3, 0)), BLOCK.clone().add(V(0.2, 1.0, 4.8)), BLOCK.clone().add(V(0, 0.3, 0))],
    [S(3).start, BLOCK.clone().add(V(0.3, 1.5, 7.6)), BLOCK.clone().add(V(0, 0.35, 0)), BLOCK.clone().add(V(0.1, 1.4, 7.2)), BLOCK.clone().add(V(0, 0.35, 0))],
    [S(4).start, BOX.clone().add(V(0.4, 2.6, 7.2)), BOX.clone().add(V(0, 1.2, 0)), BOX.clone().add(V(0.2, 2.4, 6.6)), BOX.clone().add(V(0, 1.2, 0))],
    [S(5).start + 1.0, BOX.clone().add(V(0.2, 2.4, 7.4)), BOX.clone().add(V(0, 1.6, 0)), BOX.clone().add(V(0, 2.6, 6.8)), BOX.clone().add(V(0, 2.0, 0))],
    [S(6).start, SHAVE.clone().add(V(0.6, 3.4, 9.6)), SHAVE.clone().add(V(0, 2.4, 0)), SHAVE.clone().add(V(0.4, 3.2, 9.0)), SHAVE.clone().add(V(0, 2.4, 0))],
    [S(8).start, SHAVE.clone().add(V(-0.4, 3.0, 8.6)), SHAVE.clone().add(V(0, 2.2, 0)), SHAVE.clone().add(V(-0.2, 2.6, 7.6)), SHAVE.clone().add(V(0, 1.8, 0))],
    [S(9).start, SHAVE.clone().add(V(0, 2.4, 6.0)), SHAVE.clone().add(V(0, 1.2, 0)), SHAVE.clone().add(V(0, 2.3, 5.6)), SHAVE.clone().add(V(0, 1.2, 0))],
    [GROW[0] + 0.4, CAM_OUT, LOOK_OUT, CAM_OUT, LOOK_OUT],   // 大きくなるところはカメラを止める
    [S(11).start, CAM_OUT, LOOK_OUT, CAM_OUT.clone().add(V(0, 4, -10)), LOOK_OUT.clone().add(V(0, 12, 0))],
    [S(12).start, CAM_OUT.clone().add(V(0, 4, -10)), LOOK_OUT.clone().add(V(0, 12, 0)), CAM_OUT.clone().add(V(-8, 2, -60)), LOOK_OUT.clone().add(V(0, 0, 0))],
  ]);

  function update(t) {
    // 1. にごった氷
    {
      const fk = easeInOut(seg(t, T.freeze[0], T.freeze[1]));
      const show = t < S(4).start;
      block.visible = show;
      block.rotation.y = 0.5 + Math.sin(t * 0.4) * 0.08;
      core.visible = t >= S(2).start - 0.2 && (t < T.freeze[0] || fk > 0.9);
      core.scale.setScalar(t < S(3).start ? 1 : smooth(fk));
      bData.forEach((d, i) => {
        const on = t >= T.freeze[0] && t < S(4).start;
        place(bubbles, i, d.p.clone().lerp(d.c, fk), V(0, 0, 0), on ? d.s : 0);
      });
      bubbles.instanceMatrix.needsUpdate = true;
      inArrows.forEach((a, i) => { const k = pop(t, T.freeze[0] + i * 0.1, S(4).start - 0.4); a.scale.setScalar(k); });
      tags.cloudy.scale.setScalar(pop(t, S(2).start + 0.3, S(3).start - 0.1));
      tags.outside.scale.setScalar(pop(t, S(3).start + 0.2, S(4).start - 0.3));
    }
    // 2. 箱で上から
    {
      const k = easeInOut(seg(t, T.topFreeze[0], T.topFreeze[1]));
      const lift = easeInOut(seg(t, T.lift[0], T.lift[1]));
      const inBox = t >= S(4).start - 0.5 && t < T.lift[0];
      const iceH = Math.max(0.001, WD * 0.75 * k), waterH = Math.max(0.001, WD - iceH);
      boxIce.visible = inBox; boxWater.visible = t < T.lift[0] || lift < 1;
      boxIce.scale.y = iceH; boxIce.position.y = WD - iceH / 2;
      boxWater.scale.y = t < T.lift[0] ? waterH : WD * 0.25; boxWater.position.y = (t < T.lift[0] ? waterH : WD * 0.25) / 2 + 0.004;   // 底の板と重ねない
      boxWater.material.color.setHex(t < T.lift[0] ? 0x8fc4ff : 0xdfe9f2);
      boxWater.material.opacity = t < T.lift[0] ? 0.28 : 0.75;
      b2.forEach((d, i) => {
        const front = WD - iceH;   // 凍る面より上の泡は、下へ押される
        const y = Math.min(d.y, front - 0.04) * (1 - 0.0) ;
        place(bubbles2, i, V(d.x, Math.max(0.06, y * (1 - k * 0.7)), d.z), V(0, 0, 0), t >= S(4).start + 0.3 && t < S(6).start ? d.s : 0);
      });
      bubbles2.instanceMatrix.needsUpdate = true;
      downArrows.forEach((a, i) => a.scale.setScalar(pop(t, S(4).start + 0.5 + i * 0.1, S(5).start + 0.6)));
      clear.visible = t >= T.lift[0] && t < S(6).start;
      clear.position.copy(BOX).add(V(0, lerp(WD * 0.62, BH + 0.9, lift), 0));
      clear.rotation.y = lift * 0.6 + Math.max(0, t - T.lift[1]) * 0.25;
      clearSpark.position.copy(clear.position).add(V(0, 0.3, 0.6));
      clearSpark.update(seg(t, T.lift[1] - 0.2, T.lift[1] + 1.2));
      tags.top.scale.setScalar(pop(t, S(4).start + 0.4, S(5).start + 1.0));
      tags.clear.scale.setScalar(pop(t, T.lift[1], S(6).start - 0.2));
    }
    // 3. 削る
    {
      const spin = t >= T.coarse[0] && t < T.fine[1] && !(t >= T.coarse[1] && t < T.wet[1]);
      spinIce.rotation.y = spin ? (t - T.coarse[0]) * 3 : 0;   // 速いと 30fps でチカチカする（7 → 3）
      wet.rotation.y = spinIce.rotation.y;
      wet.material.opacity = 0.35 * smooth(seg(t, T.wet[0], T.wet[1])) * (t < S(9).start ? 1 : 0);
      const coarseOn = t >= T.coarse[0] && t < T.coarse[1];
      cData.forEach((d, i) => {
        const tt = ((t - T.coarse[0]) * 0.9 + d.ph) % 1;
        const p = SHAVE.clone().add(V(d.vx * tt, 2.6 - 3.2 * tt * tt, d.vz * tt + 0.1));
        place(chunks, i, p, V(d.r + t * 3, d.r, 0), coarseOn && p.y > SHAVE.y + 0.3 ? d.s : 0);
      });
      chunks.instanceMatrix.needsUpdate = true;
      const fineK = seg(t, T.fine[0], T.fine[1]);
      const mh = lerp(0.12, 0.85, easeOut(fineK));   // 器の山の高さ
      fData.forEach((d, i) => {
        const tt = ((t - T.fine[0]) * 1.3 + d.ph) % 1;
        const y = 2.6 - (2.6 - 0.7 - mh) * tt;
        place(flakes, i, SHAVE.clone().add(V(d.x * (1 - tt * 0.6), y, d.z)), V(0, 0, 0), t >= T.fine[0] && t < T.fine[1] ? d.s : 0);
      });
      flakes.instanceMatrix.needsUpdate = true;
      mound.visible = t >= T.coarse[0];
      mound.scale.set(lerp(0.5, 0.92, easeOut(fineK)), t < T.fine[0] ? 0.12 : mh, lerp(0.5, 0.92, easeOut(fineK)));
      mound.material.color.setHex(t < T.fine[0] ? 0xdfeef8 : 0xffffff);
      tags.cold.scale.setScalar(pop(t, S(6).start + 0.9, S(8).start - 0.3));
      tags.soft.scale.setScalar(pop(t, S(8).start + 0.6, S(9).start - 0.4));
      tags.one.scale.setScalar(pop(t, S(9).start + 0.2, GROW[0] + 0.3));
    }
    // 4. 外：山 → 赤富士
    {
      // 1杯 → 10個 → 100個 → 山（カメラは止めたまま、山だけが大きくなる）
      const g2 = backOut(seg(t, GROW[1], GROW[1] + 0.6)), g3 = backOut(seg(t, GROW[2], GROW[2] + 0.6)),
        g4 = easeInOut(seg(t, GROW[2] + 0.9, GROW[3] + 0.6));
      const s = 0.06 * g2 + (0.25 - 0.06) * g3 + (1 - 0.25) * g4;
      mtn.visible = s > 0.001;
      mtn.scale.set(MR * Math.max(s, 0.001), MH * Math.max(s, 0.001), MR * Math.max(s, 0.001));
      outTags.ten.scale.setScalar(pop(t, GROW[1], GROW[2] - 0.1));
      outTags.hundred.scale.setScalar(pop(t, GROW[2], GROW[2] + 1.0));
      outTags.mtn.scale.setScalar(pop(t, GROW[2] + 1.2, S(11).start - 0.1));
      spoon.visible = t >= GROW[3] - 0.2;
      spoon.scale.setScalar(9 * backOut(seg(t, GROW[3] - 0.2, GROW[3] + 0.4)) + 0.0001);
      // シロップ
      const pin = easeOut(seg(t, S(11).start, T.pour[0])), pout = easeIn(seg(t, S(12).start + 0.8, S(12).start + 2.0));
      bottle.visible = t >= S(11).start && pout < 1;
      bottle.position.copy(MTN).add(V(-22, MH + 90 - 40 * pin + 80 * pout, 0));
      bottle.rotation.z = -lerp(0, 2.2, easeInOut(seg(t, T.pour[0] - 0.3, T.pour[1])));
      const fk = seg(t, T.pour[1] - 0.2, T.pour[1] + 0.4) * (1 - seg(t, S(12).start + 0.4, S(12).start + 0.9));
      flow.visible = fk > 0.01;
      bottle.updateMatrixWorld(); const top = bottle.localToWorld(V(0, 2.7, 0)), bot = MTN.clone().add(V(0, MH * 0.99, 0));
      flow.position.copy(top).lerp(bot, 0.5); flow.scale.set(1.6 * fk + 0.001, top.distanceTo(bot), 1.6 * fk + 0.001);
      flow.lookAt(bot); flow.rotateX(Math.PI / 2);
      syrupTo(mtn, easeInOut(seg(t, T.red[0], T.red[1])) * 0.62);
      // 朝日
      const dk = easeInOut(seg(t, T.dawn[0], end));
      skyMat.color.setRGB(lerp(0.85, 1, dk), lerp(0.85, 0.82, dk), lerp(0.95, 0.72, dk));
      sun.position.copy(MTN).add(V(-48, lerp(-10, 105, dk), -80));
      sunLight.intensity = 2.2 * dk;
      mtnSpark.update(seg(t, S(12).start + 0.6, end));
    }
    // 外は遠くの山と、手前の札の両方を見せるので、ぼかさない
    st.bokeh.uniforms.aperture.value = t >= GROW[0] + 0.4 ? 0.0000005 : 0.0006;
    st.focusOn(cam(t));
  }

  return { scene, camera, update, render: st.render };
}
