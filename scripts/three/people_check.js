// 自前の人形（assets/3d/characters/own_*.glb）の下見。座る・立つ・歩く・手を伸ばす・物を持つ・表情を、4体で確かめる。
// 人形を直したとき（make_characters.py）や、kit/people.js を直したときに使う。新しい舞台を書くときの手本にもなる。
//   python scripts/render_three.py -c shortshort <timing.json がある id> --scene people_check --stills 0.5,2.5,4.5,6
// 時刻：0〜1 秒は休み、1.5 秒までに手を伸ばす・笑う、2〜4 秒に歩く、4.5 秒に驚く、5 秒から首をかしげる。
import { THREE, setupStage, lin } from './kit/core.js';
import { person, stand, seat, walk } from './kit/people.js';
import { chair, table } from './kit/room.js';

export async function build({ renderer, W, H, fps }) {
  const st = setupStage({ renderer, W, H, background: lin(0.25, 0.27, 0.3), tone: 'agx-mhc', exposure: 1.5, fov: 50 });
  const { scene, camera } = st;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshStandardMaterial({ color: lin(0.3, 0.22, 0.15), roughness: 0.8 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const wood = new THREE.MeshStandardMaterial({ color: lin(0.35, 0.2, 0.1), roughness: 0.5 });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const ym = await person('young_man');
  const yw = await person('young_woman', 'young_woman', { colors: { top: lin(0.5, 0.1, 0.12) } });
  const om = await person('old_man');
  const ow = await person('old_woman');
  for (const c of [ym, yw, om, ow]) scene.add(c.place);

  // 座る（机に向かって）。左手は机の上、右手はひざ
  // 机は椅子の右（+X）。人形は +X を向いて座り、カメラ（+Z）には左の横顔が見える。左手（カメラの反対側）を机へ
  scene.add(chair(V(-0.9, 0, -0.3), 0, wood), table(V(-0.25, 0, -0.3), [0.6, 0.9], 0.72, wood));
  seat(om, V(-0.9, 0, -0.3), 0);
  om.touch('L', 1.5, { wrist: V(-0.35, 0.76, -0.45), fingersAt: V(-0.2, 0.76, -0.45) });
  om.expr(1.5, { smile: 1 });
  om.blinks(0, 6);

  // 立って、手を前に伸ばす（瓶を持つ）
  stand(yw, V(0.5, 0, 0.5), -Math.PI / 2 + 0.4);   // カメラのほうを向く
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 24), new THREE.MeshStandardMaterial({ color: 0xbfe6ff }));
  yw.hold(bottle, 'R');
  yw.reach('R', 1.5, { local: [0.35, -0.1, 1.05] });
  yw.expr(1.5, { smile: 0.8 });
  yw.expr(4.5, { surprise: 1, open: 0.6, smile: 0 });
  yw.turn('neck', 4.5);
  yw.turn('neck', 5.5, { roll: 0.2 });

  // 歩く
  stand(ym, V(1.2, 0, -0.9), -Math.PI / 2);
  walk(ym, 2, 4, V(0.9, 0, 0.9));
  ym.talk(2, 4);

  // 立って、かがむ
  stand(ow, V(-0.1, 0, 1.3), -Math.PI / 2 - 0.5);
  ow.turn('spine', 1.5, { pitch: 0.35 });
  ow.expr(1.5, { sad: 1 });

  camera.position.set(0.0, 1.6, 5.2);
  const tgt = V(0.2, 0.8, 0);
  return {
    scene, camera, render: st.render,
    update(t) {
      for (const c of [ym, yw, om, ow]) c.update(t);
      camera.lookAt(tgt);
      st.focusOn(tgt);
    },
  };
}
