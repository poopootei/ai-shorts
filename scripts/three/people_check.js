// 自前の人形（Blender で作った assets/3d/characters/own_*.glb）を three.js で読めるかの下見。
//   python scripts/render_three.py -c cooking 20261128-001 --scene people_check --stills 0.5,1.5
// 4体を並べ、glb の形状キー（smile / blink）と骨（Mixamo と同じ名前）が three.js でも動くかを見る。
import { THREE, setupStage } from './kit/core.js';
import { kitchen } from './kit/kitchen.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function build({ renderer, W, H, log }) {
  const st = setupStage({ renderer, W, H });
  const { scene, camera } = st;
  kitchen(scene);
  const loader = new GLTFLoader();
  const names = ['own_young_man', 'own_young_woman', 'own_old_man', 'own_old_woman'];
  const people = [];
  for (let i = 0; i < names.length; i++) {
    const g = await loader.loadAsync(`/assets/3d/characters/${names[i]}.glb`);
    const root = g.scene;
    // Blender の 1 = 1m。料理の舞台は 1 = 10cm なので 10 倍にする
    root.scale.setScalar(10);
    root.position.set((i - 1.5) * 5, 0, -1);
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      if (o.morphTargetInfluences) o.morphTargetInfluences.fill(0);   // 読み込むと全部 1 のことがある（kit.py と同じ）
    });
    scene.add(root);
    const meshes = [];
    root.traverse((o) => { if (o.morphTargetDictionary) meshes.push(o); });
    const bones = [];
    root.traverse((o) => { if (o.isBone) bones.push(o.name); });
    await log(`${names[i]}: 形状キー ${meshes.map((m) => Object.keys(m.morphTargetDictionary).join('/')).join(' | ')}; 骨 ${bones.length} 本（${bones.slice(0, 4).join(', ')}…）`);
    people.push({ root, meshes, arm: root.getObjectByName('mixamorig:RightArm') || root.getObjectByName('RightArm') });
  }
  camera.position.set(0, 14, 34);
  camera.lookAt(0, 8, 0);
  st.focusOn(new THREE.Vector3(0, 8, 0));
  return {
    scene, camera, render: st.render,
    update(t) {
      for (const p of people) {
        const smile = t > 1 ? 1 : 0;
        for (const m of p.meshes) {
          const d = m.morphTargetDictionary;
          if (d.smile !== undefined) m.morphTargetInfluences[d.smile] = smile;
        }
        if (p.arm) p.arm.rotation.z = t > 1 ? -1.2 : 0;   // 右腕を下ろす（T ポーズから）
      }
    },
  };
}
