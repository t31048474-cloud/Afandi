// A driver for play.js on one of two maps.
// - 'la', burning Los Angeles: broken chunks of an Uzbek portal fly at the donkey, creaking as
//   they come; the lane under him when they arrive is the answer. In the last moment the lane
//   is locked, the wrong arches collapse (forward, sideways or crumbling, at random) and the
//   right one holds just long enough for him to slip through. At a crossroad the lane picks
//   the street to turn into; on the beach a wave rolls in while the closed test is answered.
// - 'china', the Great Wall under siege: red archways on the walkway carry the answers the same
//   way, and burning stones lobbed by the unseen besiegers mark a lane with a red ring — the
//   donkey dodges by changing lanes. No crossroads and no beach on the wall.
import * as THREE from 'three';
import { createStage } from '../three/renderer.js';
import { createLAWorld, LANE } from './la-world.js';
import { createChinaWorld } from './china-world.js';
import { createProjectiles } from './projectiles.js';
import { createTsunami, WAVE_HEIGHT } from './tsunami.js';
import { createDonkey } from '../three/donkey.js';
import { createGateKit } from './gates.js';
import { turnFor } from './route.js';
import { qualityTier, detectDevice, QUALITY } from '../world/quality.js';
import { probeGpu } from '../ui/webgl.js';

const SPAWN_Z = -62;
const SPEED = 15;
const HURRY_SECONDS = 0.8;
const TURN_SECONDS = 0.6;
// The junction appears this far ahead, so the street runs to it at the usual speed.
const CROSS_NEAR = 40;
const CROSS_FAR = 120;
// The leap over the wave: clear of the crest, slowed in its middle.
const LEAP_SECONDS = 0.85;
const LEAP_SECONDS_REDUCED = 0.55;
const LEAP_HEIGHT = WAVE_HEIGHT * 1.12 + 4;
const SLOW_MOTION = 0.3;
const SLOW_MOTION_REDUCED = 0.6;
const IMPACT_SHAKE = 0.45;
// Cameras: down the street, and low on the beach looking up at the wave. On the beach the
// crest is held CREST_HOLD up the screen (clip space) and the lens widens to FOV_WIDE as the
// wave closes in, but the tilt never lifts the donkey below DONKEY_FLOOR (above the card).
const STREET_CAM = { y: 5.8, z: 11.5, look: 1.7 };
const BEACH_CAM = { y: 2.2, z: 17 };
const CREST_HOLD = 0.55;
const DONKEY_FLOOR = 0.6; // the donkey stays above this far down the frame (clip space)
const PITCH_MIN = 0.02;
const PITCH_MAX = 0.4;
const FOV = 52;
const FOV_WIDE = 64;
// On a phone held upright the street camera pulls back (and up, along the same line to the
// donkey) until this much road either side of the middle fits across: the outer lanes and
// their arches, so the arches never fill the screen and hide him.
const STREET_REACH = LANE + 1.6;
const MAX_DPR = 1.5;
// The stage caps a frame at 0.05 s, so below 20 fps its clock runs slow while the HUD's
// countdown keeps to the wall clock. The stage also passes the seconds a frame really took; a
// question counts both and goes by the further on. A frame counts at most this much wall time
// (a longer gap is a stall, or a hidden tab, which pauses the run anyway).
const LONGEST_FRAME = 0.5;
// Road coins: a row this far ahead, laid while the arches are still in the first quarter of
// their run, so it reaches the donkey well before they do.
const COIN_Z = -24;
const COIN_GAP = 2.4;
const COIN_EARLY = 0.25;
const COIN_GROW = 0.2; // seconds for a new row to grow in, rather than pop up in plain view
// The arches: from this far through their run the lane is locked, the wrong ones start to fall
// and the right one waits for the donkey; a fall takes FALL_SECONDS. After the donkey is
// through, what is left slides on with the road and is gone by PASS_SECONDS.
export const GATE_LOCK = 0.9;
const FALL_SECONDS = 0.9;
const HOLD_Z = 1.4; // the right arch holds until it is this far behind the donkey
const PASS_SECONDS = 0.7;
// The wall's siege: a stone at most every so often, landing this many seconds after it is shot,
// and only while an arch is still in the first part of its run (none lands on the answer).
const SHOT_GAP = [1.9, 3.3];
const SHOT_SECONDS = 1.55;
const SHOT_UNTIL = 0.55;
const HIT_SHAKE = 0.55;

// The wall has no sea: a wave that never rises keeps the driver's beach code idle.
function stillWater() {
  return { active: false, crest: null, prepare() {}, start() {}, update() {}, setAspect() {}, hurry() {}, jumpOver() {}, crash() {}, dispose() {} };
}

export const MAPS = ['la', 'china'];

// The tier comes first: it decides multisampling and the pixel ratio. play.js passes the
// villa's; without one the device picks it, as the villa does (?q= overrides it).
function tierFor(quality) {
  return quality ?? qualityTier({ ...detectDevice(globalThis.window, null), gpu: probeGpu() });
}

export function createSceneDriver(host, { map = 'la', equipped, speedMul = 1, onLost, onCoin, onHit, reducedMotion = false, quality }) {
  const tier = tierFor(quality);
  const stage = createStage(host, { fov: FOV, onLost, antialias: tier !== 'low', shadows: tier !== 'low' });
  stage.renderer?.setPixelRatio?.(Math.min(globalThis.devicePixelRatio || 1, QUALITY[tier]?.dpr ?? MAX_DPR, MAX_DPR));
  const { scene, camera } = stage;
  const wall = map === 'china';
  const world = wall ? createChinaWorld(scene, { quality: tier }) : createLAWorld(scene, { quality: tier });
  const wave = wall ? stillWater() : createTsunami(scene, { quality: tier, onImpact: () => (shake = Math.max(shake, IMPACT_SHAKE)) });
  const leapSeconds = reducedMotion ? LEAP_SECONDS_REDUCED : LEAP_SECONDS;
  const slowMotion = reducedMotion ? SLOW_MOTION_REDUCED : SLOW_MOTION;

  const donkey = createDonkey(equipped);
  donkey.group.name = 'donkey';
  scene.add(donkey.group);

  const gateKit = createGateKit({ style: wall ? 'china' : 'ruin' });
  // Two sets of three arches, used in turn: the set the donkey just passed slides on with the
  // road and finishes falling while the next question's set comes from far ahead.
  const sets = [0, 1].map(() => [gateKit.make(scene), gateKit.make(scene), gateKit.make(scene)]);
  let gates = sets[0];
  // The set that came and went: { set, t, correct }.
  let passing = null;
  let clock = 0;
  const shots = wall ? createProjectiles(scene, { laneX: (i) => laneX(i), lane: LANE }) : null;
  let shotCooldown = 2.5;
  const coinGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 24);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xf2b134, metalness: 1, roughness: 0.25, emissive: 0x6a4300 });

  // Dust kicked up by the hooves.
  const dustMap = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(150, 120, 100, 0.8)');
    g.addColorStop(1, 'rgba(150, 120, 100, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  })();
  const dust = Array.from({ length: tier === 'low' ? 10 : 18 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustMap, depthWrite: false, transparent: true, opacity: 0 }));
    scene.add(sprite);
    return { sprite, life: 0, v: new THREE.Vector3() };
  });
  let dustClock = 0;
  let dustNext = 0;
  const coins = Array.from({ length: 12 }, () => {
    const mesh = new THREE.Mesh(coinGeo, coinMat);
    mesh.visible = false;
    mesh.rotation.x = Math.PI / 2;
    scene.add(mesh);
    return { mesh, v: new THREE.Vector3(), life: 0 };
  });

  // Road coins: a short row in one lane, laid out ahead whenever no question is coming.
  // Upright, spinning about the vertical like a coin on a table, so it reads as a coin and not
  // as a stack of discs from behind.
  const roadCoins = Array.from({ length: 6 }, () => {
    const mesh = new THREE.Mesh(coinGeo, coinMat);
    mesh.visible = false;
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = true;
    scene.add(mesh);
    return { mesh, z: 0, lane: 1, live: false, age: 0 };
  });
  let coinCooldown = 1.5;
  const isLive = (c) => c.live;

  let lanes = 3;
  let lane = 1;
  let x = 0;
  let distance = 0;
  const speed = SPEED * speedMul;
  // At most one question is on its way: arches (gate), a crossroad (cross) or the wave (tide).
  let gate = null;
  let cross = null;
  let tide = null;
  // The wave was answered and is still jumping or crashing; the beach ends when it is gone.
  let settling = false;
  let leap = -1;
  let jump = 0;
  let shake = 0;
  let dash = 0;
  let beachCam = 0;
  let pitch = PITCH_MIN;
  let fov = FOV;
  // Paused: frames keep drawing the frozen city, but nothing moves and nothing arrives.
  let paused = false;
  // An answer given while the wave still waits for a turn to settle: { kind, seconds }.
  let answered = null;

  const laneX = (i) => (i - (lanes - 1) / 2) * LANE;
  const tapPoint = new THREE.Vector3();
  const streetLook = new THREE.Vector3();
  const beachLook = new THREE.Vector3();
  const mix = THREE.MathUtils.lerp;
  const { smoothstep, clamp } = THREE.MathUtils;

  function hideSet(set) {
    set.forEach((g) => {
      g.group.visible = false;
      g.reset();
      g.fallAt = -1;
    });
  }

  // Everything off the road: both sets.
  function hideGates() {
    passing = null;
    sets.forEach(hideSet);
  }

  // A new question takes the set that is not still sliding away behind the donkey.
  function freshSet() {
    const busy = passing?.set;
    gates = sets.find((set) => set !== busy) ?? sets[0];
    hideSet(gates);
    return gates;
  }

  // The lane is locked: the wrong arches start to fall, the right one waits for the donkey.
  function lockGate() {
    gate.locked = true;
    gates.forEach((g, i) => {
      g.fallAt = i < lanes && i !== gate.correct ? 0 : -1;
    });
  }

  // Falls under way, during the last of the run and after it.
  function stepFalls(set, correct, dt, through) {
    set.forEach((g, i) => {
      if (!g.group.visible) return;
      const right = i === correct;
      // The right arch goes once the donkey is through it.
      if (right && g.fallAt < 0 && through && g.group.position.z > HOLD_Z) g.fallAt = 0;
      if (g.fallAt >= 0) {
        g.fallAt += dt / (right ? FALL_SECONDS * 0.6 : FALL_SECONDS);
        g.collapse(Math.min(1, g.fallAt));
      }
    });
  }

  function placeSet(set, z) {
    set.forEach((g) => (g.group.position.z = z));
  }

  function clearRoadCoins() {
    roadCoins.forEach((c) => {
      c.live = false;
      c.mesh.visible = false;
    });
    coinCooldown = 1.2;
  }

  // Once an arch is about to arrive the donkey is committed to his lane.
  function moveTo(next) {
    if (gate?.locked) return;
    lane = Math.max(0, Math.min(lanes - 1, next));
  }

  function hurry(q) {
    if (q) q.rate = Math.max(q.rate, (1 - q.t) / HURRY_SECONDS);
  }

  const question = (seconds, arrive, more) => ({ t: 0, frames: 0, wall: 0, rate: 1 / seconds, arrive, ...more });
  // A question's progress: by the stage's (capped) frames or by the wall clock, whichever is
  // further on, so its arrival keeps to the HUD's countdown at any frame rate.
  function advance(q, dt, wall) {
    q.frames += dt * q.rate;
    q.wall += wall * q.rate;
    q.t = Math.min(1, Math.max(q.frames, q.wall));
  }

  // After a crossroad the next question may come while the city still yaws onto the new
  // street, or before the donkey is through it; the wave and the beach wait until the city is
  // ready for a beach in reach (the question's clock does not wait).
  const waitForBeach = () => world.beachReady === false;
  function raiseWave(seconds) {
    world.showBeach(true);
    wave.start(seconds);
  }

  function burst() {
    coins.forEach((c, i) => {
      const a = (i / coins.length) * Math.PI * 2;
      c.mesh.visible = true;
      c.mesh.position.set(x, 2.4 + Math.max(0, donkey.group.position.y), 0);
      c.v.set(Math.cos(a) * 3.2, 5 + (i % 3), Math.sin(a) * 2);
      c.life = 0.75;
    });
  }

  // The wave is answered: no arrival follows, the donkey leaps it or it comes down on him.
  // Answered before it is up (the city still turning), a hop or a rumble answers now; the
  // beach, the wave and the leap or the crash follow once the street stands ahead.
  function resolveWave(kind) {
    if (tide?.held) {
      answered = { kind, seconds: (1 - tide.t) / tide.rate };
      tide = null;
      if (kind === 'jump') jump = 0.5;
      else shake = Math.max(shake, 0.2);
      return true;
    }
    tide = null;
    return playOut(kind);
  }

  function playOut(kind) {
    if (!wave.active) return false;
    settling = true;
    if (kind === 'jump') {
      wave.jumpOver(leapSeconds);
      leap = 0;
    } else {
      // A rumble as the wave lunges; the shake proper comes when the lip lands (onImpact).
      wave.crash();
      shake = Math.max(shake, 0.2);
    }
    return true;
  }

  function placeCrossArches() {
    const z = -cross.ahead * (1 - cross.t);
    // The side arches lean towards their streets, so the three read as left, ahead, right.
    gates.forEach((g, i) => {
      const side = i - 1;
      g.group.position.set(laneX(i) + side * 0.4, 0, z + (side ? 1.2 : -1.5));
      g.group.rotation.y = -side * 0.32;
    });
  }

  wave.prepare?.(() => stage.renderer?.compile?.(scene, camera));

  // raw: the seconds the frame really took (a stage that passes none means dt).
  stage.start((dt, raw = dt) => {
    if (paused) return;
    const frameWall = Math.min(LONGEST_FRAME, raw);
    let slow = 1;
    if (leap >= 0) {
      leap += dt / leapSeconds;
      if (leap > 0.15 && leap < 0.85) slow = slowMotion;
      if (leap >= 1) leap = -1;
    }
    const gdt = dt * slow;
    clock += dt;

    if (cross) {
      // The street runs exactly to the junction by the time the question is due.
      const before = cross.t;
      advance(cross, gdt, frameWall * slow);
      distance += cross.ahead * (cross.t - before);
      // A boosted crossroad is passed straight on the moment the donkey reaches it, before the
      // city is asked whether a beach may come up (it may not while a crossroad is uncommitted).
      if (cross.skipped && cross.t >= 1) {
        cross = null;
        world.turn(0, 0);
      }
    } else {
      distance += gdt * speed * (dash > 0 ? 2.4 : 1);
    }
    dash = Math.max(0, dash - dt);
    world.update(distance, gdt);
    if (!waitForBeach()) {
      if (tide?.held) {
        tide.held = false;
        raiseWave((1 - tide.t) / tide.rate);
      } else if (answered) {
        const { kind, seconds } = answered;
        answered = null;
        raiseWave(seconds);
        playOut(kind);
        if (leap === 0) leap = dt / leapSeconds;
      }
    }
    wave.setAspect(camera.aspect);
    wave.update(dt, slow);
    if (settling && !wave.active) {
      settling = false;
      world.showBeach(false);
    }

    dustClock += gdt;
    if (dustClock > 0.09) {
      dustClock = 0;
      const puff = dust[dustNext++ % dust.length];
      puff.life = 0.9;
      puff.sprite.position.set(x + (Math.random() - 0.5) * 0.7, 0.15, 0.4 + Math.random() * 0.6);
      puff.v.set((Math.random() - 0.5) * 0.6, 0.5 + Math.random() * 0.4, 3 + Math.random() * 2);
    }
    for (const puff of dust) {
      if (puff.life <= 0) continue;
      puff.life -= gdt;
      puff.sprite.position.addScaledVector(puff.v, gdt);
      const age = 1 - puff.life / 0.9;
      puff.sprite.scale.setScalar(0.5 + age * 1.6);
      puff.sprite.material.opacity = Math.max(0, 0.5 * (1 - age));
    }

    x += (laneX(lane) - x) * Math.min(1, dt * 9);
    donkey.group.position.x = x;
    donkey.group.rotation.z = (x - laneX(lane)) * 0.12;
    donkey.group.rotation.y = world.heading;
    jump = Math.max(0, jump - dt);
    if (leap >= 0) {
      // A parabola over the crest, nose up on the way up and down on the way down.
      const k = Math.min(1, leap);
      donkey.group.position.y = 4 * k * (1 - k) * LEAP_HEIGHT;
      donkey.group.rotation.x = (0.5 - k) * 0.6;
    } else {
      donkey.group.position.y = jump > 0 ? Math.sin((jump / 0.5) * Math.PI) * 0.9 : 0;
      donkey.group.rotation.x = 0;
    }
    donkey.update(gdt, speed * 0.5 * slow);

    coinCooldown -= gdt;
    const quiet = (!gate || gate.t < COIN_EARLY) && !cross && !tide && !wave.active && world.heading === 0;
    if (quiet && coinCooldown <= 0 && !roadCoins.some(isLive)) {
      const coinLane = Math.floor(Math.random() * lanes);
      roadCoins.forEach((c, i) => {
        c.live = true;
        c.lane = coinLane;
        c.z = COIN_Z - i * COIN_GAP;
        c.age = 0;
        c.mesh.visible = true;
      });
      coinCooldown = 2.5;
    }
    for (const c of roadCoins) {
      if (!c.live) continue;
      c.z += gdt * speed * (dash > 0 ? 2.4 : 1);
      c.mesh.position.set(laneX(c.lane), 0.75 + Math.sin(c.z * 0.9) * 0.08, c.z);
      c.mesh.rotation.y += dt * 4;
      c.age += gdt;
      c.mesh.scale.setScalar(smoothstep(c.age, 0, COIN_GROW));
      if (c.z > -0.6 && c.z < 0.9 && c.lane === lane) {
        c.live = false;
        c.mesh.visible = false;
        onCoin?.();
      } else if (c.z > 4) {
        c.live = false;
        c.mesh.visible = false;
      }
    }

    // The set the donkey passed slides on with the road and finishes falling.
    if (passing) {
      passing.t += gdt;
      placeSet(passing.set, passing.set[0].group.position.z + gdt * speed * (dash > 0 ? 2.4 : 1));
      stepFalls(passing.set, passing.correct, gdt, true);
      if (passing.t >= PASS_SECONDS) {
        hideSet(passing.set);
        passing = null;
      }
    }

    if (gate) {
      advance(gate, gdt, frameWall * slow);
      placeSet(gates, SPAWN_Z * (1 - gate.t));
      if (!gate.locked && gate.t >= GATE_LOCK && gate.correct != null) lockGate();
      // The ruins creak as they come; the wall's archways stand firm until they are struck.
      if (!gate.locked && !wall) gates.forEach((g, i) => i < lanes && g.lean(gate.t, clock + i));
      stepFalls(gates, gate.correct, gdt, false);
      if (gate.t >= 1) {
        const { arrive, correct } = gate;
        gate = null;
        if (passing) hideSet(passing.set);
        passing = { set: gates, t: 0, correct };
        arrive(lane);
      }
    }

    // The siege on the wall: a stone now and then while no arch is close.
    if (shots) {
      const calm = (!gate || gate.t < SHOT_UNTIL) && !cross;
      shotCooldown -= gdt;
      if (calm && shotCooldown <= 0 && shots.flying < 3) {
        // Mostly at the donkey's own lane, so he has to move; sometimes beside him.
        const target = Math.random() < 0.7 ? lane : Math.floor(Math.random() * lanes);
        shots.spawn(target, SHOT_SECONDS / speedMul);
        shotCooldown = SHOT_GAP[0] + Math.random() * (SHOT_GAP[1] - SHOT_GAP[0]);
      }
      for (const landed of shots.update(gdt, { speed, x })) {
        if (landed.hit) {
          shake = Math.max(shake, HIT_SHAKE);
          jump = 0;
          onHit?.();
        } else shake = Math.max(shake, 0.12);
      }
    }

    if (cross && !cross.skipped) {
      placeCrossArches();
      if (cross.t >= 1) {
        const { arrive } = cross;
        cross = null;
        const used = gates;
        setTimeout(() => passing?.set !== used && gate === null && hideSet(used), 260);
        const exit = lane;
        world.turn(turnFor(exit), reducedMotion ? 0 : TURN_SECONDS);
        arrive(exit);
      }
    }

    if (tide) {
      advance(tide, dt, frameWall);
      // Below 20 fps the wave's own approach would fall behind its clock: keep it in step.
      if (!tide.held && tide.wall > tide.frames) wave.hurry((1 - tide.t) / tide.rate);
      if (tide.t >= 1) {
        const { arrive } = tide;
        tide = null;
        arrive();
      }
    }

    for (const c of coins) {
      if (c.life <= 0) continue;
      c.life -= dt;
      c.v.y -= 16 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      c.mesh.rotation.z += dt * 12;
      if (c.life <= 0) c.mesh.visible = false;
    }

    // On the beach the camera drops back and tilts up to keep the crest in frame; over the
    // crest it rises with the donkey and watches him.
    const onBeach = (tide && !tide.held) || wave.active ? 1 : 0;
    beachCam += (onBeach - beachCam) * (reducedMotion ? 1 : Math.min(1, dt * 3));
    shake = Math.max(0, shake - dt);
    const wobble = shake > 0 && !reducedMotion ? Math.sin(shake * 55) * shake * 1.1 : 0;
    const lift = Math.max(0, donkey.group.position.y);
    const air = leap >= 0 ? Math.sin(Math.min(1, leap) * Math.PI) : 0;
    const b = beachCam;
    const reach = Math.max(1, STREET_REACH / (STREET_CAM.z * Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * camera.aspect));
    const camY = mix(STREET_CAM.y * reach + lift * 0.75, BEACH_CAM.y + lift * 0.92, b) + wobble * 0.5;
    const camZ = mix(STREET_CAM.z * reach, BEACH_CAM.z - air * 4, b);
    camera.position.set(x * mix(0.55, 0.4, b) + wobble, camY, camZ);
    // As the wave closes in the lens widens, so the wall still fits over the donkey; the tilt
    // holds the crest high in the frame but never lifts the donkey off the bottom of it.
    let want = PITCH_MIN;
    let lens = FOV;
    const crest = wave.crest;
    if (crest) {
      lens = mix(FOV, FOV_WIDE, 1 - smoothstep(camZ - crest.z, 30, 70));
      const tan = Math.tan(THREE.MathUtils.degToRad(lens) / 2);
      const most = Math.min(PITCH_MAX, Math.atan(DONKEY_FLOOR * tan) + Math.atan2(1 - camY, camZ));
      want = clamp(Math.atan2(crest.y - camY, camZ - crest.z) - Math.atan(CREST_HOLD * tan), PITCH_MIN, Math.max(PITCH_MIN, most));
    }
    fov += (mix(FOV, lens, b) - fov) * (reducedMotion ? 1 : Math.min(1, dt * 4));
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (leap >= 0) {
      const k = Math.min(1, leap);
      want = mix(want, Math.atan2(lift + 0.3 - camY, camZ), smoothstep(k, 0, 0.2) * (1 - smoothstep(k, 0.8, 1)));
    }
    pitch += (want - pitch) * (reducedMotion ? 1 : Math.min(1, dt * (leap >= 0 ? 16 : 6)));
    streetLook.set(x * 0.35, STREET_CAM.look + lift * 0.8, -14);
    beachLook.set(x * 0.4, camY + Math.sin(pitch) * 20, camZ - Math.cos(pitch) * 20);
    camera.lookAt(streetLook.lerp(beachLook, b));
  });

  return {
    mode: 'scene',
    // A row of road coins already on its way stays: it is collected before these arches come.
    // The beach ends with the wave, or now if the question comes while the wave still plays
    // (a boost over it), so no street or crossroad stands on the sand.
    // correct: the lane of the right answer. The scene keeps it to itself until the lane is
    // locked, then lets the wrong arches fall.
    startGate(labels, seconds, onArrive, { correct = null } = {}) {
      answered = null;
      world.showBeach(false);
      freshSet();
      lanes = labels.length;
      lane = Math.min(lane, lanes - 1);
      gates.forEach((g, i) => {
        g.group.visible = i < lanes;
        if (i >= lanes) return;
        g.reset();
        // An outer arch topples outwards, away from its neighbour; the middle one never sideways.
        const outward = Math.sign(laneX(i));
        if (outward === 0 && g.fall === 'side') g.reset('forward');
        else if (outward !== 0) g.side = -outward;
        g.fallAt = -1;
        g.group.position.set(laneX(i), 0, SPAWN_Z);
        g.group.rotation.y = 0;
        g.draw(labels[i].letter, labels[i].text);
      });
      gate = question(seconds, onArrive, { correct, locked: false });
    },
    // Three answers stand at three exits; the lane at the junction is the street taken.
    startCrossroad(labels, seconds, onArrive) {
      answered = null;
      // A boosted crossroad still being run through is passed now, straight on.
      if (cross?.skipped) world.turn(0, 0);
      clearRoadCoins();
      world.showBeach(false);
      freshSet();
      lanes = Math.min(3, labels.length);
      lane = Math.min(lane, lanes - 1);
      const ahead = Math.max(CROSS_NEAR, Math.min(CROSS_FAR, speed * seconds));
      world.showCrossroad(-ahead);
      gates.forEach((g, i) => {
        g.group.visible = i < lanes;
        if (i < lanes) g.draw(labels[i].letter, labels[i].text, { sign: true });
      });
      cross = question(seconds, onArrive, { ahead });
      placeCrossArches();
    },
    // The wave reaches the donkey at the given seconds unless the card is answered first.
    startTsunami(seconds, onArrive) {
      clearRoadCoins();
      hideGates();
      settling = false;
      answered = null;
      tide = question(seconds, onArrive, { held: waitForBeach() });
      if (!tide.held) raiseWave(seconds);
    },
    move: (delta) => moveTo(lane + delta),
    // A tap steers to the lane drawn nearest to it; unlike an answer button it does not hurry
    // the question. The road is in perspective, so lanes are judged where they are drawn: at
    // the donkey and at the flying arches, not by splitting the screen into equal strips.
    steerAt(nx, ny) {
      camera.updateMatrixWorld();
      const depths = [[0, 0.6]];
      if (gate || cross) depths.push([gates[1].group.position.z, 2.2]);
      let best = lane;
      let bestDist = Infinity;
      for (let i = 0; i < lanes; i++) {
        for (const [z, y] of depths) {
          tapPoint.set(laneX(i), y, z).project(camera);
          const dx = ((tapPoint.x + 1) / 2 - nx) * camera.aspect;
          const dy = (1 - tapPoint.y) / 2 - ny;
          const dist = dx * dx + dy * dy;
          if (dist < bestDist) {
            bestDist = dist;
            best = i;
          }
        }
      }
      moveTo(best);
    },
    // An answer chosen with a key or a button commits the lane at once: the wrong arches start
    // to fall while the donkey hurries to the right one (or under a wrong one).
    choose(next) {
      moveTo(next);
      if (gate && !gate.locked && gate.correct != null) lockGate();
      hurry(gate);
      hurry(cross);
      if (tide) {
        hurry(tide);
        wave.hurry(HURRY_SECONDS);
      }
    },
    // A boost: past the arches, straight through a crossroad, or over the wave. At a crossroad
    // the donkey hurries to the junction as if he had chosen straight on (the street runs to it
    // in HURRY_SECONDS) and through it with no answer, so it is never left standing far ahead.
    skip() {
      gate = null;
      passing = null;
      if (cross && !cross.skipped) {
        cross.skipped = true;
        hurry(cross);
      }
      hideGates();
      if (tide) resolveWave('jump');
      dash = 0.7;
    },
    effect(kind) {
      if (kind === 'jump' || kind === 'wave') {
        if (!resolveWave(kind) && kind === 'wave') shake = 0.6;
      } else if (kind === 'correct') {
        if (leap < 0) jump = 0.5;
        burst();
      } else if (kind === 'wrong') {
        shake = Math.max(shake, 0.5);
      }
    },
    pause() {
      paused = true;
      stage.halt?.();
    },
    resume() {
      paused = false;
      stage.resume?.();
    },
    dispose() {
      answered = null;
      gate = null;
      cross = null;
      tide = null;
      donkey.dispose();
      shots?.dispose();
      sets.flat().forEach((g) => g.dispose());
      gateKit.dispose();
      dustMap.dispose();
      wave.dispose();
      world.dispose();
      stage.dispose();
    },
  };
}
