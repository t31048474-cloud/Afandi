// The Los Angeles run in 3D: the burning city, turns at crossroads and the tsunami, driven
// through a mocked stage (jsdom has no WebGL) with the real city and wave inside.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { EXITS, turnFor, segmentFor } from '../../src/game/route.js';
import { createLAWorld } from '../../src/game/la-world.js';
import { createTsunami, WAVE_HEIGHT } from '../../src/game/tsunami.js';

const stage = vi.hoisted(() => ({ tick: null, world: null, wave: null }));
vi.mock('../../src/three/renderer.js', () => ({
  createStage: () => ({
    scene: (stage.scene = new THREE.Scene()),
    camera: (stage.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400)),
    start(fn) {
      stage.tick = fn;
    },
    halt() {
      stage.halted = true;
    },
    resume() {
      stage.halted = false;
    },
    dispose() {},
  }),
}));
vi.mock('../../src/three/donkey.js', () => ({
  createDonkey: () => ({ group: new THREE.Group(), update() {}, dispose() {} }),
}));
// The real city and wave, with spies on what the driver asks of them.
vi.mock('../../src/game/la-world.js', async (importOriginal) => {
  const mod = await importOriginal();
  return {
    ...mod,
    createLAWorld(...args) {
      const world = mod.createLAWorld(...args);
      for (const k of ['turn', 'showCrossroad', 'showBeach', 'dispose']) vi.spyOn(world, k);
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
      for (const k of ['start', 'jumpOver', 'crash', 'dispose']) vi.spyOn(wave, k);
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

const labels = [{ letter: 'A', text: '1' }, { letter: 'B', text: '2' }, { letter: 'C', text: '3' }];
const frames = (n) => {
  for (let i = 0; i < n; i++) stage.tick(0.05);
};
const drive = async (options = {}) => {
  const { createSceneDriver } = await import('../../src/game/scene.js');
  return createSceneDriver(document.createElement('div'), { equipped: {}, ...options });
};
const waveMesh = () => stage.scene.getObjectByName('tsunami');

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(fakeContext);
});
afterEach(() => vi.restoreAllMocks());

describe('the route', () => {
  test('three exits turn left, go straight and turn right', () => {
    expect(EXITS).toEqual(['left', 'straight', 'right']);
    expect(EXITS.map((_, i) => turnFor(i))).toEqual([-1, 0, 1]);
  });

  test('each kind of question has its own stretch of road', () => {
    expect(segmentFor('gates')).toBe('street');
    expect(segmentFor('crossroad')).toBe('crossroad');
    expect(segmentFor('tsunami')).toBe('beach');
  });
});

describe('the city', () => {
  const meteors = (quality) => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality });
    world.update(10, 0.05);
    const count = scene.getObjectByName('meteors').count;
    world.dispose();
    return count;
  };

  test('the low tier drops at most two meteors at a time, the high tier up to six', () => {
    expect(meteors('low')).toBeLessThanOrEqual(2);
    expect(meteors('high')).toBeGreaterThan(2);
    expect(meteors('high')).toBeLessThanOrEqual(6);
  });

  test('the whole city stays well inside the draw-call budget', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'high' });
    world.update(10, 0.05);
    let draws = 0;
    scene.traverseVisible((obj) => {
      if (obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) draws += 1;
    });
    expect(draws).toBeLessThanOrEqual(150);
    world.dispose();
  });

  // Where each shown instance of a street mesh stands in the world, by index.
  const placed = (scene, name) => {
    const city = scene.getObjectByName('city');
    city.updateMatrixWorld(true);
    const mesh = city.getObjectByName(name);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const out = new Map();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      if (m.elements[5] === 0) continue;
      p.setFromMatrixPosition(m.premultiply(mesh.matrixWorld));
      out.set(i, p.clone());
    }
    return out;
  };

  test('a turn yaws the city onto the new street, then the path is straight again without a jump', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    const city = scene.getObjectByName('city');
    world.update(0, 0.05);
    world.showCrossroad(-40);
    expect(scene.getObjectByName('crossroad').visible).toBe(false);
    world.update(40, 0.05);
    expect(scene.getObjectByName('crossroad').visible).toBe(true);
    world.turn(-1, 0.6);
    for (let i = 1; i <= 40; i++) world.update(40 + i * 0.75, 0.05);
    expect(city.rotation.y).toBeCloseTo(-Math.PI / 2);
    world.update(40 + 31.9, 0);
    const before = placed(scene, 'buildings');
    world.update(40 + 32.1, 0);
    expect(city.rotation.y).toBe(0);
    const after = placed(scene, 'buildings');
    let ahead = 0;
    for (const [i, p] of after) {
      if (p.z > 0) continue;
      ahead += 1;
      expect(before.get(i)?.distanceTo(p) ?? Infinity).toBeLessThan(0.5);
    }
    expect(ahead).toBeGreaterThan(5);
    // The crossroad itself trails behind until it is out of sight, then goes.
    const crossroads = () => scene.getObjectsByProperty('name', 'crossroad').filter((g) => g.visible);
    expect(crossroads()).toHaveLength(1);
    for (let d = 80; d < 260; d += 10) world.update(d, 0.05);
    expect(crossroads()).toHaveLength(0);
    world.dispose();
  });

  test('the beach replaces the street ahead and the street comes back after it', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    world.update(0, 0.05);
    world.showBeach(true);
    world.update(60, 0.5);
    expect(scene.getObjectByName('beach').visible).toBe(true);
    expect(scene.getObjectByName('ocean').visible).toBe(true);
    const onSand = [...placed(scene, 'buildings').values()].filter((p) => p.z < 0 && p.z > -100);
    expect(onSand).toHaveLength(0);
    world.showBeach(false);
    for (let d = 60; d < 400; d += 10) world.update(d, 0.1);
    expect(scene.getObjectByName('beach').visible).toBe(false);
    expect(scene.getObjectByName('ocean').visible).toBe(false);
    expect([...placed(scene, 'buildings').values()].filter((p) => p.z < 0).length).toBeGreaterThan(5);
    world.dispose();
  });

  const boxOf = (scene, name) => {
    scene.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(scene.getObjectByName(name));
  };

  test('on the beach the sand ends where the sea begins, and the shore comes close enough to see', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    world.update(0, 0.05);
    world.showBeach(true);
    let d = 0;
    let shore = -Infinity;
    for (; d <= 90; d += 1.5) {
      world.update(d, 0.1);
      expect(scene.getObjectByName('ocean').visible).toBe(true);
      // Ahead is -z: the sand's far edge stops at the sea's near edge, it never covers the sea.
      expect(boxOf(scene, 'beach').min.z).toBeGreaterThanOrEqual(boxOf(scene, 'ocean').max.z - 0.01);
      shore = boxOf(scene, 'ocean').max.z;
    }
    // The street's fog closes in 150 from the camera; the shore stays well inside that.
    expect(shore).toBeGreaterThan(-60);
    // When the beach ends the sea goes and the sand runs on to the street, with no bare ground between.
    world.showBeach(false);
    for (let i = 0; i < 30; i++) world.update((d += 1.5), 0.1);
    expect(scene.getObjectByName('ocean').visible).toBe(false);
    const sand = boxOf(scene, 'beach');
    const tiles = [...placed(scene, 'roads').values()].filter((p) => p.z < sand.max.z);
    expect(tiles.length).toBeGreaterThan(0);
    const firstTileEdge = Math.max(...tiles.map((p) => p.z)) + 6;
    expect(sand.min.z).toBeLessThanOrEqual(firstTileEdge + 0.01);
    world.dispose();
  });

  // The beach opened at a few points along the palm avenue (palm pairs stand 15.6 apart),
  // then the donkey runs at the sea for 120 while the wave comes in.
  const onTheBeach = (check) => {
    for (const start of [0, 4, 9, 13]) {
      const scene = new THREE.Scene();
      const world = createLAWorld(scene, { quality: 'mid' });
      world.update(start, 0.05);
      world.showBeach(true);
      for (let d = start; d <= start + 120; d += 1.5) {
        world.update(d, 0.1);
        check(scene, d - start);
      }
      world.dispose();
    }
  };

  test('on the beach no palm stands in the sea', () => {
    let ahead = 0;
    onTheBeach((scene, run) => {
      expect(scene.getObjectByName('ocean').visible).toBe(true);
      // Ahead is -z, and the sea's near edge is the shore.
      const shore = boxOf(scene, 'ocean').max.z;
      const palms = [...placed(scene, 'palms').values()];
      if (run === 0) ahead += palms.filter((p) => p.z < 0).length;
      // For the half second the sand comes up (0.1 s a frame), palms past the shore sink
      // into it as the sea fades in; once it is up none stands in the sea.
      if (run >= 6) for (const p of palms) expect(p.z).toBeGreaterThanOrEqual(shore);
    });
    // The avenue still runs down to the sand: the palms are not simply all gone.
    expect(ahead).toBeGreaterThan(0);
  });

  test('on the beach no palm rises out of the surf as the donkey runs at the shore', () => {
    let shown = null;
    onTheBeach((scene, run) => {
      const now = new Set(placed(scene, 'palms').keys());
      if (run > 0) for (const i of now) expect(shown.has(i)).toBe(true);
      shown = now;
    });
  });

  test('the sea has a lighter haze of its own, so it reads where the street is lost in smoke', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    scene.getObjectByName('ocean').material.onBeforeCompile(shader);
    expect(shader.vertexShader).not.toBe(vertexShader);
    expect(shader.fragmentShader).not.toContain('#include <fog_fragment>');
    const [near, far] = shader.fragmentShader.match(/smoothstep\(\s*([\d.]+),\s*([\d.]+),\s*vFogDepth\s*\)/).slice(1).map(Number);
    const sea = (depth) => THREE.MathUtils.smoothstep(depth, near, far);
    const street = (depth) => THREE.MathUtils.smoothstep(depth, scene.fog.near, scene.fog.far);
    // The shore 40 ahead of the donkey is 53 from the camera; the wave rises 138 ahead.
    expect(sea(53)).toBeLessThan(0.1);
    expect(sea(151)).toBeLessThan(street(151));
    expect(sea(151)).toBeLessThan(0.7);
    world.dispose();
  });

  // Where each shown instance stands and how far it reaches along the street (local z).
  const spans = (scene, name) => {
    const city = scene.getObjectByName('city');
    city.updateMatrixWorld(true);
    const mesh = city.getObjectByName(name);
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const half = (mesh.geometry.boundingBox.max.z - mesh.geometry.boundingBox.min.z) / 2;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const out = [];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      if (m.elements[5] === 0) continue;
      m.premultiply(mesh.matrixWorld).decompose(p, q, s);
      out.push({ z: p.z, half: half * s.z });
    }
    return out;
  };

  test('overpasses cross over the boulevard, and no building stands in their way', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    let seen = 0;
    for (let d = 0; d < 160; d += 8) {
      world.update(d, 0.05);
      const decks = spans(scene, 'overpasses');
      seen += decks.filter((o) => o.z < 0 && o.z > -140).length;
      for (const o of decks) {
        for (const b of spans(scene, 'buildings')) expect(Math.abs(b.z - o.z)).toBeGreaterThanOrEqual(o.half + b.half - 0.01);
      }
    }
    expect(seen).toBeGreaterThan(0);
    world.dispose();
  });

  // World boxes of each shown instance.
  const boxes = (mesh) => {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const m = new THREE.Matrix4();
    const out = [];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      if (m.elements[0] === 0 && m.elements[5] === 0) continue;
      out.push(mesh.geometry.boundingBox.clone().applyMatrix4(m.premultiply(mesh.matrixWorld)));
    }
    return out;
  };

  test('a crossroad ahead keeps overpasses off its side streets, wherever it comes up', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    const city = scene.getObjectByName('city');
    world.update(0, 0.05);
    scene.updateMatrixWorld(true);
    const [first] = boxes(city.getObjectByName('overpasses'));
    const deckZ = first.getCenter(new THREE.Vector3()).z;
    let checked = 0;
    // A junction from just past the deck to well beyond it, the run going up to each one.
    for (let beyond = 14; beyond <= 60; beyond += 3) {
      world.update(0, 0.05);
      world.showCrossroad(deckZ - beyond);
      for (let d = 0; d < beyond - deckZ - 2; d += 2) {
        world.update(d, 0.05);
        scene.updateMatrixWorld(true);
        const junction = scene.getObjectsByProperty('name', 'crossroad').find((g) => g.visible);
        const corners = boxes(junction.children.find((c) => c.isInstancedMesh));
        for (const deck of boxes(city.getObjectByName('overpasses'))) {
          checked += 1;
          for (const b of corners) expect(deck.intersectsBox(b)).toBe(false);
        }
      }
      world.showCrossroad(null);
    }
    expect(checked).toBeGreaterThan(50);
    world.dispose();
  });

  test.each([-1, 1])('through a turn (%s) and back to straight, no overpass stands over a building', (dir) => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    const city = scene.getObjectByName('city');
    let checked = 0;
    for (const start of [0, 39, 78, 117]) {
      world.update(start, 0.05);
      world.showCrossroad(-90);
      let d = start;
      for (; d < start + 90; d += 1.5) world.update(d, 0.05);
      world.turn(dir, 0.6);
      for (let i = 0; i < 120; i++) {
        world.update((d += 1.5), 0.05);
        // Boxes only fit while the city stands square (not mid-yaw).
        const yaw = city.rotation.y;
        if (Math.abs(Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2) - yaw) > 1e-6) continue;
        scene.updateMatrixWorld(true);
        const solids = [];
        city.traverseVisible((o) => {
          if (o.isInstancedMesh && (o.name === 'buildings' || o.parent?.name === 'crossroad')) solids.push(...boxes(o));
        });
        for (const deck of boxes(city.getObjectByName('overpasses'))) {
          checked += 1;
          for (const b of solids) {
            const size = deck.clone().intersect(b).getSize(new THREE.Vector3());
            expect(Math.min(size.x, size.z)).toBeLessThan(0.05);
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
    world.dispose();
  });

  test('the hill sign reads AFANDI', () => {
    const scene = new THREE.Scene();
    const world = createLAWorld(scene, { quality: 'mid' });
    expect(scene.getObjectByName('hill-sign').userData.text).toBe('AFANDI');
    world.dispose();
  });
});

describe('the wave', () => {
  // How many spray drops are in the air a moment after the wave is answered.
  const sprayAfter = (quality, answer) => {
    const scene = new THREE.Scene();
    const wave = createTsunami(scene, { quality });
    wave.start(2);
    wave.update(0.5);
    answer(wave);
    for (let i = 0; i < 10; i++) wave.update(0.05);
    const spray = scene.getObjectByName('spray');
    const m = new THREE.Matrix4();
    let shown = 0;
    for (let i = 0; i < spray.count; i++) {
      spray.getMatrixAt(i, m);
      if (m.elements[0] !== 0) shown += 1;
    }
    wave.dispose();
    return { shown, count: spray.count };
  };

  test.each(['high', 'mid', 'low'])('a crash throws the whole burst of spray on %s', (quality) => {
    const { shown, count } = sprayAfter(quality, (wave) => wave.crash());
    expect(count).toBeGreaterThan(0);
    expect(shown).toBe(count);
  });

  test.each(['high', 'mid', 'low'])('a jump throws a burst of spray off the crest on %s', (quality) => {
    const { shown, count } = sprayAfter(quality, (wave) => wave.jumpOver());
    expect(shown).toBeGreaterThanOrEqual(Math.ceil(count * 0.3));
  });

  test('the spray scales with the tier: low throws at most a third of what high does', () => {
    const pool = (quality) => {
      const scene = new THREE.Scene();
      const wave = createTsunami(scene, { quality });
      const n = scene.getObjectByName('spray').count;
      wave.dispose();
      return n;
    };
    expect(pool('high')).toBeGreaterThanOrEqual(150);
    expect(pool('mid')).toBeLessThan(pool('high'));
    expect(pool('mid')).toBeGreaterThan(pool('low'));
    expect(pool('low')).toBeLessThanOrEqual(pool('high') / 3);
  });

  test('spray streams off the crest while the wave comes in', () => {
    const scene = new THREE.Scene();
    const wave = createTsunami(scene, { quality: 'mid' });
    wave.start(6);
    for (let i = 0; i < 40; i++) wave.update(0.05);
    const spray = scene.getObjectByName('spray');
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let high = 0;
    for (let i = 0; i < spray.count; i++) {
      spray.getMatrixAt(i, m);
      if (m.elements[0] === 0) continue;
      p.setFromMatrixPosition(m);
      if (p.y > WAVE_HEIGHT * 0.6) high += 1;
    }
    expect(spray.visible).toBe(true);
    expect(high).toBeGreaterThan(spray.count * 0.2);
    wave.dispose();
  });

  test('dispose lets go of the wave, its spray and the foam flash', () => {
    const scene = new THREE.Scene();
    const wave = createTsunami(scene, { quality: 'high' });
    const names = ['tsunami', 'spray', 'splash'];
    const owned = new Set();
    for (const name of names) {
      scene.getObjectByName(name).traverse((o) => {
        if (o.geometry) owned.add(o.geometry);
        if (o.material) owned.add(o.material);
      });
    }
    const spies = [...owned].map((item) => vi.spyOn(item, 'dispose'));
    wave.dispose();
    for (const name of names) expect(scene.getObjectByName(name)).toBeUndefined();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });
});

describe('the closed test on screen', () => {
  const donkeyOf = () => stage.scene.children.find((c) => c.isGroup && c.name === 'donkey');
  const splash = () => stage.scene.getObjectByName('splash');
  const ndcY = (y, z) => {
    stage.camera.updateMatrixWorld();
    return new THREE.Vector3(0, y, z).project(stage.camera).y;
  };
  const pitch = () => {
    stage.camera.updateMatrixWorld();
    return Math.asin(stage.camera.getWorldDirection(new THREE.Vector3()).y);
  };
  // The camera is never under the water: the wave stands lower than it where it is.
  const dry = () => stage.wave.coverAt(stage.camera.position.z) < stage.camera.position.y - 0.3;
  const untilCrash = () => {
    for (let i = 0; i < 400 && !stage.wave.crash.mock.calls.length; i++) frames(1);
  };

  // The answer card covers the bottom of the screen: about 15% at 1280×720, 25% at 375×812.
  test.each([
    [1280, 720, 0.15],
    [375, 812, 0.25],
  ])('at %i×%i the wave is up within a second, huge, held in frame above the card, and the camera tilts back after', async (w, h, card) => {
    const driver = await drive({ quality: 'mid' });
    stage.camera.aspect = w / h;
    stage.camera.updateProjectionMatrix();
    frames(10);
    const street = pitch();
    const seconds = 10;
    driver.startTsunami(seconds, () => driver.effect('wave'));
    const cardTop = -1 + 2 * card;
    let elapsed = 0;
    for (const share of [0.1, 0.2, 0.6, 0.9]) {
      for (; elapsed < share * seconds - 1e-6; elapsed += 0.05) frames(1);
      const { y, z } = stage.wave.crest;
      const top = ndcY(y, z);
      // The crest stays clear of the question at the top and well above the card.
      expect(top).toBeLessThan(0.75);
      expect(top).toBeGreaterThan(cardTop + 0.5);
      // A wall that fills a good share of the screen above the card.
      expect(top - Math.max(ndcY(0, z), cardTop)).toBeGreaterThan(0.3);
      expect(dry()).toBe(true);
    }
    expect(stage.wave.crest.y - stage.camera.position.y).toBeGreaterThan(12);
    expect(pitch()).toBeGreaterThan(street + 0.1);
    untilCrash();
    frames(40);
    expect(waveMesh().visible).toBe(false);
    expect(Math.abs(pitch() - street)).toBeLessThan(0.03);
    driver.dispose();
  });

  test.each([0.2, 0.6, 0.9])('a right answer at %s of the countdown: a slow-motion leap over the crest, the camera with the donkey', async (share) => {
    const driver = await drive({ quality: 'mid' });
    const seconds = 5;
    const arrive = vi.fn();
    driver.startTsunami(seconds, arrive);
    frames(Math.round((share * seconds) / 0.05));
    driver.effect('jump');
    let air = 0;
    let over = 0;
    let camTop = 0;
    let lastZ = -Infinity;
    for (let i = 0; i < 40; i++) {
      frames(1);
      const y = donkeyOf().position.y;
      if (y > 0.01) air += 0.05;
      const crest = stage.wave.crest;
      // The moment the crest comes under the donkey, the donkey is above it.
      if (crest && lastZ < 0 && crest.z >= 0) over = y - crest.y;
      if (crest) lastZ = crest.z;
      camTop = Math.max(camTop, stage.camera.position.y);
      if (stage.wave.active) expect(dry()).toBe(true);
    }
    expect(over).toBeGreaterThan(1);
    expect(air).toBeGreaterThanOrEqual(0.6);
    expect(air).toBeLessThanOrEqual(0.95);
    expect(camTop).toBeGreaterThan(WAVE_HEIGHT);
    expect(waveMesh().visible).toBe(false);
    expect(donkeyOf().position.y).toBe(0);
    expect(arrive).not.toHaveBeenCalled();
    driver.dispose();
  });

  test('under reduced motion the leap is shorter', async () => {
    const driver = await drive({ quality: 'mid', reducedMotion: true });
    driver.startTsunami(5, vi.fn());
    frames(20);
    driver.effect('jump');
    let air = 0;
    for (let i = 0; i < 40; i++) {
      frames(1);
      if (donkeyOf().position.y > 0.01) air += 0.05;
    }
    expect(air).toBeGreaterThan(0.3);
    expect(air).toBeLessThanOrEqual(0.65);
    expect(waveMesh().visible).toBe(false);
    driver.dispose();
  });

  test.each([
    ['a wrong answer', 0.3, false],
    ['a timeout', 1, false],
    ['a timeout under reduced motion', 1, true],
  ])('%s: the wave breaks over the camera in foam, and within 0.6 s the water is gone', async (_name, share, reducedMotion) => {
    const driver = await drive({ quality: 'mid', reducedMotion });
    const seconds = 4;
    driver.startTsunami(seconds, () => driver.effect('wave'));
    if (share < 1) {
      frames(Math.round((share * seconds) / 0.05));
      driver.effect('wave');
    } else untilCrash();
    expect(stage.wave.crash).toHaveBeenCalledTimes(1);
    let peak = 0;
    let solid = 0;
    const xs = new Set();
    for (let i = 0; i < 12; i++) {
      frames(1);
      const flash = splash().visible ? splash().material.uniforms.uFlash.value : 0;
      peak = Math.max(peak, flash);
      if (flash > 0.5) solid += 1;
      xs.add(stage.camera.position.x);
      if (stage.wave.active) expect(dry()).toBe(true);
    }
    // A white foam flash, never a flat screen for long; then the water drains away.
    expect(peak).toBeGreaterThan(0.6);
    expect(solid * 0.05).toBeLessThanOrEqual(0.3);
    expect(splash().visible).toBe(false);
    expect(waveMesh().visible).toBe(false);
    if (reducedMotion) expect([...xs]).toEqual([0]);
    else expect(xs.size).toBeGreaterThan(3);
    frames(2);
    expect(stage.world.showBeach).toHaveBeenLastCalledWith(false);
    driver.dispose();
  });

  test('a pause freezes the wave and its spray in the air', async () => {
    const driver = await drive({ quality: 'mid' });
    driver.startTsunami(4, vi.fn());
    frames(30);
    driver.pause();
    const spray = stage.scene.getObjectByName('spray');
    const before = Array.from(spray.instanceMatrix.array);
    const z = waveMesh().position.z;
    const time = waveMesh().children[0].material.uniforms.uTime.value;
    frames(40);
    expect(before.some((v, i) => i % 16 === 0 && v !== 0)).toBe(true);
    expect(Array.from(spray.instanceMatrix.array)).toEqual(before);
    expect(waveMesh().position.z).toBe(z);
    expect(waveMesh().children[0].material.uniforms.uTime.value).toBe(time);
    driver.resume();
    frames(2);
    expect(Array.from(spray.instanceMatrix.array)).not.toEqual(before);
    driver.dispose();
  });

  test('the city with the wave, its spray and the flash stays inside the draw-call budget on high', async () => {
    const driver = await drive({ quality: 'high' });
    driver.startTsunami(2, () => driver.effect('wave'));
    untilCrash();
    let most = 0;
    for (let i = 0; i < 12; i++) {
      frames(1);
      let draws = 0;
      stage.scene.traverseVisible((obj) => {
        if (obj.isMesh || obj.isSprite || obj.isPoints || obj.isLine) draws += 1;
      });
      most = Math.max(most, draws);
    }
    expect(most).toBeLessThanOrEqual(200);
    driver.dispose();
  });
});

describe('the scene driver in the city', () => {
  test('a crossroad: steering left takes the left exit after the time, and the city turns left', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startCrossroad(labels, 1, arrive);
    driver.move(-1);
    frames(19);
    expect(arrive).not.toHaveBeenCalled();
    frames(2);
    expect(arrive).toHaveBeenCalledWith(0);
    expect(stage.world.turn).toHaveBeenCalledWith(-1, 0.6);
    driver.dispose();
  });

  test('choosing an exit hurries the donkey to the crossroad, straight on means no turn', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startCrossroad(labels, 6, arrive);
    frames(2);
    driver.choose(1);
    frames(18);
    expect(arrive).toHaveBeenCalledWith(1);
    expect(stage.world.turn).toHaveBeenCalledWith(0, 0.6);
    driver.dispose();
  });

  test('a boost through a crossroad runs straight on without an answer', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startCrossroad(labels, 2, arrive);
    frames(5);
    driver.skip();
    frames(60);
    expect(arrive).not.toHaveBeenCalled();
    expect(stage.world.turn).not.toHaveBeenCalledWith(-1, expect.anything());
    expect(stage.world.turn).not.toHaveBeenCalledWith(1, expect.anything());
    driver.dispose();
  });

  test('the tsunami reaches the donkey at the time given, not before', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startTsunami(2, arrive);
    expect(stage.world.showBeach).toHaveBeenCalledWith(true);
    expect(stage.wave.start).toHaveBeenCalledWith(2);
    frames(39);
    expect(arrive).not.toHaveBeenCalled();
    expect(waveMesh().visible).toBe(true);
    frames(2);
    expect(arrive).toHaveBeenCalledTimes(1);
    driver.dispose();
  });

  test('a pause freezes the wave, and it carries on from where it stopped', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startTsunami(2, arrive);
    frames(20);
    driver.pause();
    const z = waveMesh().position.z;
    frames(200);
    expect(arrive).not.toHaveBeenCalled();
    expect(waveMesh().position.z).toBe(z);
    driver.resume();
    frames(19);
    expect(arrive).not.toHaveBeenCalled();
    frames(2);
    expect(arrive).toHaveBeenCalledTimes(1);
    driver.dispose();
  });

  test('a jump arcs the donkey over the crest and the wave is gone within a second', async () => {
    const driver = await drive();
    driver.startTsunami(1, () => driver.effect('jump'));
    frames(21);
    expect(stage.wave.jumpOver).toHaveBeenCalled();
    let top = 0;
    for (let i = 0; i < 20; i++) {
      frames(1);
      top = Math.max(top, stage.scene.children.find((c) => c.isGroup && c.name === 'donkey').position.y);
    }
    expect(top).toBeGreaterThan(3);
    expect(waveMesh().visible).toBe(false);
    driver.dispose();
  });

  test('a jump is frozen by a pause too', async () => {
    const driver = await drive();
    driver.startTsunami(1, () => driver.effect('jump'));
    frames(23);
    driver.pause();
    frames(100);
    expect(waveMesh().visible).toBe(true);
    driver.resume();
    frames(20);
    expect(waveMesh().visible).toBe(false);
    driver.dispose();
  });

  test('an answer on the card before the wave arrives: the jump ends the wave, no arrival follows', async () => {
    const driver = await drive();
    const arrive = vi.fn();
    driver.startTsunami(6, arrive);
    frames(30);
    driver.effect('jump');
    frames(20);
    expect(waveMesh().visible).toBe(false);
    frames(200);
    expect(arrive).not.toHaveBeenCalled();
    driver.dispose();
  });

  test('a wrong answer: the wave crashes over the donkey and shakes the screen', async () => {
    const driver = await drive();
    driver.startTsunami(1, () => driver.effect('wave'));
    frames(21);
    expect(stage.wave.crash).toHaveBeenCalled();
    const before = stage.camera.position.x;
    frames(2);
    expect(stage.camera.position.x).not.toBe(before);
    frames(40);
    expect(waveMesh().visible).toBe(false);
    expect(stage.world.showBeach).toHaveBeenLastCalledWith(false);
    driver.dispose();
  });

  test('dispose lets go of the city and the wave', async () => {
    const driver = await drive();
    driver.dispose();
    expect(stage.world.dispose).toHaveBeenCalledTimes(1);
    expect(stage.wave.dispose).toHaveBeenCalledTimes(1);
  });

  test('the quality tier reaches the city: low means at most two meteors', async () => {
    const driver = await drive({ quality: 'low' });
    frames(4);
    expect(stage.scene.getObjectByName('meteors').count).toBeLessThanOrEqual(2);
    driver.dispose();
  });
});
