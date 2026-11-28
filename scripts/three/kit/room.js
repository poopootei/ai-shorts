// 部屋の家具（Blender の kit.py の chair / table を移したもの。D-037）。
// 座標は three.js（Y が上）。facing は人形と同じで、0 で +X、増えると左回り。
import { THREE, RoundedBoxGeometry } from './core.js';

function part(geo, mat, parent, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** 椅子（座面の高さ 0.46）。pos は床の上の置き場所、facing は座った人が向く方向 */
export function chair(pos, facing, mat) {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = facing;
  part(new RoundedBoxGeometry(0.42, 0.05, 0.42, 3, 0.01), mat, g, -0.02, 0.44, 0);
  part(new RoundedBoxGeometry(0.04, 0.5, 0.42, 3, 0.01), mat, g, -0.22, 0.72, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    part(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 16), mat, g, -0.02 + sx * 0.18, 0.22, sz * 0.18);
  }
  return g;
}

/** 机。pos は天板の真ん中の床の位置、size は [x の幅, z の奥行き]、top は天板の高さ */
export function table(pos, [sx, sz], top, mat) {
  const g = new THREE.Group();
  g.position.copy(pos);
  part(new RoundedBoxGeometry(sx, 0.05, sz, 3, 0.01), mat, g, 0, top - 0.025, 0);
  for (const ix of [-1, 1]) for (const iz of [-1, 1]) {
    part(new THREE.CylinderGeometry(0.025, 0.025, top - 0.025, 16), mat, g, ix * (sx / 2 - 0.07), (top - 0.025) / 2, iz * (sz / 2 - 0.07));
  }
  return g;
}
