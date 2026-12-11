// Fix round G4, round 3: picking in the 3D wardrobe at every framed screen. Every hanger and
// shelf that shows beside the page can be tapped wherever the donkey is not drawn in front of
// it, and a tap on the donkey never opens a card from behind it. The donkey's outline is the
// real model (public/models/donkey.bin) drawn into a coarse mask; the taps go through the same
// raycast as world.js pickAt.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { buildWardrobe } from '../../src/world/wardrobe.js';
import { poseFor } from '../../src/world/director.js';

vi.mock('../../src/three/donkey-model.js', () => ({ loadDonkeyModel: () => new Promise(() => {}) }));

// The model's vertices (model space) and triangles.
function readModel() {
  const buf = readFileSync(resolve(process.cwd(), 'public/models/donkey.bin'));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const size = new DataView(ab).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, size)));
  const TYPES = { Int16Array, Uint8Array, Uint16Array, Uint32Array };
  const read = (name) => {
    const { type, offset, length } = header.arrays[name];
    const Type = TYPES[type];
    return new Type(ab.slice(4 + size + offset, 4 + size + offset + length * Type.BYTES_PER_ELEMENT));
  };
  return { position: Float32Array.from(read('position'), (v) => v / header.scale), index: read('index') };
}
const MODEL = readModel();
const FOV = 42;

// world.css: a page that does not dock is a 62dvh bottom sheet on a phone or any portrait
// screen, otherwise a sheet on the right (560 px or the screen less 32, top 72, bottom 104).
function sheetOf(W, H) {
  if (W <= 640 || H > W) return { x0: 0, y0: H * 0.38, x1: W, y1: H };
  return { x0: W - 16 - Math.min(560, W - 32), y0: 72, x1: W - 16, y1: H - 104 };
}
const SCREENS = [
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1600, 900],
  [1920, 1080],
  [1024, 768],
  [812, 375],
  [844, 390],
  [375, 812],
  [360, 740],
  [390, 844],
  [414, 896],
  [768, 1024],
];

let wardrobe;
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  wardrobe = buildWardrobe({ quality: { tier: 'mid', density: 0.7, shadows: 1024 } });
  wardrobe.group.updateMatrixWorld(true);
});
afterEach(() => {
  wardrobe.dispose();
  vi.restoreAllMocks();
});

function cameraFor(W, H) {
  const pose = poseFor({ scene: 'wardrobe', view: 'closet' }, wardrobe.anchors, { aspect: W / H, fov: FOV });
  const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 700);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  return camera;
}
const toScreen = (v, W, H) => [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H];

// Where the donkey is drawn: its triangles filled into a half-size mask.
function donkeyMask(camera, W, H) {
  const k = 0.5;
  const mw = Math.ceil(W * k);
  const mh = Math.ceil(H * k);
  const mask = new Uint8Array(mw * mh);
  const m = wardrobe.group.getObjectByName('donkey').matrixWorld;
  const n = MODEL.position.length / 3;
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i += 1) {
    v.fromArray(MODEL.position, i * 3).applyMatrix4(m).project(camera);
    [xs[i], ys[i]] = toScreen(v, mw, mh);
  }
  const { index } = MODEL;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
    const x0 = Math.max(0, Math.floor(Math.min(xs[a], xs[b], xs[c])));
    const x1 = Math.min(mw - 1, Math.ceil(Math.max(xs[a], xs[b], xs[c])));
    const y0 = Math.max(0, Math.floor(Math.min(ys[a], ys[b], ys[c])));
    const y1 = Math.min(mh - 1, Math.ceil(Math.max(ys[a], ys[b], ys[c])));
    const area = (xs[b] - xs[a]) * (ys[c] - ys[a]) - (xs[c] - xs[a]) * (ys[b] - ys[a]);
    if (area === 0) continue;
    for (let y = y0; y <= y1; y += 1)
      for (let x = x0; x <= x1; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((xs[b] - px) * (ys[c] - py) - (xs[c] - px) * (ys[b] - py)) / area;
        const w1 = ((xs[c] - px) * (ys[a] - py) - (xs[a] - px) * (ys[c] - py)) / area;
        if (w0 >= 0 && w1 >= 0 && 1 - w0 - w1 >= 0) mask[y * mw + x] = 1;
      }
  }
  // Drawn in front, near its edge too (one mask pixel around it).
  return (x, y) => {
    const cx = Math.floor(x * k);
    const cy = Math.floor(y * k);
    for (let dy = -1; dy <= 1; dy += 1)
      for (let dx = -1; dx <= 1; dx += 1) {
        const i = (cy + dy) * mw + cx + dx;
        if (cx + dx >= 0 && cx + dx < mw && cy + dy >= 0 && cy + dy < mh && mask[i]) return true;
      }
    return false;
  };
}

// world.js pickAt: a ray through the point, the nearest pick box it meets.
function pickAt(camera, W, H, x, y) {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), camera);
  const hit = raycaster.intersectObjects(
    wardrobe.picks.map((p) => p.object),
    true,
  )[0];
  return hit ? (wardrobe.picks.find((p) => p.object === hit.object) ?? null) : null;
}
const inside = (r, x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

describe('picking in the wardrobe', () => {
  test.each(SCREENS)('%ix%i: every hanger and shelf that shows can be tapped where the donkey is not in front', (W, H) => {
    const camera = cameraFor(W, H);
    const covers = donkeyMask(camera, W, H);
    const sheet = sheetOf(W, H);
    const lost = {};
    let tried = 0;
    for (const { object, path } of wardrobe.picks.filter((p) => p.path)) {
      // A grid over the box's front face.
      for (let i = 1; i <= 5; i += 1)
        for (let j = 1; j <= 5; j += 1) {
          const v = new THREE.Vector3(i / 6 - 0.5, j / 6 - 0.5, 0.5).applyMatrix4(object.matrixWorld).project(camera);
          const [x, y] = toScreen(v, W, H);
          if (x < 2 || y < 2 || x > W - 2 || y > H - 2 || inside(sheet, x, y) || covers(x, y)) continue;
          tried += 1;
          if (!pickAt(camera, W, H, x, y)?.path) lost[path] = (lost[path] ?? 0) + 1;
        }
    }
    expect(tried).toBeGreaterThan(0);
    expect(lost).toEqual({});
  });

  test.each(SCREENS)('%ix%i: a tap on the donkey opens no card from behind it', (W, H) => {
    const camera = cameraFor(W, H);
    const m = wardrobe.group.getObjectByName('donkey').matrixWorld;
    const reached = {};
    const v = new THREE.Vector3();
    for (let i = 0; i < MODEL.position.length / 3; i += 7) {
      v.fromArray(MODEL.position, i * 3).applyMatrix4(m).project(camera);
      const [x, y] = toScreen(v, W, H);
      if (x < 0 || y < 0 || x > W || y > H) continue;
      const path = pickAt(camera, W, H, x, y)?.path;
      if (path) reached[path] = (reached[path] ?? 0) + 1;
    }
    expect(reached).toEqual({});
  });
});
