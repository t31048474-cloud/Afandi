// Fix round G2 (world core and quality): the tier is known before the stage, builders get a
// texture scale, a turn of the phone mid-flight frames the place again, the store relays looks
// by value and progress to the scenes, /start takes no picks, a swipe up opens the façade and
// a portrait eye looks at its own target. Three.js objects are real; the renderer is a stub.
import { test, expect, vi, describe, beforeEach } from 'vitest';
import * as THREE from 'three';
import { placeFor } from '../../src/world/places.js';
import { poseFor } from '../../src/world/director.js';
import { builderQuality } from '../../src/world/quality.js';
import { createWorld } from '../../src/world/world.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';

const T = 'fiz.mech.uniform-motion';
const SUBJECTS = [{ id: 'fizika', prefix: 'fiz', name: { ru: 'Физика', uz: 'Fizika' }, color: '#1F4FA3', order: 1 }];
const INDEX = { topics: [{ id: T, title: { ru: 'Движение', uz: 'Harakat' }, grade: 7, available: true }] };
const VILLA_VIEWS = ['cutaway', 'facade', 'fizika', 'garage', 'wardrobe', 'hall', 'cards'];
const ROOM_VIEWS = ['overview', 'shelf', 'board', 'tablet', 'wall'];

const drain = async (turns = 200) => {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
};

function fakeStage(gl = null) {
  const stage = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 700),
    canvas: document.createElement('canvas'),
    renderer: { setPixelRatio: vi.fn(), shadowMap: { enabled: true }, getContext: () => gl },
    start: vi.fn((fn) => (stage.tick = fn)),
    halt: vi.fn(),
    resume: vi.fn(),
    dispose: vi.fn(),
  };
  stage.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900, x: 0, y: 0 });
  return stage;
}

// A box per view, 10 m apart along x, each eye 5 m in front; the pick box sits on the first view.
function stub(views, extra = {}) {
  const group = new THREE.Group();
  const anchors = {};
  views.forEach((view, i) => {
    const a = new THREE.Object3D();
    a.position.set(i * 10, 0, 0);
    a.userData.eye = [i * 10, 0, 5];
    if (['board', 'wall', 'tablet', 'table', 'closet'].includes(view)) a.userData.panel = { width: 3.2, height: 1.8 };
    group.add(a);
    anchors[view] = a;
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ visible: false }));
  box.position.copy(anchors[views[0]].position);
  group.add(box);
  return { group, anchors, picks: [{ object: box, path: '/s/fizika' }], update: vi.fn(), dispose: vi.fn(), ...extra };
}

function setup({ villaViews = VILLA_VIEWS, builders = {}, gl = null, ...opts } = {}) {
  const stage = fakeStage(gl);
  const host = document.createElement('div');
  document.body.append(host);
  const villa = stub(villaViews, { setOpen: vi.fn(), highlight: vi.fn() });
  const onPick = vi.fn();
  const store = createStore({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'B', grade: 7, createdAt: 1 } });
  const content = { loadSubjects: vi.fn(async () => ({ subjects: SUBJECTS })), loadSubjectIndex: vi.fn(async () => INDEX) };
  const all = { villa: vi.fn(() => villa), room: vi.fn(() => stub(ROOM_VIEWS, { setTopic: vi.fn() })), ...builders };
  const world = createWorld(host, { store, content, onPick, stage: (_, o) => ((stage.opts = o), stage), builders: all, tier: 'mid', probeGpu: () => '', ...opts });
  const frames = async (seconds, dt = 0.1) => {
    for (let i = 0; i < Math.round(seconds / dt); i += 1) {
      stage.tick(dt);
      await drain();
    }
  };
  return { world, stage, villa, onPick, store, frames, builders: all };
}

const cameraAt = (stage) => stage.camera.position.toArray().map((n) => Math.round(n * 1000) / 1000);

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.className = 'has-world';
});

// ---------------------------------------------------------------- perf I2, I3: the tier first

describe('the tier is decided before the stage is made', () => {
  const win = (search = '') => ({ navigator: { deviceMemory: 8, hardwareConcurrency: 8 }, location: { search }, devicePixelRatio: 2 });
  const RTX = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)';

  test('a software GPU: low, so no multisampling and no shadow maps', () => {
    const { world, stage } = setup({ tier: undefined, win: win(), probeGpu: () => 'Google SwiftShader' });
    expect(world.tier).toBe('low');
    expect(stage.opts).toMatchObject({ antialias: false, shadows: false, environment: false });
    expect(stage.renderer.setPixelRatio).toHaveBeenLastCalledWith(1);
  });

  test('a strong GPU: high, with antialias and shadows', () => {
    const probeGpu = vi.fn(() => RTX);
    const { world, stage } = setup({ tier: undefined, win: win(), probeGpu });
    expect(probeGpu).toHaveBeenCalledWith(document);
    expect(world.tier).toBe('high');
    expect(stage.opts).toMatchObject({ antialias: true, shadows: true, environment: false });
    expect(stage.renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5);
  });

  test('?q= and a forced tier are known before the stage too', () => {
    expect(setup({ tier: undefined, win: win('?q=low'), probeGpu: () => RTX }).stage.opts.antialias).toBe(false);
    expect(setup({ tier: 'low', win: win(), probeGpu: () => RTX }).stage.opts).toMatchObject({ antialias: false, shadows: false });
    expect(setup({ tier: 'mid', win: win(), probeGpu: () => 'Google SwiftShader' }).stage.opts).toMatchObject({ antialias: true, shadows: true });
  });

  test('without a probe result the renderer’s own context still names the GPU', () => {
    const gl = { RENDERER: 1, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 2 }), getParameter: (p) => (p === 2 ? 'Google SwiftShader' : 'WebKit WebGL') };
    const { world } = setup({ tier: undefined, win: win(), gl });
    expect(world.tier).toBe('low');
  });

  test('builders get a texture scale: half on low, full otherwise', async () => {
    expect(builderQuality('low')).toEqual({ tier: 'low', density: 0.4, shadows: 0, texture: 0.5 });
    expect(builderQuality('mid').texture).toBe(1);
    expect(builderQuality('high').texture).toBe(1);
    const { world, builders } = setup({ tier: 'low' });
    world.goTo(placeFor('/'));
    await drain();
    expect(builders.villa.mock.calls[0][0].quality).toEqual({ tier: 'low', density: 0.4, shadows: 0, texture: 0.5 });
  });
});

// ---------------------------------------------------------------- world M3

test('turning the phone during a flight frames the place again when it lands', async () => {
  const { world, stage, villa, frames } = setup();
  villa.anchors.cutaway.userData.eyePortrait = [0, 3, 12];
  world.goTo(placeFor('/'));
  await drain();
  const settled = vi.fn();
  world.onSettled(settled);
  world.goTo(placeFor('/subjects'));
  await frames(0.3);
  stage.camera.aspect = 9 / 16;
  await frames(1);
  expect(cameraAt(stage)).toEqual([0, 3, 12]);
  expect(settled).toHaveBeenLastCalledWith(placeFor('/subjects'));
});

// ---------------------------------------------------------------- world M4, M5

describe('the store reaches the scenes', () => {
  test('a look equal by value (a sync from another tab) keeps the garage preview', async () => {
    const setLook = vi.fn();
    const { world, store, frames } = setup({ builders: { garage: () => stub(['podium', 'wall'], { setLook }) } });
    world.goTo(placeFor('/garage'));
    await frames(1.2);
    setLook.mockClear();
    store.setState(() => JSON.parse(JSON.stringify(store.getState())));
    expect(setLook).not.toHaveBeenCalled();
    store.setState((s) => ({ ...s, inventory: { ...s.inventory, equipped: { ...s.inventory.equipped, head: 'hat.tubeteika' } } }));
    expect(setLook).toHaveBeenCalledTimes(1);
    expect(setLook).toHaveBeenLastCalledWith({ skin: 'oddiy', back: null, head: 'hat.tubeteika' });
  });

  test('progress and grade changes reach the room; other changes do not', async () => {
    const setProgress = vi.fn();
    const { world, store, frames } = setup({ builders: { room: () => stub(ROOM_VIEWS, { setTopic: vi.fn(), setProgress }) } });
    world.goTo(placeFor('/s/fizika'));
    await frames(1.2);
    setProgress.mockClear();
    store.setState((s) => ({ ...s, wallet: { ...s.wallet, tanga: 5 } }));
    store.setState((s) => ({ ...s, profile: { ...s.profile, playerName: 'Vali' } }));
    expect(setProgress).not.toHaveBeenCalled();
    store.setState((s) => ({ ...s, progress: { [T]: { theory: true } } }));
    expect(setProgress).toHaveBeenCalledTimes(1);
    expect(setProgress).toHaveBeenLastCalledWith(store.getState());
    store.setState((s) => ({ ...s, profile: { ...s.profile, grade: 8 } }));
    expect(setProgress).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------- spec M8, M9

describe('the façade and the sign-up sheet', () => {
  const at = (canvas, type) => canvas.dispatchEvent(new MouseEvent(type, { clientX: 800, clientY: 450, bubbles: true }));
  const touch = (canvas, type, y) => {
    const event = new Event(type, { bubbles: true });
    const point = [{ clientX: 200, clientY: y }];
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : point });
    Object.defineProperty(event, 'changedTouches', { value: point });
    canvas.dispatchEvent(event);
  };
  const swipe = (canvas, from, to) => {
    touch(canvas, 'touchstart', from);
    touch(canvas, 'touchmove', (from + to) / 2);
    touch(canvas, 'touchmove', to);
    touch(canvas, 'touchend', to);
  };

  test('/start: a tap or a hover on the house behind the form picks nothing', async () => {
    // The pick box stands right in front of the façade eye.
    const { world, stage, villa, onPick } = setup({ villaViews: ['facade', 'cutaway'] });
    world.goTo(placeFor('/start'));
    await drain();
    at(stage.canvas, 'pointermove');
    at(stage.canvas, 'click');
    expect(onPick).not.toHaveBeenCalled();
    expect(villa.highlight).not.toHaveBeenCalledWith(villa.picks[0].object);
    expect(stage.canvas.style.cursor).toBe('');
    world.goTo(placeFor('/'));
    await drain();
    at(stage.canvas, 'click');
    expect(onPick).toHaveBeenCalledWith('/subjects');
  });

  test('a swipe up on the façade opens the house, once per visit', async () => {
    const { world, stage, onPick } = setup();
    world.goTo(placeFor('/'));
    await drain();
    swipe(stage.canvas, 600, 585);
    swipe(stage.canvas, 300, 600);
    expect(onPick).not.toHaveBeenCalled();
    swipe(stage.canvas, 600, 300);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith('/subjects');
    swipe(stage.canvas, 600, 300);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  test('no swipe opens anything on /start or in the cutaway', async () => {
    const { world, stage, onPick, frames } = setup();
    world.goTo(placeFor('/start'));
    await drain();
    swipe(stage.canvas, 600, 300);
    world.goTo(placeFor('/subjects'));
    await frames(1);
    swipe(stage.canvas, 600, 300);
    expect(onPick).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------- visual I2–I4 camera part

describe('portrait framing', () => {
  const anchors = () => {
    const group = new THREE.Group();
    group.position.set(100, 0, 0);
    const facade = new THREE.Object3D();
    facade.position.set(0, 6, 0);
    facade.userData = { eye: [0, 6, 30], eyePortrait: [0, 2, 60], targetPortrait: [0, 1, 0], frame: { width: 40, height: 12 } };
    const board = new THREE.Object3D();
    board.position.set(5, 2, 0);
    board.userData = { eye: [5, 2, 3], eyePortrait: [5, 2, 8] };
    group.add(facade, board);
    group.updateMatrixWorld(true);
    return { facade, board };
  };
  const PHONE = 375 / 812;

  test('a portrait eye looks at its portrait target, with no pull-back on top', () => {
    expect(poseFor({ view: 'facade' }, anchors(), { aspect: PHONE })).toEqual({ position: [100, 2, 60], target: [100, 1, 0] });
    // Without a portrait target the anchor itself stays the target.
    expect(poseFor({ view: 'board' }, anchors(), { aspect: PHONE })).toEqual({ position: [105, 2, 8], target: [105, 2, 0] });
  });

  test('a turned group carries the portrait target with it', () => {
    const set = anchors();
    set.facade.parent.rotation.y = Math.PI / 2;
    set.facade.parent.updateMatrixWorld(true);
    const pose = poseFor({ view: 'facade' }, set, { aspect: PHONE });
    expect(pose.target.map((n) => Math.round(n * 1000) / 1000)).toEqual([100, 1, 0]);
    expect(pose.position.map((n) => Math.round(n * 1000) / 1000)).toEqual([160, 2, 0]);
  });

  test('landscape keeps the anchor as the target and the frame pull-back', () => {
    const wide = poseFor({ view: 'facade' }, anchors(), { aspect: 16 / 9 });
    expect(wide).toEqual({ position: [100, 6, 30], target: [100, 6, 0] });
    // 40 m wide on a 4:3 screen at 42°: 20 / (tan 21° · 4/3) ≈ 39.1 m away.
    const square = poseFor({ view: 'facade' }, anchors(), { aspect: 4 / 3 });
    expect(square.target).toEqual([100, 6, 0]);
    expect(square.position[2]).toBeCloseTo(20 / (Math.tan((21 * Math.PI) / 180) * (4 / 3)), 2);
  });

  test('the world frames every place with the portrait target on a phone', async () => {
    const { world, stage, villa } = setup();
    stage.camera.aspect = PHONE;
    villa.anchors.facade.userData.eyePortrait = [10, 4, 40];
    villa.anchors.facade.userData.targetPortrait = [10, -2, 0];
    world.goTo(placeFor('/'));
    await drain();
    expect(cameraAt(stage)).toEqual([10, 4, 40]);
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(stage.camera.quaternion);
    const toTarget = new THREE.Vector3(10, -2, 0).sub(stage.camera.position).normalize();
    expect(ahead.dot(toTarget)).toBeCloseTo(1, 6);
  });
});

// ---------------------------------------------------------------- visual I5 hook

// The page's panel says which surface it covers (C-panel-cover tests when); the world passes it
// to the scene and clears it as a flight sets off.
test('the scene hears which surface the page covers, and null when the camera leaves', async () => {
  const setDocked = vi.fn();
  const { world, frames } = setup({ builders: { room: () => stub(ROOM_VIEWS, { setTopic: vi.fn(), setDocked }) } });
  world.goTo(placeFor('/s/fizika/sheet'));
  await frames(1.2);
  // Arriving alone covers nothing: the page may be a sheet below the scene.
  expect(setDocked).not.toHaveBeenCalledWith('tablet');
  world.cover('tablet');
  expect(setDocked).toHaveBeenLastCalledWith('tablet');
  world.goTo(placeFor(`/s/fizika/${T}/theory`));
  expect(setDocked).toHaveBeenLastCalledWith(null);
  await frames(1.2);
  world.cover('board');
  expect(setDocked).toHaveBeenLastCalledWith('board');
  world.dispose();
  const calls = setDocked.mock.calls.length;
  world.cover('tablet');
  expect(setDocked.mock.calls.length).toBe(calls);
});

// ---------------------------------------------------------------- review minor: progress by value

test('a sync from another tab with the same progress and grade does not repaint the room', async () => {
  const setProgress = vi.fn();
  const { world, store, frames } = setup({ builders: { room: () => stub(ROOM_VIEWS, { setTopic: vi.fn(), setProgress }) } });
  world.goTo(placeFor('/s/fizika'));
  await frames(1.2);
  setProgress.mockClear();
  // persist rebuilds the whole state from storage: new objects, same values.
  store.setState(() => JSON.parse(JSON.stringify(store.getState())));
  expect(setProgress).not.toHaveBeenCalled();
  store.setState((s) => ({ ...s, progress: { [T]: { theory: true } } }));
  expect(setProgress).toHaveBeenCalledTimes(1);
  store.setState(() => JSON.parse(JSON.stringify(store.getState())));
  expect(setProgress).toHaveBeenCalledTimes(1);
  store.setState((s) => ({ ...s, profile: { ...s.profile, grade: 9 } }));
  expect(setProgress).toHaveBeenCalledTimes(2);
});
