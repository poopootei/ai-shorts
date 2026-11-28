// render_three.py が開くページの本体。舞台 {id}.js を読み、1コマずつ描いて JPEG をサーバーへ送る。
// 舞台は export async function build(ctx) を持ち、{ scene, camera, update(t), render?() } を返す。
// update(t) は時刻 t（秒）の姿をそのまま作る（前のコマに頼らない）ので、どのコマからでも描ける。
import * as THREE from 'three';

const q = new URLSearchParams(location.search);
const id = q.get('id');
const fps = Number(q.get('fps'));
const W = Number(q.get('w'));
const H = Number(q.get('h'));
const stills = (q.get('stills') || '').split(',').filter(Boolean).map(Number);

// 送るのに失敗したら、少し待って3回までやり直す
async function post(path, body) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(path, { method: 'POST', body });
      if (r.ok) return r;
      throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (i >= 3) throw e;
      await new Promise((r) => setTimeout(r, 200 * (i + 1)));
    }
  }
}
const log = (msg) => post('/log', String(msg));

async function main() {
  const timing = await (await fetch('/work/timing.json')).json();
  // 対数の深度バッファ：外の場面で camera.far を 1000 以上にしても、近くの重なった面（瓶のラベル・断面の板）がちらつかない（2026-11-29）
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  document.body.appendChild(renderer.domElement);
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  await log(`GPU: ${gpu}`);

  const mod = await import(`/scene/${id}.js`);
  const stage = await mod.build({ THREE, renderer, timing, W, H, fps, log });

  const draw = (t) => {
    stage.update(t);
    if (stage.render) stage.render();   // 後処理（ぼかしなど）を使う舞台は自分で描く
    else renderer.render(stage.scene, stage.camera);
  };
  const shot = (type) => new Promise((r) => renderer.domElement.toBlob(r, type, 0.92));

  if (stills.length) {
    for (const s of stills) {
      draw(s);
      await post(`/frame?name=still_${s.toFixed(1).padStart(5, '0')}.png`, await shot('image/png'));
    }
  } else {
    const total = Math.ceil(timing.duration * fps);
    const inflight = new Set();
    for (let i = 0; i < total; i++) {
      draw(i / fps);
      const blob = await shot('image/jpeg');
      const p = post(`/frame?name=${String(i + 1).padStart(4, '0')}.jpg`, blob).then(() => inflight.delete(p));
      inflight.add(p);
      if (inflight.size >= 6) await Promise.race(inflight);
    }
    await Promise.all(inflight);
  }
  await post('/done', JSON.stringify({ gpu }));
}

main().catch((e) => post('/error', JSON.stringify({ message: `${e && e.stack || e}` })));
