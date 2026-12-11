// Dev-only lineup of every skin, for checking the sculpt and paint by eye.
// In the dev server console: await import('/scripts/lab/skins.js').then((m) => m.lineup())
import * as THREE from 'three';
import { createStage } from '../../src/three/renderer.js';
import { createDonkey } from '../../src/three/donkey.js';
import { SKINS, ACCESSORIES } from '../../src/economy/catalog.js';

export function lineup({ items = SKINS.map((s) => ({ skin: s.id, back: null, head: null })), cols = 5, angle = -0.55, camera = [0, 13, -22] } = {}) {
  document.getElementById('lab')?.remove();
  const host = document.createElement('div');
  host.id = 'lab';
  host.style.cssText = 'position:fixed;inset:0;z-index:200;background:#efe7d8';
  document.body.append(host);

  const stage = createStage(host, { fov: 30 });
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.3);
  sun.position.set(6, 14, -9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 70 });
  stage.scene.add(sun, new THREE.HemisphereLight(0xfff4e0, 0x8a6a4a, 1.1));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0xe6d6bc }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  stage.scene.add(floor);

  const rows = Math.ceil(items.length / cols);
  const donkeys = items.map((look, i) => {
    const d = createDonkey(look);
    d.group.position.set(((i % cols) - (cols - 1) / 2) * 3.4, 0, (Math.floor(i / cols) - (rows - 1) / 2) * 4.4);
    d.group.rotation.y = angle;
    stage.scene.add(d.group);
    return d;
  });
  stage.camera.position.set(...camera);
  stage.camera.lookAt(0, 1.4, 0);
  stage.start((dt) => donkeys.forEach((d) => d.update(dt, 0)));
  return { stage, donkeys, close: () => (stage.dispose(), host.remove()) };
}

export const gearLineup = () =>
  lineup({
    items: ACCESSORIES.map((a) => ({ skin: 'oddiy', back: a.slot === 'back' ? a.id : null, head: a.slot === 'head' ? a.id : null })),
    cols: 4,
    camera: [0, 9, -17],
  });
