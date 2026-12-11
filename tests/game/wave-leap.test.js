// The leap over the wave at any moment of the countdown, and the foam flash on any screen:
// driven through a mocked stage (jsdom has no WebGL) with the real city and wave inside.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { WAVE_HEIGHT } from '../../src/game/tsunami.js';

const stage = vi.hoisted(() => ({ tick: null, wave: null }));
vi.mock('../../src/three/renderer.js', () => ({
  createStage: () => ({
    scene: (stage.scene = new THREE.Scene()),
    camera: (stage.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400)),
    start(fn) {
      stage.tick = fn;
    },
    halt() {},
    resume() {},
    dispose() {},
  }),
}));
vi.mock('../../src/three/donkey.js', () => ({
  createDonkey: () => ({ group: new THREE.Group(), update() {}, dispose() {} }),
}));
vi.mock('../../src/game/tsunami.js', async (importOriginal) => {
  const mod = await importOriginal();
  return {
    ...mod,
    createTsunami(...args) {
      return (stage.wave = mod.createTsunami(...args));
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

const DT = 0.05;
const SECONDS = 5;
const frames = (n) => {
  for (let i = 0; i < n; i++) stage.tick(DT);
};
const drive = async (options = {}) => {
  const { createSceneDriver } = await import('../../src/game/scene.js');
  return createSceneDriver(document.createElement('div'), { equipped: {}, quality: 'mid', ...options });
};
const donkey = () => stage.scene.getObjectByName('donkey');
const waveMesh = () => stage.scene.getObjectByName('tsunami');
const splash = () => stage.scene.getObjectByName('splash');
const smooth = (x) => x * x * (3 - 2 * x);

// The wave rolls in for SECONDS and the card is answered right at `share` of that.
async function leapAt(share, options = {}) {
  const driver = await drive(options);
  const arrive = vi.fn();
  driver.startTsunami(SECONDS, arrive);
  frames(Math.round((share * SECONDS) / DT));
  const z0 = waveMesh().position.z;
  driver.effect('jump');
  return { driver, arrive, z0 };
}

// Frame by frame through the leap: where the donkey is against the water under him.
function watchLeap() {
  const log = [];
  for (let i = 0; i < 40; i++) {
    frames(1);
    const wave = stage.wave;
    log.push({
      y: donkey().position.y,
      z: waveMesh().position.z,
      active: wave.active,
      water: wave.coverAt(0),
      crest: wave.crest && { ...wave.crest },
      camY: stage.camera.position.y,
      camDry: wave.coverAt(stage.camera.position.z) < stage.camera.position.y - 0.3,
    });
  }
  return log;
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext);
});
afterEach(() => vi.restoreAllMocks());

describe('the leap over the wave', () => {
  test('a right answer at 0.95 of the countdown: the wave eases back and the donkey is above the crest as its front comes under him', async () => {
    const { driver, arrive, z0 } = await leapAt(0.95);
    // Before the leap the lip is already over the donkey.
    expect(stage.wave.coverAt(0)).toBeGreaterThan(WAVE_HEIGHT / 2);
    const log = watchLeap();
    // Within 0.2 s the wave has eased back out, well clear of the donkey.
    const back = Math.min(...log.slice(0, 4).map((f) => f.z));
    expect(back).toBeLessThan(z0 - 8);
    // The front comes under the donkey: by then he is higher than the crest's top.
    const front = log.find((f) => f.active && f.water > WAVE_HEIGHT / 2);
    expect(front).toBeDefined();
    expect(front.y).toBeGreaterThan(front.crest.y);
    // And no frame has him in the water, nor the camera.
    for (const f of log.filter((f) => f.active)) {
      if (f.water > 1) expect(f.y).toBeGreaterThan(f.water);
      expect(f.camDry).toBe(true);
    }
    // The camera rises over the crest with him; then the wave is gone and he is down.
    expect(Math.max(...log.map((f) => f.camY))).toBeGreaterThan(WAVE_HEIGHT);
    expect(waveMesh().visible).toBe(false);
    expect(donkey().position.y).toBe(0);
    expect(arrive).not.toHaveBeenCalled();
    driver.dispose();
  });

  test.each([0.1, 0.3, 0.6, 0.75, 0.85, 0.9, 0.99])('a right answer at %s of the countdown clears the water all the way over', async (share) => {
    const { driver } = await leapAt(share);
    const log = watchLeap();
    const wet = log.filter((f) => f.active && f.water > 1);
    expect(wet.length).toBeGreaterThan(3);
    for (const f of wet) expect(f.y).toBeGreaterThan(f.water);
    // The crest itself passes under him with room to spare.
    let lastZ = -Infinity;
    let over = null;
    for (const f of log) {
      if (f.crest && lastZ < 0 && f.crest.z >= 0) over = f.y - f.crest.y;
      if (f.crest) lastZ = f.crest.z;
    }
    expect(over).toBeGreaterThan(1);
    expect(waveMesh().visible).toBe(false);
    driver.dispose();
  });

  test.each([0.2, 0.5])('a right answer on time (%s of the countdown) leaps exactly as before', async (share) => {
    const { driver, z0 } = await leapAt(share);
    const height = WAVE_HEIGHT * 1.12 + 4;
    for (let n = 1; n * DT < 0.85 * 0.5 - 1e-9; n++) {
      frames(1);
      const k = (n * DT) / 0.85;
      // The crest runs in from where it stood to stand under the donkey at the top of the arc.
      expect(waveMesh().position.z).toBeCloseTo(z0 * (1 - smooth(k / 0.5)), 6);
      expect(donkey().position.y).toBeCloseTo(4 * k * (1 - k) * height, 6);
    }
    frames(20);
    expect(waveMesh().visible).toBe(false);
    driver.dispose();
  });

  test('a pause in a late leap freezes the wave and the donkey, and it carries on from there', async () => {
    const { driver, arrive } = await leapAt(0.95);
    frames(2);
    driver.pause();
    const z = waveMesh().position.z;
    const y = donkey().position.y;
    frames(100);
    expect(waveMesh().position.z).toBe(z);
    expect(donkey().position.y).toBe(y);
    expect(waveMesh().visible).toBe(true);
    driver.resume();
    frames(20);
    expect(waveMesh().visible).toBe(false);
    expect(arrive).not.toHaveBeenCalled();
    driver.dispose();
  });

  test('under reduced motion a late leap is shorter and still clears the water', async () => {
    const airOf = async (reducedMotion) => {
      const { driver } = await leapAt(0.95, { reducedMotion });
      const log = watchLeap();
      for (const f of log.filter((f) => f.active && f.water > 1)) expect(f.y).toBeGreaterThan(f.water);
      expect(waveMesh().visible).toBe(false);
      driver.dispose();
      return log.filter((f) => f.y > 0.01).length * DT;
    };
    const reduced = await airOf(true);
    const full = await airOf(false);
    expect(reduced).toBeGreaterThan(0.3);
    expect(reduced).toBeLessThanOrEqual(0.65);
    expect(reduced).toBeLessThan(full);
  });
});

describe('the foam flash over the lens', () => {
  test('its pattern is drawn for the screen it is on: the aspect follows a phone held upright and turned', async () => {
    const driver = await drive();
    const aspect = () => splash().material.uniforms.uAspect.value;
    expect(splash().material.fragmentShader).toMatch(/uAspect/);
    stage.camera.aspect = 375 / 812;
    frames(1);
    expect(aspect()).toBeCloseTo(375 / 812, 6);
    // Over a crash too: the wave breaks on a portrait screen and the flash keeps its shape.
    driver.startTsunami(1, () => driver.effect('wave'));
    frames(30);
    expect(aspect()).toBeCloseTo(375 / 812, 6);
    stage.camera.aspect = 812 / 375;
    frames(1);
    expect(aspect()).toBeCloseTo(812 / 375, 6);
    driver.dispose();
  });
});
