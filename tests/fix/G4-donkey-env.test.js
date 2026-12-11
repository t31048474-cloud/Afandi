// Fix round G4 (controller's extra item): the world's stage has no environment map any more, so
// a metallic coat (the gold skin) and metal on what the donkey wears caught only the lamps and
// looked dark bronze in the garage and the wardrobe. Each place gives its donkey a small painted
// room as envMap — when the model arrives and after every change of look — and lets it go with
// the place.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { buildGarage } from '../../src/world/garage.js';
import { buildWardrobe } from '../../src/world/wardrobe.js';

const loader = vi.hoisted(() => ({ promise: null, resolve: null }));
vi.mock('../../src/three/donkey-model.js', () => ({ loadDonkeyModel: () => loader.promise }));

// The smallest model the donkey rig accepts (as in tests/world/places-scenes.test.js).
const PARENT = { hips: -1, spine: 0, neck: 1, head: 2, earL: 3, earR: 3, tailA: 0, tailB: 6, upFL: 1, loFL: 8, upFR: 1, loFR: 10, upHL: 0, loHL: 12, upHR: 0, loHR: 14 };
const fakeModel = () => ({
  channels: 7,
  position: new Float32Array([0, 1, 0, 0.1, 1, 0, 0, 1.1, 0]),
  normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  data: new Uint8Array(21),
  joints: new Uint8Array(12),
  weights: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
  index: new Uint16Array([0, 1, 2]),
  bones: Object.entries(PARENT).map(([name, parent]) => ({ name, parent, pos: [0, 1.5, 0] })),
  eye: [0.29, 2.7, -1.64],
});
const modelArrives = async () => {
  loader.resolve(fakeModel());
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const QUALITY = { tier: 'mid', density: 0.7, shadows: 1024 };
const LOOK = { skin: 'oddiy', back: null, head: null };
const GOLD = { skin: 'oltin', back: 'raketa', head: 'doppi' };
const PLACES = {
  garage: () => buildGarage({ look: LOOK, quality: QUALITY }),
  wardrobe: () => buildWardrobe({ inventory: { skins: ['oddiy'], accessories: [], equipped: { ...LOOK }, freezes: 0 }, quality: QUALITY }),
};

let built = [];
beforeEach(() => {
  loader.promise = new Promise((resolve) => (loader.resolve = resolve));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  for (const place of built) place.dispose();
  built = [];
  vi.restoreAllMocks();
});
const make = (name) => {
  const place = PLACES[name]();
  built.push(place);
  return place;
};

const donkeyOf = (place) => place.group.getObjectByName('donkey');
const coatOf = (place) => donkeyOf(place).getObjectByProperty('isSkinnedMesh', true).material;
const litMaterials = (place) => {
  const out = new Set();
  donkeyOf(place).traverse((o) => [o.material].flat().forEach((m) => m?.isMeshStandardMaterial && out.add(m)));
  return [...out];
};
function expectLit(place) {
  const coat = coatOf(place);
  const env = coat.envMap;
  expect(env?.isTexture).toBe(true);
  expect(env.mapping).toBe(THREE.EquirectangularReflectionMapping);
  expect(coat.envMapIntensity).toBeGreaterThan(0);
  // The coat, the eyes and everything worn share the one map.
  const materials = litMaterials(place);
  expect(materials.length).toBeGreaterThan(3);
  for (const m of materials) expect(m.envMap, m.name || m.type).toBe(env);
  return env;
}

describe.each(Object.keys(PLACES))('the %s donkey', (name) => {
  test('a metallic skin has an environment to reflect after setLook', async () => {
    const place = make(name);
    await modelArrives();
    place.setLook(GOLD);
    expect(coatOf(place).metalness).toBeGreaterThan(0.9);
    expectLit(place);
  });

  test('a look set before the model arrives is lit once it does, also under reduced motion', async () => {
    const place = make(name);
    place.setLook(GOLD);
    await modelArrives();
    place.update(0.016, { reducedMotion: true });
    expect(coatOf(place).metalness).toBeGreaterThan(0.9);
    expectLit(place);
  });

  test('the environment goes with the place', async () => {
    const place = PLACES[name]();
    await modelArrives();
    place.setLook(GOLD);
    const env = expectLit(place);
    const released = vi.fn();
    env.addEventListener('dispose', released);
    place.dispose();
    expect(released).toHaveBeenCalled();
  });
});

test('in the wardrobe, what is tried on is lit as well', async () => {
  const wardrobe = make('wardrobe');
  await modelArrives();
  wardrobe.tryOn('oltin');
  expect(coatOf(wardrobe).metalness).toBeGreaterThan(0.9);
  const env = expectLit(wardrobe);
  wardrobe.tryOn('metan'); // a new accessory brings new materials
  expect(expectLit(wardrobe)).toBe(env);
});
