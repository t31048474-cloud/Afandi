// Garage showcase: the donkey on a turntable under studio light. Drag or arrow keys rotate it.
import * as THREE from 'three';
import { createStage } from './renderer.js';
import { createDonkey } from './donkey.js';

export function createGarageStage(host, look, { label, onLost } = {}) {
  const stage = createStage(host, { alpha: true, fov: 30, onLost });
  const { scene, camera, canvas } = stage;
  scene.environmentIntensity = 0.7;

  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8a6a4a, 1.0));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
  key.position.set(4, 8, -5);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -3;
  key.shadow.camera.far = 22;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 5;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fc4ff, 0.7);
  fill.position.set(-6, 3, 4);
  scene.add(fill);

  camera.position.set(0, 2.5, -11.2);
  camera.lookAt(0, 1.72, 0);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(2.7, 2.85, 0.24, 64),
    new THREE.MeshStandardMaterial({ color: 0xc2573a, roughness: 0.55 }),
  );
  pedestal.position.y = -0.12;
  pedestal.receiveShadow = true;
  scene.add(pedestal);
  const trim = new THREE.Mesh(
    new THREE.TorusGeometry(2.72, 0.05, 12, 96),
    new THREE.MeshStandardMaterial({ color: 0xf2b134, metalness: 0.8, roughness: 0.3 }),
  );
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0;
  scene.add(trim);

  const donkey = createDonkey(look);
  scene.add(donkey.group);

  let angle = -0.55;
  let dragging = false;
  let lastX = 0;
  let idle = true;

  canvas.setAttribute('tabindex', '0');
  canvas.setAttribute('role', 'img');
  if (label) canvas.setAttribute('aria-label', label);
  canvas.style.touchAction = 'pan-y';

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    idle = false;
    lastX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    angle += (event.clientX - lastX) * 0.012;
    lastX = event.clientX;
  });
  canvas.addEventListener('pointerup', () => (dragging = false));
  canvas.addEventListener('keydown', (event) => {
    const delta = { ArrowLeft: -0.3, ArrowRight: 0.3 }[event.key];
    if (!delta) return;
    event.preventDefault();
    idle = false;
    angle += delta;
  });

  stage.start((dt) => {
    if (idle) angle += dt * 0.3;
    donkey.group.rotation.y = angle;
    pedestal.rotation.y = angle;
    donkey.update(dt, 0);
  });

  return {
    setLook: (next) => donkey.setLook(next),
    dispose() {
      donkey.dispose();
      stage.dispose();
    },
  };
}
