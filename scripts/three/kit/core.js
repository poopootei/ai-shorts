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

// ---------- キーフレーム（Blender の F カーブにあたるもの） ----------
// Blender で書いていた舞台を移しやすいよう、同じ決まりにする（docs/decisions.md D-037）：
// - キーの時刻はコマにそろえる（同じコマに打つと上書き）。キーが1つなら、その値がずっと続く。
// - 補間はキーごとに BEZIER（なめらか。Blender の自動クランプと同じく、山と谷では止まる）/ LINEAR / CONSTANT。
//   そのキーから次のキーまでの動き方を決める。
// - hold(t)：t に新しいキーを打つ前に、t - 0.5 秒に「今の値」のキーを打つ（そこまで止まっている）。
export let FPS = 30;
export function setFps(fps) { FPS = fps; }
export const HOLD = 0.5;
const snap = (t) => Math.round(t * FPS) / FPS;

function toArr(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return [Number(v)];
  if (Array.isArray(v)) return v.slice();
  if (v.isQuaternion) return [v.x, v.y, v.z, v.w];
  if (v.isVector3) return [v.x, v.y, v.z];
  if (v.isColor) return [v.r, v.g, v.b];
  throw new Error(`キーにできない値: ${v}`);
}
function kindOf(v) {
  if (typeof v === 'number' || typeof v === 'boolean') return 'num';
  if (Array.isArray(v)) return 'arr';
  if (v.isQuaternion) return 'quat';
  if (v.isVector3) return 'vec3';
  if (v.isColor) return 'color';
  return 'arr';
}

export class Keys {
  /** init：キーがないときの値（数・配列・Vector3・Quaternion・Color）。返す値も同じ形 */
  constructor(init) {
    this.type = kindOf(init);
    this.init = toArr(init);
    this.k = [];
  }
  get length() { return this.k.length; }
  /** t 秒に値 v のキーを打つ。kind はそのキーから次のキーまでの補間 */
  key(t, v, kind = 'BEZIER') {
    t = snap(t);
    let a = toArr(v);
    if (this.type === 'quat') {   // 前のキーと符号をそろえる（遠回りしない）
      const prev = this.k.filter((x) => x.t < t).pop();
      if (prev && a.reduce((s, x, i) => s + x * prev.v[i], 0) < 0) a = a.map((x) => -x);
    }
    const i = this.k.findIndex((x) => Math.abs(x.t - t) < 1e-6);
    if (i >= 0) { this.k[i].v = a; this.k[i].kind = kind; }
    else { this.k.push({ t, v: a, kind }); this.k.sort((p, q) => p.t - q.t); }
    return this;
  }
  /** t に動き出す前、t - gap までは今の値のまま止めておく */
  hold(t, gap = HOLD, kind = 'BEZIER') {
    t = snap(t);
    const before = this.k.filter((x) => x.t < t - 0.5 / FPS);
    if (!before.length) return this;
    const t0 = snap(t - gap);
    if (before[before.length - 1].t >= t0) return this;
    return this.key(t0, this.raw(t0), kind);
  }
  _slope(i, c) {
    const k = this.k;
    if (i <= 0 || i >= k.length - 1) return 0;
    const p = k[i - 1].v[c], q = k[i].v[c], r = k[i + 1].v[c];
    if ((q - p) * (r - q) <= 0) return 0;       // 山・谷・平らなところでは止まる
    return (r - p) / (k[i + 1].t - k[i - 1].t);
  }
  /** t 秒の値（配列のまま） */
  raw(t) {
    const k = this.k;
    if (!k.length) return this.init.slice();
    if (t <= k[0].t) return k[0].v.slice();
    const last = k[k.length - 1];
    if (t >= last.t) return last.v.slice();
    let i = 0;
    while (k[i + 1].t <= t) i++;
    const a = k[i], b = k[i + 1];
    if (a.kind === 'CONSTANT') return a.v.slice();
    const h = b.t - a.t, u = (t - a.t) / h;
    if (a.kind === 'LINEAR') return a.v.map((x, c) => x + (b.v[c] - x) * u);
    const u2 = u * u, u3 = u2 * u;
    return a.v.map((x, c) => {
      const d = b.v[c] - x;
      let m0 = this._slope(i, c) * h, m1 = this._slope(i + 1, c) * h;
      const lim = 3 * Math.abs(d);                 // 行き過ぎない
      m0 = clamp(m0, -lim, lim); m1 = clamp(m1, -lim, lim);
      return (2 * u3 - 3 * u2 + 1) * x + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b.v[c] + (u3 - u2) * m1;
    });
  }
  /** t 秒の値（init と同じ形） */
  at(t) {
    const a = this.raw(t);
    switch (this.type) {
      case 'num': return a[0];
      case 'vec3': return new THREE.Vector3(a[0], a[1], a[2]);
      case 'quat': return new THREE.Quaternion(a[0], a[1], a[2], a[3]).normalize();
      case 'color': return new THREE.Color(a[0], a[1], a[2]);
      default: return a;
    }
  }
}

/** 毎コマの更新をまとめるもの。keys() で「キー → 何かに当てはめる」をつなぐ */
export class Animator {
  constructor() { this.fns = []; }
  add(fn) { this.fns.push(fn); return fn; }
  /** init から始まるキーを作り、毎コマ apply(値) を呼ぶ */
  keys(init, apply) {
    const k = new Keys(init);
    this.add((t) => apply(k.at(t)));
    return k;
  }
  /** t 秒から obj を見せる（on）／隠す。最初のキーより前は、最初のキーの値 */
  show(obj, t, on) {
    if (!obj.userData.vis) {
      const k = new Keys(1);
      obj.userData.vis = k;
      this.add((tt) => { obj.visible = k.raw(tt)[0] > 0.5; });
    }
    obj.userData.vis.key(t, on ? 1 : 0, 'CONSTANT');
  }
  update(t) { for (const f of this.fns) f(t); }
}

/** 色（Blender と同じリニアの RGB） */
export const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// ---------- 舞台の準備 ----------
/** Blender の「AgX - Medium High Contrast」に近い見た目（three.js の AgX に、log の空間でコントラストを足す）。
 *  CustomToneMapping として入れる。contrast と pivot は、投稿した Blender の動画と明るさの分布を並べて合わせた */
export function useAgxLook({ contrast = 1.25, pivot = 0.606 } = {}) {
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  if (chunk.includes('AgXLookToneMapping')) return;
  const agx = chunk.slice(chunk.indexOf('vec3 AgXToneMapping'), chunk.indexOf('vec3 NeutralToneMapping'));
  const a = 'color = clamp( color, 0.0, 1.0 );\n\tcolor = agxDefaultContrastApprox';
  if (!agx.includes(a)) throw new Error('three.js の AgX のコードが変わったので、useAgxLook を直してください');
  const look = agx.replace('vec3 AgXToneMapping', 'vec3 AgXLookToneMapping').replace(a,
    `color = clamp( ( clamp( color, 0.0, 1.0 ) - ${pivot.toFixed(4)} ) * ${contrast.toFixed(4)} + ${pivot.toFixed(4)}, 0.0, 1.0 );\n\tcolor = agxDefaultContrastApprox`);
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    `${look}vec3 CustomToneMapping( vec3 color ) { return AgXLookToneMapping( color ); }`);
}


/** 光・環境・後処理（ぼかし・接地の影）。返す render() を毎コマ呼ぶ */
export function setupStage({ renderer, W, H, background = 0xf3e6d3, tone = 'neutral', exposure = 1.0, lights = true, env = 0.55,
  fov = 30, aperture = 0.0006, maxblur = 0.006, lens = null }) {
  // lens = { mm: 32, fstop: 4 } なら、ぼけの量をピントの距離から計算する（Blender のカメラと同じ数字で書ける）
  // 料理は Neutral（AgX は料理の色が薄くなる）。人の話は Blender の頃と同じ見た目（AgX の Medium High Contrast）
  if (tone === 'agx-mhc') useAgxLook();
  renderer.toneMapping = { agx: THREE.AgXToneMapping, 'agx-mhc': THREE.CustomToneMapping }[tone] ?? THREE.NeutralToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  if (env > 0) {   // 0 なら部屋の映りこみの光を使わない（暗い場面。まわりの光は舞台が AmbientLight で足す）
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = env;
  }

  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.05, 200);
  let sun = null;
  if (lights) {

  // 窓からの暖かい光（左上奥）と、手前からの柔らかい光
  sun = new THREE.DirectionalLight(0xfff0dc, 2.6);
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
  }

  const target = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  // GTAOPass は MSAA の描画先と合わせると黒い四角が出たので使わない（2026-11-28）
  const bokeh = new BokehPass(scene, camera, { focus: 10, aperture, maxblur });
  composer.addPass(bokeh);
  composer.addPass(new OutputPass());

  return {
    scene, camera, sun, composer, bokeh,
    /** ピントを、カメラから target までの距離に合わせる */
    focusOn(point) {
      const F = camera.position.distanceTo(point);
      bokeh.uniforms.focus.value = F;
      if (lens) {
        // 錯乱円 c = f²/(N(F-f)) × |D-F|/D。BokehPass は (D-F)×aperture（画面の高さ比）なので、D ≈ F として
        // aperture = f²/(N(F-f)F) ÷ センサーの高さ（36mm。縦長の画面は高さに合わせる）
        const f = lens.mm / 1000;
        bokeh.uniforms.aperture.value = (f * f) / (lens.fstop * Math.max(F - f, 0.01) * F) / 0.036;
      }
    },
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

// ---------- 文字 ----------
const _fonts = {};
/** assets/fonts のフォントを読み込む（文字を描く前に1回 await する） */
export async function loadFont(file = 'KleeOne-SemiBold.ttf') {
  if (!_fonts[file]) {
    const f = new FontFace(file.replace(/\W/g, '_'), `url(/assets/fonts/${file})`);
    await f.load();
    document.fonts.add(f);
    _fonts[file] = f.family;
  }
  return _fonts[file];
}

/** 文字の板（日本語可。中央寄せ）。size は文字の大きさ（Blender の text の size と同じ）。
 * 板は XY 面で、文字は +Z の側から読める。先に loadFont() しておく。
 * maxWidth（m）を付けると、文字の横幅がそれを超えるときだけ、収まるまで全体を縮める（看板・値札からはみ出さない） */
export function textPlane(body, size, { color = 0xffffff, file = 'KleeOne-SemiBold.ttf', rough = 0.7, maxWidth = null } = {}) {
  const family = _fonts[file];
  if (!family) throw new Error(`フォント ${file} を先に loadFont() してください`);
  const px = 160;
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `${px}px "${family}"`;
  const w = Math.ceil(g.measureText(body).width + px * 0.2), h = Math.ceil(px * 1.35);
  c.width = w; c.height = h;
  g.font = `${px}px "${family}"`;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(body, w / 2, h / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const textW = (w - px * 0.2) / px * size;
  const k = maxWidth && textW > maxWidth ? maxWidth / textW : 1;
  return new THREE.Mesh(new THREE.PlaneGeometry(w / px * size * k, h / px * size * k),
    new THREE.MeshStandardMaterial({ color, map: tex, transparent: true, alphaTest: 0.3, roughness: rough }));
}

// ---------- 料理のショートでよく使うもの（D-036） ----------
/** a から b へ、山なり（高さ h）に動く位置 */
export function arc(a, b, k, h = 1) {
  return a.clone().lerp(b, k).add(new THREE.Vector3(0, Math.sin(Math.PI * clamp(k)) * h, 0));
}

/** カメラの段取り。list = [[始まりの時刻, 位置0, 注視点0, 位置1, 注視点1], ...]（Vector3）。
 * 始まりの時刻で切り替わり（カット）、次の段取りまでに 0 → 1 へゆっくり動く。返す関数は注視点を返す */
export function shots(camera, list, ease = easeInOut) {
  const tgt = new THREE.Vector3();
  return (t) => {
    let i = 0;
    while (i + 1 < list.length && list[i + 1][0] <= t) i++;
    const [t0, p0, g0, p1 = p0, g1 = g0] = list[i];
    const t1 = i + 1 < list.length ? list[i + 1][0] : t0 + 8;
    const k = ease(clamp((t - t0) / (t1 - t0)));
    camera.position.copy(p0).lerp(p1, k);
    tgt.copy(g0).lerp(g1, k);
    camera.lookAt(tgt);
    return tgt;
  };
}

/** 札（角の丸い板に文字）。文字の面は +Z。先に loadFont(file) しておく */
export function tag(body, size, { bg = 0xffffff, fg = 0x222222, file = 'NotoSansJP-Black.otf', pad = 0.35 } = {}) {
  const g = new THREE.Group();
  const tx = textPlane(body, size, { color: fg, file });
  const { width, height } = tx.geometry.parameters;
  const w = width + size * pad * 2 - size * 0.2, h = height * 0.78 + size * pad;
  const board = new THREE.Mesh(new RoundedBoxGeometry(w, h, size * 0.12, 3, Math.min(h, w) * 0.3), mat(bg, { roughness: 0.5 }));
  board.position.z = -size * 0.07;
  tx.position.z = 0.002;
  g.add(board, tx);
  g.board = board; g.text = tx;
  return g;
}

/** 物を「ぽん」と出す・消す大きさ（t0 で出て、t1 で消える。0〜1） */
export function pop(t, t0, t1 = Infinity, dur = 0.35) {
  if (t < t0 || t >= t1 + dur) return 0;
  const a = backOut(clamp((t - t0) / dur));
  const b = t > t1 ? 1 - easeIn(clamp((t - t1) / dur)) : 1;
  return Math.max(0.0001, a * b);
}
