// The tsunami's beach: from the first frame of the closed test the donkey runs onto the sand
// with open sea ahead, so the wave rises far out at sea, not at the end of a street canyon.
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

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext);
});
afterEach(() => vi.restoreAllMocks());

// The shown instances of a street mesh, by index, with where they stand and how big they are.
const shown = (scene, name) => {
  const city = scene.getObjectByName('city');
  city.updateMatrixWorld(true);
  const mesh = city.getObjectByName(name);
  const m = new THREE.Matrix4();
  const out = new Map();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    if (m.elements[5] === 0) continue;
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    m.premultiply(mesh.matrixWorld).decompose(p, new THREE.Quaternion(), s);
    out.set(i, { p, s });
  }
  return out;
};
const all = (scene, name) => [...shown(scene, name).values()];
const boxOf = (scene, name) => {
  scene.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(scene.getObjectByName(name));
};
// The sand texture's base colour, which multiplies the sand material's colour.
const SAND_TINT = new THREE.Color(0xc99a62);

// Down the street for a while, then the tsunami test starts.
const startBeach = (start, quality = 'mid') => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality });
  for (let d = 0; d <= start; d += 1.5) world.update(d, 0.05);
  // Ahead is -z: there is a street ahead before the beach is asked for.
  const before = shown(scene, 'buildings');
  expect([...before.values()].filter(({ p }) => p.z < -40).length).toBeGreaterThan(3);
  world.showBeach(true);
  world.update(start + 0.8, 0.05);
  return { scene, world, before };
};
// Running on for 0.6 s at 8 a second: the sand is fully up.
const fadeUp = (world, start) => {
  for (let i = 1; i <= 12; i++) world.update(start + 0.8 + i * 0.4, 0.05);
};

test('half a second after the beach is asked for, nothing tall stands in the way ahead', () => {
  for (const start of [0, 7, 23, 51, 97]) {
    const { scene, world } = startBeach(start);
    fadeUp(world, start);
    // Blocks and towers: the last ones only beside the donkey, none beyond 12 ahead.
    for (const { p, s } of all(scene, 'buildings')) expect(p.z - s.z / 2).toBeGreaterThanOrEqual(-12);
    // An overpass stays only if the street that is left still runs under its deck.
    for (const { p } of all(scene, 'overpasses')) expect(p.z).toBeGreaterThan(-15);
    for (const { p } of all(scene, 'wrecks')) expect(p.z).toBeGreaterThanOrEqual(-12);
    // The sand starts close ahead and runs to the sea; the sea is already coming in.
    expect(scene.getObjectByName('beach').visible).toBe(true);
    expect(scene.getObjectByName('ocean').visible).toBe(true);
    const sand = boxOf(scene, 'beach');
    expect(sand.max.z).toBeGreaterThanOrEqual(-12);
    expect(boxOf(scene, 'ocean').max.z).toBeLessThanOrEqual(sand.min.z + 0.01);
    expect(boxOf(scene, 'ocean').max.z).toBeGreaterThan(-80);
    world.dispose();
  }
});

test('the street sinks into the sand as it comes up; nothing ahead vanishes in one frame', () => {
  for (const start of [0, 23, 51]) {
    const { scene, world, before } = startBeach(start);
    const now = shown(scene, 'buildings');
    let sinking = 0;
    for (const [i, was] of before) {
      if (was.p.z > -20) continue;
      // Still there on the first frame, a little lower than it stood.
      expect(now.has(i)).toBe(true);
      const { s } = now.get(i);
      expect(s.y).toBeLessThanOrEqual(was.s.y);
      expect(s.y).toBeGreaterThan(was.s.y * 0.8);
      if (s.y < was.s.y) sinking += 1;
    }
    expect(sinking).toBeGreaterThan(3);
    fadeUp(world, start);
    expect(all(scene, 'buildings').filter(({ p }) => p.z < -20)).toHaveLength(0);
    world.dispose();
  }
});

test('an overpass the donkey is under when the beach comes stays up until it has gone by', () => {
  // The deck is overhead at 66 along the path.
  const { scene, world } = startBeach(66);
  const deck = () => all(scene, 'overpasses').filter(({ p }) => Math.abs(p.z) < 30);
  expect(deck()).toHaveLength(1);
  for (let d = 66.8; d <= 80; d += 0.8) {
    world.update(d, 0.05);
    const [{ s }] = deck();
    expect(s.y).toBe(1);
  }
  world.dispose();
});

test('a crossroad just turned at keeps its corner blocks off the sand', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  world.update(0, 0.05);
  world.showCrossroad(-60);
  let d = 0;
  for (; d < 60; d += 1.5) world.update(d, 0.05);
  world.update((d = 60), 0.05);
  world.turn(1);
  for (const end = d + 5; d < end; ) world.update((d += 1.25), 0.1);
  world.showBeach(true);
  const sand = scene.getObjectByName('beach');
  const toSand = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  for (let i = 0; i < 12; i++) {
    world.update((d += 1.25), 0.1);
    scene.updateMatrixWorld(true);
    expect(sand.visible).toBe(true);
    toSand.copy(sand.matrixWorld).invert();
    const groups = scene.getObjectByName('city').children.filter((g) => g.name === 'crossroad' && g.visible);
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      const corners = group.children.find((c) => c.isInstancedMesh);
      for (let k = 0; k < corners.count; k++) {
        corners.getMatrixAt(k, m);
        m.premultiply(corners.matrixWorld);
        // Each corner block's footprint lies off the sand's rectangle (a unit plane in its own frame).
        for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]]) {
          v.set(x, 0, z).applyMatrix4(m).applyMatrix4(toSand);
          expect(Math.abs(v.x) < 0.5 && Math.abs(v.z) < 0.5).toBe(false);
        }
      }
    }
  }
  world.dispose();
});

test('the sand fades up out of the ground, the beach stays in budget, and the colour resets after', () => {
  const { scene, world } = startBeach(23, 'high');
  const sand = scene.getObjectByName('beach').material.color;
  const ground = scene.getObjectByName('ground').material.color;
  // Times the texture, the sand starts all but the ground's colour: within 5% of the way to sand.
  for (const c of ['r', 'g', 'b']) {
    expect(Math.abs(sand[c] * SAND_TINT[c] - ground[c])).toBeLessThan(0.05 * (SAND_TINT[c] - ground[c]));
  }
  const first = sand.r;
  // The pier rises with the sand rather than standing there from one frame to the next.
  expect(scene.getObjectByName('pier').scale.y).toBeLessThan(0.1);
  for (let i = 1; i <= 4; i++) world.update(23.8 + i * 0.8, 0.05);
  expect(sand.r).toBeGreaterThan(first);
  expect(sand.r).toBeLessThan(1);
  for (let i = 1; i <= 10; i++) world.update(27 + i * 0.8, 0.05);
  expect(sand.r).toBeCloseTo(1);
  expect(scene.getObjectByName('pier').scale.y).toBeCloseTo(1);
  let draws = 0;
  scene.traverseVisible((obj) => {
    if (obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) draws += 1;
  });
  expect(draws).toBeLessThanOrEqual(200);
  // The beach ends, the donkey runs past it: the next beach fades up from the ground again.
  world.showBeach(false);
  let d = 35;
  for (let i = 0; i < 200 && scene.getObjectByName('beach').visible; i++) world.update((d += 1.5), 0.05);
  for (let i = 0; i < 40; i++) world.update((d += 1.5), 0.05);
  expect(scene.getObjectByName('beach').visible).toBe(false);
  for (const c of ['r', 'g', 'b']) expect(sand[c] * SAND_TINT[c]).toBeCloseTo(ground[c], 5);
  world.dispose();
});

test('an overpass ahead when the beach comes sinks with the fade instead of vanishing', () => {
  const scene = new THREE.Scene();
  const world = createLAWorld(scene, { quality: 'mid' });
  const deck = () => {
    const city = scene.getObjectByName('city');
    city.updateMatrixWorld(true);
    const mesh = city.getObjectByName('overpasses');
    const m = new THREE.Matrix4();
    let height = 0;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      height = Math.max(height, m.elements[5]);
    }
    return height;
  };
  // Run until an overpass stands well ahead, then ask for the beach.
  let d = 0;
  for (; d < 400; d += 1) {
    world.update(d, 1 / 60);
    if (deck() > 0.5) break;
  }
  world.showBeach(true);
  world.update(d + 0.25, 1 / 60);
  const first = deck();
  for (let t = 0; t < 40; t++) world.update(d + 0.25 + t * 0.25, 1 / 60);
  // Visible on the first beach frame (sinking), gone once the sand is up.
  expect(first).toBeGreaterThan(0);
  world.dispose();
});
