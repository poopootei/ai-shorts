// 料理の舞台の部品：調理台、まな板、包丁、フライパン、コンロ、お皿、ボウル、具・米粒、注ぐ筋。
import { THREE, RoundedBoxGeometry, clamp, lerp, smooth, easeOut, mat, glossy, shadowed, woodTexture, tileTexture } from './core.js';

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
  // 底の中心 → 外 → 縁 → 上面 → 中心の順（逆にすると上面が裏向きになり、上から見ると底が透けて台とちらつく。2026-11-28）
  // 底は台から少し浮かせる（同じ高さだと、台とちらつく）
  const pts = [new THREE.Vector2(0, 0.004), new THREE.Vector2(r * 0.55, 0.004), new THREE.Vector2(r * 0.82, 0.05),
    new THREE.Vector2(r + 0.05, 0.3), new THREE.Vector2(r, 0.32), new THREE.Vector2(r * 0.8, 0.14),
    new THREE.Vector2(r * 0.6, 0.1), new THREE.Vector2(0, 0.1)];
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

// ---------- 卵 ----------
/** 卵の形（長さ 2L。y の下が太い） */
export function eggProfile(L = 0.3, n = 48) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const y = -L + (2 * L * i) / n, u = y / L;
    pts.push(new THREE.Vector2(Math.max(0.0001, 0.78 * L * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.12 * u)), y));
  }
  return pts;
}

/** 断面の見える卵（長い軸が Y。断面は z = 0、+Z から見える）。
 * open(k)：手前の殻を外す（0〜1）。cook(white, yolk)：0 = 生、0.5 = 温泉卵、1 = 固ゆで。
 * 殻ごと割る卵は crackEgg */
export function egg(L = 0.3, shellColor = 0xf3e7d6) {
  const g = new THREE.Group();
  const prof = eggProfile(L);
  const shellMat = mat(shellColor, { roughness: 0.55, transparent: true });
  const innerMat = mat(0xcbbfae, { roughness: 0.7, side: THREE.BackSide });   // 殻の内側（生の白身が透けて見える）
  const front = new THREE.Mesh(new THREE.LatheGeometry(prof, 64, -Math.PI / 2, Math.PI), shellMat);
  const back = new THREE.Mesh(new THREE.LatheGeometry(prof, 64, Math.PI / 2, Math.PI), mat(shellColor, { roughness: 0.55 }));
  const backIn = new THREE.Mesh(new THREE.LatheGeometry(prof, 64, Math.PI / 2, Math.PI), innerMat);
  backIn.scale.setScalar(0.985);
  // 断面（白身の面と黄身）
  const shape = new THREE.Shape();
  prof.forEach((p, i) => (i ? shape.lineTo(p.x * 0.97, p.y * 0.97) : shape.moveTo(p.x * 0.97, p.y * 0.97)));
  for (let i = prof.length - 1; i >= 0; i--) shape.lineTo(-prof[i].x * 0.97, prof[i].y * 0.97);
  const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.3, depthWrite: false });
  const white = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), whiteMat);
  white.position.z = 0.002;
  const yolkR = 0.42 * L;
  const yolkMat = new THREE.MeshPhysicalMaterial({ color: 0xf29a0e, roughness: 0.12, clearcoat: 1 });
  const yolk = new THREE.Mesh(new THREE.SphereGeometry(yolkR, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), yolkMat);
  yolk.rotation.x = Math.PI / 2;
  yolk.position.set(0, -0.12 * L, 0.003);
  const face = new THREE.Group();
  face.add(white, yolk);
  face.visible = false;
  g.add(front, back, backIn, face);
  front.castShadow = back.castShadow = true;
  const C = {
    wRaw: new THREE.Color(0xfff6c8), wMilk: new THREE.Color(0xf4f2ee), wSet: new THREE.Color(0xffffff),
    yRaw: new THREE.Color(0xf07800), yHalf: new THREE.Color(0xf7b23a), ySet: new THREE.Color(0xf7dc86),
  };
  g.open = (k) => {
    k = clamp(k);
    front.position.set(0, 0, easeOut(k) * L * 1.2);
    front.rotation.x = -easeOut(k) * 0.6;
    shellMat.opacity = 1 - smooth(clamp(k * 1.6 - 0.4));
    front.visible = k < 0.999;
    face.visible = k > 0.001;
  };
  g.cook = (w, y) => {
    whiteMat.color.copy(w < 0.5 ? C.wRaw.clone().lerp(C.wMilk, w * 2) : C.wMilk.clone().lerp(C.wSet, w * 2 - 1));
    whiteMat.opacity = w < 0.5 ? lerp(0.16, 0.86, w * 2) : lerp(0.86, 1, w * 2 - 1);   // 生は透明、温泉卵は乳白、固ゆでは真っ白
    whiteMat.roughness = lerp(0.15, 0.55, w);
    yolkMat.color.copy(y < 0.5 ? C.yRaw.clone().lerp(C.yHalf, y * 2) : C.yHalf.clone().lerp(C.ySet, y * 2 - 1));
    yolkMat.roughness = lerp(0.12, 0.7, y);
    yolkMat.clearcoat = 1 - y;
    yolk.scale.set(1, lerp(0.55, 0.06, smooth(y)), 1);   // 生の黄身はふくらみ、固まると平ら（半球の高さは元の y）
  };
  g.open(0); g.cook(0, 0);
  return g;
}
