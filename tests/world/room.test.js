// The subject room (Task 8): topic shelf layout, subject decor and the room builder.
// Real Three.js objects, no renderer: jsdom has no WebGL and no 2D canvas.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import catalog from '../../content/subjects.json';
import { shelfLayout, buildRoom, DESK } from '../../src/world/room.js';
import { propsFor } from '../../src/world/props-library.js';
import { poseFor } from '../../src/world/director.js';

const indexes = import.meta.glob('../../content/subjects/*/index.json', { eager: true, import: 'default' });
const indexFor = (id) => indexes[`../../content/subjects/${id}/index.json`];
const subjectFor = (id) => catalog.subjects.find((s) => s.id === id);

const IDS = [
  'matematika', 'fizika', 'informatika', 'ingliz-tili', 'kimyo', 'biologiya', 'ona-tili',
  'adabiyot', 'rus-tili', 'ozbekiston-tarixi', 'jahon-tarixi', 'geografiya', 'huquq', 'astronomiya',
];

function makeI18n(lang = 'ru') {
  return {
    lang,
    tx: (obj) => (obj && typeof obj === 'object' ? (obj[lang] ?? obj.ru ?? '') : (obj ?? '')),
    t: (key, params) => (params?.n !== undefined ? `${key}:${params.n}` : key),
  };
}

const title = (id, ru) => ({ ru, uz: `${ru}-uz`, en: `${ru}-en`, de: `${ru}-de` });

// A small synthetic subject: two grades, a "soon" topic in each.
const SUBJECT = { id: 'fizika', prefix: 'fiz', name: title('fizika', 'Физика'), color: '#1F4FA3', order: 2 };
const INDEX = {
  subject: 'fizika',
  topics: [
    { id: 'fiz.b', title: title('fiz.b', 'Сила'), grade: 8, stage: 'maktab', available: true },
    { id: 'fiz.a', title: title('fiz.a', 'Скорость'), grade: 7, stage: 'maktab', available: true },
    { id: 'fiz.c', title: title('fiz.c', 'Давление'), grade: 8, stage: 'tuman', available: false },
    { id: 'fiz.d', title: title('fiz.d', 'Плотность'), grade: 7, stage: 'tuman', available: false },
  ],
};
const emptyTopic = (theory) => ({ theory, check: {}, homework: {}, olympiad: {}, attempts: [] });
const STATE = { profile: { grade: 8 }, progress: { 'fiz.a': emptyTopic(true) } };

const QUALITY = {
  high: { tier: 'high', density: 1, shadows: 2048 },
  mid: { tier: 'mid', density: 0.7, shadows: 1024 },
  low: { tier: 'low', density: 0.4, shadows: 0 },
};

function trianglesOf(root) {
  let total = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((m) => m.visible === false)) return;
    const g = o.geometry;
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    total += tris * (o.isInstancedMesh ? o.count : 1);
  });
  return total;
}

function drawCallsOf(root) {
  let calls = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    calls += mats.filter((m) => m.visible !== false).length;
  });
  return calls;
}

// A recording stand-in for CanvasRenderingContext2D: every method is a no-op, text is logged.
function fakeContext(log) {
  const props = {};
  return new Proxy(
    {},
    {
      get(_, key) {
        if (key in props) return props[key];
        if (key === 'fillText' || key === 'strokeText') return (text) => log.push(String(text));
        if (key === 'measureText') return (text) => ({ width: String(text).length * 20 });
        if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') {
          return () => ({ addColorStop() {} });
        }
        if (key === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
        return () => {};
      },
      set(_, key, value) {
        props[key] = value;
        return true;
      },
    },
  );
}

// Phones in portrait: a page is a bottom sheet over 62% of the screen, the HUD takes the top
// 64 px; what the room shows has to fit between them (NDC y 0.22 … 0.86 on 375 × 812).
const PHONES = [360 / 800, 375 / 812, 390 / 844];
const BAND = [0.22, 0.86];

const cameraAt = (eye, target, aspect) => {
  const camera = new THREE.PerspectiveCamera(42, aspect, 0.05, 1000);
  camera.position.fromArray(eye);
  camera.lookAt(new THREE.Vector3().fromArray(target));
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return camera;
};

// NDC extent of a set of world points.
function extentOf(points, camera) {
  const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, behind: false };
  for (const point of points) {
    const p = point.clone().project(camera);
    if (p.z > 1) e.behind = true;
    e.x0 = Math.min(e.x0, p.x);
    e.x1 = Math.max(e.x1, p.x);
    e.y0 = Math.min(e.y0, p.y);
    e.y1 = Math.max(e.y1, p.y);
  }
  return e;
}

const cornersOf = (box) => {
  const out = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.push(new THREE.Vector3(x, y, z));
  return out;
};

// The four corners of a plane mesh, in world space.
const planeCorners = (mesh) => {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  return Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
};

let rooms = [];
const build = (opts) => {
  const room = buildRoom(opts);
  rooms.push(room);
  return room;
};

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => {
  for (const room of rooms) room.dispose();
  rooms = [];
  vi.restoreAllMocks();
});

describe('shelfLayout', () => {
  test('orders books by grade, then by index order, with available, done and mine flags', () => {
    const books = shelfLayout(INDEX, STATE);
    expect(books.map((b) => b.id)).toEqual(['fiz.a', 'fiz.d', 'fiz.b', 'fiz.c']);
    expect(books).toEqual([
      { id: 'fiz.a', grade: 7, available: true, done: true, mine: false },
      { id: 'fiz.d', grade: 7, available: false, done: false, mine: false },
      { id: 'fiz.b', grade: 8, available: true, done: false, mine: true },
      { id: 'fiz.c', grade: 8, available: false, done: false, mine: true },
    ]);
  });

  test('a pupil without a grade has no books of their own; missing progress means nothing is done', () => {
    const books = shelfLayout(INDEX, { profile: {} });
    expect(books.every((b) => !b.mine && !b.done)).toBe(true);
    expect(shelfLayout(INDEX, {}).length).toBe(4);
    expect(shelfLayout({ topics: [] }, STATE)).toEqual([]);
    expect(shelfLayout(undefined, STATE)).toEqual([]);
  });
});

describe('propsFor', () => {
  test.each(IDS)('%s has its own non-empty decor, full and mini', (id) => {
    for (const mini of [false, true]) {
      const group = propsFor(id, { mini });
      expect(group).toBeInstanceOf(THREE.Group);
      expect(group.userData.props).toBe(id);
      expect(trianglesOf(group)).toBeGreaterThan(0);
      group.userData.dispose();
    }
  });

  test('an unknown subject gets a stack of books', () => {
    const group = propsFor('kulinariya');
    expect(group.userData.props).toBe('books');
    expect(trianglesOf(group)).toBeGreaterThan(0);
    group.userData.dispose();
  });

  test('the mini decor is lighter than the full one', () => {
    for (const id of IDS) {
      const full = propsFor(id);
      const mini = propsFor(id, { mini: true });
      expect(trianglesOf(mini)).toBeLessThanOrEqual(trianglesOf(full));
      const box = new THREE.Box3().setFromObject(mini);
      const fullBox = new THREE.Box3().setFromObject(full);
      expect(box.max.y - box.min.y).toBeLessThan(fullBox.max.y - fullBox.min.y);
      full.userData.dispose();
      mini.userData.dispose();
    }
  });
});

describe('buildRoom', () => {
  // Tests that build every subject's room take a few seconds, more on a busy machine.
  const SLOW = 30000;
  const opts = (extra = {}) => ({ subject: SUBJECT, index: INDEX, state: STATE, i18n: makeI18n(), ...extra });
  const pathsOf = (room) => room.picks.map((p) => p.path);

  test('returns the builder contract with the five anchors and their panels', () => {
    const room = build(opts());
    expect(room.group).toBeInstanceOf(THREE.Group);
    for (const name of ['overview', 'shelf', 'board', 'tablet', 'wall']) {
      const anchor = room.anchors[name];
      expect(anchor).toBeInstanceOf(THREE.Object3D);
      let inGroup = false;
      room.group.traverse((o) => (inGroup ||= o === anchor));
      expect(inGroup).toBe(true);
      expect(anchor.userData.eye).toHaveLength(3);
      expect(anchor.userData.eye.every(Number.isFinite)).toBe(true);
      expect(anchor.userData.frame.width).toBeGreaterThan(0);
      expect(anchor.userData.frame.height).toBeGreaterThan(0);
    }
    expect(room.anchors.overview.userData.panelAnchor).toBe('wall');
    expect(room.anchors.shelf.userData.panelAnchor).toBe('wall');
    expect(room.anchors.board.userData.panel).toEqual({ width: 3.2, height: 1.8 });
    expect(room.anchors.tablet.userData.panel).toEqual({ width: 0.9, height: 0.6 });
    expect(room.anchors.wall.userData.panel).toEqual({ width: 2.4, height: 1.6 });
    expect(typeof room.update).toBe('function');
    expect(typeof room.relabel).toBe('function');
    expect(typeof room.setTopic).toBe('function');
  });

  test('every camera eye stands inside the room and looks at its anchor from the panel side', () => {
    const room = build(opts());
    const box = new THREE.Box3().setFromObject(room.group.getObjectByName('room-shell'));
    for (const [name, anchor] of Object.entries(room.anchors)) {
      const eye = new THREE.Vector3(...anchor.userData.eye);
      expect(box.containsPoint(eye), name).toBe(true);
      if (!anchor.userData.panel) continue;
      // The panel faces its local +Z; the eye must be in front of it.
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(anchor.getWorldQuaternion(new THREE.Quaternion()));
      const toEye = eye.clone().sub(anchor.getWorldPosition(new THREE.Vector3()));
      // On the panel's own axis, so the panel projects as a rectangle (no keystone) for the DOM overlay.
      expect(toEye.normalize().dot(normal), name).toBeGreaterThan(0.999);
    }
  });

  test('the tablet screen leans back 50°, rises above the desk top and is seen from above and in front', () => {
    const room = build(opts());
    room.group.updateMatrixWorld(true);
    const { tablet } = room.anchors;
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(tablet.getWorldQuaternion(new THREE.Quaternion()));
    const elevation = (Math.asin(normal.y) * 180) / Math.PI;
    expect(elevation).toBeCloseTo(50, 3);
    expect(normal.z).toBeGreaterThan(0);
    const screen = room.picks.find((p) => p.path.endsWith('/homework')).object;
    // The screen faces the same way as the panel anchor.
    const screenNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion()));
    expect(screenNormal.dot(normal)).toBeGreaterThan(0.9999);
    const lowest = new THREE.Box3().setFromObject(screen).min.y;
    expect(lowest).toBeGreaterThanOrEqual(DESK.top);
    const eye = new THREE.Vector3(...tablet.userData.eye);
    const at = tablet.getWorldPosition(new THREE.Vector3());
    expect(eye.y).toBeGreaterThan(at.y);
    expect(eye.z).toBeGreaterThan(at.z);
  });

  test('picks: every available topic book, none of the soon ones, the board, the tablet and the door', () => {
    const room = build(opts());
    const paths = pathsOf(room);
    expect(paths).toContain('/s/fizika/fiz.a');
    expect(paths).toContain('/s/fizika/fiz.b');
    expect(paths).not.toContain('/s/fizika/fiz.c');
    expect(paths).not.toContain('/s/fizika/fiz.d');
    expect(paths.filter((p) => p.startsWith('/s/fizika/fiz.c') || p.startsWith('/s/fizika/fiz.d'))).toEqual([]);
    // No topic yet: the board and the tablet open the first available topic of the index.
    expect(paths).toContain('/s/fizika/fiz.b/theory');
    expect(paths).toContain('/s/fizika/fiz.b/homework');
    expect(paths).toContain('/subjects');
    for (const pick of room.picks) expect(pick.object).toBeInstanceOf(THREE.Object3D);
  });

  test('picks for real content: every available topic of every subject, no soon topic', () => {
    for (const id of IDS) {
      const index = indexFor(id);
      const room = build({ subject: subjectFor(id), index, state: { profile: {}, progress: {} }, i18n: makeI18n() });
      const paths = pathsOf(room);
      for (const topic of index.topics) {
        expect(paths.includes(`/s/${id}/${topic.id}`), `${id} ${topic.id}`).toBe(topic.available);
      }
      const first = index.topics.find((t) => t.available);
      expect(paths).toContain(`/s/${id}/${first.id}/theory`);
    }
  }, SLOW);

  test('each pick can be hit from its view: nothing in the room stands in front of it', () => {
    const room = build(opts({ state: { profile: { grade: 8 }, progress: {} } }));
    room.group.updateMatrixWorld(true);
    const pickOf = new Map(room.picks.map((p) => [p.object, p.path]));
    const solid = (o) => o.isMesh && (pickOf.has(o) || o.material.visible !== false);
    const firstPick = (eye, at) => {
      const from = new THREE.Vector3(...eye);
      const ray = new THREE.Raycaster(from, at.clone().sub(from).normalize());
      const hit = ray.intersectObject(room.group, true).find((h) => solid(h.object));
      return hit ? pickOf.get(hit.object) : undefined;
    };
    const centre = (o) => o.getWorldPosition(new THREE.Vector3());
    const { overview, shelf, board, tablet } = room.anchors;
    expect(firstPick(board.userData.eye, centre(board))).toBe('/s/fizika/fiz.b/theory');
    expect(firstPick(tablet.userData.eye, centre(tablet))).toBe('/s/fizika/fiz.b/homework');
    expect(firstPick(overview.userData.eye, centre(room.picks.find((p) => p.path === '/subjects').object))).toBe('/subjects');
    for (const id of ['fiz.a', 'fiz.b']) {
      const book = room.picks.find((p) => p.path === `/s/fizika/${id}`).object;
      expect(firstPick(shelf.userData.eye, centre(book))).toBe(`/s/fizika/${id}`);
      expect(firstPick(overview.userData.eye, centre(book))).toBe(`/s/fizika/${id}`);
    }
  });

  test('setTopic repoints the board and the tablet; null goes back to the first available topic', () => {
    const room = build(opts());
    const picks = room.picks;
    room.setTopic('fiz.a');
    expect(room.picks).toBe(picks);
    expect(pathsOf(room)).toContain('/s/fizika/fiz.a/theory');
    expect(pathsOf(room)).toContain('/s/fizika/fiz.a/homework');
    expect(pathsOf(room)).not.toContain('/s/fizika/fiz.b/theory');
    expect(pathsOf(room)).not.toContain('/s/fizika/fiz.b/homework');
    room.setTopic({ id: 'fiz.b' });
    expect(pathsOf(room)).toContain('/s/fizika/fiz.b/theory');
    room.setTopic('fiz.a');
    room.setTopic(null);
    expect(pathsOf(room)).toContain('/s/fizika/fiz.b/theory');
    expect(pathsOf(room)).toContain('/s/fizika/fiz.b/homework');
    room.setTopic('no-such-topic');
    expect(pathsOf(room)).toContain('/s/fizika/fiz.b/theory');
  });

  test('the board writes the current topic title in the interface language', () => {
    const log = [];
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => fakeContext(log));
    const room = build(opts());
    expect(log.join('|')).toContain('Сила');
    log.length = 0;
    room.setTopic('fiz.a');
    expect(log.join('|')).toContain('Скорость');
    expect(log.join('|')).not.toContain('Сила');
    log.length = 0;
    room.relabel(makeI18n('en'));
    expect(log.join('|')).toContain('Скорость-en');
    expect(log.join('|')).not.toContain('Сила');
  });

  test('books of the pupil grade stand on the lit shelf; done books carry a ribbon', () => {
    const room = build(opts());
    const book = (id) => room.picks.find((p) => p.path === `/s/fizika/${id}`).object;
    expect(book('fiz.b').userData.row).toBe('mine');
    expect(book('fiz.a').userData.row).not.toBe('mine');
    expect(book('fiz.b').getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(
      book('fiz.a').getWorldPosition(new THREE.Vector3()).y,
    );
    expect(room.group.getObjectByName('ribbons').count).toBe(1);
    const noGrade = build(opts({ state: { profile: {}, progress: {} } }));
    expect(noGrade.group.getObjectByName('ribbons').count).toBe(0);
    const firstBook = noGrade.picks.find((p) => p.path === '/s/fizika/fiz.b').object;
    expect(firstBook.userData.row).not.toBe('mine');
  });

  test('a crowded shelf still fits inside the bookcase, the lit ledge included', () => {
    const many = (grade, n, available) =>
      Array.from({ length: n }, (_, i) => ({ id: `g${grade}.${i}`, title: title('', `T${grade}.${i}`), grade, available }));
    const index = { topics: [...many(7, 14, true), ...many(8, 30, true), ...many(9, 20, false)] };
    const room = build(opts({ index, state: { profile: { grade: 8 }, progress: {} } }));
    room.group.updateMatrixWorld(true);
    const bookcase = room.anchors.wall.getWorldPosition(new THREE.Vector3()).x;
    for (const pick of room.picks.filter((p) => p.object.userData.topic)) {
      const box = new THREE.Box3().setFromObject(pick.object);
      expect(box.min.x, pick.path).toBeGreaterThan(bookcase - 1.3);
      expect(box.max.x, pick.path).toBeLessThan(bookcase + 1.3);
    }
    expect(room.picks.filter((p) => p.object.userData.row === 'mine')).toHaveLength(30);
  });

  test('reduced motion: update changes nothing; otherwise the decor moves', () => {
    const digest = (root) => {
      const parts = [];
      root.updateMatrixWorld(true);
      root.traverse((o) => parts.push(o.matrixWorld.elements.map((v) => v.toFixed(5)).join(',')));
      return parts.join(';');
    };
    for (const id of IDS) {
      const room = build({ subject: subjectFor(id), index: indexFor(id), state: STATE, i18n: makeI18n() });
      const before = digest(room.group);
      room.update(0.5, { reducedMotion: true });
      expect(digest(room.group), id).toBe(before);
    }
    const room = build(opts());
    const before = digest(room.group);
    room.update(0.5, { reducedMotion: false });
    room.update(0.5, {});
    expect(digest(room.group)).not.toBe(before);
  }, SLOW);

  test('budget: each room stays well inside the villa limits; low is lighter than high', () => {
    for (const id of IDS) {
      const base = { subject: subjectFor(id), index: indexFor(id), state: STATE, i18n: makeI18n() };
      const high = build({ ...base, quality: QUALITY.high });
      const low = build({ ...base, quality: QUALITY.low });
      expect(drawCallsOf(high.group), id).toBeLessThanOrEqual(60);
      expect(trianglesOf(high.group), id).toBeLessThanOrEqual(120000);
      expect(trianglesOf(low.group), id).toBeLessThan(trianglesOf(high.group));
      expect(trianglesOf(low.group), id).toBeLessThanOrEqual(60000);
    }
  }, SLOW);

  test('shadows follow the quality: none on low', () => {
    const lightsOf = (room) => {
      const lights = [];
      room.group.traverse((o) => o.isLight && lights.push(o));
      return lights;
    };
    const high = build(opts({ quality: QUALITY.high }));
    const low = build(opts({ quality: QUALITY.low }));
    expect(lightsOf(high).some((l) => l.castShadow && l.shadow.mapSize.x === 2048)).toBe(true);
    expect(lightsOf(low).some((l) => l.castShadow)).toBe(false);
  });

  test('defaults: quality and state may be missing', () => {
    const room = build({ subject: SUBJECT, index: INDEX, i18n: makeI18n() });
    expect(pathsOf(room)).toContain('/s/fizika/fiz.a');
  });

  test('portrait: each view shows its things between the HUD and the bottom sheet on a 360–390 px phone', () => {
    const room = build(opts());
    room.group.updateMatrixWorld(true);
    const slate = cornersOf(new THREE.Box3().setFromObject(room.group.getObjectByName('board')));
    const desk = cornersOf(new THREE.Box3(new THREE.Vector3(DESK.x - DESK.w / 2, DESK.top - 0.05, DESK.z - DESK.d / 2), new THREE.Vector3(DESK.x + DESK.w / 2, DESK.top, DESK.z + DESK.d / 2)));
    const screen = planeCorners(room.group.getObjectByName('tablet'));
    const books = room.picks.filter((p) => p.object.userData.topic).flatMap((p) => cornersOf(new THREE.Box3().setFromObject(p.object)));
    const wall = room.anchors.wall;
    const { width, height } = wall.userData.panel;
    const cork = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => wall.localToWorld(new THREE.Vector3((sx * width) / 2, (sy * height) / 2, 0)));
    const shows = { overview: [...slate, ...desk], board: slate, tablet: [...screen, ...desk], shelf: books, wall: cork };
    for (const [view, points] of Object.entries(shows)) {
      const { eyePortrait, targetPortrait } = room.anchors[view].userData;
      expect(eyePortrait, view).toHaveLength(3);
      expect(targetPortrait, view).toHaveLength(3);
      // Above the floor, under the ceiling: the camera never looks through a slab.
      expect(eyePortrait[1], view).toBeGreaterThan(0.8);
      expect(eyePortrait[1], view).toBeLessThan(3.5);
      for (const aspect of PHONES) {
        const e = extentOf(points, cameraAt(eyePortrait, targetPortrait, aspect));
        const ok = !e.behind && e.x0 >= -1 && e.x1 <= 1 && e.y0 >= BAND[0] && e.y1 <= BAND[1];
        expect(ok, `${view} at ${aspect.toFixed(3)}: ${JSON.stringify(e)}`).toBe(true);
      }
    }
  });

  test('at 1280 × 720 the tablet screen stays inside the docked panel (below the HUD, above the compass)', () => {
    const room = build(opts());
    room.group.updateMatrixWorld(true);
    const [w, h] = [1280, 720];
    const pose = poseFor({ view: 'tablet' }, room.anchors, { aspect: w / h });
    const e = extentOf(planeCorners(room.group.getObjectByName('tablet')), cameraAt(pose.position, pose.target, w / h));
    const px = { top: ((1 - e.y1) / 2) * h, bottom: ((1 - e.y0) / 2) * h, left: ((e.x0 + 1) / 2) * w, right: ((e.x1 + 1) / 2) * w };
    // world.css docks a panel at top ≥ 64 px and bottom ≤ 100dvh − 88 px.
    expect(px.top, JSON.stringify(px)).toBeGreaterThanOrEqual(64);
    expect(px.bottom, JSON.stringify(px)).toBeLessThanOrEqual(h - 88);
    // …and still big enough to dock (panel.js MIN_W × MIN_H).
    expect(px.right - px.left).toBeGreaterThanOrEqual(420);
    expect(px.bottom - px.top).toBeGreaterThanOrEqual(280);
  });

  test('at 1280 × 720 and 1366 × 768 the board panel area stays inside the docked panel (below the HUD, above the compass)', () => {
    const room = build(opts());
    room.group.updateMatrixWorld(true);
    const board = room.anchors.board;
    const { width, height } = board.userData.panel;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => board.localToWorld(new THREE.Vector3((sx * width) / 2, (sy * height) / 2, 0)));
    for (const [w, h] of [[1280, 720], [1366, 768]]) {
      const pose = poseFor({ view: 'board' }, room.anchors, { aspect: w / h });
      const e = extentOf(corners, cameraAt(pose.position, pose.target, w / h));
      const px = { top: ((1 - e.y1) / 2) * h, bottom: ((1 - e.y0) / 2) * h, left: ((e.x0 + 1) / 2) * w, right: ((e.x1 + 1) / 2) * w };
      // world.css docks a panel at top ≥ 64 px and bottom ≤ 100dvh − 88 px: the panel covers it all.
      expect(px.top, `${w}×${h} ${JSON.stringify(px)}`).toBeGreaterThanOrEqual(64);
      expect(px.bottom, `${w}×${h} ${JSON.stringify(px)}`).toBeLessThanOrEqual(h - 88);
      expect(px.right - px.left).toBeGreaterThanOrEqual(420);
    }
  });

  test('setDocked("board") wipes the chalk title off the 3D board while the page sits on it; null writes it again', () => {
    const logs = new Map();
    HTMLCanvasElement.prototype.getContext.mockImplementation(function () {
      if (!logs.has(this)) logs.set(this, []);
      return fakeContext(logs.get(this));
    });
    const room = build(opts());
    const boardLog = logs.get(room.group.getObjectByName('board').material.map.image);
    const tabletLog = logs.get(room.group.getObjectByName('tablet').material.map.image);
    expect(boardLog).toContain('Сила');
    boardLog.length = 0;
    tabletLog.length = 0;
    room.setDocked('board');
    expect(boardLog.length).toBeGreaterThan(0);
    expect(boardLog).not.toContain('Сила');
    expect(tabletLog).toEqual([]);
    room.setTopic('fiz.a');
    expect(boardLog).not.toContain('Скорость');
    room.setDocked(null);
    expect(boardLog).toContain('Скорость');
  });

  test('setDocked("tablet") blanks the 3D tablet title while the page sits on it; null brings it back', () => {
    const logs = new Map();
    HTMLCanvasElement.prototype.getContext.mockImplementation(function () {
      if (!logs.has(this)) logs.set(this, []);
      return fakeContext(logs.get(this));
    });
    const room = build(opts());
    const tabletLog = logs.get(room.group.getObjectByName('tablet').material.map.image);
    const boardLog = logs.get(room.group.getObjectByName('board').material.map.image);
    expect(tabletLog.join('|')).toContain('Сила');
    tabletLog.length = 0;
    boardLog.length = 0;
    room.setDocked('tablet');
    expect(tabletLog.join('|')).not.toContain('Сила');
    expect(boardLog).toEqual([]);
    room.setTopic('fiz.a');
    expect(tabletLog.join('|')).not.toContain('Скорость');
    room.relabel(makeI18n('en'));
    expect(tabletLog.join('|')).not.toContain('Скорость-en');
    room.setDocked('board');
    expect(tabletLog.join('|')).toContain('Скорость-en');
    tabletLog.length = 0;
    room.setDocked('tablet');
    room.setDocked(null);
    expect(tabletLog.join('|')).toContain('Скорость-en');
  });

  test('setProgress re-lays the shelf: your-grade ledge, ribbons and its sign, without a rebuild', () => {
    const log = [];
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => fakeContext(log));
    const room = build(opts({ state: { profile: {}, progress: {} } }));
    const picks = room.picks;
    const book = (id) => room.picks.find((p) => p.path === `/s/fizika/${id}`).object;
    const y = (id) => book(id).getWorldPosition(new THREE.Vector3()).y;
    const ribbons = room.group.getObjectByName('ribbons');
    const ledge = room.group.getObjectByName('shelf-mine');
    expect(ribbons.count).toBe(0);
    expect(ledge.visible).toBe(false);
    expect(book('fiz.b').userData.row).not.toBe('mine');
    log.length = 0;
    room.setProgress(STATE);
    expect(room.picks).toBe(picks);
    expect(book('fiz.b').userData.row).toBe('mine');
    expect(y('fiz.b')).toBeGreaterThan(y('fiz.a'));
    expect(ribbons.count).toBe(1);
    expect(ledge.visible).toBe(true);
    expect(log).toContain('subject.yourGrade · 8');
    room.setProgress({ profile: { grade: 7 }, progress: { 'fiz.a': emptyTopic(true), 'fiz.b': emptyTopic(true) } });
    expect(book('fiz.a').userData.row).toBe('mine');
    expect(book('fiz.b').userData.row).not.toBe('mine');
    expect(ribbons.count).toBe(2);
    expect(log).toContain('subject.yourGrade · 7');
    room.setProgress({ profile: {}, progress: {} });
    expect(ribbons.count).toBe(0);
    expect(ledge.visible).toBe(false);
    for (const pick of room.picks.filter((p) => p.object.userData.topic)) expect(pick.object.userData.row).not.toBe('mine');
  });

  test('on low textures (texture 0.5) the board, tablet and sign canvases are half size, without mipmaps, anisotropy 1', () => {
    const maps = (room) => ({
      board: room.group.getObjectByName('board').material.map,
      tablet: room.group.getObjectByName('tablet').material.map,
      sign: room.group.getObjectByName('shelf-mine').children.find((o) => o.material.name === 'shelf-sign').material.map,
    });
    const high = maps(build(opts({ quality: { ...QUALITY.high, texture: 1 } })));
    expect([high.board.image.width, high.board.image.height]).toEqual([1024, 588]);
    expect(high.board.anisotropy).toBe(4);
    const lowRoom = build(opts({ quality: { ...QUALITY.low, texture: 0.5 } }));
    const low = maps(lowRoom);
    expect([low.board.image.width, low.board.image.height]).toEqual([512, 294]);
    expect([low.tablet.image.width, low.tablet.image.height]).toEqual([256, 171]);
    expect([low.sign.image.width, low.sign.image.height]).toEqual([256, 56]);
    for (const map of Object.values(low)) {
      expect(map.generateMipmaps).toBe(false);
      expect(map.minFilter).toBe(THREE.LinearFilter);
    }
    let anisotropic = 0;
    lowRoom.group.traverse((o) => [o.material].flat().forEach((m) => m?.map?.anisotropy > 1 && anisotropic++));
    expect(anisotropic).toBe(0);
  });

  test('the biology board doodle is language-neutral', () => {
    const log = [];
    HTMLCanvasElement.prototype.getContext.mockImplementation(() => fakeContext(log));
    build({ subject: subjectFor('biologiya'), index: indexFor('biologiya'), state: {}, i18n: makeI18n('en') });
    expect(log).toContain('A–T · G–C');
    expect(log.join('|')).not.toContain('DNA');
  });

  test('dispose releases every geometry, material and texture of the room', () => {
    const room = buildRoom(opts());
    const owned = new Set();
    room.group.traverse((o) => {
      if (o.geometry) owned.add(o.geometry);
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        owned.add(m);
        for (const value of Object.values(m)) if (value?.isTexture) owned.add(value);
      }
    });
    expect(owned.size).toBeGreaterThan(10);
    const released = new Set();
    for (const item of owned) item.addEventListener('dispose', () => released.add(item));
    room.dispose();
    const missed = [...owned].filter((item) => !released.has(item)).map((i) => i.name || i.type);
    expect(missed).toEqual([]);
  });
});
