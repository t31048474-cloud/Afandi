// The wave of the closed test: a curling wall of water rises out of the sea and rolls in at
// the donkey; its approach is the question's clock. A right answer and the donkey leaps the
// crest in slow motion while the wave collapses behind him; a wrong one (or the time running
// out) and the lip comes down over the camera in foam and spray, then the water drains away.
import * as THREE from 'three';

export const WAVE_HEIGHT = 27;
const H = WAVE_HEIGHT;
const WIDTH = 360;
const HALF = WIDTH / 2;
const BEND = 0.0009; // the front bows back towards its ends, so it reads as one long wave
const LIP = 14.6; // the lip of the curl runs this far ahead of the crest
const PEAK = 2.5; // the highest point of the profile, ahead of the wave's origin
const SWELL = 1.11; // the most the wave swells along its length (the vertex shader's swell)
const START = 52; // how far beyond that the wave rises
const RISE = 1.0; // seconds to rise out of the sea
const LEAP = 0.85; // seconds for a leap over the crest (the driver passes its own)
// A leap with the wave still farther out than CLEAR_Z (an answer by about 0.6 of the countdown)
// rises clear in front of the lip as it is. A later one finds the lip over the donkey: the wave
// eases back in RECOIL seconds onto the run in from RECOIL_Z, from where the arc is above the
// crest's top by the time the front comes under the donkey.
const CLEAR_Z = -34;
const RECOIL_Z = -48;
const RECOIL = 0.18;
const DRIFT = 8; // how far the crest rolls on under the donkey while it collapses
const THROW = 7; // how far the lip falls forward as it breaks
const SWAY = 2.5; // how far the lip runs ahead or lags along the wave (the vertex shader's 0.9 + 1.6)
const DROP = 0.5 * H; // and how far down
const SINK = 5; // the drained wave sinks this far under the sand and the sea
const IMPACT_Z = -LIP * 0.55; // where the crest stands when the lip comes down on the donkey
const DRAIN = 0.32; // seconds for the water to drain after the impact
const FLASH = 0.32; // seconds of white foam over the lens
const SPRAY = { high: 240, mid: 150, low: 72 };
const NEAR = { high: 14, mid: 10, low: 5 }; // drops thrown at the lens in a crash
const MESH = { high: { rows: 84, face: 28, cols: 128 }, mid: { rows: 64, face: 22, cols: 96 }, low: { rows: 40, face: 14, cols: 56 } };

// Profiles: (z, height as a share of H, foam, thinness, light). The back runs from far out
// at sea over the crest into the curl; the face from its foot on the sand up into the tube,
// which the lip keeps in shadow.
const BACK = [
  [-260, -0.02, 0, 0, 1],
  [-90, 0, 0, 0, 1],
  [-50, 0.07, 0, 0, 1],
  [-30, 0.24, 0, 0, 1],
  [-16, 0.54, 0.05, 0.1, 1],
  [-7, 0.84, 0.15, 0.15, 1],
  [-2, 0.97, 0.45, 0.25, 1],
  [2.5, 1, 0.5, 0.4, 1],
  [7, 0.96, 0.3, 0.62, 1],
  [10.8, 0.84, 0.12, 0.85, 1],
  [13.6, 0.66, 0.2, 1, 0.95],
  [15, 0.48, 0.6, 1, 0.85],
  [14.4, 0.36, 1, 1, 0.7],
];
const FACE = [
  [32, -0.03, 1, 0, 1],
  [24, 0.02, 0.9, 0, 1],
  [16, 0.1, 0.3, 0.1, 0.95],
  [9.5, 0.27, 0.06, 0.3, 0.8],
  [5.5, 0.48, 0.03, 0.6, 0.55],
  [4, 0.64, 0.05, 0.85, 0.35],
  [4.8, 0.78, 0.15, 1, 0.25],
  [6.8, 0.87, 0.35, 1, 0.2],
];

// Points along a profile, evenly per control segment, so the curl gets most of them.
function samplesOf(profile, rows) {
  const curve = new THREE.CatmullRomCurve3(profile.map(([z, y]) => new THREE.Vector3(0, y * H, z)));
  const n = profile.length - 1;
  const out = [];
  let along = 0;
  let last = null;
  for (let r = 0; r <= rows; r++) {
    const u = r / rows;
    const point = curve.getPoint(u);
    const tangent = curve.getTangent(u);
    const f = Math.min(n - 1e-6, u * n);
    const i = Math.floor(f);
    const k = f - i;
    const mix = (j) => profile[i][j] + (profile[i + 1][j] - profile[i][j]) * k;
    if (last) along += point.distanceTo(last);
    last = point;
    out.push({ z: point.z, y: point.y, foam: mix(2), thin: mix(3), light: mix(4), along, ty: tangent.y, tz: tangent.z });
  }
  return out;
}

// A sheet across the beach along a profile. Per vertex: wave = (foam, thinness, light, metres
// along the profile), slope = the profile's tangent (dy, dz) for the normal.
function sheet(samples, cols) {
  const position = [];
  const wave = [];
  const slope = [];
  const index = [];
  for (const s of samples) {
    for (let c = 0; c <= cols; c++) {
      position.push((c / cols - 0.5) * WIDTH, s.y, s.z);
      wave.push(s.foam, s.thin, s.light, s.along);
      slope.push(s.ty, s.tz);
    }
  }
  for (let r = 0; r < samples.length - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('wave', new THREE.Float32BufferAttribute(wave, 4));
  g.setAttribute('slope', new THREE.Float32BufferAttribute(slope, 2));
  g.setIndex(index);
  return g;
}

const f1 = (v) => v.toFixed(1);
const f5 = (v) => v.toFixed(5);

const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

const WAVE_VERTEX = `
uniform float uTime;
uniform float uRise;
uniform float uBreak;
uniform float uSink;
attribute vec4 wave;
attribute vec2 slope;
varying vec4 vWave;
varying float vUp;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 p = position;
  float edge = 1.0 - smoothstep(0.5, 1.0, abs(p.x) / ${f1(HALF)});
  float w = sin(p.x * 0.045 + uTime * 0.9) * 0.6 + sin(p.x * 0.13 - uTime * 1.7) * 0.3 + sin(p.x * 0.31 + uTime * 2.9) * 0.1;
  // Higher in the middle, peaking and sagging along its length.
  float swell = 1.0 + 0.07 * sin(p.x * 0.021 + 1.3) + 0.04 * sin(p.x * 0.057 - 0.4);
  float h = uRise * edge * swell * (1.0 + 0.04 * w);
  float thin = wave.y;
  // The wave rises and surges; the lip curls on its own and, breaking, falls forward and down.
  p.y = position.y * h - thin * thin * uBreak * ${f1(DROP)} * edge - uSink;
  p.z += thin * (w * 0.9 + 1.6 * sin(p.x * 0.034 - uTime * 0.6) + uBreak * ${f1(THROW)}) - p.x * p.x * ${f5(BEND)};
  // The profile's own normal, with the height scaled and the front bowed back.
  float hs = max(h, 0.05);
  vNormal = normalize(vec3(-2.0 * ${f5(BEND)} * p.x * slope.x * hs, slope.y, -slope.x * hs));
  vWave = wave;
  vUp = position.y / ${f1(H)};
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const WAVE_FRAGMENT = `
uniform float uTime;
uniform vec3 uHaze;
uniform vec3 uSun;
varying vec4 vWave;
varying float vUp;
varying vec3 vWorld;
varying vec3 vNormal;
${NOISE}
void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(cameraPosition - vWorld);
  if (dot(n, toEye) < 0.0) n = -n;
  float facing = max(0.0, dot(n, toEye));
  float up = clamp(vUp, 0.0, 1.0);
  float thin = vWave.y;
  float light = vWave.z;
  // A dark body, near black at the foot and in the tube, clearing up the face; where the
  // water is thin the light comes through it green.
  vec3 colour = mix(vec3(0.002, 0.014, 0.022), vec3(0.006, 0.055, 0.07), smoothstep(0.0, 0.9, up));
  colour = mix(colour, vec3(0.025, 0.21, 0.17), thin * thin * thin * light * (0.5 + 0.5 * (1.0 - facing)));
  float sun = max(0.0, dot(n, uSun));
  colour *= (0.55 + 0.6 * sun) * mix(0.35, 1.0, light);
  // Light through the lip falls on the back of the tube.
  colour += vec3(0.004, 0.05, 0.045) * thin * (1.0 - light) * smoothstep(0.4, 0.8, up);
  // Ripples climbing the face, broken along the wave.
  float ripple = noise(vec2(vWorld.x * 0.09, vUp * 11.0 - uTime * 1.3)) * 0.65 + noise(vec2(vWorld.x * 0.37, vUp * 26.0 - uTime * 2.1)) * 0.35;
  colour *= 0.75 + 0.5 * ripple;
  // The burning sky in the grazing angles up the wave and a glint of the low sun.
  colour += vec3(0.5, 0.17, 0.05) * pow(1.0 - facing, 4.0) * light * smoothstep(0.15, 0.6, up) * (0.6 + 0.4 * ripple);
  colour += vec3(1.0, 0.5, 0.22) * pow(max(0.0, dot(reflect(-uSun, n), toEye)), 90.0) * 0.25 * light;
  // Foam where the coverage beats a turbulent field: solid at the lip's edge and the foot,
  // breaking into patches and lace away from them, sliding down the face.
  vec2 fp = vec2(vWorld.x, vWave.w);
  float big = noise(fp * vec2(0.2, 0.13) + vec2(0.0, uTime * 0.5));
  float mid = noise(fp * vec2(0.62, 0.42) + vec2(uTime * 0.3, uTime * 1.3));
  float fine = noise(fp * vec2(1.9, 1.5) + vec2(0.0, uTime * 2.4));
  float field = big * 0.5 + mid * 0.33 + fine * 0.17;
  float foam = smoothstep(field - 0.05, field + 0.03, vWave.x * 1.08 - 0.04);
  vec3 white = vec3(0.86, 0.9, 0.9) * (0.62 + 0.38 * sun) * mix(0.55, 1.0, light) * (0.82 + 0.18 * fine);
  colour = mix(colour, white, foam);
  colour = mix(colour, uHaze, smoothstep(60.0, 320.0, distance(vWorld, cameraPosition)) * 0.6);
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Spray drops face the camera; instanceColor carries their opacity (r) and a seed (g).
const SPRAY_VERTEX = `
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
void main() {
  vUv = uv;
  vec4 centre = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float size = length(instanceMatrix[0].xyz);
  vAlpha = 1.0;
  vSeed = 0.0;
  #ifdef USE_INSTANCING_COLOR
    vAlpha = instanceColor.r;
    vSeed = instanceColor.g;
  #endif
  vec4 mvPosition = modelViewMatrix * centre;
  mvPosition.xy += position.xy * size;
  gl_Position = projectionMatrix * mvPosition;
}`;

const SPRAY_FRAGMENT = `
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p + 0.12 * vec2(sin(vSeed * 31.0 + p.y * 3.0), cos(vSeed * 17.0 + p.x * 3.0)));
  float a = (1.0 - smoothstep(0.0, 1.0, r)) * vAlpha;
  gl_FragColor = vec4(0.93, 0.95, 0.95, a * a * (3.0 - 2.0 * a));
}`;

// The water hitting the lens: foam and sheets running down it, breaking up as it clears.
const SPLASH_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}`;

const SPLASH_FRAGMENT = `
uniform float uFlash;
uniform float uTime;
uniform float uAspect;
varying vec2 vUv;
${NOISE}
void main() {
  // The pattern in units of the screen's shorter side, so it keeps its shape on a phone held
  // upright instead of stretching down the lens.
  vec2 p = vUv * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0));
  // Water sheeting down the lens, and foam blown across it in soft clumps.
  float sheet = noise(vec2(p.x * 5.0, p.y * 0.9 + uTime * 2.2));
  vec2 q = p * 3.2 + vec2(noise(p * 2.0 + uTime), noise(p * 2.0 - uTime)) * 1.6 + vec2(0.0, uTime * 1.5);
  float foam = noise(q) * 0.7 + noise(q * 2.3) * 0.3;
  float body = mix(foam, sheet, 0.3);
  // As it fades it breaks up from the middle out.
  float edge = length(vUv - 0.5) * 1.3;
  float keep = smoothstep(1.0 - uFlash, 1.2 - uFlash, body + edge * 0.35);
  // Foam is white and thick; the water between it is a clear sheet.
  float white = smoothstep(0.4, 0.65, foam);
  vec3 colour = mix(vec3(0.36, 0.62, 0.64), vec3(0.95, 0.97, 0.98), white);
  gl_FragColor = vec4(colour, uFlash * keep * mix(0.45, 1.0, white));
}`;

const smooth = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - (1 - x) * (1 - x);
const rnd = (a, b) => a + Math.random() * (b - a);
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const s3 = new THREE.Vector3();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

export function createTsunami(scene, { quality = 'mid', haze = 0x8f3f22, onImpact } = {}) {
  const tier = Object.hasOwn(SPRAY, quality) ? quality : 'mid';
  const uniforms = {
    uTime: { value: 0 },
    uRise: { value: 0 },
    uBreak: { value: 0 },
    uSink: { value: 0 },
    uHaze: { value: new THREE.Color(haze) },
    uSun: { value: new THREE.Vector3(-14, 26, 14).normalize() },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: WAVE_VERTEX, fragmentShader: WAVE_FRAGMENT, side: THREE.DoubleSide });
  const { rows, face: faceRows, cols } = MESH[tier];
  const backSamples = samplesOf(BACK, rows);
  const faceSamples = samplesOf(FACE, faceRows);
  const back = sheet(backSamples, cols);
  const face = sheet(faceSamples, cols);

  const group = new THREE.Group();
  group.name = 'tsunami';
  group.visible = false;
  for (const geometry of [back, face]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  scene.add(group);

  // Spray stays where it was thrown, so it is not part of the moving wave.
  const count = SPRAY[tier];
  const sprayGeo = new THREE.PlaneGeometry(1, 1);
  const sprayMat = new THREE.ShaderMaterial({ vertexShader: SPRAY_VERTEX, fragmentShader: SPRAY_FRAGMENT, transparent: true, depthWrite: false });
  const spray = new THREE.InstancedMesh(sprayGeo, sprayMat, count);
  spray.name = 'spray';
  spray.frustumCulled = false;
  spray.visible = false;
  const tint = new THREE.Color();
  const drops = Array.from({ length: count }, (_, i) => {
    spray.setMatrixAt(i, HIDDEN);
    spray.setColorAt(i, tint.setRGB(0, 0, 0));
    return { pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, span: 1, size: 1, grow: 1, alpha: 1, gravity: 9, seed: Math.random() };
  });
  scene.add(spray);

  const splashGeo = new THREE.PlaneGeometry(1, 1);
  const splashMat = new THREE.ShaderMaterial({
    uniforms: { uFlash: { value: 0 }, uTime: uniforms.uTime, uAspect: { value: 1.8 } },
    vertexShader: SPLASH_VERTEX,
    fragmentShader: SPLASH_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const splash = new THREE.Mesh(splashGeo, splashMat);
  splash.name = 'splash';
  splash.frustumCulled = false;
  splash.renderOrder = 1000;
  splash.visible = false;
  scene.add(splash);

  let mode = 'idle';
  let t = 0; // share of the approach run
  let rate = 0;
  let riseT = 0;
  let p = 0; // share of a leap, or seconds into a crash
  let span = LEAP;
  let surge = 0.1;
  let z0 = 0;
  let zFrom = 0; // where the crest's run in under the leap starts from
  let recoil = 0; // the share of the leap spent easing back to that run (0: no need)
  let rise0 = 0;
  let thrown = false;
  let flash = 0;
  let streamed = 0;
  const crest = { z: 0, y: 0 };

  const approachZ = () => -LIP - START * (1 - t);
  const crestY = () => H * SWELL * uniforms.uRise.value - uniforms.uSink.value;

  // Drops are taken in turn, oldest first, so a burst uses as many distinct drops as it asks for.
  let nextDrop = 0;
  function take() {
    const d = drops[nextDrop];
    nextDrop = (nextDrop + 1) % drops.length;
    return d;
  }
  function launch(d, { life, size, grow = 1, alpha = 0.9, gravity = 9 }) {
    d.span = d.life = life;
    d.size = size;
    d.grow = grow;
    d.alpha = alpha;
    d.gravity = gravity;
  }

  // Off the top of the coming wave: mist blown back over the crest, and a curtain off the lip.
  function streamOne(speed) {
    const d = take();
    const x = rnd(-75, 75);
    const z = group.position.z - x * x * BEND;
    const top = crestY();
    if (Math.random() < 0.25) {
      d.pos.set(x, top * 0.4, z + LIP + rnd(0, 1.5));
      d.vel.set(rnd(-0.5, 0.5), rnd(-3, -1), speed + rnd(1.5, 3.5));
      launch(d, { life: rnd(0.8, 1.2), size: rnd(1.5, 3.2), grow: 1.2, alpha: 0.6, gravity: 6 });
    } else {
      // Blown off the top and back over it, a veil along the crest.
      d.pos.set(x, top + rnd(-1.5, 0.5), z + PEAK + rnd(-1, 5));
      d.vel.set(rnd(-1.2, 1.2), rnd(3, 7.5), speed * 0.8 - rnd(3, 8));
      launch(d, { life: rnd(1, 1.6), size: rnd(3.5, 7), grow: 1.5, alpha: rnd(0.7, 0.95), gravity: 2.5 });
    }
  }

  // The donkey's hooves skim the crest at the top of the leap.
  function burstOverCrest() {
    const top = crestY();
    for (let i = 0, n = Math.ceil(drops.length * 0.35); i < n; i++) {
      const d = take();
      d.pos.set(rnd(-8, 8), top + rnd(0, 1.5), rnd(-4, 4));
      d.vel.set(rnd(-7, 7), rnd(4, 13), rnd(-6, 6));
      launch(d, { life: rnd(0.9, 1.5), size: rnd(1.2, 3.8), grow: 0.8, alpha: 0.85 });
    }
  }

  // The lip comes down: a burst across the beach, water raining after it and a few drops on the lens.
  function burstOnImpact() {
    const near = NEAR[tier];
    for (let i = 0; i < drops.length; i++) {
      const d = take();
      if (i < near) {
        d.pos.set(rnd(-2.5, 2.5), rnd(1, 4), rnd(11, 14));
        d.vel.set(rnd(-4, 4), rnd(2, 6), rnd(1, 4));
        launch(d, { life: rnd(0.35, 0.55), size: rnd(1.5, 3.5), grow: 1.4, alpha: 0.75, gravity: 12 });
      } else if (i % 5 === 0) {
        d.pos.set(rnd(-15, 15), rnd(8, 18), rnd(-4, 8));
        d.vel.set(rnd(-2, 2), rnd(-5, -2), rnd(0, 2));
        launch(d, { life: rnd(0.8, 1.1), size: rnd(0.8, 2), alpha: 0.8, gravity: 12 });
      } else {
        d.pos.set(rnd(-22, 22), rnd(0, 8), IMPACT_Z + LIP + rnd(0, 4));
        d.vel.set(rnd(-12, 12), rnd(5, 17), rnd(2, 11));
        launch(d, { life: rnd(0.8, 1.3), size: rnd(1.5, 4.5), alpha: 0.9, gravity: 14 });
      }
    }
  }

  function hide() {
    mode = 'idle';
    group.visible = false;
    uniforms.uBreak.value = 0;
    uniforms.uSink.value = 0;
  }

  function moveDrops(dt) {
    let alive = 0;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) {
        spray.setMatrixAt(i, HIDDEN);
        continue;
      }
      alive += 1;
      d.vel.y -= d.gravity * dt;
      d.pos.addScaledVector(d.vel, dt);
      const age = 1 - d.life / d.span;
      spray.setMatrixAt(i, m4.compose(d.pos, q, s3.setScalar(d.size * (0.6 + age * d.grow))));
      spray.setColorAt(i, tint.setRGB(d.alpha * Math.min(1, age * 8) * (1 - age), d.seed, 0));
    }
    spray.visible = alive > 0;
    spray.instanceMatrix.needsUpdate = true;
    if (spray.instanceColor) spray.instanceColor.needsUpdate = true;
  }

  return {
    group,
    get active() {
      return mode !== 'idle';
    },
    // The top of the crest in the middle of the wave, for the camera to keep in frame.
    get crest() {
      if (mode === 'idle') return null;
      crest.z = group.position.z + PEAK;
      crest.y = crestY();
      return crest;
    },
    // How high the water stands at a world z in the middle of the wave (-Infinity if none).
    coverAt(z) {
      if (!group.visible) return -Infinity;
      const local = z - group.position.z;
      const rise = uniforms.uRise.value * SWELL * 1.04;
      const brk = uniforms.uBreak.value;
      const sink = uniforms.uSink.value;
      let top = -Infinity;
      for (const samples of [backSamples, faceSamples]) {
        let za = NaN;
        let ya = NaN;
        for (const s of samples) {
          const zb = s.z + s.thin * (brk * THROW + SWAY);
          const yb = s.y * rise - s.thin * s.thin * brk * DROP - sink;
          if ((local - za) * (local - zb) <= 0) top = Math.max(top, za === zb ? Math.max(ya, yb) : ya + ((yb - ya) * (local - za)) / (zb - za));
          za = zb;
          ya = yb;
        }
      }
      return top;
    },
    start(seconds) {
      mode = 'approach';
      t = 0;
      riseT = 0;
      rate = 1 / Math.max(0.1, seconds);
      uniforms.uRise.value = 0.25;
      uniforms.uBreak.value = 0;
      uniforms.uSink.value = 0;
      group.visible = true;
      group.position.set(0, 0, approachZ());
      // The sea erupts where the wave stands up.
      for (let i = 0, n = Math.ceil(drops.length * 0.3); i < n; i++) streamOne(0);
    },
    // Arrive within the given seconds from now (never later than planned).
    hurry(seconds) {
      if (mode === 'approach') rate = Math.max(rate, (1 - t) / Math.max(0.05, seconds));
    },
    // dt moves the wave; the spray and the water's own motion run at dt * timeScale (slow motion).
    update(dt, timeScale = 1) {
      const sdt = dt * timeScale;
      uniforms.uTime.value += sdt;
      if (mode === 'approach') {
        t = Math.min(1, t + dt * rate);
        riseT = Math.min(1, riseT + dt / RISE);
        const e = easeOut(riseT);
        uniforms.uRise.value = (0.25 + 0.75 * e) * (0.85 + 0.15 * t);
        group.position.z = approachZ();
        streamed += dt * drops.length * 0.5 * Math.max(0.3, e);
        for (; streamed >= 1; streamed -= 1) streamOne(START * rate);
      } else if (mode === 'over') {
        // The crest slows to stand under the donkey at the top of the leap, then rolls on
        // under him and collapses behind.
        p = Math.min(1, p + dt / span);
        if (p < 0.5) {
          const u = p / 0.5;
          const z = zFrom * (1 - smooth(u));
          group.position.z = p < recoil ? z0 + (z - z0) * smooth(p / recoil) : z;
          uniforms.uRise.value = rise0 + (1 - rise0) * smooth(Math.min(1, u * 2));
        } else {
          if (!thrown) {
            thrown = true;
            uniforms.uRise.value = 1;
            burstOverCrest();
          }
          const u = (p - 0.5) / 0.5;
          group.position.z = DRIFT * u * u;
          uniforms.uRise.value = 1 - u ** 1.5;
          uniforms.uBreak.value = u;
          uniforms.uSink.value = SINK * u * u;
        }
        if (p >= 1) hide();
      } else if (mode === 'crash') {
        p += dt;
        if (p < surge) {
          const u = p / surge;
          group.position.z = z0 + (IMPACT_Z - z0) * u * u;
          uniforms.uRise.value = rise0 + (1 - rise0) * u;
          uniforms.uBreak.value = 0.55 * u;
        } else {
          if (!thrown) {
            thrown = true;
            flash = 1;
            burstOnImpact();
            onImpact?.();
          }
          const u = Math.min(1, (p - surge) / DRAIN);
          group.position.z = IMPACT_Z + 3 * u;
          uniforms.uBreak.value = 0.55 + 0.45 * u;
          uniforms.uRise.value = 1 - smooth(u);
          uniforms.uSink.value = SINK * u;
          if (u >= 1) hide();
        }
      }
      if (flash > 0) flash = Math.max(0, flash - dt / FLASH);
      splashMat.uniforms.uFlash.value = flash;
      splash.visible = flash > 0;
      if (spray.visible || drops.some((d) => d.life > 0)) moveDrops(sdt);
    },
    jumpOver(seconds = LEAP) {
      if (mode === 'idle') return;
      mode = 'over';
      p = 0;
      span = Math.max(0.2, seconds);
      z0 = group.position.z;
      // Too late for the arc to clear the lip from here: the wave eases back out first.
      const late = z0 > CLEAR_Z;
      zFrom = late ? RECOIL_Z : z0;
      recoil = late ? Math.min(RECOIL, span * 0.3) / span : 0;
      rise0 = uniforms.uRise.value;
      thrown = false;
    },
    crash() {
      if (mode === 'idle') return;
      mode = 'crash';
      p = 0;
      z0 = group.position.z;
      rise0 = uniforms.uRise.value;
      // A wave still far out lunges in; one at the donkey already is only a moment away.
      surge = THREE.MathUtils.clamp(0.1 + (-z0 - LIP) * 0.004, 0.1, 0.25);
      thrown = false;
    },
    // The screen's width over its height, for the foam over the lens (the driver passes the
    // camera's on every frame, so a resize or a turned phone follows).
    setAspect(aspect) {
      if (Number.isFinite(aspect) && aspect > 0) splashMat.uniforms.uAspect.value = aspect;
    },
    // Compile the shaders up front (the wave and its spray are hidden until the closed test,
    // and a first compile mid-run is a visible stall on a weak GPU).
    prepare(compile) {
      const shown = [group.visible, spray.visible, splash.visible];
      group.visible = spray.visible = splash.visible = true;
      try {
        compile();
      } finally {
        [group.visible, spray.visible, splash.visible] = shown;
      }
    },
    reset() {
      hide();
      flash = 0;
      splash.visible = false;
      drops.forEach((d, i) => {
        d.life = 0;
        spray.setMatrixAt(i, HIDDEN);
      });
      spray.visible = false;
      spray.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(group, spray, splash);
      for (const item of [back, face, material, sprayGeo, sprayMat, splashGeo, splashMat]) item.dispose();
      spray.dispose();
    },
  };
}
