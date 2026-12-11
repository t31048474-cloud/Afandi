// The villa: the layout of its 20 cells (pure), and the built scene — picks, anchors, the
// sliding façade, labels in the UI language, idle motion, the triangle/draw-call budget and
// disposal. Real Three.js objects, no renderer; the 2D canvas is faked (jsdom has none).
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import catalog from '../../content/subjects.json';
import { createI18n } from '../../src/i18n/i18n.js';
import { villaLayout, buildVilla } from '../../src/world/villa.js';
import { poseFor } from '../../src/world/director.js';

const subjects = catalog.subjects;
const byOrder = [...subjects].sort((a, b) => a.order - b.order);
const i18nFor = (lang) => createI18n({}, lang);

// A 2D context that records what is written on it. measureText: 0.55 em per character.
let written = [];
let scaled = [];
function fakeContext() {
  const state = { font: '10px sans-serif' };
  const px = () => Number(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1] ?? 10);
  const gradient = () => ({ addColorStop() {} });
  const own = {
    measureText: (text) => ({ width: String(text).length * px() * 0.55 }),
    fillText: (text) => written.push({ text: String(text), size: px() }),
    scale: (x, y) => scaled.push([x, y]),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => ({}),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  return new Proxy(state, {
    get: (target, prop) => (prop in own ? own[prop] : prop in target ? target[prop] : () => {}),
    set: (target, prop, value) => {
      target[prop] = value;
      return true;
    },
  });
}

function rendered(root) {
  const out = [];
  root.traverseVisible((obj) => {
    if (!(obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine)) return;
    const materials = [obj.material].flat();
    if (!materials.some((m) => m && m.visible !== false)) return;
    out.push(obj);
  });
  return out;
}

function triangles(root) {
  let sum = 0;
  for (const obj of rendered(root)) {
    if (obj.isSprite) {
      sum += 2;
      continue;
    }
    const g = obj.geometry;
    const count = g.index ? g.index.count : g.attributes.position.count;
    sum += (count / 3) * (obj.isInstancedMesh ? obj.count : 1);
  }
  return sum;
}

function drawCalls(root) {
  let calls = 0;
  for (const obj of rendered(root)) {
    const groups = obj.geometry?.groups?.length;
    calls += Array.isArray(obj.material) && groups ? groups : 1;
  }
  return calls;
}

const isInside = (obj, root) => {
  for (let o = obj; o; o = o.parent) if (o === root) return true;
  return false;
};

function frames(eye, target, box, aspect, fov = 42) {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000);
  camera.position.fromArray(eye);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const { min, max } = box;
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        if (Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || p.z > 1) return false;
      }
  return true;
}

// Phones in portrait: the scene shows between the HUD (top 64 px) and the top of the caption
// sheet (at most 470 px of an 812 px screen), i.e. NDC y from about 0.16 up to 0.84.
const PHONES = [360 / 800, 375 / 812, 390 / 844];
const BAND = [0.16, 0.86];

// Projected extent of a box (NDC) from eye looking at target.
function extent(eye, target, box, aspect, fov = 42) {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000);
  camera.position.fromArray(eye);
  camera.lookAt(new THREE.Vector3().fromArray(target));
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, behind: false };
  const { min, max } = box;
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y])
      for (const z of [min.z, max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        if (p.z > 1) out.behind = true;
        out.x0 = Math.min(out.x0, p.x);
        out.x1 = Math.max(out.x1, p.x);
        out.y0 = Math.min(out.y0, p.y);
        out.y1 = Math.max(out.y1, p.y);
      }
  return out;
}

const inBand = (e, [lo, hi] = BAND) => !e.behind && e.x0 >= -1 && e.x1 <= 1 && e.y0 >= lo && e.y1 <= hi;

describe('villaLayout', () => {
  test('places the 14 subjects in catalog order, 7 on floor 1 and 7 on floor 2', () => {
    const shuffled = [...subjects].reverse();
    const cells = villaLayout(shuffled);
    const floor = (f) => cells.filter((c) => c.floor === f).sort((a, b) => a.col - b.col);
    expect(floor(1).map((c) => c.id)).toEqual(byOrder.slice(0, 7).map((s) => s.id));
    expect(floor(2).map((c) => c.id)).toEqual(byOrder.slice(7, 14).map((s) => s.id));
    for (const c of [...floor(1), ...floor(2)]) {
      expect(c.span).toBe(1);
      expect(c.path).toBe(`/s/${c.id}`);
    }
    expect(floor(1).map((c) => c.col)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(floor(2).map((c) => c.col)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  test('ground floor: a two-cell garage, then wardrobe, entrance, hall, cards and the garden', () => {
    const ground = villaLayout(subjects)
      .filter((c) => c.floor === 0)
      .sort((a, b) => a.col - b.col)
      .map(({ id, col, span, path }) => ({ id, col, span, path }));
    expect(ground).toEqual([
      { id: 'garage', col: 0, span: 2, path: '/garage' },
      { id: 'wardrobe', col: 2, span: 1, path: '/wardrobe' },
      { id: 'entrance', col: 3, span: 1, path: '/subjects' },
      { id: 'hall', col: 4, span: 1, path: '/me' },
      { id: 'cards', col: 5, span: 1, path: '/cards' },
      { id: 'garden', col: 6, span: 1, path: null },
    ]);
  });

  test('every column of every floor belongs to exactly one cell and every routed cell has a path', () => {
    const cells = villaLayout(subjects);
    expect(cells).toHaveLength(20);
    const slots = new Map();
    for (const c of cells) for (let k = 0; k < c.span; k++) slots.set(`${c.floor}:${c.col + k}`, (slots.get(`${c.floor}:${c.col + k}`) ?? 0) + 1);
    expect(slots.size).toBe(21);
    expect([...slots.values()].every((n) => n === 1)).toBe(true);
    expect(cells.filter((c) => c.path).length).toBe(19);
    expect(cells.filter((c) => !c.path).map((c) => c.id)).toEqual(['garden']);
  });
});

describe('buildVilla', () => {
  // Building the whole villa in jsdom takes a fraction of a second, but several seconds when
  // the machine is busy; these tests get a generous timeout instead of the 5 s default.
  const slow = (name, fn) => test(name, fn, 30000);
  let villa;
  beforeEach(() => {
    written = [];
    scaled = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext());
  });
  afterEach(() => {
    villa?.dispose();
    villa = null;
    vi.restoreAllMocks();
  });

  const build = (opts = {}) => (villa = buildVilla({ subjects, i18n: i18nFor('ru'), ...opts }));

  slow('gives one pick per routed cell, inside the villa group', () => {
    const { group, picks } = build();
    const expected = villaLayout(subjects).filter((c) => c.path).map((c) => c.path);
    expect(picks.map((p) => p.path).sort()).toEqual([...expected].sort());
    for (const p of picks) {
      expect(p.object).toBeInstanceOf(THREE.Object3D);
      expect(isInside(p.object, group)).toBe(true);
    }
    expect(picks.some((p) => p.path === null || p.path === undefined)).toBe(false);
  });

  slow('anchors: the façade, the cutaway and one per cell, each with a camera eye', () => {
    const { group, anchors } = build();
    const ids = ['facade', 'cutaway', ...villaLayout(subjects).map((c) => c.id)];
    for (const id of ids) {
      const a = anchors[id];
      expect(a, id).toBeInstanceOf(THREE.Object3D);
      expect(isInside(a, group)).toBe(true);
      expect(a.userData.eye).toHaveLength(3);
      expect(a.userData.eye.every(Number.isFinite)).toBe(true);
    }
    for (const c of villaLayout(subjects)) {
      const a = anchors[c.id];
      expect(a.userData.eye[2], c.id).toBeGreaterThan(a.position.z + 2);
    }
    const f = anchors.facade;
    expect(f.userData.eye[1]).toBeLessThan(f.position.y);
    expect(f.userData.eye[1]).toBeGreaterThan(0.5);
    expect(anchors.cutaway.userData.eyePortrait).toHaveLength(3);
  });

  slow('the cutaway eye frames all 3 floors × 7 cells at 16:9, the portrait eye at 9:16', () => {
    const { group, anchors, picks } = build();
    group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const p of picks) box.union(new THREE.Box3().setFromObject(p.object));
    expect(box.max.x - box.min.x).toBeGreaterThan(20);
    const c = anchors.cutaway;
    expect(frames(c.userData.eye, c.position, box, 16 / 9)).toBe(true);
    // The portrait eye looks at its own target (the house sits above a phone's caption sheet).
    expect(frames(c.userData.eyePortrait, new THREE.Vector3(...c.userData.targetPortrait), box, 9 / 16)).toBe(true);
    // The landscape eye is not simply the far-away portrait one.
    expect(frames(c.userData.eye, c.position, box, 9 / 16)).toBe(false);
  });

  // The house as the façade shows it (closed), and the 3 × 7 cells as the cutaway shows them.
  const boxes = (v) => {
    v.setOpen(0);
    v.group.updateMatrixWorld(true);
    const house = new THREE.Box3().setFromObject(v.group.getObjectByName('facade')).union(new THREE.Box3().setFromObject(v.group.getObjectByName('roof')));
    const cells = new THREE.Box3();
    for (const p of v.picks) cells.union(new THREE.Box3().setFromObject(p.object));
    return { facade: house, cutaway: cells };
  };

  slow('narrower than 16:9 (4:3, 5:4, 1:1) the façade and the cutaway pull back until the house fits', () => {
    const v = build();
    const box = boxes(v);
    for (const view of ['facade', 'cutaway']) {
      const { eye } = v.anchors[view].userData;
      // 16:9 keeps the eye it was framed with.
      const wide = poseFor({ view }, v.anchors, { aspect: 16 / 9 });
      wide.position.forEach((c, i) => expect(c, view).toBeCloseTo(eye[i], 2));
      for (const aspect of [16 / 9, 3 / 2, 4 / 3, 5 / 4, 1]) {
        const pose = poseFor({ view }, v.anchors, { aspect });
        expect(frames(pose.position, new THREE.Vector3(...pose.target), box[view], aspect), `${view} at ${aspect.toFixed(2)}`).toBe(true);
      }
    }
  });

  slow('portrait: the whole house sits between the HUD and the bottom sheet on a 360–390 px phone', () => {
    const v = build();
    const box = boxes(v);
    for (const view of ['facade', 'cutaway']) {
      const { eyePortrait, targetPortrait } = v.anchors[view].userData;
      expect(targetPortrait, view).toHaveLength(3);
      expect(eyePortrait[1], view).toBeGreaterThan(1);
      for (const aspect of PHONES) {
        const e = extent(eyePortrait, targetPortrait, box[view], aspect);
        expect(inBand(e), `${view} at ${aspect.toFixed(3)}: ${JSON.stringify(e)}`).toBe(true);
        // As wide as the phone allows: no tiny house in a corner of the sky.
        expect(e.x1 - e.x0, view).toBeGreaterThan(1.7);
      }
    }
  });

  slow('each cell eye frames that cell', () => {
    const { group, anchors, picks } = build();
    group.updateMatrixWorld(true);
    for (const p of picks) {
      const a = anchors[p.object.userData.cellId];
      const box = new THREE.Box3().setFromObject(p.object);
      const front = new THREE.Box3(box.min.clone().setZ(box.max.z), box.max.clone());
      expect(frames(a.userData.eye, a.position, front, 16 / 9), p.path).toBe(true);
    }
  });

  slow('stays within the triangle budget: ≤ 300k at density 1, ≤ 120k at density 0.4', () => {
    const high = build({ quality: { tier: 'high', density: 1, shadows: 2048 } });
    const highCount = triangles(high.group);
    high.dispose();
    const low = build({ quality: { tier: 'low', density: 0.4, shadows: 0 } });
    const lowCount = triangles(low.group);
    expect(highCount).toBeGreaterThan(20000);
    expect(highCount).toBeLessThanOrEqual(300000);
    expect(lowCount).toBeLessThanOrEqual(120000);
    expect(lowCount).toBeLessThan(highCount);
  });

  slow('needs at most 150 draw calls, closed and open', () => {
    const v = build({ quality: { tier: 'high', density: 1, shadows: 2048 } });
    v.setOpen(0);
    expect(drawCalls(v.group)).toBeLessThanOrEqual(150);
    v.setOpen(1);
    expect(drawCalls(v.group)).toBeLessThanOrEqual(150);
  });

  slow('setOpen slides the front wall away and back', () => {
    const v = build();
    const facade = v.group.getObjectByName('facade');
    expect(facade).toBeTruthy();
    v.setOpen(0);
    expect(facade.visible).toBe(true);
    const closed = facade.position.clone();
    v.setOpen(0.5);
    const half = facade.position.clone();
    expect(half.distanceTo(closed)).toBeGreaterThan(1);
    v.setOpen(1);
    v.group.updateMatrixWorld(true);
    const gone = !facade.visible || new THREE.Box3().setFromObject(facade).max.y < 0.5;
    expect(gone).toBe(true);
    expect(facade.position.distanceTo(closed)).toBeGreaterThan(half.distanceTo(closed));
    v.setOpen(7);
    expect(facade.visible).toBe(false);
    v.setOpen(0);
    expect(facade.visible).toBe(true);
    expect(facade.position.distanceTo(closed)).toBeLessThan(1e-9);
  });

  slow('each cell sign carries its name in the UI language, ≥ 48 px, and relabel redraws it', () => {
    const v = build();
    const texts = () => written.map((w) => w.text);
    expect(texts()).toEqual(expect.arrayContaining(['Физика', 'Гараж', 'Гардероб']));
    expect(written.every((w) => w.size >= 48)).toBe(true);
    const signs = [];
    v.group.traverse((o) => o.userData.sign && signs.push(o));
    expect(signs).toHaveLength(20);
    const versions = signs.map((p) => p.material.map.version);
    written = [];
    v.relabel(i18nFor('en'));
    expect(texts()).toEqual(expect.arrayContaining(['Physics', 'Garage', 'Wardrobe', 'Mathematics']));
    expect(texts()).not.toContain('Физика');
    expect(written.every((w) => w.size >= 48)).toBe(true);
    signs.forEach((p, i) => expect(p.material.map.version).toBeGreaterThan(versions[i]));
    written = [];
    v.relabel(i18nFor('uz'));
    expect(texts().join(' ')).toContain('Qishki bogʻ');
  });

  slow('every room sign is the first thing seen on the way from the cutaway eyes to it', () => {
    const v = build();
    v.setOpen(1);
    v.group.updateMatrixWorld(true);
    const signs = [];
    v.group.traverse((o) => o.userData.sign && signs.push(o));
    // Only what the renderer would draw can hide a sign (the sunk façade and the pick boxes
    // cannot); the sky dome is behind everything.
    const drawn = rendered(v.group).filter((o) => o.name !== 'sky');
    const ray = new THREE.Raycaster();
    for (const eyeKey of ['eye', 'eyePortrait']) {
      const eye = new THREE.Vector3().fromArray(v.anchors.cutaway.userData[eyeKey]);
      for (const sign of signs) {
        const box = new THREE.Box3().setFromObject(sign);
        // The sign's centre and the inner ends of its text area.
        for (const fx of [0.5, 0.25, 0.75]) {
          const target = new THREE.Vector3(box.min.x + (box.max.x - box.min.x) * fx, (box.min.y + box.max.y) / 2, box.max.z);
          ray.set(eye, target.clone().sub(eye).normalize());
          const [first] = ray.intersectObjects(drawn, false);
          expect(first?.object, `${sign.userData.cellId} from ${eyeKey} at ${fx}`).toBe(sign);
        }
      }
    }
  });

  slow('builds without a 2D canvas and still gives every sign a texture', () => {
    vi.restoreAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const v = build();
    const signs = [];
    v.group.traverse((o) => o.userData.sign && signs.push(o));
    expect(signs).toHaveLength(20);
    for (const p of signs) expect(p.material.map).toBeInstanceOf(THREE.Texture);
    expect(() => v.relabel(i18nFor('de'))).not.toThrow();
    expect(() => v.update(0.1, {})).not.toThrow();
  });

  slow('on low textures (texture 0.5) the signs are drawn at half size, without mipmaps, anisotropy 1', () => {
    const signsOf = (v) => {
      const list = [];
      v.group.traverse((o) => o.userData.sign && list.push(o.material.map));
      return list;
    };
    const high = build({ quality: { tier: 'high', density: 1, shadows: 2048, texture: 1 } });
    for (const map of signsOf(high)) {
      expect([map.image.width, map.image.height]).toEqual([768, 208]);
      expect(map.anisotropy).toBe(4);
    }
    high.dispose();
    written = [];
    scaled = [];
    const low = build({ quality: { tier: 'low', density: 0.4, shadows: 0, texture: 0.5 } });
    const maps = signsOf(low);
    expect(maps).toHaveLength(20);
    for (const map of maps) {
      expect([map.image.width, map.image.height]).toEqual([384, 104]);
      expect(map.generateMipmaps).toBe(false);
      expect(map.minFilter).toBe(THREE.LinearFilter);
      expect(map.anisotropy).toBe(1);
    }
    // The same drawing, scaled down: names keep their ≥ 48 px in sign units, on a redraw too.
    written = [];
    scaled = [];
    low.relabel(i18nFor('ru'));
    expect(scaled.filter(([x, y]) => x === 0.5 && y === 0.5)).toHaveLength(20);
    expect(written.map((w) => w.text)).toEqual(expect.arrayContaining(['Физика', 'Гараж']));
    expect(written.every((w) => w.size >= 48)).toBe(true);
    let anisotropic = 0;
    low.group.traverse((o) => [o.material].flat().forEach((m) => m?.map?.anisotropy > 1 && anisotropic++));
    expect(anisotropic).toBe(0);
  });

  slow('the sunset sky is one texture: the sky dome and the materials’ envMap share it', () => {
    const v = build();
    const sky = v.group.getObjectByName('sky').material.map;
    const envs = new Set();
    v.group.traverse((o) => [o.material].flat().forEach((m) => m?.envMap && envs.add(m.envMap)));
    expect([...envs]).toEqual([sky]);
  });

  slow('the palm sway allocates no matrices per frame', () => {
    const v = build();
    v.update(0.1);
    const compose = vi.spyOn(THREE.Matrix4.prototype, 'compose');
    v.update(0.1);
    v.update(0.1);
    expect(compose).toHaveBeenCalled();
    expect(new Set(compose.mock.contexts).size).toBe(1);
  });

  slow('highlight lights the hovered room and clears', () => {
    const v = build();
    const glow = v.group.getObjectByName('highlight');
    expect(glow.visible).toBe(false);
    v.highlight('fizika');
    v.group.updateMatrixWorld(true);
    expect(glow.visible).toBe(true);
    const at = new THREE.Vector3().setFromMatrixPosition(glow.matrixWorld);
    const anchor = new THREE.Vector3().setFromMatrixPosition(v.anchors.fizika.matrixWorld);
    expect(Math.abs(at.x - anchor.x)).toBeLessThan(0.5);
    v.highlight('/garage');
    v.group.updateMatrixWorld(true);
    const garage = new THREE.Vector3().setFromMatrixPosition(v.anchors.garage.matrixWorld);
    expect(Math.abs(new THREE.Vector3().setFromMatrixPosition(glow.matrixWorld).x - garage.x)).toBeLessThan(0.5);
    v.highlight(v.picks[0].object);
    expect(glow.visible).toBe(true);
    v.highlight(null);
    expect(glow.visible).toBe(false);
  });

  slow('idle motion runs in update and stops under reduced motion', () => {
    const v = build();
    const palms = v.group.getObjectByName('palms');
    expect(palms.isInstancedMesh).toBe(true);
    const before = Array.from(palms.instanceMatrix.array);
    v.update(0.5, { reducedMotion: true });
    expect(Array.from(palms.instanceMatrix.array)).toEqual(before);
    v.update(0.5, { reducedMotion: false });
    v.update(0.5);
    expect(Array.from(palms.instanceMatrix.array)).not.toEqual(before);
  });

  slow('shadows follow quality: casters only when the tier has a shadow map', () => {
    const casters = (v) => {
      const lights = [];
      v.group.traverse((o) => o.isLight && o.castShadow && lights.push(o));
      return lights;
    };
    const off = build({ quality: { tier: 'low', density: 0.4, shadows: 0 } });
    expect(casters(off)).toHaveLength(0);
    off.dispose();
    const on = build({ quality: { tier: 'high', density: 1, shadows: 2048 } });
    const [sun] = casters(on);
    expect(sun.shadow.mapSize.x).toBe(2048);
    expect(casters(on)).toHaveLength(1);
  });

  slow('works with the default quality', () => {
    const v = buildVilla({ subjects, i18n: i18nFor('de') });
    villa = v;
    expect(v.picks).toHaveLength(19);
    expect(written.map((w) => w.text)).toEqual(expect.arrayContaining(['Physik']));
  });

  slow('dispose releases every geometry, material and texture it made', () => {
    const v = build();
    const things = new Set();
    v.group.traverse((o) => {
      if (o.geometry) things.add(o.geometry);
      for (const m of [o.material].flat()) {
        if (!m) continue;
        things.add(m);
        for (const key of ['map', 'emissiveMap', 'alphaMap', 'roughnessMap', 'normalMap']) if (m[key]) things.add(m[key]);
      }
    });
    expect(things.size).toBeGreaterThan(20);
    const left = new Set(things);
    for (const t of things) t.addEventListener('dispose', () => left.delete(t));
    v.dispose();
    villa = null;
    expect([...left].map((t) => t.type ?? t.constructor.name)).toEqual([]);
    expect(v.group.parent).toBeNull();
  });
});
