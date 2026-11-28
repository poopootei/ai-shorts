// three.js の舞台の共通の部品：数と時間、舞台の準備（光・カメラ・後処理）、手続きのテクスチャ、材質、湯気・きらめき。
// 外部の素材は使わない：形は three.js の基本図形、模様は canvas に描いた手続きのテクスチャ。
// 動きは「時刻 t の姿」を毎コマ計算する（前のコマに頼らない）。乱数は種つきで、毎回同じになる。
// 料理の道具は kitchen.js、人形は people.js（docs/decisions.md D-037）。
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

export function shadowed(obj) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}


// ---------- たくさんの物・ふわふわしたもの ----------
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
