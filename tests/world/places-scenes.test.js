// Task 9: the garage, the wardrobe and the hall as places of the world. Real Three.js objects
// and the real donkey (createDonkey + dress), no renderer: jsdom has no WebGL and no 2D canvas.
// The donkey model file is replaced by a tiny model that arrives when a test says so.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { SKINS, ACCESSORIES } from '../../src/economy/catalog.js';
import { buildGarage } from '../../src/world/garage.js';
import { buildWardrobe } from '../../src/world/wardrobe.js';
import { buildHall } from '../../src/world/hall.js';

const loader = vi.hoisted(() => ({ promise: null, resolve: null }));
vi.mock('../../src/three/donkey-model.js', () => ({ loadDonkeyModel: () => loader.promise }));

const QUALITY = {
  high: { tier: 'high', density: 1, shadows: 2048 },
  mid: { tier: 'mid', density: 0.7, shadows: 1024 },
  low: { tier: 'low', density: 0.4, shadows: 0 },
};

const LOOK = { skin: 'oddiy', back: null, head: null };
const INVENTORY = { skins: ['oddiy', 'afandi'], accessories: ['doppi'], equipped: { ...LOOK }, freezes: 0 };

// The smallest model the donkey rig accepts: one triangle and the sixteen bones it animates.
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

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function modelArrives() {
  loader.resolve(fakeModel());
  await tick();
}

let built = [];
const keep = (place) => {
  built.push(place);
  return place;
};

beforeEach(() => {
  loader.promise = new Promise((resolve) => (loader.resolve = resolve));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  for (const place of built) place.dispose();
  built = [];
  vi.restoreAllMocks();
});

const donkeyOf = (place) => place.group.getObjectByName('donkey');
const skinnedOf = (place) => donkeyOf(place)?.getObjectByProperty('isSkinnedMesh', true) ?? null;
const coatOf = (place) => Array.from(skinnedOf(place).geometry.attributes.color.array.slice(0, 3));
const meshesOf = (root) => {
  let n = 0;
  root.traverse((o) => o.isMesh && n++);
  return n;
};
const isInside = (object, root) => {
  for (let o = object; o; o = o.parent) if (o === root) return true;
  return false;
};

function drawCallsOf(root) {
  let calls = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    calls += mats.filter((m) => m.visible !== false).length;
  });
  return calls;
}
function trianglesOf(root) {
  let total = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((m) => m.visible === false)) return;
    const g = o.geometry;
    total += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return total;
}

// Every anchor: a camera eye in the builder's space; a panel faces its eye (local +Z).
function checkAnchor(place, name, panel) {
  const anchor = place.anchors[name];
  expect(anchor, name).toBeInstanceOf(THREE.Object3D);
  expect(isInside(anchor, place.group), name).toBe(true);
  const eye = anchor.userData.eye;
  expect(eye).toHaveLength(3);
  expect(eye.every(Number.isFinite)).toBe(true);
  if (!panel) return anchor;
  expect(anchor.userData.panel).toEqual(panel);
  place.group.updateMatrixWorld(true);
  const at = anchor.getWorldPosition(new THREE.Vector3());
  const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(anchor.getWorldQuaternion(new THREE.Quaternion()));
  const toEye = new THREE.Vector3(...eye).applyMatrix4(place.group.matrixWorld).sub(at);
  expect(toEye.dot(facing), `${name} faces its eye`).toBeGreaterThan(0.5);
  return anchor;
}

const BUILDERS = {
  garage: (quality) => buildGarage({ look: LOOK, quality }),
  wardrobe: (quality) => buildWardrobe({ inventory: INVENTORY, quality }),
  hall: (quality) => buildHall({ quality }),
};

describe('the garage', () => {
  test('anchors: the podium frames the donkey and docks its page on the wall panel', () => {
    const garage = keep(buildGarage({ look: LOOK, quality: QUALITY.high }));
    expect(garage.group).toBeInstanceOf(THREE.Group);
    expect(Object.keys(garage.anchors).sort()).toEqual(['podium', 'wall']);
    checkAnchor(garage, 'wall', { width: 2.4, height: 1.6 });
    const podium = checkAnchor(garage, 'podium');
    expect(podium.userData.panelAnchor).toBe('wall');
    expect(garage.picks).toEqual([]);
  });

  test('setLook dresses the donkey on the podium', async () => {
    const garage = keep(buildGarage({ look: LOOK, quality: QUALITY.mid }));
    const shrek = keep(buildGarage({ look: { skin: 'shrek', back: null, head: null }, quality: QUALITY.mid }));
    await modelArrives();
    const plain = coatOf(garage);
    const bare = meshesOf(donkeyOf(garage));
    expect(plain).not.toEqual(coatOf(shrek));

    garage.setLook({ skin: 'shrek', back: 'raketa', head: 'doppi' });
    expect(coatOf(garage)).toEqual(coatOf(shrek));
    expect(meshesOf(donkeyOf(garage))).toBeGreaterThan(bare);
  });

  test('a look set before the model arrives is worn when it does', async () => {
    const garage = keep(buildGarage({ look: LOOK, quality: QUALITY.mid }));
    const shrek = keep(buildGarage({ look: { skin: 'shrek', back: null, head: null }, quality: QUALITY.mid }));
    garage.setLook({ skin: 'shrek', back: null, head: null });
    expect(skinnedOf(garage)).toBeNull();
    await modelArrives();
    expect(coatOf(garage)).toEqual(coatOf(shrek));
  });

  test('the turntable turns, except under reduced motion', () => {
    const garage = keep(buildGarage({ look: LOOK, quality: QUALITY.mid }));
    const table = garage.group.getObjectByName('turntable');
    expect(table).toBeTruthy();
    expect(isInside(donkeyOf(garage), table)).toBe(true);
    const before = table.rotation.y;
    garage.update(0.5, { reducedMotion: true });
    expect(table.rotation.y).toBe(before);
    garage.update(0.5, { reducedMotion: false });
    expect(table.rotation.y).not.toBe(before);
    garage.update(0.5);
    expect(Number.isFinite(table.rotation.y)).toBe(true);
  });

  test('works without options', () => {
    const garage = keep(buildGarage());
    expect(garage.anchors.podium).toBeTruthy();
    expect(() => garage.setLook(null)).not.toThrow();
  });
});

describe('the wardrobe', () => {
  test('one pick per skin hanger and per accessory, each leading to its card', () => {
    const wardrobe = keep(buildWardrobe({ inventory: INVENTORY, quality: QUALITY.high }));
    const ids = [...SKINS, ...ACCESSORIES].map((item) => item.id);
    expect(wardrobe.picks.map((p) => p.path).sort()).toEqual(ids.map((id) => `/wardrobe?item=${id}`).sort());
    for (const pick of wardrobe.picks) {
      expect(pick.object.isMesh, pick.path).toBe(true);
      expect(isInside(pick.object, wardrobe.group), pick.path).toBe(true);
    }
    expect(new Set(wardrobe.picks.map((p) => p.object)).size).toBe(ids.length);
  });

  test('the closet door carries the page panel; the closet view docks it there', () => {
    const wardrobe = keep(buildWardrobe({ inventory: INVENTORY, quality: QUALITY.mid }));
    expect(Object.keys(wardrobe.anchors).sort()).toEqual(['closet', 'door']);
    checkAnchor(wardrobe, 'door', { width: 1.6, height: 2.0 });
    const closet = checkAnchor(wardrobe, 'closet');
    expect(closet.userData.panelAnchor).toBe('door');
    expect(closet.userData.eyePortrait).toHaveLength(3);
    expect(closet.userData.eyePortrait.every(Number.isFinite)).toBe(true);
  });

  test("tryOn('shrek') dresses the mirror donkey; tryOn(null) goes back to what is worn", async () => {
    const wardrobe = keep(buildWardrobe({ inventory: INVENTORY, quality: QUALITY.mid }));
    const shrek = keep(buildWardrobe({ inventory: { ...INVENTORY, equipped: { skin: 'shrek', back: null, head: null } }, quality: QUALITY.mid }));
    await modelArrives();
    const worn = coatOf(wardrobe);
    const bare = meshesOf(donkeyOf(wardrobe));
    expect(worn).not.toEqual(coatOf(shrek));

    wardrobe.tryOn('shrek');
    expect(coatOf(wardrobe)).toEqual(coatOf(shrek));
    wardrobe.tryOn('doppi');
    expect(coatOf(wardrobe)).toEqual(worn); // an accessory is tried on with the worn skin
    expect(meshesOf(donkeyOf(wardrobe))).toBeGreaterThan(bare);
    wardrobe.tryOn(null);
    expect(coatOf(wardrobe)).toEqual(worn);
    expect(meshesOf(donkeyOf(wardrobe))).toBe(bare);
    expect(() => wardrobe.tryOn('no-such-item')).not.toThrow();
    expect(coatOf(wardrobe)).toEqual(worn);
  });

  test('setLook changes what is worn, and so what tryOn(null) returns to', async () => {
    const wardrobe = keep(buildWardrobe({ inventory: INVENTORY, quality: QUALITY.mid }));
    const shrek = keep(buildWardrobe({ inventory: { ...INVENTORY, equipped: { skin: 'shrek', back: null, head: null } }, quality: QUALITY.mid }));
    await modelArrives();
    wardrobe.setLook({ skin: 'shrek', back: null, head: null });
    wardrobe.tryOn('kiber');
    wardrobe.tryOn(null);
    expect(coatOf(wardrobe)).toEqual(coatOf(shrek));
  });

  test('an item asked for at build time is already tried on', async () => {
    const wardrobe = keep(buildWardrobe({ inventory: INVENTORY, item: 'shrek', quality: QUALITY.mid }));
    const shrek = keep(buildWardrobe({ inventory: { ...INVENTORY, equipped: { skin: 'shrek', back: null, head: null } }, quality: QUALITY.mid }));
    await modelArrives();
    expect(coatOf(wardrobe)).toEqual(coatOf(shrek));
  });

  test('works without an inventory', () => {
    const wardrobe = keep(buildWardrobe());
    expect(wardrobe.picks).toHaveLength(SKINS.length + ACCESSORIES.length);
  });
});

describe('the hall', () => {
  test('the trophy wall and the card table carry panels; the door leads back to the villa', () => {
    const hall = keep(buildHall({ quality: QUALITY.high }));
    expect(Object.keys(hall.anchors).sort()).toEqual(['table', 'wall']);
    checkAnchor(hall, 'wall', { width: 2.4, height: 1.6 });
    const table = checkAnchor(hall, 'table', { width: 1.6, height: 1.0 });
    // The table panel lies flat, facing up.
    const up = new THREE.Vector3(0, 0, 1).applyQuaternion(table.getWorldQuaternion(new THREE.Quaternion()));
    expect(up.y).toBeGreaterThan(0.95);
    expect(hall.picks).toHaveLength(1);
    expect(hall.picks[0].path).toBe('/subjects');
    expect(hall.picks[0].object.isMesh).toBe(true);
    expect(isInside(hall.picks[0].object, hall.group)).toBe(true);
  });
});

describe('every place', () => {
  test.each(Object.keys(BUILDERS))('%s keeps to its budget and the low tier is lighter', async (name) => {
    const high = keep(BUILDERS[name](QUALITY.high));
    const low = keep(BUILDERS[name](QUALITY.low));
    await modelArrives();
    expect(drawCallsOf(high.group)).toBeLessThanOrEqual(60);
    expect(trianglesOf(high.group)).toBeLessThanOrEqual(120000);
    expect(trianglesOf(low.group)).toBeLessThan(trianglesOf(high.group));
  });

  test.each(Object.keys(BUILDERS))('%s has its own lights; shadows only when the tier has them', (name) => {
    const lights = (place) => {
      const found = [];
      place.group.traverse((o) => o.isLight && found.push(o));
      return found;
    };
    const high = keep(BUILDERS[name](QUALITY.high));
    const low = keep(BUILDERS[name](QUALITY.low));
    expect(lights(high).length).toBeGreaterThan(1);
    expect(lights(high).some((l) => l.castShadow)).toBe(true);
    expect(lights(low).some((l) => l.castShadow)).toBe(false);
  });

  test.each(Object.keys(BUILDERS))('%s idles without errors, also under reduced motion', async (name) => {
    const place = keep(BUILDERS[name](QUALITY.mid));
    await modelArrives();
    expect(() => {
      place.update(0.016, { reducedMotion: false });
      place.update(0.016, { reducedMotion: true });
      place.update(0);
    }).not.toThrow();
  });

  test.each(Object.keys(BUILDERS))('%s draws its canvas textures with a 2D context', (name) => {
    const ctx = new Proxy(
      {},
      {
        get: (target, key) => {
          if (key in target) return target[key];
          if (key === 'measureText') return (text) => ({ width: String(text).length * 10 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
          if (key === 'createPattern') return () => ({});
          return () => {};
        },
        set: (target, key, value) => {
          target[key] = value;
          return true;
        },
      },
    );
    HTMLCanvasElement.prototype.getContext.mockReturnValue(ctx);
    expect(() => keep(BUILDERS[name](QUALITY.high))).not.toThrow();
  });

  test.each(Object.keys(BUILDERS))('%s disposes every geometry, material and texture, the donkey too', async (name) => {
    const place = BUILDERS[name](QUALITY.high);
    await modelArrives();
    place.setLook?.({ skin: 'kosmo', back: 'raketa', head: 'soyabon' });
    place.tryOn?.('metan');
    const geometries = new Set();
    const others = new Set();
    place.group.traverse((o) => {
      if (o.geometry) geometries.add(o.geometry);
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        others.add(m);
        for (const value of Object.values(m)) if (value?.isTexture) others.add(value);
      }
    });
    expect(geometries.size).toBeGreaterThan(5);
    const disposed = new Set();
    const spy = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose').mockImplementation(function () {
      disposed.add(this);
    });
    const released = new Set();
    for (const item of others) item.addEventListener('dispose', () => released.add(item));
    place.dispose();
    expect(spy).toHaveBeenCalled();
    expect([...geometries].filter((g) => !disposed.has(g)).map((g) => g.type)).toEqual([]);
    expect([...others].filter((m) => !released.has(m)).map((m) => m.name || m.type)).toEqual([]);
    expect(place.group.parent).toBeNull();
    expect(() => place.dispose()).not.toThrow();
  });

  test.each(['garage', 'wardrobe'])('%s disposed before the donkey model arrives stays empty', async (name) => {
    const place = BUILDERS[name](QUALITY.mid);
    place.dispose();
    await modelArrives();
    expect(skinnedOf(place)).toBeNull();
    expect(() => {
      place.update(0.1);
      place.setLook?.(LOOK);
      place.tryOn?.('shrek');
    }).not.toThrow();
  });
});
