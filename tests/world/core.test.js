// World core: route → place, camera poses and flights, quality tiers, DOM panels, the main.js
// wiring and the no-WebGL fallback. Three.js objects are real; the renderer is a stub stage.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { placeFor, panelFor } from '../../src/world/places.js';
import { poseFor, lerpPose, ease, FLIGHT_SECONDS } from '../../src/world/director.js';
import { qualityTier, QUALITY, lowerTier } from '../../src/world/quality.js';
import { createWorld } from '../../src/world/world.js';
import { attachPanel, detachPanel } from '../../src/world/panel.js';
import { ROUTES, bootstrap, syncWorld } from '../../src/main.js';
import { render as renderTheory } from '../../src/views/theory.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { STORAGE_KEY } from '../../src/store/persist.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const heroScene = vi.hoisted(() => ({ createHeroScene: vi.fn(() => ({ dispose() {} })) }));
vi.mock('../../src/three/hero-scene.js', () => heroScene);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
// Settles every promise chain the world starts (builders, content loads, flights) without a
// timer: a fixed run of microtask turns, so a loaded machine cannot slow a test into its timeout.
const drain = async (turns = 200) => {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
};

// ---------------------------------------------------------------- places

const S = 'fizika';
const T = 'fiz.mech.uniform-motion';
const PLACES = {
  '/': { scene: 'villa', view: 'facade' },
  '/subjects': { scene: 'villa', view: 'cutaway' },
  '/s/:subject': { scene: 'room', view: 'overview', subject: S },
  '/s/:subject/mock': { scene: 'room', view: 'tablet', subject: S },
  '/s/:subject/sheet': { scene: 'room', view: 'tablet', subject: S },
  '/cards': { scene: 'hall', view: 'table' },
  '/s/:subject/:topic': { scene: 'room', view: 'shelf', subject: S, topic: T },
  '/s/:subject/:topic/theory': { scene: 'room', view: 'board', subject: S, topic: T },
  '/s/:subject/:topic/homework': { scene: 'room', view: 'tablet', subject: S, topic: T },
  '/s/:subject/:topic/olympiad': { scene: 'room', view: 'tablet', subject: S, topic: T },
  '/play': { scene: 'game', view: 'play' },
  '/play/:subject': { scene: 'game', view: 'play', subject: S },
  '/garage': { scene: 'garage', view: 'podium' },
  '/me': { scene: 'hall', view: 'wall' },
};

describe('placeFor', () => {
  test('every route has its place', () => {
    for (const { path } of ROUTES) {
      expect(PLACES, path).toHaveProperty([path]);
      const sample = path.replace(':subject', S).replace(':topic', T);
      expect(placeFor(sample), path).toEqual(PLACES[path]);
    }
  });

  test('unknown paths show the cutaway; old and untidy addresses still resolve', () => {
    expect(placeFor('/nope/x/y/z/w')).toEqual({ scene: 'villa', view: 'cutaway' });
    // Old addresses are moved by the router (legacyRedirect) before they get here.
    expect(placeFor('/shop')).toEqual({ scene: 'villa', view: 'cutaway' });
    expect(placeFor('/subjects/')).toEqual({ scene: 'villa', view: 'cutaway' });
    expect(placeFor('/s/ingliz%20tili?x=1')).toEqual({ scene: 'room', view: 'overview', subject: 'ingliz tili' });
  });

  test('panelFor names the surface of every view', () => {
    const expected = { facade: 'caption', cutaway: 'caption', overview: 'wall', shelf: 'lesson', podium: 'wall', wall: 'wall', board: 'board', tablet: 'tablet', table: 'table' };
    for (const [view, panel] of Object.entries(expected)) expect(panelFor(view), view).toBe(panel);
    expect(panelFor('play')).toBe('none');
  });
});

// ---------------------------------------------------------------- director

describe('camera poses', () => {
  const a = { position: [0, 1, 2], target: [3, 4, 5] };
  const b = { position: [10, 11, 12], target: [-3, -4, -5] };

  test('lerpPose runs from a to b', () => {
    expect(lerpPose(a, b, 0)).toEqual(a);
    expect(lerpPose(a, b, 1)).toEqual(b);
    expect(lerpPose(a, b, 0.5)).toEqual({ position: [5, 6, 7], target: [0, 0, 0] });
  });

  test('ease is an in-out cubic', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5);
    expect(ease(0.25)).toBeCloseTo(0.0625);
    expect(ease(-1)).toBe(0);
    expect(ease(2)).toBe(1);
  });

  const anchorSet = () => {
    const group = new THREE.Group();
    group.position.set(100, 0, 0);
    const board = new THREE.Object3D();
    board.position.set(0, 2, 0);
    board.userData = { eye: [0, 2, 3], eyePortrait: [0, 2, 9] };
    const wall = new THREE.Object3D();
    wall.position.set(5, 2, 0);
    wall.userData = { eye: [5, 2, 2.6], frame: { width: 3.4, height: 1.8 } };
    group.add(board, wall);
    group.updateMatrixWorld(true);
    return { board, wall };
  };

  test('poseFor looks from the eye at the anchor, in world space', () => {
    expect(poseFor({ view: 'board' }, anchorSet(), { aspect: 16 / 9 })).toEqual({ position: [100, 2, 3], target: [100, 2, 0] });
    expect(poseFor({ view: 'nope' }, anchorSet())).toBeNull();
  });

  test('a portrait screen takes the portrait eye; a frame pulls the eye back on narrow screens', () => {
    expect(poseFor({ view: 'board' }, anchorSet(), { aspect: 9 / 16 }).position).toEqual([100, 2, 9]);
    const wide = poseFor({ view: 'wall' }, anchorSet(), { aspect: 16 / 9 });
    expect(wide.position[2]).toBeCloseTo(2.6);
    const narrow = poseFor({ view: 'wall' }, anchorSet(), { aspect: 1, fov: 42 });
    // 3.4 m wide in a 42° square view: (1.7 / tan 21°) ≈ 4.43 m away.
    expect(narrow.position[2]).toBeCloseTo(1.7 / Math.tan((21 * Math.PI) / 180), 2);
    expect(narrow.target).toEqual([105, 2, 0]);
  });
});

// ---------------------------------------------------------------- quality

describe('quality tiers', () => {
  test('the tiers carry the agreed settings', () => {
    expect(QUALITY.high).toEqual({ dpr: 2, shadows: 2048, bloom: true, density: 1 });
    expect(QUALITY.mid).toEqual({ dpr: 1.5, shadows: 1024, bloom: false, density: 0.7 });
    expect(QUALITY.low).toEqual({ dpr: 1, shadows: 0, bloom: false, density: 0.4 });
  });

  test('the device picks the tier', () => {
    expect(qualityTier({ memory: 8, cores: 8, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)' })).toBe('high');
    expect(qualityTier({ memory: 4, cores: 4, gpu: 'Adreno (TM) 640' })).toBe('mid');
    expect(qualityTier({ memory: 2, cores: 8, gpu: 'Mali-G52' })).toBe('low');
    expect(qualityTier({ memory: 8, cores: 8, gpu: 'Google SwiftShader' })).toBe('low');
    expect(qualityTier({ memory: 8, cores: 8, gpu: 'llvmpipe (LLVM 15.0.7, 256 bits)' })).toBe('low');
    expect(qualityTier({ memory: 8, cores: 8, gpu: 'NVIDIA GeForce GTX 1650', fps: 24 })).toBe('low');
    expect(qualityTier({})).toBe('mid');
  });

  test('?q= wins over the device', () => {
    expect(qualityTier({ memory: 2, cores: 2, gpu: 'SwiftShader', fps: 10, override: 'high' })).toBe('high');
    expect(qualityTier({ memory: 8, cores: 8, gpu: 'NVIDIA GeForce RTX 4090', override: 'low' })).toBe('low');
    expect(qualityTier({ memory: 4, cores: 4, override: 'ultra' })).toBe('mid');
  });

  test('lowerTier steps down once and stops at low', () => {
    expect(lowerTier('high')).toBe('mid');
    expect(lowerTier('mid')).toBe('low');
    expect(lowerTier('low')).toBe('low');
  });
});

// ---------------------------------------------------------------- theory sections

test('the board scrolls a theory section by section: one .theory-section per h2', async () => {
  const text = (s) => ({ ru: s, uz: s });
  const id = 'mat.alg.lin-eq';
  const choice = (n) => ({ id: `${id}.check.${n}`, type: 'choice', q: text('В'), options: ['да', 'нет'], answer: 0, hint: text('П'), explain: text('Р') });
  const topic = {
    id,
    title: text('Линейные уравнения'),
    grade: 7,
    stage: 'maktab',
    theory: {
      blocks: [{ type: 'h2', ...text('Первый') }, { type: 'p', ...text('Текст') }, { type: 'math', latex: 'x=1' }, { type: 'h2', ...text('Второй') }, { type: 'note', ...text('Заметка') }],
      check: [choice(1), choice(2), choice(3)],
    },
    homework: [],
    olympiad: { maktab: [], tuman: [], viloyat: [], respublika: [] },
    runner: [],
  };
  const el = await renderTheory({
    store: createStore({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'B', grade: 7, createdAt: 1 } }),
    i18n: createI18n({ ru, uz }, 'ru'),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: { subject: 'matematika', topic: id },
    query: new URLSearchParams(),
    content: { loadTopic: async () => topic, loadSubjectIndex: async () => ({ topics: [] }), loadSubjects: async () => ({ subjects: [] }) },
  });
  const sections = el.querySelectorAll('.theory-body > .theory-section');
  expect(sections).toHaveLength(2);
  expect([...sections].map((s) => s.firstElementChild.textContent)).toEqual(['Первый', 'Второй']);
  expect(sections[0].querySelector('.katex')).not.toBeNull();
  expect(sections[1].querySelector('.theory-note')).not.toBeNull();
});

// ---------------------------------------------------------------- the world

const SUBJECTS = [
  { id: 'fizika', prefix: 'fiz', name: { ru: 'Физика', uz: 'Fizika' }, color: '#1F4FA3', order: 1 },
  { id: 'kimyo', prefix: 'kim', name: { ru: 'Химия', uz: 'Kimyo' }, color: '#7A4FA3', order: 2 },
];
const INDEX = { topics: [{ id: T, title: { ru: 'Движение', uz: 'Harakat' }, grade: 7, available: true }] };

function fakeStage() {
  const stage = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 700),
    canvas: document.createElement('canvas'),
    renderer: { setPixelRatio: vi.fn(), shadowMap: { enabled: false }, getContext: () => null },
    start: vi.fn((fn) => (stage.tick = fn)),
    halt: vi.fn(),
    resume: vi.fn(),
    dispose: vi.fn(),
  };
  stage.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900, x: 0, y: 0 });
  return stage;
}

// A box per view: each anchor 10 m apart along x, its eye 5 m in front; a panel on board/wall.
function stubBuilder(views, extra = {}) {
  const group = new THREE.Group();
  const anchors = {};
  const picks = [];
  views.forEach((view, i) => {
    const a = new THREE.Object3D();
    a.name = `anchor:${view}`;
    a.position.set(i * 10, 0, 0);
    a.userData.eye = [i * 10, 0, 5];
    if (['board', 'wall', 'tablet', 'table', 'closet'].includes(view)) a.userData.panel = { width: 3.2, height: 1.8 };
    group.add(a);
    anchors[view] = a;
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ visible: false }));
  box.position.copy(anchors[views[0]].position);
  group.add(box);
  picks.push({ object: box, path: extra.pickPath ?? '/s/fizika' });
  return { group, anchors, picks, update: vi.fn(), dispose: vi.fn(), ...extra };
}

const VILLA_VIEWS = ['cutaway', 'facade', 'fizika', 'kimyo', 'garage', 'wardrobe', 'hall', 'cards'];
const ROOM_VIEWS = ['overview', 'shelf', 'board', 'tablet', 'wall'];

function setup({ reducedMotion = false, builders: extraBuilders = {}, ...opts } = {}) {
  const stage = fakeStage();
  const host = document.createElement('div');
  document.body.append(host);
  const villa = stubBuilder(VILLA_VIEWS, { setOpen: vi.fn(), highlight: vi.fn(), relabel: vi.fn() });
  const rooms = [];
  const builders = {
    villa: vi.fn(() => villa),
    room: vi.fn(() => {
      const room = stubBuilder(ROOM_VIEWS, { setTopic: vi.fn(), pickPath: '/s/fizika/fiz.mech.uniform-motion/theory' });
      rooms.push(room);
      return room;
    }),
    ...extraBuilders,
  };
  const onPick = vi.fn();
  const store = createStore({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'B', grade: 7, createdAt: 1 } });
  const i18n = createI18n({ ru, uz }, 'ru');
  const content = { loadSubjects: vi.fn(async () => ({ subjects: SUBJECTS })), loadSubjectIndex: vi.fn(async () => INDEX) };
  const world = createWorld(host, { store, i18n, content, reducedMotion, onPick, stage: (_, o) => ((stage.opts = o), stage), builders, tier: 'mid', ...opts });
  const frames = async (seconds, dt = 0.1) => {
    // A whole number of frames, counted rather than summed, so float drift adds no extra frame.
    const count = Math.round(seconds / dt);
    for (let i = 0; i < count; i += 1) {
      stage.tick(dt);
      await drain();
    }
  };
  return { world, stage, host, villa, rooms, builders, onPick, store, i18n, content, frames };
}

const cameraAt = (stage) => stage.camera.position.toArray().map((n) => Math.round(n * 1000) / 1000);
const eyeOf = (builder, view) => builder.anchors[view].userData.eye;

describe('createWorld', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.className = 'has-world';
  });

  test('the first place is a cut; the villa is built once with the subjects and the quality', async () => {
    const { world, stage, villa, builders } = setup();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor('/'));
    await flush();
    expect(builders.villa).toHaveBeenCalledTimes(1);
    expect(builders.villa.mock.calls[0][0]).toMatchObject({ subjects: SUBJECTS, quality: { tier: 'mid', density: 0.7, shadows: 1024 } });
    expect(stage.scene.children).toContain(villa.group);
    expect(stage.scene.environment).toBeNull();
    expect(cameraAt(stage)).toEqual(eyeOf(villa, 'facade'));
    expect(settled).toHaveBeenCalledTimes(1);
    expect(villa.setOpen).toHaveBeenLastCalledWith(0);
  });

  test('a flight lasts 0.9 s and opens the villa on the way to the cutaway', async () => {
    const { world, stage, villa, frames } = setup();
    expect(FLIGHT_SECONDS).toBe(0.9);
    world.goTo(placeFor('/'));
    await flush();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor('/subjects'));
    await frames(0.8);
    expect(settled).not.toHaveBeenCalled();
    const open = villa.setOpen.mock.calls.at(-1)[0];
    expect(open).toBeGreaterThan(0.5);
    expect(open).toBeLessThan(1);
    await frames(0.1);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith(placeFor('/subjects'));
    expect(cameraAt(stage)).toEqual(eyeOf(villa, 'cutaway'));
    expect(villa.setOpen).toHaveBeenLastCalledWith(1);
    expect(villa.update).toHaveBeenCalledWith(0.1, { reducedMotion: false });
  });

  test('the last goTo wins: A, B, C within one flight settle once, on C', async () => {
    const { world, stage, villa, frames } = setup();
    world.goTo(placeFor('/'));
    await flush();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor('/subjects'));
    await frames(0.3);
    world.goTo(placeFor('/s/kimyo'));
    await frames(0.2);
    world.goTo(placeFor('/subjects'));
    await frames(2);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith(placeFor('/subjects'));
    expect(cameraAt(stage)).toEqual(eyeOf(villa, 'cutaway'));
    expect(stage.scene.children).toContain(villa.group);
  });

  test('the last goTo wins across scenes too', async () => {
    const { world, stage, villa, builders, frames, rooms } = setup();
    world.goTo(placeFor('/subjects'));
    await drain();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor('/s/fizika'));
    await frames(0.4);
    world.goTo(placeFor('/s/kimyo/x/theory'));
    world.goTo(placeFor('/'));
    await frames(3);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(settled).toHaveBeenCalledWith(placeFor('/'));
    expect(stage.scene.children).toContain(villa.group);
    // Rooms built for the abandoned places are thrown away.
    expect(rooms.every((r) => !stage.scene.children.includes(r.group) && r.dispose.mock.calls.length === 1)).toBe(true);
    expect(builders.villa).toHaveBeenCalledTimes(1);
  });

  test('into a room: fly to its cell, then build the room and fly to the board', async () => {
    const { world, stage, villa, builders, rooms, frames, store } = setup();
    world.goTo(placeFor('/subjects'));
    await flush();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor(`/s/fizika/${T}/theory`));
    await frames(0.8);
    // Heading for the fizika cell (its eye stands at x = 20) in the open villa.
    expect(cameraAt(stage)[0]).toBeGreaterThan(15);
    expect(stage.scene.children).toContain(villa.group);
    await frames(0.1);
    expect(builders.room).toHaveBeenCalledTimes(1);
    expect(builders.room.mock.calls[0][0]).toMatchObject({ subject: SUBJECTS[0], index: INDEX, state: store.getState(), quality: { tier: 'mid' } });
    const [room] = rooms;
    expect(room.setTopic).toHaveBeenLastCalledWith(T);
    expect(stage.scene.children).toContain(room.group);
    expect(stage.scene.children).not.toContain(villa.group);
    await frames(1);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(cameraAt(stage)).toEqual(eyeOf(room, 'board'));

    // Within the room no rebuild; back to the villa disposes it, and entering again rebuilds it.
    world.goTo(placeFor(`/s/fizika/${T}/homework`));
    await frames(1);
    expect(builders.room).toHaveBeenCalledTimes(1);
    expect(cameraAt(stage)).toEqual(eyeOf(room, 'tablet'));
    world.goTo(placeFor('/subjects'));
    await frames(1);
    expect(room.dispose).toHaveBeenCalledTimes(1);
    expect(stage.scene.children).toContain(villa.group);
    expect(cameraAt(stage)).toEqual(eyeOf(villa, 'cutaway'));
    world.goTo(placeFor('/s/fizika'));
    await frames(2);
    expect(builders.room).toHaveBeenCalledTimes(2);
    expect(builders.villa).toHaveBeenCalledTimes(1);
  });

  test('reduced motion cuts instead of flying and stops idle animation', async () => {
    const { world, stage, villa } = setup({ reducedMotion: true });
    world.goTo(placeFor('/'));
    await flush();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor('/subjects'));
    await flush();
    expect(settled).toHaveBeenCalledWith(placeFor('/subjects'));
    expect(cameraAt(stage)).toEqual(eyeOf(villa, 'cutaway'));
    stage.tick(0.016);
    expect(villa.update).toHaveBeenCalledWith(0.016, { reducedMotion: true });
  });

  test('a missing or failing builder falls back to no world for that place', async () => {
    const { world, stage, villa, frames } = setup({ builders: { garage: () => Promise.reject(new Error('no chunk')) } });
    world.goTo(placeFor('/subjects'));
    await flush();
    const settled = vi.fn();
    world.onSettled(settled);
    world.goTo(placeFor('/garage'));
    await frames(1.2);
    expect(settled).toHaveBeenCalledWith(placeFor('/garage'));
    expect(stage.scene.children).not.toContain(villa.group);
    expect(world.anchorRect('podium')).toBeNull();
    world.goTo(placeFor('/me'));
    await frames(1.2);
    expect(settled).toHaveBeenLastCalledWith(placeFor('/me'));
  });

  test('anchorRect projects the panel onto the screen', async () => {
    const { world } = setup();
    world.goTo(placeFor(`/s/fizika/${T}/theory`));
    await flush();
    await flush();
    const rect = world.anchorRect('board');
    // 1.8 m tall at 5 m with a 42° fov: 1.8 / (2 · 5 · tan 21°) of 900 px.
    const height = (1.8 / (2 * 5 * Math.tan((21 * Math.PI) / 180))) * 900;
    expect(rect.height).toBeCloseTo(height, 0);
    expect(rect.width).toBeCloseTo((height * 3.2) / 1.8, 0);
    expect(rect.left + rect.width / 2).toBeCloseTo(800, 0);
    expect(rect.top + rect.height / 2).toBeCloseTo(450, 0);
    expect(world.anchorRect('overview')).toBeNull();
    expect(world.anchorRect('nope')).toBeNull();
  });

  test('picks navigate; the facade opens to the cutaway on any tap', async () => {
    const { world, stage, villa, onPick, frames } = setup();
    world.goTo(placeFor('/'));
    await flush();
    const click = () => stage.canvas.dispatchEvent(new MouseEvent('click', { clientX: 800, clientY: 450, bubbles: true }));
    click();
    expect(onPick).toHaveBeenLastCalledWith('/subjects');
    // The cutaway eye stands straight in front of the pick box.
    world.goTo(placeFor('/subjects'));
    await frames(1);
    click();
    expect(onPick).toHaveBeenLastCalledWith('/s/fizika');
    stage.canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 800, clientY: 450, bubbles: true }));
    expect(villa.highlight).toHaveBeenLastCalledWith(villa.picks[0].object);
    stage.canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5, bubbles: true }));
    expect(villa.highlight).toHaveBeenLastCalledWith(null);
    stage.canvas.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, bubbles: true }));
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  test('call forwards to the active builder, and waits for the scene that has the method', async () => {
    const setLook = vi.fn();
    const { world, frames } = setup({ builders: { garage: () => stubBuilder(['podium', 'wall'], { setLook }) } });
    world.goTo(placeFor('/subjects'));
    await flush();
    expect(world.call('setOpen', 1)).toBeUndefined();
    world.call('setLook', { skin: 'oltin' });
    world.goTo(placeFor('/garage'));
    await frames(1.2);
    expect(setLook).toHaveBeenCalledWith({ skin: 'oltin' });
    world.call('setLook', null);
    expect(setLook).toHaveBeenLastCalledWith(null);
  });

  test('halt and resume drive the stage', () => {
    const { world, stage } = setup();
    world.halt();
    expect(stage.halt).toHaveBeenCalled();
    world.resume();
    expect(stage.resume).toHaveBeenCalled();
  });

  test('slow frames lower the tier one step; the next scene is built lighter', async () => {
    const { world, stage, builders, frames } = setup({ tier: 'high' });
    expect(stage.renderer.setPixelRatio).toHaveBeenLastCalledWith(Math.min(window.devicePixelRatio || 1, 2));
    world.goTo(placeFor('/subjects'));
    await drain();
    expect(builders.villa.mock.calls[0][0].quality).toEqual({ tier: 'high', density: 1, shadows: 2048, texture: 1 });
    await frames(3.2, 0.05);
    expect(world.tier).toBe('mid');
    // The renderer's probe fires in the same slow stretch: shadows go off, no second step.
    stage.opts.onSlow();
    expect(world.tier).toBe('mid');
    expect(stage.renderer.shadowMap.enabled).toBe(false);
    // A fast stretch ends it; a new slow stretch lowers one more step.
    await frames(0.5, 0.016);
    await frames(3.2, 0.05);
    expect(world.tier).toBe('low');
    world.goTo(placeFor('/s/fizika'));
    await frames(2);
    expect(builders.room.mock.calls[0][0].quality).toEqual({ tier: 'low', density: 0.4, shadows: 0, texture: 0.5 });
  });

  test('a lost context disposes the world and swaps has-world for no-world', async () => {
    const onLost = vi.fn();
    const { world, stage, villa, host } = setup({ onLost });
    world.goTo(placeFor('/'));
    await flush();
    stage.opts.onLost();
    expect(document.body.classList.contains('has-world')).toBe(false);
    expect(document.body.classList.contains('no-world')).toBe(true);
    expect(villa.dispose).toHaveBeenCalled();
    expect(stage.dispose).toHaveBeenCalled();
    expect(onLost).toHaveBeenCalled();
    expect(host.isConnected).toBe(true);
    world.goTo(placeFor('/subjects'));
    expect(world.anchorRect('cutaway')).toBeNull();
  });

  test('a language change relabels the scenes', async () => {
    const { world, villa, i18n } = setup();
    world.goTo(placeFor('/'));
    await flush();
    i18n.setLang('uz');
    expect(villa.relabel).toHaveBeenCalledWith(i18n);
  });
});

// ---------------------------------------------------------------- panels

describe('attachPanel', () => {
  const i18n = createI18n({ ru, uz, en, de }, 'en');
  const fakeWorld = (rect) => {
    const listeners = new Set();
    return {
      anchorRect: vi.fn(() => rect),
      onSettled: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
      settle: (place) => [...listeners].forEach((fn) => fn(place)),
      count: () => listeners.size,
    };
  };
  const page = () => {
    const outlet = document.createElement('main');
    outlet.innerHTML = '<section class="view"><div class="card"><p class="eyebrow">Hi</p><h1>Subjects</h1><p class="lead">Pick one</p><p>More</p><a class="btn btn-primary" href="/x">Go</a></div><ul class="list"><li>A</li></ul></section>';
    document.body.append(outlet);
    return outlet;
  };
  beforeEach(() => {
    document.body.innerHTML = '';
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1600 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
  });

  test('a board docks on its anchor once the flight has settled', () => {
    const outlet = page();
    const world = fakeWorld({ left: 100, top: 50, width: 1200, height: 675 });
    const place = placeFor(`/s/fizika/${T}/theory`);
    attachPanel(outlet, world, place, { i18n });
    expect(outlet.dataset.panel).toBe('board');
    expect(outlet.dataset.dock).toBe('flying');
    world.settle(placeFor('/subjects'));
    expect(outlet.dataset.dock).toBe('flying');
    world.settle(place);
    expect(outlet.dataset.dock).toBe('docked');
    expect(world.anchorRect).toHaveBeenCalledWith('board');
    expect(outlet.style.getPropertyValue('--panel-x')).toBe('100px');
    expect(outlet.style.getPropertyValue('--panel-y')).toBe('50px');
    expect(outlet.style.getPropertyValue('--panel-w')).toBe('1200px');
    expect(outlet.style.getPropertyValue('--panel-h')).toBe('675px');
    expect(outlet.querySelector('.world-back').getAttribute('href')).toBe('/subjects');
    expect(outlet.querySelector('.world-back').textContent).toBe(en['world.backToVilla']);
    // A board smaller than a comfortable page grows round its middle (900 × 520 at most).
    world.anchorRect.mockReturnValue({ left: 10, top: 20, width: 800, height: 450 });
    window.dispatchEvent(new Event('resize'));
    expect(outlet.style.getPropertyValue('--panel-w')).toBe('900px');
    expect(outlet.style.getPropertyValue('--panel-h')).toBe('520px');
  });

  test('no rect leaves the page free on screen; a new page drops the old listeners', () => {
    const outlet = page();
    const world = fakeWorld(null);
    const place = placeFor('/cards');
    attachPanel(outlet, world, place, { i18n });
    world.settle(place);
    expect(outlet.dataset.panel).toBe('table');
    expect(outlet.dataset.dock).toBe('free');
    expect(outlet.style.getPropertyValue('--panel-x')).toBe('');
    attachPanel(outlet, world, placeFor('/me'), { i18n });
    expect(world.count()).toBe(1);
    expect(outlet.querySelectorAll('.world-bar')).toHaveLength(1);
  });

  test('the caption shows the heading and lead with a toggle to the full page', () => {
    const outlet = page();
    const world = fakeWorld(null);
    attachPanel(outlet, world, placeFor('/subjects'), { i18n });
    expect(outlet.dataset.panel).toBe('caption');
    expect(outlet.dataset.sheet).toBe('closed');
    const hidden = [...outlet.querySelectorAll('[data-caption-hide]')].map((el) => el.textContent);
    expect(hidden).toEqual(['More', 'A']);
    const toggle = outlet.querySelector('.world-toggle');
    expect(toggle.textContent).toBe(en['world.showList']);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(outlet.id);
    toggle.click();
    expect(outlet.dataset.sheet).toBe('open');
    expect(toggle.textContent).toBe(en['world.hideList']);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(outlet.querySelector('.world-back')).toBeNull();
  });

  test('the garage and a subject trail take the right half of a wide screen', () => {
    for (const path of ['/garage', '/s/fizika']) {
      const outlet = page();
      const world = fakeWorld({ left: 10, top: 10, width: 500, height: 300 });
      const place = placeFor(path);
      attachPanel(outlet, world, place, { i18n });
      world.settle(place);
      expect(outlet.dataset.dock, path).toBe('half');
      expect(outlet.style.getPropertyValue('--panel-w'), path).toBe('');
    }
  });

  test('/play and detach leave a plain page', () => {
    const outlet = page();
    const world = fakeWorld(null);
    attachPanel(outlet, world, placeFor('/subjects'), { i18n });
    attachPanel(outlet, world, placeFor('/play'), { i18n });
    expect(outlet.dataset.panel).toBe('none');
    expect(outlet.querySelector('.world-bar')).toBeNull();
    expect(outlet.querySelector('[data-caption-hide]')).toBeNull();
    attachPanel(outlet, world, placeFor('/subjects'), { i18n });
    detachPanel(outlet);
    expect(outlet.dataset.panel).toBeUndefined();
    expect(outlet.querySelector('.world-bar, [data-caption-hide]')).toBeNull();
    expect(world.count()).toBe(0);
  });

  test('every world key exists in all four languages', () => {
    for (const key of ['world.showList', 'world.hideList', 'world.backToVilla']) {
      for (const dict of [ru, uz, en, de]) expect(typeof dict[key], key).toBe('string');
    }
  });
});

// ---------------------------------------------------------------- main.js and home

describe('main.js wiring', () => {
  let app;
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 } }));
    document.body.innerHTML = '<div id="app"></div>';
    document.body.className = '';
    window.history.replaceState({}, '', '/subjects');
  });
  afterEach(() => app?.router.stop());

  test('without WebGL there is no world: body.no-world and the pages render as before', async () => {
    app = await bootstrap();
    expect(document.body.classList.contains('no-world')).toBe(true);
    expect(document.body.classList.contains('has-world')).toBe(false);
    expect(app.world).toBeNull();
    const outlet = document.getElementById('outlet');
    expect(outlet.querySelector('h1')).not.toBeNull();
    expect(outlet.dataset.panel).toBeUndefined();
    expect(document.querySelector('.world-host')).toBeNull();
  });

  test('with a world: goTo follows the router, picks navigate, ctx.world reaches the views', async () => {
    const world = { goTo: vi.fn(), anchorRect: () => null, onSettled: () => () => {}, call: vi.fn(), halt: vi.fn(), resume: vi.fn(), dispose: vi.fn() };
    let opts;
    app = await bootstrap({
      makeWorld: (host, o) => {
        opts = o;
        expect(host.isConnected).toBe(true);
        return world;
      },
    });
    expect(document.body.classList.contains('has-world')).toBe(true);
    expect(app.world).toBe(world);
    expect(world.goTo).toHaveBeenLastCalledWith(placeFor('/subjects'));
    expect(document.getElementById('outlet').dataset.panel).toBe('caption');
    expect(document.getElementById('app').firstElementChild.classList.contains('world-host')).toBe(true);
    await opts.onPick('/me');
    expect(window.location.pathname).toBe('/me');
    expect(world.goTo).toHaveBeenLastCalledWith(placeFor('/me'));
    opts.onLost();
    expect(app.world).toBeNull();
    expect(document.querySelector('.world-host')).toBeNull();
    expect(document.getElementById('outlet').dataset.panel).toBeUndefined();
  });

  test('/play halts the world and leaving resumes it', () => {
    const world = { goTo: vi.fn(), anchorRect: () => null, onSettled: () => () => {}, halt: vi.fn(), resume: vi.fn() };
    const outlet = document.createElement('main');
    const i18n = createI18n({ ru, uz, en, de }, 'ru');
    syncWorld({ world, outlet, path: '/play', doc: document, i18n });
    expect(world.halt).toHaveBeenCalledTimes(1);
    expect(world.goTo).not.toHaveBeenCalled();
    expect(document.body.classList.contains('world-off')).toBe(true);
    syncWorld({ world, outlet, path: '/garage', doc: document, i18n });
    expect(world.resume).toHaveBeenCalledTimes(1);
    expect(world.goTo).toHaveBeenCalledWith(placeFor('/garage'));
    expect(document.body.classList.contains('world-off')).toBe(false);
  });
});

describe('home with a world', () => {
  let getContext;
  let renderHome;
  let unmountHome;
  beforeEach(async () => {
    heroScene.createHeroScene.mockClear();
    // Pretend WebGL exists, so only ctx.world can keep the hero scene away. hasWebGL asks once
    // per document and the boot tests above already got "no": fresh modules ask again.
    getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({}));
    window.matchMedia ??= () => ({ matches: false });
    vi.resetModules();
    ({ render: renderHome, unmount: unmountHome } = await import('../../src/views/home.js'));
  });
  afterEach(() => {
    unmountHome();
    getContext.mockRestore();
  });
  const ctx = (extra) => ({ store: createStore(initialState()), i18n: createI18n({ ru, uz }, 'ru'), content: {}, ...extra });

  test('the world shows the facade, so home mounts no hero scene of its own', async () => {
    await renderHome(ctx({ world: { call() {} } }));
    await flush();
    await flush();
    expect(heroScene.createHeroScene).not.toHaveBeenCalled();
  });

  test('without a world home keeps its hero scene', async () => {
    await renderHome(ctx());
    await vi.waitFor(() => expect(heroScene.createHeroScene).toHaveBeenCalled());
  });
});
