// three.js の料理の舞台の部品（Blender の scripts/blender/kit.py にあたるもの）。
// 外部の素材は使わない：形は three.js の基本図形、模様は canvas に描いた手続きのテクスチャ。
// 動きは「時刻 t の姿」を毎コマ計算する（前のコマに頼らない）。乱数は種つきで、毎回同じになる。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export { THREE, RoundedBoxGeometry };

// ---------- 数と時間 ----------
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const smooth = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
export const easeOut = (k) => 1 - Math.pow(1 - clamp(k), 3);
export const easeIn = (k) => Math.pow(clamp(k), 3);
export const easeInOut = (k) => { k = clamp(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
/** t が a → b のどこか（0〜1） */
export const seg = (t, a, b) => clamp((t - a) / (b - a));
/** 弾む（0→1 を少し行き過ぎて戻る） */
export const backOut = (k) => { k = clamp(k); const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

/** 種つきの乱数（mulberry32） */
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a0, b0) => a0 + (b0 - a0) * f();
  return f;
}

/** timing.json から、文 i・段落 i の始まりと終わり */
export function cues(timing) {
  const S = (i) => timing.sentences[i];
  const P = (i) => timing.paragraphs[i];
  return { S, P, end: timing.duration };
}

/** キーフレーム [[t, value], ...] を、なめらかにつなぐ（value は数か THREE.Vector3） */
export function track(keys, ease = easeInOut) {
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t1, v1] = keys[i];
      if (t <= t1) {
        const [t0, v0] = keys[i - 1];
        const k = ease((t - t0) / (t1 - t0));
        return typeof v0 === 'number' ? lerp(v0, v1, k) : v0.clone().lerp(v1, k);
      }
    }
    return keys[keys.length - 1][1];
  };
}

// ---------- 舞台の準備 ----------
/** 光・環境・後処理（ぼかし・接地の影）。返す render() を毎コマ呼ぶ */
export function setupStage({ renderer, W, H, background = 0xf3e6d3 }) {
  renderer.toneMapping = THREE.NeutralToneMapping;   // AgX は料理の色が薄くなる
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(30, W / H, 0.1, 200);

  // 窓からの暖かい光（左上奥）と、手前からの柔らかい光
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
  sun.position.set(-6, 14, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = -9; sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 6;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.6);
  fill.position.set(5, 6, 10);
  scene.add(fill);
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x8a6a50, 0.35));

  const target = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  // GTAOPass は MSAA の描画先と合わせると黒い四角が出たので使わない（2026-11-28）
  const bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.0006, maxblur: 0.006 });
  composer.addPass(bokeh);
  composer.addPass(new OutputPass());

  return {
    scene, camera, sun, composer, bokeh,
    /** ピントを、カメラから target までの距離に合わせる */
    focusOn(point) { bokeh.uniforms.focus.value = camera.position.distanceTo(point); },
    render() { composer.render(); },
  };
}

// ---------- 手続きのテクスチャ ----------
function canvasTexture(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(...repeat);
  tex.anisotropy = 8;
  return tex;
}

/** 木目（板の色・木目の色・本数） */
export function woodTexture({ base = '#c8935c', grain = '#9c6a3c', seed = 1, lines = 70, repeat = [1, 1] } = {}) {
  const r = rng(seed);
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < lines; i++) {
      const y = r() * h;
      g.strokeStyle = grain;
      g.globalAlpha = r.range(0.08, 0.3);
      g.lineWidth = r.range(1, 5);
      g.beginPath();
      for (let x = 0; x <= w; x += 16) {
        const yy = y + Math.sin(x * 0.006 + i) * 10 + Math.sin(x * 0.02 + i * 3) * 3;
        x === 0 ? g.moveTo(x, yy) : g.lineTo(x, yy);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }, repeat);
}

/** タイル（目地の色・タイルの色） */
export function tileTexture({ tile = '#f4efe6', grout = '#d9cfc0', cols = 4, rows = 8, repeat = [1, 1] } = {}) {
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = grout; g.fillRect(0, 0, w, h);
    const tw = w / cols, th = h / rows;
    for (let j = 0; j < rows; j++) {
      for (let i = -1; i < cols + 1; i++) {
        const x = i * tw + (j % 2 ? tw / 2 : 0);
        g.fillStyle = tile;
        g.fillRect(x + 4, j * th + 4, tw - 8, th - 8);
        g.fillStyle = 'rgba(255,255,255,0.25)';
        g.fillRect(x + 8, j * th + 8, tw - 16, th * 0.25);
      }
    }
  }, repeat);
}

/** やわらかい丸（湯気・光） */
export function softDot(color = 'rgba(255,255,255,1)') {
  return canvasTexture(128, 128, (g, w) => {
    const grad = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, w, w);
  });
}

// ---------- 材質 ----------
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
export const glossy = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, ...o });

function shadowed(obj) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

// ---------- 台所の部品 ----------
/** 調理台（木の天板）と奥の壁（タイル） */
export function kitchen(scene) {
  const top = new THREE.Mesh(new THREE.BoxGeometry(40, 1, 22),
    mat(0xffffff, { map: woodTexture({ base: '#d9b48a', grain: '#a87d55', repeat: [3, 2], lines: 90 }), roughness: 0.75 }));
  top.position.set(0, -0.5, 2);
  top.receiveShadow = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20),
    mat(0xffffff, { map: tileTexture({ repeat: [6, 3] }), roughness: 0.3 }));
  wall.position.set(0, 10, -6);
  wall.receiveShadow = true;
  scene.add(top, wall);
  return { top, wall };
}

/** まな板 */
export function board() {
  const g = new THREE.Mesh(new RoundedBoxGeometry(4.2, 0.28, 3.0, 4, 0.12),
    mat(0xffffff, { map: woodTexture({ base: '#e8c99a', grain: '#c9a274', seed: 7, lines: 40 }), roughness: 0.7 }));
  g.position.y = 0.14;
  return shadowed(g);
}

/** 包丁（刃の向きは -X。持ち手が +X） */
export function knife() {
  const k = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 0.04), mat(0xd8dde2, { metalness: 0.9, roughness: 0.25 }));
  blade.position.set(-1.0, 0.3, 0);
  const handle = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.26, 0.22, 3, 0.08), mat(0x3a2a22, { roughness: 0.5 }));
  handle.position.set(0.6, 0.45, 0);
  k.add(blade, handle);
  return shadowed(k);
}

/** フライパン（半径 r。中心が原点、底の上面が y = 0.12） */
export function pan(r = 1.6) {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const a = i / 12;
    pts.push(new THREE.Vector2(r * a, 0.12));
  }
  pts.push(new THREE.Vector2(r + 0.05, 0.16), new THREE.Vector2(r + 0.22, 0.5), new THREE.Vector2(r + 0.28, 0.55));
  pts.push(new THREE.Vector2(r + 0.2, 0.55), new THREE.Vector2(r + 0.13, 0.08), new THREE.Vector2(r * 0.9, 0), new THREE.Vector2(0, 0));
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), mat(0x2b2b30, { roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }));
  const handle = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.22, 0.36, 3, 0.1), mat(0x1c1c1f, { roughness: 0.5 }));
  handle.position.set(r + 1.5, 0.52, 0);
  handle.rotation.z = 0.12;
  g.add(body, handle);
  return shadowed(g);
}

/** コンロ（五徳と青い火）。flame(t, on) を毎コマ呼ぶ */
export function stove() {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new RoundedBoxGeometry(4.6, 0.2, 4.6, 3, 0.1), mat(0x34343a, { roughness: 0.4, metalness: 0.4 }));
  plate.position.y = 0.1;
  g.add(plate);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 12, 48), mat(0x111114, { roughness: 0.6 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.28;
  g.add(ring);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.14), mat(0x111114, { roughness: 0.6 }));
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    arm.position.set(Math.cos(a) * 1.25, 0.32, Math.sin(a) * 1.25);
    arm.rotation.y = -a;
    g.add(arm);
  }
  const flames = [];
  const fmat = new THREE.MeshBasicMaterial({ color: 0x4f8dff, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 18; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 8), fmat);
    const a = (i / 18) * Math.PI * 2;
    f.position.set(Math.cos(a) * 0.75, 0.33, Math.sin(a) * 0.75);
    g.add(f); flames.push(f);
  }
  g.flame = (t, on = 1) => {
    flames.forEach((f, i) => {
      const s = on * (0.8 + 0.25 * Math.sin(t * 23 + i * 1.7) + 0.1 * Math.sin(t * 41 + i));
      f.scale.set(1, Math.max(0.001, s), 1);
      f.visible = on > 0.01;
    });
  };
  return shadowed(g);
}

/** 皿（白い陶器。上面が y ≈ 0.16） */
export function plate(r = 1.9) {
  const pts = [new THREE.Vector2(0, 0.1), new THREE.Vector2(r * 0.6, 0.1), new THREE.Vector2(r * 0.8, 0.14),
    new THREE.Vector2(r, 0.32), new THREE.Vector2(r + 0.05, 0.3), new THREE.Vector2(r * 0.82, 0.05),
    new THREE.Vector2(r * 0.55, 0.0), new THREE.Vector2(0, 0.0)];
  const p = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), glossy(0xfbfaf6, { roughness: 0.2 }));
  return shadowed(p);
}

/** 器（中身の色を渡すと、上に液面を足す） */
export function bowl(r = 0.9, color = 0xf0ece4, fill = null) {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.sin(a) * r, (1 - Math.cos(a)) * r * 0.75));
  }
  pts.push(new THREE.Vector2(r - 0.06, r * 0.75));
  for (let i = 16; i >= 0; i--) {
    const a = (i / 16) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.sin(a) * (r - 0.08), (1 - Math.cos(a)) * r * 0.75 + 0.06));
  }
  const b = new THREE.Mesh(new THREE.LatheGeometry(pts, 64), glossy(color, { roughness: 0.25 }));
  g.add(b);
  if (fill !== null) {
    const surf = new THREE.Mesh(new THREE.CircleGeometry(r * 0.88, 48), glossy(fill, { roughness: 0.15 }));
    surf.rotation.x = -Math.PI / 2;
    surf.position.y = r * 0.5;
    g.add(surf);
    g.surface = surf;
  }
  // 器を中心で持ち、縁を軸に傾けるための入れ子
  g.position.y = 0;
  return shadowed(g);
}

/** ケチャップの容器（口が +Y） */
export function ketchupBottle() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.1, 8, 24), glossy(0xd8261c, { roughness: 0.3, transmission: 0 }));
  body.position.y = 0.95;
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.6, 32, 1, true), mat(0xf5eedc, { roughness: 0.8 }));
  label.position.y = 0.9;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.4, 24), mat(0xf2f2f0, { roughness: 0.4 }));
  cap.position.y = 1.95;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 16), mat(0xf2f2f0, { roughness: 0.4 }));
  tip.position.y = 2.3;
  g.add(body, label, cap, tip);
  g.nozzle = new THREE.Vector3(0, 2.45, 0);
  return shadowed(g);
}

/** バターのかたまり（melt(k) で溶ける。k = 0〜1） */
export function butter() {
  const g = new THREE.Group();
  const block = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.4, 0.5, 3, 0.08), mat(0xf7e39a, { roughness: 0.45 }));
  block.position.y = 0.2;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 48), glossy(0xf2cf5a, { roughness: 0.1, transparent: true, opacity: 0.0 }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.01;
  g.add(block, pool);
  g.melt = (k) => {
    k = clamp(k);
    block.scale.set(1 - 0.6 * k, Math.max(0.02, 1 - k), 1 - 0.5 * k);
    block.position.y = 0.2 * block.scale.y;
    block.visible = k < 0.98;
    pool.scale.setScalar(0.3 + 1.0 * easeOut(k));
    pool.material.opacity = 0.55 * smooth(k * 3);
  };
  g.melt(0);
  return shadowed(g);
}

/** 小さな具（角の丸い立方体）をたくさん。InstancedMesh で1つの物にする */
export function pieces(count, size, color, o = {}) {
  const m = new THREE.InstancedMesh(new RoundedBoxGeometry(size, size * 0.8, size, 2, size * 0.18),
    mat(0xffffff, { roughness: 0.5, ...o }), count);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) m.setColorAt(i, c);
  m.castShadow = true; m.receiveShadow = true;
  m.frustumCulled = false;   // 範囲は最初のコマの置き場所で決まってしまうので、カリングしない
  return m;
}

/** 米粒（細長いカプセル）をたくさん */
export function grains(count, o = {}) {
  const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.028, 0.07, 3, 8), mat(0xffffff, { roughness: 0.4, ...o }), count);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const c = new THREE.Color(0xfbf8f0);
  for (let i = 0; i < count; i++) m.setColorAt(i, c);
  m.castShadow = true; m.receiveShadow = true;
  m.frustumCulled = false;   // 範囲は最初のコマの置き場所で決まってしまうので、カリングしない
  return m;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
/** InstancedMesh の i 番を、位置・回転（オイラー角）・大きさで置く */
export function place(mesh, i, pos, rot, scale = 1) {
  _e.set(rot.x, rot.y, rot.z);
  _q.setFromEuler(_e);
  _s.setScalar(scale);
  _m.compose(pos, _q, _s);
  mesh.setMatrixAt(i, _m);
}

/** 湯気（やわらかい丸のスプライトが、ゆらぎながら上って消える） */
export function steam(count = 14, seed = 3) {
  const g = new THREE.Group();
  const tex = softDot('rgba(255,255,255,0.9)');
  const r = rng(seed);
  const list = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    g.add(s);
    list.push({ s, x: r.range(-0.8, 0.8), z: r.range(-0.6, 0.6), ph: r(), sp: r.range(0.6, 1.0) });
  }
  g.update = (t, amount = 1) => {
    for (const p of list) {
      const k = (t * 0.35 * p.sp + p.ph) % 1;
      p.s.position.set(p.x + Math.sin(t * 1.3 + p.ph * 6) * 0.25 * k, 0.3 + k * 2.6, p.z);
      p.s.scale.setScalar(0.5 + k * 1.3);
      p.s.material.opacity = amount * 0.32 * Math.sin(Math.PI * k);
    }
  };
  return g;
}

/** きらめき（完成の合図）。update(k) で k = 0〜1 */
export function sparkles(count = 10, seed = 5, color = 0xfff1b8) {
  const g = new THREE.Group();
  const tex = softDot('rgba(255,250,220,1)');
  const r = rng(seed);
  const list = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    g.add(s);
    const a = r() * Math.PI * 2;
    list.push({ s, dir: new THREE.Vector3(Math.cos(a), r.range(0.3, 1.0), Math.sin(a) * 0.6), d: r.range(0, 0.35) });
  }
  g.update = (k) => {
    for (const p of list) {
      const q = clamp((k - p.d) / 0.65);
      p.s.position.copy(p.dir).multiplyScalar(0.6 + 1.4 * easeOut(q));
      p.s.scale.setScalar(0.5 * Math.sin(Math.PI * q));
      p.s.material.opacity = Math.sin(Math.PI * q);
    }
  };
  return g;
}

/** 注ぐ液の筋（from → to の円柱。k で長さ、width で太さ） */
export function stream(color) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), glossy(color, { roughness: 0.15 }));
  m.visible = false;
  const up = new THREE.Vector3(0, 1, 0);
  m.set = (from, to, width) => {
    if (width <= 0.001) { m.visible = false; return; }
    m.visible = true;
    const d = to.clone().sub(from);
    m.position.copy(from).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(up, d.clone().normalize());
    m.scale.set(width, d.length(), width);
  };
  m.castShadow = true;
  return m;
}
