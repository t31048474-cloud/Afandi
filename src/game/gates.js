// Answer gates shaped like a Registan portal: tiled pylons with gilded caps and a pointed
// arch. The answer sits on a tile panel inside the arch.
import * as THREE from 'three';

const WIDTH = 2.3;
const HEIGHT = 3.7;
const DEPTH = 0.36;

function tileTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f4fa3';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#2ba3a0';
  ctx.lineWidth = 6;
  for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128], [64, 64]]) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 20 : 34;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.fillStyle = '#f2b134';
  for (const [x, y] of [[64, 0], [0, 64], [128, 64], [64, 128]]) {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath();
  ctx.arc(64, 64, 6, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function archShape() {
  const half = WIDTH / 2;
  const inner = 0.62;
  const spring = 2.35;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(-half, HEIGHT);
  shape.lineTo(half, HEIGHT);
  shape.lineTo(half, 0);
  shape.lineTo(inner, 0);
  shape.lineTo(inner, spring);
  shape.quadraticCurveTo(inner, spring + 0.75, 0, spring + 1.0);
  shape.quadraticCurveTo(-inner, spring + 0.75, -inner, spring);
  shape.lineTo(-inner, 0);
  shape.lineTo(-half, 0);
  return shape;
}

export function createGateKit() {
  const tiles = tileTexture();
  tiles.repeat.set(0.9, 0.9);
  const tileMat = new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.35, metalness: 0.05 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2b134, metalness: 0.85, roughness: 0.3 });
  const brick = new THREE.MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.8 });
  const frame = new THREE.ExtrudeGeometry(archShape(), { depth: DEPTH, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 18 });
  frame.translate(0, 0, -DEPTH / 2);
  const pylon = new THREE.CylinderGeometry(0.17, 0.19, HEIGHT + 0.5, 18);
  const dome = new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const finial = new THREE.ConeGeometry(0.06, 0.32, 10);
  const ring = new THREE.TorusGeometry(0.19, 0.03, 8, 24);
  const lintel = new THREE.BoxGeometry(WIDTH + 0.5, 0.16, DEPTH + 0.14);
  const panelGeo = new THREE.PlaneGeometry(1.5, 0.78);
  const shared = [frame, pylon, dome, finial, ring, lintel, panelGeo, tiles, tileMat, gold, brick];

  function make(scene) {
    const group = new THREE.Group();
    const add = (geometry, material, x, y, z, rx = 0) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    add(frame, tileMat, 0, 0, 0);
    add(lintel, brick, 0, HEIGHT + 0.08, 0);
    for (const x of [-WIDTH / 2 - 0.12, WIDTH / 2 + 0.12]) {
      add(pylon, tileMat, x, (HEIGHT + 0.5) / 2, 0);
      add(ring, gold, x, HEIGHT + 0.48, 0, Math.PI / 2);
      add(dome, gold, x, HEIGHT + 0.5, 0);
      add(finial, gold, x, HEIGHT + 0.88, 0);
    }

    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 200;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const panel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
    panel.position.set(0, 2.2, 0.02);
    group.add(panel);
    group.visible = false;
    scene.add(group);

    // At a crossroad the same arch carries a green street sign: the arrow of its exit and the answer.
    const draw = (letter, text, { sign = false } = {}) => {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 384, 200);
      ctx.fillStyle = sign ? '#1d6b3c' : '#f7f1e4';
      ctx.strokeStyle = sign ? '#f4efe6' : '#f2b134';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(8, 8, 368, 184, 26);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = sign ? '#ffffff' : '#a8452a';
      if (text) {
        ctx.font = '800 40px Tektur, sans-serif';
        ctx.fillText(letter, 42, 46);
        ctx.fillStyle = sign ? '#ffffff' : '#1e1b18';
        let size = 66;
        do {
          ctx.font = `700 ${size}px Onest, sans-serif`;
          size -= 2;
        } while (ctx.measureText(text).width > 330 && size > 22);
        ctx.fillText(text, 192, 116);
      } else {
        ctx.font = '800 110px Tektur, sans-serif';
        ctx.fillText(letter, 192, 106);
      }
      texture.needsUpdate = true;
    };
    return { group, draw, dispose: () => texture.dispose() };
  }

  return { make, dispose: () => shared.forEach((item) => item.dispose()) };
}
