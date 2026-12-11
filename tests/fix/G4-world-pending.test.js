// Fix round G4 (review item 5): calls made before a scene arrives are replayed in the order they
// were last made. A scene whose two methods undo each other (here a garage stub: setLook ends any
// spotlight) must end with the last call made, not with the first call's slot keeping its place.
import { test, expect, vi } from 'vitest';
import * as THREE from 'three';
import { placeFor } from '../../src/world/places.js';
import { createWorld } from '../../src/world/world.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';

const drain = async (turns = 200) => {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
};

function fakeStage() {
  const stage = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 700),
    canvas: document.createElement('canvas'),
    renderer: { setPixelRatio: vi.fn(), shadowMap: { enabled: true }, getContext: () => null },
    start: vi.fn((fn) => (stage.tick = fn)),
    halt: vi.fn(),
    resume: vi.fn(),
    dispose: vi.fn(),
  };
  stage.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1600, height: 900, right: 1600, bottom: 900, x: 0, y: 0 });
  return stage;
}

// A scene with one anchor per view, 10 m apart, each eye 5 m in front.
function stub(views, extra = {}) {
  const group = new THREE.Group();
  const anchors = {};
  views.forEach((view, i) => {
    const a = new THREE.Object3D();
    a.position.set(i * 10, 0, 0);
    a.userData.eye = [i * 10, 0, 5];
    if (view === 'closet') a.userData.panel = { width: 1.6, height: 2 };
    group.add(a);
    anchors[view] = a;
  });
  return { group, anchors, picks: [], update: vi.fn(), dispose: vi.fn(), ...extra };
}

test('calls waiting for a scene replay in the order they were last made', async () => {
  const stage = fakeStage();
  const host = document.createElement('div');
  document.body.append(host);
  // The stub's own rule: setLook ends any spotlight.
  const log = [];
  let trying = null;
  const garage = stub(['wall', 'table'], {
    tryOn: (id) => {
      log.push(['tryOn', id]);
      trying = id;
    },
    setLook: (look) => {
      log.push(['setLook', look.skin]);
      trying = null;
    },
  });
  // What is worn in the store is the look the page asked for, so the world's own sync agrees.
  const base = initialState();
  const store = createStore({ ...base, inventory: { ...base.inventory, skins: ['oddiy', 'afandi'], equipped: { skin: 'afandi', back: null, head: null } }, profile: { playerName: 'Ali', donkeyName: 'B', grade: 7, createdAt: 1 } });
  const content = { loadSubjects: vi.fn(async () => ({ subjects: [] })), loadSubjectIndex: vi.fn(async () => ({ topics: [] })) };
  const world = createWorld(host, {
    store,
    content,
    stage: () => stage,
    builders: { villa: () => stub(['cutaway', 'facade', 'hall']), hall: () => garage },
    tier: 'mid',
    probeGpu: () => '',
  });
  world.goTo(placeFor('/subjects'));
  await drain();

  // Still in the villa, which has neither method: all three wait.
  world.call('tryOn', 'shrek');
  world.call('setLook', { skin: 'afandi', back: null, head: null });
  world.call('tryOn', 'kiber');
  world.goTo(placeFor('/me'));
  for (let i = 0; i < 20; i += 1) {
    stage.tick(0.1);
    await drain();
  }
  // The last call made wins: the spotlight on kiber, after the look.
  expect(log.at(-1)).toEqual(['tryOn', 'kiber']);
  expect(log.findIndex((e) => e[0] === 'setLook')).toBeLessThan(log.length - 1);
  expect(trying).toBe('kiber');
  world.dispose();
});
