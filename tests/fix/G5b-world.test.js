// Fix round G5b: the LA city on its own — a crossroad after the beach never stands on the sand
// (ledger 1), a turn the driver can wait for (visual I6), and no per-frame arrays (perf M7).
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { createLAWorld } from '../../src/game/la-world.js';

// A 2D context that accepts every call, so canvas textures build without a real canvas.
const fakeContext = () =>
  new Proxy(
    {},
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (prop === 'measureText') return () => ({ width: 10 });
        return () => ({ addColorStop() {} });
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
    },
  );

// These drive the real city frame by frame; on a busy machine that outruns the 5 s default.
vi.setConfig({ testTimeout: 30000 });

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext);
});
afterEach(() => vi.restoreAllMocks());

// How many corner-block footprint points of a shown crossroad lie on the sand's rectangle.
function cornersOnSand(scene) {
  scene.updateMatrixWorld(true);
  const sand = scene.getObjectByName('beach');
  if (!sand.visible) return 0;
  const toSand = new THREE.Matrix4().copy(sand.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  let on = 0;
  for (const group of scene.getObjectByName('city').children.filter((g) => g.name === 'crossroad' && g.visible)) {
    const corners = group.children.find((c) => c.isInstancedMesh);
    for (let k = 0; k < corners.count; k++) {
      corners.getMatrixAt(k, m);
      m.premultiply(corners.matrixWorld);
      if (Math.hypot(m.elements[4], m.elements[5], m.elements[6]) < 0.05) continue; // sunk into the sand
      for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]]) {
        v.set(x, 0, z).applyMatrix4(m).applyMatrix4(toSand);
        if (Math.abs(v.x) < 0.5 && Math.abs(v.z) < 0.5) on += 1;
      }
    }
  }
  return on;
}

// The driver's timing: 15 a second, the wave answered and gone, then 0.9 s later a crossroad
// `ahead` along the street (8 s at 15 a second is the furthest, 120).
test.each([120, 90, 75])('tsunami then crossroad %s ahead: no sand under the corner blocks', (ahead) => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  let d = 0;
  for (; d < 20; d += 0.75) world.update(d, 0.05);
  world.showBeach(true);
  for (let i = 0; i < 100; i++) world.update((d += 0.75), 0.05);
  world.showBeach(false);
  for (let i = 0; i < 18; i++) world.update((d += 0.75), 0.05);
  world.showCrossroad(-ahead);
  let worst = 0;
  let sandSeen = 0;
  for (let i = 0; i < Math.ceil(ahead / 0.75); i++) {
    world.update((d += 0.75), 0.05);
    if (scene.getObjectByName('beach').visible) sandSeen += 1;
    worst = Math.max(worst, cornersOnSand(scene));
  }
  world.turn(1, 0.6);
  for (let i = 0; i < 40; i++) {
    world.update((d += 0.75), 0.05);
    worst = Math.max(worst, cornersOnSand(scene));
  }
  // The sand still runs on ahead for a while, then gives way to the street before the junction.
  expect(sandSeen).toBeGreaterThan(0);
  expect(worst).toBe(0);
  world.dispose();
});

test('the city says while a turn is still yawing it', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  world.update(0, 0.05);
  expect(world.turning).toBe(false);
  world.showCrossroad(-40);
  world.update(40, 0.05);
  world.turn(-1, 0.6);
  expect(world.turning).toBe(true);
  for (let i = 1; i <= 11; i++) world.update(40 + i * 0.75, 0.05);
  expect(world.turning).toBe(true);
  world.update(49, 0.05);
  expect(world.turning).toBe(false);
  world.turn(0, 0.6);
  expect(world.turning).toBe(false);
  world.dispose();
});

test('a frame with a junction and a crossroad behind calls no Array filter or map', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  let d = 0;
  world.update(d, 0.05);
  world.showCrossroad(-40);
  for (; d < 40; d += 0.75) world.update(d, 0.05);
  world.turn(1, 0.6);
  for (let i = 0; i < 60; i++) world.update((d += 0.75), 0.05);
  // One crossroad trails behind; a second junction is ahead.
  world.showCrossroad(-60);
  world.update((d += 0.75), 0.05);
  const filter = vi.spyOn(Array.prototype, 'filter');
  const map = vi.spyOn(Array.prototype, 'map');
  for (let i = 0; i < 10; i++) world.update((d += 0.75), 0.05);
  expect(filter).not.toHaveBeenCalled();
  expect(map).not.toHaveBeenCalled();
  world.dispose();
});

// Review minor 1: demo order wave → gate → crossroad → wave with short questions. The first
// beach is still closing (its sand ended before the crossroad) when the second wave is asked
// for, right after the turn: the sand must not reopen from where the old beach began.
test.each([
  [15, 5],
  [12.75, 5],
  [15, 6],
  [12.75, 6],
  [15, 8],
])('at %s a second, %s s a question: the second beach starts past the crossroad just turned at', (speed, seconds) => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  const step = speed * 0.05;
  let d = 0;
  const run = (metres) => {
    const end = d + metres;
    while (d < end) world.update((d += step), 0.05);
  };
  run(20);
  world.showBeach(true);
  run(seconds * speed * 0.7);
  world.showBeach(false); // the wave is gone
  run(0.05 * speed); // the rest of the 900 ms gap
  run(seconds * speed); // the gate
  run(0.35 * speed);
  const ahead = Math.max(40, Math.min(120, speed * seconds));
  world.showCrossroad(-ahead);
  run(ahead);
  world.turn(-1, 0.6);
  run(0.35 * speed); // the tsunami is asked 350 ms later and waits for the turn
  while (world.turning) world.update((d += step), 0.05);
  world.showBeach(true);
  let worst = 0;
  for (let i = 0; i < 40; i++) {
    world.update((d += step), 0.05);
    worst = Math.max(worst, cornersOnSand(scene));
  }
  expect(worst).toBe(0);
  expect(scene.getObjectByName('beach').visible).toBe(true);
  world.dispose();
});

test('a beach asked for again while its sand still runs on ahead carries on, with no fresh fade', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  let d = 0;
  world.update(d, 0.05);
  world.showBeach(true);
  for (let i = 0; i < 40; i++) world.update((d += 0.75), 0.05);
  world.showBeach(false);
  for (let i = 0; i < 20; i++) world.update((d += 0.75), 0.05);
  const sand = scene.getObjectByName('beach');
  world.showBeach(true);
  world.update((d += 0.75), 0.05);
  // Still under the donkey and still fully sand-coloured: the same beach, not a new one.
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(sand);
  expect(box.max.z).toBeGreaterThan(0);
  expect(sand.material.color.r).toBeCloseTo(1, 5);
  world.dispose();
});

// Review round 2, minor 4: a closing beach dropped for a new one starts the new sand from the
// ground's colour again.
test('a new beach in place of one long closed fades its sand up from the ground', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  let d = 0;
  world.update(d, 0.05);
  world.showBeach(true);
  for (let i = 0; i < 40; i++) world.update((d += 1.5), 0.05);
  world.showBeach(false); // the sand now ends 120 ahead
  for (let i = 0; i < 90; i++) world.update((d += 1.5), 0.05); // well past its end, still in the window
  const sand = scene.getObjectByName('beach');
  world.showBeach(true);
  world.update((d += 0.75), 0.05);
  expect(sand.visible).toBe(true);
  expect(sand.material.color.r).toBeLessThan(0.9);
  for (let i = 0; i < 10; i++) world.update((d += 0.75), 0.05);
  expect(sand.material.color.r).toBeCloseTo(1, 5);
  world.dispose();
});

// Review round 2, minor 1: past a crossroad run straight through, the sand may start right after
// the square; the straight street's own blocks sink into it like the rest of the street.
test('a beach just past a crossroad run straight through starts after its square, and the blocks on it sink', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  let d = 0;
  world.update(d, 0.05);
  world.showCrossroad(-60);
  for (; d < 60; d += 0.75) world.update(d, 0.05);
  world.update((d = 60), 0.05);
  world.turn(0, 0);
  for (let i = 0; i < 4; i++) world.update((d += 0.75), 0.05);
  expect(world.beachReady).toBe(true);
  world.showBeach(true);
  world.update((d += 0.75), 0.05);
  scene.updateMatrixWorld(true);
  const sand = new THREE.Box3().setFromObject(scene.getObjectByName('beach'));
  // The sand starts within 25 of the junction (which is 3.75 behind), not 58 past it.
  expect(sand.max.z).toBeGreaterThan(-25);
  for (let i = 0; i < 12; i++) world.update((d += 0.75), 0.05);
  expect(cornersOnSand(scene)).toBe(0);
  world.dispose();
});

test('the city is not ready for a beach while a crossroad is still ahead or still turning', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  world.update(0, 0.05);
  expect(world.beachReady).toBe(true);
  world.showCrossroad(-40);
  world.update(10, 0.05);
  world.turn(0, 0); // a boost: straight on, the junction 30 ahead
  expect(world.beachReady).toBe(false);
  world.update(41, 0.05);
  expect(world.beachReady).toBe(true);
  world.showCrossroad(-40);
  world.update(81, 0.05);
  world.turn(1, 0.6);
  expect(world.beachReady).toBe(false);
  for (let i = 0; i < 13; i++) world.update(81 + i * 0.75, 0.05);
  expect(world.beachReady).toBe(true);
  world.dispose();
});

// Review round 3: past a crossroad run straight through, asphalt runs from the square up to
// where the sand starts: no strip of bare ground between them; the blocks beside that asphalt
// (off the sand) keep standing.
test.each([0, 3.75, 9, 20])('past a crossroad run straight through (%s m on), asphalt runs up to the sand', (past) => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  let d = 0;
  world.update(d, 0.05);
  world.showCrossroad(-60);
  for (; d < 60; d += 0.75) world.update(d, 0.05);
  world.update((d = 60), 0.05);
  world.turn(0, 0);
  world.update((d = 60 + past), 0.05);
  world.showBeach(true);
  for (let i = 0; i < 12; i++) world.update((d += 0.75), 0.05);
  scene.updateMatrixWorld(true);
  const sand = new THREE.Box3().setFromObject(scene.getObjectByName('beach'));
  const junction = scene.getObjectByName('city').children.find((g) => g.name === 'crossroad' && g.visible);
  const asphalt = [];
  junction.traverseVisible((o) => {
    if (o.isMesh && !o.isInstancedMesh) asphalt.push(new THREE.Box3().setFromObject(o));
  });
  const roads = scene.getObjectByName('city').getObjectByName('roads');
  const m = new THREE.Matrix4();
  if (!roads.geometry.boundingBox) roads.geometry.computeBoundingBox();
  for (let i = 0; i < roads.count; i++) {
    roads.getMatrixAt(i, m);
    if (m.elements[0] === 0) continue;
    asphalt.push(roads.geometry.boundingBox.clone().applyMatrix4(m.premultiply(roads.matrixWorld)));
  }
  // Down the middle of the street, from the square's far edge to the sand's near edge.
  const squareEdge = junction.position.z - 12.5;
  let bare = 0;
  for (let z = squareEdge - 0.25; z > sand.max.z; z -= 0.5) {
    if (!asphalt.some((b) => b.min.z - 0.01 <= z && z <= b.max.z + 0.01 && b.min.x <= 0 && b.max.x >= 0)) bare += 0.5;
  }
  expect(bare).toBe(0);
  // The first pair of blocks along the straight street stands beside that asphalt, off the sand.
  expect(cornersOnSand(scene)).toBe(0);
  const corners = junction.children.find((c) => c.isInstancedMesh);
  const first = [0, 3].map((k) => {
    corners.getMatrixAt(k, m);
    return Math.hypot(m.elements[4], m.elements[5], m.elements[6]);
  });
  for (const h of first) expect(h).toBeGreaterThan(5);
  world.dispose();
});
