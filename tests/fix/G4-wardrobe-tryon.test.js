// Fix round G4, visual I1: the try-on in the 3D wardrobe must be seen. The closet view frames
// the donkey and the mirror left of the page's free sheet on a laptop, and above the bottom sheet
// on a phone; the mirror reflects the room (a cube snapshot) instead of showing black metal.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { buildWardrobe } from '../../src/world/wardrobe.js';
import { poseFor } from '../../src/world/director.js';

// The donkey's model arrives only when a test says so; its shape for the framing comes from the
// real model file.
const loader = vi.hoisted(() => ({ resolve: null }));
vi.mock('../../src/three/donkey-model.js', () => ({ loadDonkeyModel: () => new Promise((resolve) => (loader.resolve = resolve)) }));

// Every 40th vertex of public/models/donkey.bin, in model space.
function donkeyPoints() {
  const buf = readFileSync(resolve(process.cwd(), 'public/models/donkey.bin'));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const size = new DataView(ab).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, size)));
  const { offset, length } = header.arrays.position;
  const raw = new Int16Array(ab.slice(4 + size + offset, 4 + size + offset + length * 2));
  const out = [];
  for (let i = 0; i < raw.length; i += 3 * 40) out.push(new THREE.Vector3(raw[i], raw[i + 1], raw[i + 2]).divideScalar(header.scale));
  return out;
}
const MODEL = donkeyPoints();
const FOV = 42;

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

const glassOf = (place) => place.group.getObjectByName('furniture').getObjectByName('mirror');

function cameraFor(W, H) {
  const pose = poseFor({ scene: 'wardrobe', view: 'closet' }, wardrobe.anchors, { aspect: W / H, fov: FOV });
  const camera = new THREE.PerspectiveCamera(FOV, W / H, 0.1, 700);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  return camera;
}
function rectOf(points, camera, W, H) {
  const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of points) {
    const v = p.clone().project(camera);
    const x = ((v.x + 1) / 2) * W;
    const y = ((1 - v.y) / 2) * H;
    Object.assign(r, { x0: Math.min(r.x0, x), y0: Math.min(r.y0, y), x1: Math.max(r.x1, x), y1: Math.max(r.y1, y) });
  }
  return r;
}
const boxPoints = (box, matrix) => {
  const out = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.push(new THREE.Vector3(x, y, z).applyMatrix4(matrix));
  return out;
};
const donkeyRect = (camera, W, H) => {
  const m = wardrobe.group.getObjectByName('donkey').matrixWorld;
  return rectOf(MODEL.map((p) => p.clone().applyMatrix4(m)), camera, W, H);
};
const mirrorRect = (camera, W, H) => {
  const glass = glassOf(wardrobe);
  glass.geometry.computeBoundingBox();
  return rectOf(boxPoints(glass.geometry.boundingBox, glass.matrixWorld), camera, W, H);
};
// The anchor whose panel the closet view docks the page on, found the way world.js panelAnchor
// finds it: the view's own panel first, then its panelAnchor.
function panelAnchorOf(name) {
  const own = wardrobe.anchors[name];
  return own.userData.panel ? own : wardrobe.anchors[own.userData.panelAnchor];
}
// The door panel on screen, as world.anchorRect and panel.js fit() see it: does the page dock?
function docks(camera, W, H) {
  const door = panelAnchorOf('closet');
  const { width, height } = door.userData.panel;
  const pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) pts.push(door.localToWorld(new THREE.Vector3((sx * width) / 2, (sy * height) / 2, 0)));
  const r = rectOf(pts, camera, W, H);
  return Math.min(r.x1, W - 8) - Math.max(r.x0, 8) >= 420 && Math.min(r.y1, H - 8) - Math.max(r.y0, 8) >= 280;
}
// world.css: a page that does not dock is a sheet on the right, 560 px wide (or the screen less
// 32 px), 16 px from the edge.
const sheetLeftOf = (W) => W - 16 - Math.min(560, W - 32);
const LAPTOPS = [
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1600, 900],
  [1920, 1080],
];

describe('the try-on is in view', () => {
  test.each([...LAPTOPS, [1024, 768], [812, 375], [844, 390]])('%ix%i: the donkey and the mirror stand left of the free page sheet', (W, H) => {
    const camera = cameraFor(W, H);
    expect(docks(camera, W, H)).toBe(false);
    for (const [what, r] of [
      ['donkey', donkeyRect(camera, W, H)],
      ['mirror', mirrorRect(camera, W, H)],
    ]) {
      expect(r.x0, what).toBeGreaterThanOrEqual(0);
      expect(r.x1, what).toBeLessThan(sheetLeftOf(W));
      expect(r.y0, what).toBeGreaterThanOrEqual(0);
      expect(r.y1, what).toBeLessThanOrEqual(H);
    }
  });

  test.each(LAPTOPS)('%ix%i: every hanger and shelf to tap is left of the free page sheet too', (W, H) => {
    const camera = cameraFor(W, H);
    expect(docks(camera, W, H)).toBe(false);
    const items = wardrobe.picks.filter((p) => p.path);
    expect(items).toHaveLength(26);
    for (const { object, path } of items) {
      object.geometry.computeBoundingBox();
      const r = rectOf(boxPoints(object.geometry.boundingBox, object.matrixWorld), camera, W, H);
      expect(r.x0, path).toBeGreaterThanOrEqual(0);
      expect(r.x1, path).toBeLessThan(sheetLeftOf(W));
      expect(r.y0, path).toBeGreaterThanOrEqual(0);
      expect(r.y1, path).toBeLessThanOrEqual(H);
    }
  });

  // Taps on the donkey and on what stands beside it: tests/fix/G4-wardrobe-picks.test.js.

  // world.css: on a phone the page is a bottom sheet 62dvh tall.
  test.each([
    [375, 812],
    [360, 740],
    [390, 844],
    [414, 896],
  ])('%ix%i: the donkey and the foot of the mirror stand above the bottom sheet', (W, H) => {
    const camera = cameraFor(W, H);
    const sheetTop = H * 0.38;
    const d = donkeyRect(camera, W, H);
    expect(d.x0).toBeGreaterThanOrEqual(0);
    expect(d.x1).toBeLessThanOrEqual(W);
    expect(d.y0).toBeGreaterThanOrEqual(0);
    expect(d.y1).toBeLessThan(sheetTop);
    const m = mirrorRect(camera, W, H);
    expect(m.x0).toBeGreaterThanOrEqual(0);
    expect(m.x1).toBeLessThanOrEqual(W);
    // The glass shows above the sheet over at least half of its height; its top may leave the screen.
    expect(m.y1).toBeLessThan(sheetTop);
    expect((m.y1 - Math.max(0, m.y0)) / (m.y1 - m.y0)).toBeGreaterThan(0.5);
  });
});

describe('the mirror reflects the room', () => {
  const scene = new THREE.Scene();
  const renderer = {};
  let shots;
  beforeEach(() => {
    shots = [];
    vi.spyOn(THREE.CubeCamera.prototype, 'update').mockImplementation(function (r, s) {
      shots.push({ renderer: r, scene: s, glassShown: glassOf(wardrobe).visible });
    });
  });

  test('the glass shows a cube snapshot taken from where it hangs, not bare metal', () => {
    const glass = glassOf(wardrobe);
    expect(glass.material.isMeshBasicMaterial).toBe(true);
    const cube = wardrobe.group.getObjectByName('mirror-camera');
    expect(cube).toBeTruthy();
    expect(glass.material.envMap).toBe(cube.renderTarget.texture);
    glass.geometry.computeBoundingBox();
    const box = glass.geometry.boundingBox.clone().applyMatrix4(glass.matrixWorld);
    const mid = box.getCenter(new THREE.Vector3());
    const at = cube.getWorldPosition(new THREE.Vector3());
    expect(box.containsPoint(at)).toBe(true);
    expect(Math.hypot(at.x - mid.x, at.z - mid.z)).toBeLessThan(0.15);
    // On the side the camera looks from: just in front of the glass.
    const eye = new THREE.Vector3(...cameraFor(1280, 720).position.toArray());
    expect(at.distanceTo(eye)).toBeLessThan(new THREE.Vector3(mid.x, at.y, mid.z).distanceTo(eye));
  });

  test("a snapshot reuses the frame's shadow map instead of drawing it once per cube face", () => {
    const glass = glassOf(wardrobe);
    const seen = [];
    THREE.CubeCamera.prototype.update.mockImplementation(function (r) {
      seen.push(r.shadowMap.autoUpdate);
    });
    const withShadows = { shadowMap: { autoUpdate: true } };
    glass.onBeforeRender(withShadows, scene);
    expect(seen).toEqual([false]);
    expect(withShadows.shadowMap.autoUpdate).toBe(true);
    // Put back even when the snapshot fails, and the glass shown again.
    THREE.CubeCamera.prototype.update.mockImplementation(() => {
      throw new Error('lost context');
    });
    wardrobe.tryOn('shrek');
    expect(() => glass.onBeforeRender(withShadows, scene)).toThrow('lost context');
    expect(withShadows.shadowMap.autoUpdate).toBe(true);
    expect(glass.visible).toBe(true);
  });

  test('disposing the wardrobe frees the cube render target itself, not only its texture', () => {
    const target = wardrobe.group.getObjectByName('mirror-camera').renderTarget;
    const freed = vi.fn();
    target.addEventListener('dispose', freed);
    wardrobe.dispose();
    expect(freed).toHaveBeenCalledTimes(1);
  });

  test('the snapshot is taken on the first draw with the glass hidden, and again when the donkey changes', async () => {
    const glass = glassOf(wardrobe);
    glass.onBeforeRender(renderer, scene);
    expect(shots).toEqual([{ renderer, scene, glassShown: false }]);
    expect(glass.visible).toBe(true);
    glass.onBeforeRender(renderer, scene);
    expect(shots).toHaveLength(1); // a still room is not shot again every frame

    wardrobe.tryOn('shrek');
    glass.onBeforeRender(renderer, scene);
    expect(shots).toHaveLength(2);
    wardrobe.setLook({ skin: 'kiber', back: null, head: null });
    glass.onBeforeRender(renderer, scene);
    expect(shots).toHaveLength(3);

    // The model arriving later changes what the mirror should show.
    loader.resolve({
      channels: 7,
      position: new Float32Array([0, 1, 0, 0.1, 1, 0, 0, 1.1, 0]),
      normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      data: new Uint8Array(21),
      joints: new Uint8Array(12),
      weights: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
      index: new Uint16Array([0, 1, 2]),
      bones: ['hips', 'spine', 'neck', 'head', 'earL', 'earR', 'tailA', 'tailB', 'upFL', 'loFL', 'upFR', 'loFR', 'upHL', 'loHL', 'upHR', 'loHR'].map((name, i) => ({
        name,
        parent: [-1, 0, 1, 2, 3, 3, 0, 6, 1, 8, 1, 10, 0, 12, 0, 14][i],
        pos: [0, 1.5, 0],
      })),
      eye: [0.29, 2.7, -1.64],
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    glass.onBeforeRender(renderer, scene);
    expect(shots).toHaveLength(4);

    wardrobe.dispose();
    wardrobe.tryOn('doppi');
    glass.onBeforeRender(renderer, scene);
    expect(shots).toHaveLength(4);
  });

  test("the open front is walled for the snapshot only: the place's own camera does not see it", () => {
    const front = wardrobe.group.getObjectByName('mirror-room');
    const cube = wardrobe.group.getObjectByName('mirror-camera');
    const meshes = [];
    front.traverse((o) => o.isMesh && meshes.push(o));
    expect(meshes.length).toBeGreaterThan(0);
    const viewer = new THREE.PerspectiveCamera();
    for (const mesh of meshes) {
      expect(mesh.layers.test(viewer.layers)).toBe(false);
      for (const face of cube.children) expect(mesh.layers.test(face.layers)).toBe(true);
    }
    // Everything else in the room is in the snapshot too.
    expect(glassOf(wardrobe).layers.test(cube.children[0].layers)).toBe(true);
  });
});
