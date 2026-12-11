// Fix round G5b: the LA scene driver — road coins, the beach after the wave, the clock below
// 20 fps, the wave after a turn, the phone framing and the stage options per tier. Driven
// through a mocked stage (jsdom has no WebGL) with the real city and wave inside.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';

const stage = vi.hoisted(() => ({ tick: null, world: null, wave: null, options: null, renderer: null }));
vi.mock('../../src/three/renderer.js', () => ({
  createStage: (host, options) => {
    stage.options = options;
    stage.renderer = { setPixelRatio: vi.fn(), compile() {}, getContext: () => null };
    return {
      scene: (stage.scene = new THREE.Scene()),
      camera: (stage.camera = new THREE.PerspectiveCamera(options?.fov ?? 52, 1, 0.1, 400)),
      renderer: stage.renderer,
      start(fn) {
        stage.tick = fn;
      },
      halt() {},
      resume() {},
      dispose() {},
    };
  },
}));
vi.mock('../../src/three/donkey.js', () => ({
  createDonkey: () => ({ group: new THREE.Group(), update() {}, dispose() {} }),
}));
const gpu = vi.hoisted(() => ({ name: '' }));
vi.mock('../../src/ui/webgl.js', () => ({ hasWebGL: () => true, probeGpu: () => gpu.name }));
vi.mock('../../src/game/la-world.js', async (importOriginal) => {
  const mod = await importOriginal();
  return {
    ...mod,
    createLAWorld(...args) {
      const world = mod.createLAWorld(...args);
      for (const k of ['turn', 'showCrossroad', 'showBeach']) vi.spyOn(world, k);
      return (stage.world = world);
    },
  };
});
vi.mock('../../src/game/tsunami.js', async (importOriginal) => {
  const mod = await importOriginal();
  return {
    ...mod,
    createTsunami(...args) {
      const wave = mod.createTsunami(...args);
      for (const k of ['start', 'jumpOver', 'crash']) vi.spyOn(wave, k);
      return (stage.wave = wave);
    },
  };
});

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

const labels = [{ letter: 'A', text: '1' }, { letter: 'B', text: '2' }, { letter: 'C', text: '3' }];
const DT = 0.05;
const frames = (n) => {
  for (let i = 0; i < n; i++) stage.tick(DT);
};
const drive = async (options = {}) => {
  const { createSceneDriver } = await import('../../src/game/scene.js');
  return createSceneDriver(document.createElement('div'), { equipped: {}, quality: 'mid', ...options });
};
const city = () => stage.scene.getObjectByName('city');
const waveMesh = () => stage.scene.getObjectByName('tsunami');
const donkey = () => stage.scene.getObjectByName('donkey');

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('road coins (game I1)', () => {
  test('a run of arches collects road coins: a row is laid while the arches are far and survives the next gate', async () => {
    // The coin row's lane is random: hold it on the middle lane, where the donkey runs.
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const onCoin = vi.fn();
    const driver = await drive({ onCoin });
    for (let gate = 0; gate < 8; gate++) {
      let arrived = false;
      driver.startGate(labels, 8, () => (arrived = true));
      for (let i = 0; i < 400 && !arrived; i++) frames(1);
      expect(arrived).toBe(true);
      driver.effect('correct');
      frames(7); // the 350 ms between two questions
    }
    expect(onCoin.mock.calls.length).toBeGreaterThan(0);
    driver.dispose();
  });
});

// Each corner block's footprint lies off the sand's rectangle (a unit plane in its own frame).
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

describe('a crossroad after the wave (ledger 1, game M3)', () => {
  test('a boost on the wave: the crossroad that follows while the leap still plays stands off the sand', async () => {
    const driver = await drive();
    driver.startTsunami(8, vi.fn());
    frames(40);
    // A boost leaps the wave; the next question comes 350 ms later, while the leap still plays.
    driver.skip();
    frames(7);
    expect(stage.wave.active).toBe(true);
    stage.world.showBeach.mockClear();
    driver.startCrossroad(labels, 8, vi.fn());
    expect(stage.world.showBeach).toHaveBeenCalledWith(false);
    let worst = 0;
    for (let i = 0; i < 150; i++) {
      frames(1);
      worst = Math.max(worst, cornersOnSand(stage.scene));
    }
    expect(worst).toBe(0);
    driver.dispose();
  });

  test('a gate during the leap closes the beach too', async () => {
    const driver = await drive();
    driver.startTsunami(8, vi.fn());
    frames(40);
    driver.effect('jump');
    frames(7);
    expect(stage.wave.active).toBe(true);
    stage.world.showBeach.mockClear();
    driver.startGate(labels, 8, vi.fn());
    expect(stage.world.showBeach).toHaveBeenCalledWith(false);
    driver.dispose();
  });
});

describe('the clock below 20 fps (game M4)', () => {
  // The stage caps a frame at 0.05 s and passes the uncapped 0.1 s beside it: at 10 fps the
  // wall clock (and the HUD) runs twice as fast as the capped frames.
  const tenFps = () => (n) => {
    for (let i = 0; i < n; i++) stage.tick(DT, 0.1);
  };

  test.each([
    ['arches', (d, arrive) => d.startGate(labels, 2, arrive)],
    ['a crossroad', (d, arrive) => d.startCrossroad(labels, 2, arrive)],
    ['the wave', (d, arrive) => d.startTsunami(2, arrive)],
  ])('%s arrive when the HUD says, not when the capped frames add up', async (_name, start) => {
    const slow = tenFps();
    const driver = await drive();
    const arrive = vi.fn();
    start(driver, arrive);
    slow(19);
    expect(arrive).not.toHaveBeenCalled();
    slow(2);
    expect(arrive).toHaveBeenCalledTimes(1);
    driver.dispose();
  });

  test('a pause does not count: the question carries on with the time it had left', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startGate(labels, 2, arrive);
    for (let i = 0; i < 10; i++) stage.tick(DT, 0.1);
    driver.pause();
    for (let i = 0; i < 50; i++) stage.tick(DT, 0.1);
    driver.resume();
    for (let i = 0; i < 9; i++) stage.tick(DT, 0.1);
    expect(arrive).not.toHaveBeenCalled();
    for (let i = 0; i < 2; i++) stage.tick(DT, 0.1);
    expect(arrive).toHaveBeenCalledTimes(1);
    driver.dispose();
  });

  test('a hand-driven frame that stalls in real time changes nothing: only the seconds the stage passes count', async () => {
    // The real clock jumps a second a frame (a busy test worker); the stage passes no uncapped
    // time, so each frame is its 0.05 s and a 2 s question arrives on the 40th.
    let now = performance.now();
    vi.spyOn(performance, 'now').mockImplementation(() => (now += 1000));
    const driver = await drive();
    const arrive = vi.fn();
    driver.startGate(labels, 2, arrive);
    frames(39);
    expect(arrive).not.toHaveBeenCalled();
    frames(2);
    expect(arrive).toHaveBeenCalledTimes(1);
    driver.dispose();
  });
});

describe('the wave after a crossroad (visual I6)', () => {
  // Demo order: the crossroad, then 350 ms later the tsunami, while the city still yaws.
  async function turnThenWave(seconds = 8) {
    const driver = await drive();
    driver.startCrossroad(labels, 2, vi.fn());
    driver.move(-1);
    let i = 0;
    for (; i < 60 && !stage.world.turn.mock.calls.length; i++) frames(1);
    expect(stage.world.turn).toHaveBeenCalledWith(-1, 0.6);
    frames(7);
    const arrive = vi.fn();
    driver.startTsunami(seconds, arrive);
    return { driver, arrive };
  }
  // The city stands square: turned onto the new street, or straight again once the junction is behind.
  const settled = () => {
    const yaw = city().rotation.y;
    return Math.abs(Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2) - yaw) < 1e-6;
  };

  test('the wave and the beach come up only once the turn has settled, and the wave still arrives on time', async () => {
    const { driver, arrive } = await turnThenWave(8);
    expect(settled()).toBe(false);
    let shownTurning = 0;
    let n = 0;
    for (; n < 200 && !arrive.mock.calls.length; n++) {
      frames(1);
      if (waveMesh().visible && !settled()) shownTurning += 1;
    }
    expect(shownTurning).toBe(0);
    // 8 s at 0.05 s a frame: the clock is the question's, not the wave's.
    expect(n).toBeGreaterThanOrEqual(159);
    expect(n).toBeLessThanOrEqual(161);
    driver.dispose();
  });

  test.each([
    ['a right answer', (d) => d.effect('jump'), 'jumpOver'],
    ['a boost', (d) => d.skip(), 'jumpOver'],
    ['a wrong answer', (d) => d.effect('wave'), 'crash'],
  ])('%s before the wave is up: the beach and the wave still wait for the turn, then it plays out', async (_name, answer, outcome) => {
    const { driver, arrive } = await turnThenWave(8);
    stage.world.showBeach.mockClear();
    answer(driver);
    let midYaw = 0;
    let top = 0;
    let fall = 0; // the most the donkey drops in one frame while still rising to the leap's peak
    let last = donkey().position.y;
    for (let i = 0; i < 60; i++) {
      const turning = stage.world.turning;
      if (turning && (stage.world.showBeach.mock.calls.some(([on]) => on) || waveMesh().visible)) midYaw += 1;
      frames(1);
      const y = donkey().position.y;
      if (top < 3 || y >= top) fall = Math.max(fall, last - y);
      top = Math.max(top, y);
      last = y;
    }
    expect(midYaw).toBe(0);
    if (outcome === 'jumpOver') expect(fall).toBeLessThan(0.05);
    expect(stage.world.showBeach).toHaveBeenCalledWith(true);
    expect(stage.wave[outcome]).toHaveBeenCalled();
    if (outcome === 'jumpOver') expect(top).toBeGreaterThan(3);
    expect(waveMesh().visible).toBe(false);
    frames(200);
    expect(arrive).not.toHaveBeenCalled();
    driver.dispose();
  });
});

describe('road coins come in (review minor 4)', () => {
  // Road coins are the only cylinders standing straight in the scene that cast shadows.
  const roadCoins = () => stage.scene.children.filter((c) => c.isMesh && c.castShadow && c.geometry.type === 'CylinderGeometry');

  // The sizes of a row from the frame it shows up: the smallest coin each frame.
  const nextRow = () => {
    const sizes = [];
    for (let i = 0; i < 200 && sizes.length < 6; i++) {
      frames(1);
      const shown = roadCoins().filter((c) => c.visible);
      if (shown.length) sizes.push(Math.min(...shown.map((c) => c.scale.x)));
      else if (sizes.length) break;
    }
    return sizes;
  };

  test('each new row grows in over about 0.2 s instead of popping up 24 m ahead', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const driver = await drive();
    driver.startGate(labels, 8, vi.fn());
    for (const row of [1, 2]) {
      const sizes = nextRow();
      expect(sizes.length, `row ${row}`).toBeGreaterThan(4);
      expect(sizes[0]).toBeLessThan(0.5);
      // Four frames (0.2 s) on, the whole row stands at full size.
      expect(sizes[4]).toBeCloseTo(1, 5);
      // The row is collected or passes; the next gate lays the next one.
      for (let i = 0; i < 200 && roadCoins().some((c) => c.visible); i++) frames(1);
      driver.startGate(labels, 8, vi.fn());
    }
    driver.dispose();
  });
});

describe('the street on a phone held upright (visual I7)', () => {
  const ndc = (x, y, z) => {
    stage.camera.updateMatrixWorld();
    return new THREE.Vector3(x, y, z).project(stage.camera);
  };
  const aspect = (w, h) => {
    stage.camera.aspect = w / h;
    stage.camera.updateProjectionMatrix();
  };
  // The arches' outer pylons stand this far out from the middle of an outer lane.
  const ARCH_HALF = 1.42;
  // The answer arches: the scene's unnamed groups (the city, the wave and the donkey are named).
  const arches = () => stage.scene.children.filter((c) => c.isGroup && c.visible && c.name === '');

  test('at 375×812 the three arches fit across the screen as they reach the donkey, and he stays above the card', async () => {
    const driver = await drive();
    aspect(375, 812);
    frames(5);
    driver.startGate(labels, 4, vi.fn());
    let checked = 0;
    for (let i = 0; i < 80; i++) {
      frames(1);
      const z = arches()[0]?.position.z;
      if (z === undefined || z < -8) continue;
      checked += 1;
      // The outer pylons of the left and right arches, at the foot and at the top.
      for (const y of [0, 4.6]) {
        expect(Math.abs(ndc(-2.6 - ARCH_HALF, y, z).x)).toBeLessThanOrEqual(1.02);
        expect(Math.abs(ndc(2.6 + ARCH_HALF, y, z).x)).toBeLessThanOrEqual(1.02);
      }
      // The donkey's back stands above the answer card (the bottom quarter of the screen).
      const back = ndc(donkey().position.x, 1, 0);
      expect(back.y).toBeGreaterThan(-0.5);
      expect(Math.abs(back.x)).toBeLessThan(1);
    }
    expect(checked).toBeGreaterThan(5);
    driver.dispose();
  });

  test('at 375×812 the crossroad signs leave the donkey in view', async () => {
    const driver = await drive();
    aspect(375, 812);
    frames(5);
    driver.startCrossroad(labels, 4, vi.fn());
    let checked = 0;
    for (let i = 0; i < 80; i++) {
      frames(1);
      const z = arches()[1]?.position.z;
      if (z === undefined || z < -10) continue;
      checked += 1;
      for (const y of [0, 4.6]) {
        expect(Math.abs(ndc(-3 - ARCH_HALF, y, z).x)).toBeLessThanOrEqual(1.05);
        expect(Math.abs(ndc(3 + ARCH_HALF, y, z).x)).toBeLessThanOrEqual(1.05);
      }
      expect(ndc(donkey().position.x, 1, 0).y).toBeGreaterThan(-0.5);
    }
    expect(checked).toBeGreaterThan(3);
    driver.dispose();
  });

  test('on a wide screen the street camera stands where it always did', async () => {
    const driver = await drive();
    aspect(1280, 720);
    frames(20);
    expect(stage.camera.position.y).toBeCloseTo(5.8, 3);
    expect(stage.camera.position.z).toBeCloseTo(11.5, 3);
    driver.dispose();
  });
});

describe('the stage per tier (perf I2)', () => {
  test.each([
    ['low', false, 1],
    ['mid', true, 1.5],
    ['high', true, 1.5],
  ])('on %s: antialias %s, pixel ratio at most %s', async (quality, antialias, dpr) => {
    vi.stubGlobal('devicePixelRatio', 3);
    const driver = await drive({ quality });
    expect(stage.options.antialias).toBe(antialias);
    expect(stage.renderer.setPixelRatio).toHaveBeenCalled();
    expect(stage.renderer.setPixelRatio.mock.lastCall[0]).toBeLessThanOrEqual(dpr);
    driver.dispose();
  });

  test('with no tier given the GPU is probed before the stage: an old Intel HD starts on low', async () => {
    gpu.name = 'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)';
    const driver = await drive({ quality: undefined });
    expect(stage.options.antialias).toBe(false);
    expect(stage.scene.getObjectByName('meteors').count).toBeLessThanOrEqual(2);
    gpu.name = '';
    driver.dispose();
  });
});

describe('a wave after a boost at a crossroad (review round 2, minor 1)', () => {
  const sandBox = () => {
    stage.scene.updateMatrixWorld(true);
    const sand = stage.scene.getObjectByName('beach');
    return sand.visible ? new THREE.Box3().setFromObject(sand) : null;
  };
  // Street items that spring up close round the camera (z -14..12): hidden (or not drawn) on
  // the frame before, standing on this one. Items running into that window as the donkey runs
  // were standing already, further ahead, so they do not count.
  const standing = new Map();
  const popIns = () => {
    stage.scene.updateMatrixWorld(true);
    const m = new THREE.Matrix4();
    let n = 0;
    for (const mesh of city().children) {
      if (!mesh.isInstancedMesh) continue;
      const was = standing.get(mesh) ?? new Uint8Array(mesh.count);
      const now = new Uint8Array(mesh.count);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        m.premultiply(mesh.matrixWorld);
        const e = m.elements;
        now[i] = mesh.visible && Math.hypot(e[4], e[5], e[6]) > 0.05 ? 1 : 0;
        if (now[i] && !was[i] && standing.has(mesh) && e[14] > -14 && e[14] < 12) n += 1;
      }
      standing.set(mesh, now);
    }
    return n;
  };

  test.each([
    [1, 5],
    [1, 6],
    [0.85, 5],
  ])('speed ×%s, %s s questions: the sand never leaves under the donkey, and he is on the sand when the wave comes', async (speedMul, seconds) => {
    const driver = await drive({ speedMul });
    frames(20);
    driver.startTsunami(seconds, vi.fn());
    frames(20);
    driver.effect('jump');
    frames(18);
    let gateDone = false;
    driver.startGate(labels, seconds, () => (gateDone = true));
    driver.choose(1);
    for (let i = 0; i < 400 && !gateDone; i++) frames(1);
    frames(7);
    driver.startCrossroad(labels, seconds, vi.fn());
    frames(Math.round((0.2 * seconds) / DT));
    driver.skip();
    frames(7);
    const sandBefore = sandBox();
    popIns();
    let arrived = false;
    driver.startTsunami(seconds, () => (arrived = true));
    frames(1);
    // Across the frame the tsunami is asked for: no sand pulled from under the donkey, no
    // street springing up round the camera.
    const sandAfter = sandBox();
    if (sandBefore && sandBefore.max.z > -1) {
      expect(sandAfter).not.toBeNull();
      expect(Math.abs(sandAfter.max.z - sandBefore.max.z)).toBeLessThan(3);
    }
    expect(popIns()).toBe(0);
    let worst = 0;
    for (let i = 0; i < 400 && !arrived; i++) {
      frames(1);
      worst = Math.max(worst, popIns());
    }
    expect(arrived).toBe(true);
    expect(worst).toBe(0);
    // When the wave arrives the donkey (z 0) runs on sand.
    const sand = sandBox();
    expect(sand).not.toBeNull();
    expect(sand.min.z).toBeLessThan(0);
    expect(sand.max.z).toBeGreaterThan(0);
    driver.dispose();
  });
});

describe('a boosted crossroad, then the wave, frame by frame (review round 3)', () => {
  const crossroadShown = () => city().children.some((g) => g.name === 'crossroad' && g.visible);

  // The run up to the crossroad: in demo order (an earlier wave, or none) the wave comes 350 ms
  // after the boost; in normal order a quick gate comes between.
  async function boostThenWave({ speedMul, seconds, at, wave = true, order = 'demo' }) {
    const driver = await drive({ speedMul });
    frames(20);
    if (wave) {
      driver.startTsunami(seconds, vi.fn());
      frames(20);
      driver.effect('jump');
      frames(18);
      let gateDone = false;
      driver.startGate(labels, seconds, () => (gateDone = true));
      driver.choose(1);
      for (let i = 0; i < 400 && !gateDone; i++) frames(1);
      frames(7);
    }
    driver.startCrossroad(labels, seconds, vi.fn());
    frames(Math.max(1, Math.round((at * seconds) / DT)));
    driver.skip();
    // Every frame from the boost until the wave arrives: the crossroad never blinks out, and once
    // the sand is fully up (blocks on new sand sink while it comes up) no corner block stands on it.
    let blinks = 0;
    let onSand = 0;
    const sand = stage.scene.getObjectByName('beach');
    const watch = (n) => {
      for (let i = 0; i < n; i++) {
        frames(1);
        if (!crossroadShown()) blinks += 1;
        if (sand.visible && sand.material.color.r > 0.999) onSand = Math.max(onSand, cornersOnSand(stage.scene));
      }
    };
    watch(7);
    if (order === 'normal') {
      let gateDone = false;
      driver.startGate(labels, seconds, () => (gateDone = true));
      driver.choose(1);
      for (let i = 0; i < 400 && !gateDone; i++) watch(1);
      watch(7);
    }
    let arrived = false;
    driver.startTsunami(seconds, () => (arrived = true));
    for (let i = 0; i < 400 && !arrived; i++) watch(1);
    expect(arrived).toBe(true);
    driver.dispose();
    return { blinks, onSand };
  }

  const cases = [];
  for (const speedMul of [1, 0.85]) {
    for (const seconds of [5, 8]) {
      for (const at of [0.05, 0.2, 0.5, 0.8]) cases.push([speedMul, seconds, at, true]);
    }
  }
  for (const at of [0.05, 0.2, 0.5, 0.8]) cases.push([1, 6, at, false]);
  test.each(cases)('demo order, speed ×%s, %s s, boost at %s, earlier wave %s', async (speedMul, seconds, at, wave) => {
    const { blinks, onSand } = await boostThenWave({ speedMul, seconds, at, wave });
    expect(blinks).toBe(0);
    expect(onSand).toBe(0);
  });

  test.each([
    [1, 5, 0.2],
    [0.85, 6, 0.05],
    [1, 8, 0.5],
  ])('normal order (a gate between), speed ×%s, %s s, boost at %s', async (speedMul, seconds, at) => {
    const { blinks, onSand } = await boostThenWave({ speedMul, seconds, at, wave: false, order: 'normal' });
    expect(blinks).toBe(0);
    expect(onSand).toBe(0);
  });
});
