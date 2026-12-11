// Los Angeles on the last day: a palm boulevard through downtown under an orange smoke sky,
// burning windows, wrecks, fires, falling meteors, the AFANDI sign on the hill, crossroads
// where the run turns and a beach where the wave comes in.
//
// Everything along the street lives in "path space": a distance along the run and an offset
// across it. Usually the path is straight ahead (-Z); at a crossroad it bends by 90° at the
// junction, the city root yaws so the new street ends up ahead, and once the junction is
// behind the camera the bend is dropped and the path is straight again, with no visible jump.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const LANE = 2.6;
const SPAN = 156; // recycle window along the path
const BEHIND = 16; // how far behind the donkey items survive before wrapping ahead
const TILE = 12; // one road tile
const ROAD_HALF = 6.5; // asphalt; sidewalks run to SIDE
const SIDE = 12.5; // building line
const HALF = 12.5; // half the junction square
const STUB = 46; // the crossroad's own street arms reach this far from the junction
// The corner blocks of the side streets reach this far back from the junction: 12.5 (square)
// + 0.4 + a block up to 10 deep, with room to spare.
const CORNER_REACH = HALF + 11;
const RESET_BEHIND = 32; // the junction is this far behind when the bend is dropped
// The street ends this far ahead when the beach is asked for: its last blocks pass at the
// sides, and from the first frame the view ahead is sand and open sea, not a street canyon.
const BEACH_LEAD = 10;
const SAND_FADE = 0.5; // seconds for the sand to come up out of the ground's colour
// While the sand comes up, what stands on it sinks into it rather than vanishing in one frame.
const SINK = 2;
const SAND_TINT = 0xc99a62; // the sand texture's base colour
const BEACH_TAIL = 120; // the street comes back this far ahead when the beach ends
// A crossroad placed while the sand runs on ends the sand before its corner blocks, but the
// street never comes back nearer than this, where it would pop up in plain view.
const BEACH_TAIL_NEAR = 40;
// The shore first lies this far past where the street ends; it only ever moves further on.
const SHORE_LEAD = 50;
// The shore never comes nearer than this, so the donkey runs at the sea without reaching it;
// near enough that the sea reads well inside the street's fog.
const OCEAN_NEAR = 40;
const OCEAN_WIDTH = 1600;
const OCEAN_DEPTH = 700;
// The sea's own haze (from the camera), lighter than the street's smoke: the wave rises out
// of a sea you can see, not out of orange fog. It is full well before the skyline.
const SEA_HAZE = [30, 260];
const BACKWASH = 60; // after the wave the sea draws back this fast, and the sand runs on
// One freeway on piers crosses the boulevard per recycle window, halfway between two palms
// so their crowns stay under the deck.
const OVERPASS_S = 4 + 15.6 * 4.5;
const DECK = { half: 140, depth: 10, under: 12 };
// The deck spans the whole view, so it keeps off a crossroad's side streets, whose corner
// blocks reach 23 from the junction: 12.5 (square) + 17 - 5 (half the deck) = 24.5.
const OVERPASS_CLEAR = 17;
const FOG = 0x8f3f22;
const SKY = ['#1d0906', '#5a1a0c', '#b4401a', '#f08a3a'];

const TIERS = {
  high: { meteors: 6, fires: 26, smoke: 8, embers: 320, debris: 30, shadows: 2048 },
  mid: { meteors: 4, fires: 18, smoke: 6, embers: 180, debris: 22, shadows: 1024 },
  low: { meteors: 2, fires: 10, smoke: 3, embers: 70, debris: 14, shadows: 0 },
};
const tierOf = (quality) => TIERS[quality] ?? TIERS.mid;

// ---------- small helpers ----------
const wrap = (v, n) => ((v % n) + n) % n;
const smooth = (t) => t * t * (3 - 2 * t);
let seed = 7;
// A fixed sequence, so the same city is built every run and tests are stable.
const rand = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const between = (a, b) => a + rand() * (b - a);

function canvasTexture(width, height, draw, repeat = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function skyTexture() {
  return canvasTexture(4, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SKY[0]);
    g.addColorStop(0.3, SKY[1]);
    g.addColorStop(0.5, SKY[2]);
    g.addColorStop(0.6, SKY[3]);
    g.addColorStop(1, '#7a2e18');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

// Asphalt with lane dashes, cracks and soot, between two sidewalks with a curb line.
function roadTexture() {
  return canvasTexture(
    256,
    128,
    (ctx, w, h) => {
      const side = ((SIDE - ROAD_HALF) / (SIDE * 2)) * w;
      ctx.fillStyle = '#7d7470';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#2c2a2b';
      ctx.fillRect(side, 0, w - side * 2, h);
      for (let i = 0; i < 900; i++) {
        const shade = 30 + Math.random() * 40;
        ctx.fillStyle = `rgba(${shade}, ${shade * 0.95}, ${shade * 0.9}, 0.35)`;
        ctx.fillRect(side + Math.random() * (w - side * 2), Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
      }
      ctx.fillStyle = '#5f5753';
      for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, side - 3, 1.5);
      for (let y = 0; y < h; y += 16) ctx.fillRect(w - side + 3, y, side - 3, 1.5);
      ctx.fillStyle = '#b9b0a6';
      ctx.fillRect(side - 3, 0, 3, h);
      ctx.fillRect(w - side, 0, 3, h);
      // Dashes on the two lane boundaries, so three lanes read at a glance.
      ctx.fillStyle = '#e8d9a8';
      for (const fx of [0.5 - LANE / 2 / (SIDE * 2), 0.5 + LANE / 2 / (SIDE * 2)]) {
        ctx.fillRect(fx * w - 1.5, 10, 3, 44);
        ctx.fillRect(fx * w - 1.5, 74, 3, 44);
      }
      ctx.strokeStyle = 'rgba(10, 8, 8, 0.75)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 5; i++) {
        let x = side + Math.random() * (w - side * 2);
        let y = Math.random() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (Math.random() - 0.5) * 22;
          y += (Math.random() - 0.3) * 14;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      const soot = ctx.createRadialGradient(w * 0.7, h * 0.4, 0, w * 0.7, h * 0.4, 40);
      soot.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
      soot.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = soot;
      ctx.fillRect(0, 0, w, h);
    },
    true,
  );
}

function sandTexture() {
  return canvasTexture(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = `#${SAND_TINT.toString(16).padStart(6, '0')}`;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const shade = 150 + Math.random() * 70;
        ctx.fillStyle = `rgba(${shade}, ${shade * 0.78}, ${shade * 0.5}, 0.4)`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
      }
      ctx.strokeStyle = 'rgba(120, 82, 46, 0.35)';
      for (let y = 8; y < h; y += 22) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.12 + y) * 3);
        ctx.stroke();
      }
    },
    true,
  );
}

function puffTexture(inner, outer) {
  return canvasTexture(128, 128, (ctx, w, h) => {
    for (const [x, y, r] of [[64, 74, 46], [40, 80, 30], [88, 82, 32], [54, 54, 30], [80, 58, 28]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
}

// The sign is our own: gold capitals on one framed board on the ridge, not loose letters
// down a slope.
function signTexture(text) {
  return canvasTexture(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(30, 14, 10, 0.88)';
    ctx.fillRect(12, 40, w - 24, h - 80);
    ctx.strokeStyle = '#f2b134';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 40, w - 24, h - 80);
    ctx.font = '800 150px Tektur, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#3a1608';
    ctx.strokeText(text, w / 2, h / 2 + 6);
    ctx.fillStyle = '#ffd27a';
    ctx.fillText(text, w / 2, h / 2 + 6);
  });
}

// ---------- geometry ----------
function paint(geometry, color) {
  const c = new THREE.Color(color);
  const n = geometry.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}
const bare = (g) => {
  g.deleteAttribute('uv');
  return g;
};
const ico = (r, detail) => {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g);
};

// A tall bent trunk and a crown of drooping fronds, some of them scorched.
function palmGeometry() {
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 9, 7, 9);
  trunk.translate(0, 4.5, 0);
  const pos = trunk.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) + (y / 9) ** 2 * 0.9);
  }
  trunk.computeVertexNormals();
  const parts = [paint(bare(trunk), 0x5b4130)];
  for (let i = 0; i < 8; i++) {
    const frond = new THREE.ConeGeometry(0.45, 3.6, 4, 4);
    frond.scale(1, 1, 0.18);
    frond.translate(0, 1.8, 0);
    const fp = frond.attributes.position;
    for (let k = 0; k < fp.count; k++) {
      const y = fp.getY(k);
      fp.setZ(k, fp.getZ(k) - (y / 3.6) ** 2 * 1.4);
    }
    frond.rotateX(-1.15);
    frond.rotateY((i / 8) * Math.PI * 2);
    frond.translate(0.9, 9, 0);
    frond.computeVertexNormals();
    parts.push(paint(bare(frond), i % 3 === 0 ? 0x5a4a22 : 0x2f5a2a));
  }
  return mergeGeometries(parts);
}

// A burnt-out car: body, cabin, four wheels.
function carGeometry() {
  const parts = [
    paint(bare(new THREE.BoxGeometry(1.9, 0.7, 4.2).translate(0, 0.6, 0)), 0x3b3533),
    paint(bare(new THREE.BoxGeometry(1.6, 0.6, 2.1).translate(0, 1.25, -0.2)), 0x1e1b1b),
  ];
  for (const [x, z] of [[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.3], [0.9, -1.3]]) {
    parts.push(paint(bare(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10).rotateZ(Math.PI / 2).translate(x, 0.36, z)), 0x121212));
  }
  return mergeGeometries(parts);
}

function rubbleGeometry() {
  const g = ico(1, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const n = 0.7 + 0.6 * Math.abs(Math.sin(i * 12.9898) * 0.5 + Math.cos(i * 4.1) * 0.5);
    pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n * 0.6, pos.getZ(i) * n);
  }
  g.computeVertexNormals();
  return paint(g, 0x4a403b);
}

// Planks on posts, reaching from the sand into the sea.
function pierGeometry() {
  const parts = [paint(bare(new THREE.BoxGeometry(7, 0.4, 150).translate(0, 2.4, -75)), 0x6b4a32)];
  for (let z = -4; z > -150; z -= 9) {
    for (const x of [-3, 3]) parts.push(paint(bare(new THREE.CylinderGeometry(0.22, 0.22, 3, 6).translate(x, 1, z)), 0x3d2a1e));
  }
  for (const side of [-3.4, 3.4]) parts.push(paint(bare(new THREE.BoxGeometry(0.15, 0.8, 150).translate(side, 3, -75)), 0x8a6a4a));
  return mergeGeometries(parts);
}

// A freeway on piers across the boulevard: deck with a sooty soffit, parapets, pier caps and
// columns, the first pair on the sidewalks.
function overpassGeometry() {
  const { half, depth, under } = DECK;
  const parts = [
    paint(bare(new THREE.BoxGeometry(half * 2, 1.4, depth).translate(0, under + 0.7, 0)), 0x6f6863),
    paint(bare(new THREE.BoxGeometry(half * 2, 0.3, depth - 1.2).translate(0, under - 0.15, 0)), 0x3a3431),
  ];
  for (const z of [-(depth / 2 - 0.2), depth / 2 - 0.2]) {
    parts.push(paint(bare(new THREE.BoxGeometry(half * 2, 0.9, 0.4).translate(0, under + 1.85, z)), 0x8a837c));
  }
  for (const x of [8, 36, 68, 102, 134]) {
    for (const side of [-1, 1]) {
      parts.push(paint(bare(new THREE.CylinderGeometry(0.75, 0.9, under, 10).translate(side * x, under / 2, 0)), 0x5f5954));
      parts.push(paint(bare(new THREE.BoxGeometry(3.2, 0.9, depth - 2).translate(side * x, under - 0.45, 0)), 0x67615c));
    }
  }
  return mergeGeometries(parts);
}

// The street arms of a crossroad, laid in its own frame: back (+Z), straight (-Z), left (-X),
// right (+X). Each arm is long enough to overlap the first tile of the street beyond it.
function crossingGeometry(yaws) {
  const parts = [];
  // Each arm is built along -Z, then turned: 0 straight, π/2 left, -π/2 right, π back.
  for (const yaw of yaws) {
    const length = yaw === Math.PI ? TILE + 2 : STUB - HALF + TILE;
    const g = new THREE.PlaneGeometry(SIDE * 2, length).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (length / TILE));
    g.translate(0, 0, -(HALF + length / 2)).rotateY(yaw);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// A piece of the straight arm, from `start` to `start + length` past the junction's centre,
// its lane dashes in step with the rest of the arm.
function straightPiece(start, length) {
  const g = new THREE.PlaneGeometry(SIDE * 2, length).rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (start - HALF + uv.getY(i) * length) / TILE);
  return g.translate(0, 0, -(start + length / 2));
}

function hillGeometry() {
  const g = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, pos.getY(i) * (0.8 + 0.25 * Math.sin(x * 5 + z * 3)));
  }
  g.computeVertexNormals();
  return bare(g);
}

// ---------- materials ----------
// Walls with a window grid worked out from the instance's own size, so tall and short
// blocks share one draw call; some windows burn and flicker, the rest are dark glass.
function buildingMaterial(uniforms, { fog = true } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.08, fog });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacade;\nvarying vec3 vFaceN;\nvarying float vSeed;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 blockSize = vec3(1.0);
        #ifdef USE_INSTANCING
          blockSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        #endif
        vSeed = fract(sin(dot(blockSize, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        vFacade = position * blockSize;
        vFaceN = normal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vFacade;\nvarying vec3 vFaceN;\nvarying float vSeed;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 faceN = abs(vFaceN);
        float wall = step(faceN.y, 0.5);
        vec2 facade = vec2(faceN.x > 0.5 ? vFacade.z : vFacade.x, vFacade.y);
        vec2 cellSize = vec2(1.8, 2.6);
        vec2 cell = floor(facade / cellSize);
        vec2 inCell = fract(facade / cellSize);
        float pane = step(0.2, inCell.x) * step(inCell.x, 0.8) * step(0.28, inCell.y) * step(inCell.y, 0.82) * wall * step(1.5, vFacade.y);
        float pick = fract(sin(dot(cell + vSeed * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
        float lit = step(0.7, pick);
        float flicker = 0.7 + 0.3 * sin(uTime * (5.0 + pick * 9.0) + pick * 40.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.04, 0.06), pane * (1.0 - lit) * 0.85);
        diffuseColor.rgb *= mix(1.0, 0.55, 1.0 - wall);
        diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(0.0, 4.0, vFacade.y));
        float windowGlow = pane * lit * flicker;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.42, 0.12) * windowGlow * 2.4;');
  };
  return material;
}

// The sea: swells rolling in, whitecaps near the shore, a line of surf where the sand ends
// (the plane's near edge), and a haze lighter than the street's smoke.
function seaMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({ color: 0x0e3a48, roughness: 0.18, metalness: 0.4, transparent: true, opacity: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSea = vec2((uv.x - 0.5) * ${OCEAN_WIDTH.toFixed(1)}, uv.y * ${OCEAN_DEPTH.toFixed(1)});`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vSea;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float swell = sin(vSea.y * 0.3 + uTime * 1.6 + sin(vSea.x * 0.04) * 2.0);
        diffuseColor.rgb *= 0.85 + 0.2 * swell;
        float caps = smoothstep(0.86, 1.0, swell) * (1.0 - smoothstep(10.0, 90.0, vSea.y));
        float surf = 1.0 - smoothstep(0.0, 2.4 + 1.2 * sin(vSea.x * 0.11 + uTime * 1.3), vSea.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.88, 0.85), max(surf, caps * 0.45));`,
      )
      .replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(${SEA_HAZE[0].toFixed(1)}, ${SEA_HAZE[1].toFixed(1)}, vFogDepth));
        #endif`,
      );
  };
  return material;
}

const BILLBOARD_VERTEX = `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
#include <common>
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 centre = vec4(0.0, 0.0, 0.0, 1.0);
  float size = 1.0;
  #ifdef USE_INSTANCING
    centre = instanceMatrix * centre;
    size = length(instanceMatrix[0].xyz);
  #endif
  vSeed = fract(centre.y * 0.37 + size * 7.31);
  vec4 mvPosition = modelViewMatrix * centre;
  mvPosition.xy += position.xy * size;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

// Additive light fades out into the smoke instead of turning the colour of the fog.
const FLAME_FRAGMENT = `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 p = vUv - vec2(0.5, 0.0);
  float t = uTime * 2.4 + vSeed * 20.0;
  float sway = sin(vUv.y * 6.0 - t * 2.0) * 0.07 * vUv.y;
  float width = 0.44 * (1.0 - vUv.y) * (0.78 + 0.22 * sin(t * 3.0 + vUv.y * 9.0));
  float body = 1.0 - smoothstep(width * 0.35, width + 0.001, abs(p.x + sway));
  float lick = 0.5 + 0.5 * sin(vUv.y * 14.0 - t * 4.0 + p.x * 9.0);
  float a = body * (1.0 - smoothstep(0.5, 1.0, vUv.y + lick * 0.2)) * smoothstep(0.0, 0.06, vUv.y);
  vec3 colour = mix(vec3(1.0, 0.86, 0.45), vec3(1.0, 0.28, 0.04), smoothstep(0.08, 0.7, vUv.y));
  #ifdef USE_FOG
    a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(colour * a * 1.7, a);
}`;

const SMOKE_FRAGMENT = `
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float wobble = 0.12 * sin(atan(p.y, p.x) * 5.0 + vSeed * 30.0 + uTime * 0.6);
  float a = (1.0 - smoothstep(0.35, 1.0 + wobble, length(p))) * 0.55;
  gl_FragColor = vec4(mix(vec3(0.09, 0.06, 0.05), vec3(0.32, 0.18, 0.12), vUv.y), a);
  #include <fog_fragment>
}`;

function billboardMaterial(uniforms, fragmentShader, blending) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: uniforms.uTime },
    vertexShader: BILLBOARD_VERTEX,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending,
    fog: true,
  });
  return material;
}

// ---------- the city ----------
const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const quat = new THREE.Quaternion();
const scl = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
// Exit direction and the street's right-hand side, in the frame before the turn.
const LEGS = {
  '-1': { dx: -1, dz: 0, rx: 0, rz: -1 },
  0: { dx: 0, dz: -1, rx: 1, rz: 0 },
  1: { dx: 1, dz: 0, rx: 0, rz: 1 },
};

const WALLS = [0x8c7f72, 0x6e6a6c, 0x9a6a52, 0x5a5e66, 0x7a6248, 0x4c4a50];

export function createLAWorld(scene, { quality = 'mid' } = {}) {
  seed = 7;
  const tier = tierOf(quality);
  const uniforms = { uTime: { value: 0 } };
  const added = [];
  const disposables = [];
  const add = (obj, parent = scene) => {
    parent.add(obj);
    if (parent === scene) added.push(obj);
    return obj;
  };
  const keep = (...items) => {
    disposables.push(...items);
    return items[0];
  };

  const sky = keep(skyTexture());
  scene.background = sky;
  scene.fog = new THREE.Fog(FOG, 22, 150);

  add(new THREE.HemisphereLight(0xff9a5a, 0x2a1410, 1.1));
  const sun = new THREE.DirectionalLight(0xff8a4a, 2.4);
  sun.position.set(-14, 26, 6);
  sun.target.position.set(0, 0, -8);
  if (tier.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(tier.shadows, tier.shadows);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 20, bottom: -12, near: 1, far: 70 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
  }
  add(sun);
  add(sun.target);

  // Everything along the street hangs off this root, which yaws during a turn.
  const root = add(new THREE.Group());
  root.name = 'city';

  const ground = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: 0x2b211d, roughness: 1 }))));
  ground.name = 'ground';
  ground.position.y = -0.06;
  ground.receiveShadow = true;

  // ----- instanced street content -----
  const kinds = [];
  const kind = (name, geometry, material, items, { clear = 1, beach = false, cast = false } = {}) => {
    const mesh = new THREE.InstancedMesh(keep(geometry), material, Math.max(1, items.length));
    mesh.count = items.length;
    mesh.frustumCulled = false;
    mesh.castShadow = cast && !!tier.shadows;
    mesh.receiveShadow = true;
    mesh.name = name;
    add(mesh, root);
    const entry = { mesh, items, clear, beach };
    kinds.push(entry);
    return entry;
  };
  const sideOf = (i) => (i % 2 ? 1 : -1);

  const roadMap = keep(roadTexture());
  const roadMat = keep(new THREE.MeshStandardMaterial({ map: roadMap, roughness: 0.9 }));
  const roads = kind(
    'roads',
    new THREE.PlaneGeometry(SIDE * 2, TILE).rotateX(-Math.PI / 2),
    roadMat,
    Array.from({ length: SPAN / TILE }, (_, i) => ({ s: i * TILE, x: 0, y: 0.02, sx: 1, sy: 1, sz: 1, r: 0 })),
    { clear: TILE / 2 },
  );
  roads.beachClear = -TILE / 2;
  roads.noSink = true; // flat: it would sink through the sand, so it goes once wholly on it

  const buildMat = keep(buildingMaterial(uniforms));
  const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const laid = [];
  for (let i = 0; i < 24; i++) {
    const w = between(8, 11.5);
    const d = between(7, 11);
    laid.push({ s: Math.floor(i / 2) * 13 + between(0, 2), x: sideOf(i) * (SIDE + 0.4 + d / 2), y: 0, sx: d, sy: between(7, 26), sz: w, r: 0, clear: w / 2 });
  }
  for (let i = 0; i < 12; i++) {
    const w = between(12, 18);
    laid.push({ s: Math.floor(i / 2) * 26 + between(0, 10), x: sideOf(i) * between(30, 52), y: 0, sx: w, sy: between(40, 95), sz: w, r: 0, clear: w / 2, tower: true });
  }
  // Nothing stands under the overpass deck (distance taken round the recycle window).
  const underDeck = (b) => Math.abs(wrap(b.s - OVERPASS_S + SPAN / 2, SPAN) - SPAN / 2) < DECK.depth / 2 + b.sz / 2 + 1;
  const blocks = laid.filter((b) => !underDeck(b));
  const buildings = kind('buildings', box(), buildMat, blocks, { clear: 6, cast: true });
  blocks.forEach((b, i) => buildings.mesh.setColorAt(i, new THREE.Color(WALLS[i % WALLS.length])));

  const palmMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  const palms = kind(
    'palms',
    palmGeometry(),
    palmMat,
    Array.from({ length: 20 }, (_, i) => ({ s: Math.floor(i / 2) * 15.6 + 4, x: sideOf(i) * 9.6, y: 0, sx: 1, sy: between(0.85, 1.15), sz: 1, r: between(0, Math.PI * 2) })),
    { clear: 1.5, beach: true, cast: true },
  );

  const solid = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const wrecks = Array.from({ length: 10 }, (_, i) => ({ s: i * 15.6 + 9, x: sideOf(i + 1) * 5.6, y: 0, sx: 1, sy: 1, sz: 1, r: between(-0.5, 0.5) + (i % 3 === 0 ? Math.PI : 0) }));
  kind('wrecks', carGeometry(), solid, wrecks, { clear: 2.5, cast: true });
  kind(
    'rubble',
    rubbleGeometry(),
    solid,
    Array.from({ length: tier.debris }, (_, i) => {
      const s = between(0.3, 1.1);
      return { s: between(0, SPAN), x: sideOf(i) * between(7.2, 12), y: 0, sx: s * between(0.8, 1.6), sy: s, sz: s, r: between(0, 6) };
    }),
    { clear: 1 },
  );

  // Fires at building fronts, on wrecks and in some palm crowns; columns of smoke above them.
  const flameMat = keep(billboardMaterial(uniforms, FLAME_FRAGMENT, THREE.AdditiveBlending));
  const flameGeo = new THREE.PlaneGeometry(1, 1.7).translate(0, 0.85, 0);
  const fires = kind(
    'fires',
    flameGeo,
    flameMat,
    Array.from({ length: tier.fires }, (_, i) => {
      const spot = i % 3;
      const size = spot === 0 ? between(2.4, 4.2) : between(1.4, 2.4);
      if (spot === 1) return { s: wrecks[i % wrecks.length].s, x: wrecks[i % wrecks.length].x, y: 0.6, sx: size, sy: size, sz: size, r: 0 };
      if (spot === 2) return { s: palms.items[(i * 3) % palms.items.length].s, x: palms.items[(i * 3) % palms.items.length].x + 0.9, y: 8.2, sx: size, sy: size, sz: size, r: 0 };
      return { s: between(0, SPAN), x: sideOf(i) * (SIDE + 0.2), y: 0, sx: size, sy: size, sz: size, r: 0 };
    }),
    { clear: 1.5 },
  );
  fires.mesh.castShadow = false;
  fires.mesh.receiveShadow = false;
  const smokeMat = keep(billboardMaterial(uniforms, SMOKE_FRAGMENT, THREE.NormalBlending));
  const smokeItems = [];
  for (let c = 0; c < tier.smoke; c++) {
    const s = between(0, SPAN);
    const x = sideOf(c) * between(14, 34);
    for (let k = 0; k < 5; k++) smokeItems.push({ s, x, y: 0, base: between(0, 1), sx: 1, sy: 1, sz: 1, r: 0, column: c });
  }
  const smoke = kind('smoke', new THREE.PlaneGeometry(1, 1), smokeMat, smokeItems, { clear: 4 });
  smoke.mesh.castShadow = false;
  smoke.mesh.receiveShadow = false;

  // Aviation lights on the towers and emergency lights on the wrecks, blinking.
  const beaconMat = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
  const beaconItems = [
    ...blocks.filter((b) => b.tower).map((b) => ({ ...b, sx: 0.9, sy: 0.9, sz: 0.9, y: b.sy + 0.5, clear: b.clear, red: true })),
    ...wrecks.map((c) => ({ ...c, sx: 0.18, sy: 0.12, sz: 0.18, y: 1.62, clear: 2.5, red: false })),
  ];
  const beacons = kind('beacons', new THREE.SphereGeometry(1, 8, 6), beaconMat, beaconItems, { clear: 2 });
  beacons.mesh.castShadow = false;
  const beaconColour = new THREE.Color();
  for (let i = 0; i < beaconItems.length; i++) beacons.mesh.setColorAt(i, beaconColour.set(0x000000));

  const overpasses = kind('overpasses', overpassGeometry(), solid, [{ s: OVERPASS_S, x: 0, y: 0, sx: 1, sy: 1, sz: 1, r: 0 }], { clear: OVERPASS_CLEAR, cast: true });
  // A deck the donkey is under or past when the beach comes stays up until it wraps; one
  // further on sinks with the street. It starts past where the street ends (≥ 10 ahead), and
  // the donkey runs 7.5 in the half-second fade, so it never meets a sinking deck.
  overpasses.overhead = true;

  // ----- the crossroad: its own arms and corner blocks, in its own frame -----
  // Two sets: one at the junction ahead, one trailing behind after a turn until it is out of
  // sight, so neither has to vanish where the camera can see it.
  const crossRoadMat = keep(new THREE.MeshStandardMaterial({ map: roadMap, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const squareMat = keep(new THREE.MeshStandardMaterial({ color: 0x2c2a2b, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  // The straight arm in two: past a crossroad run straight through, a beach starts after its
  // first tile and covers the rest; the first tile's asphalt runs from the square up to the sand.
  const firstTileGeo = keep(straightPiece(HALF, TILE));
  const straightGeo = keep(straightPiece(HALF + TILE, STUB - HALF));
  const sideArmsGeo = keep(crossingGeometry([Math.PI / 2, -Math.PI / 2, Math.PI]));
  const squareGeo = keep(new THREE.PlaneGeometry(SIDE * 2, SIDE * 2).rotateX(-Math.PI / 2));
  const cornerGeo = keep(box());
  const corner = [];
  for (const yaw of [0, Math.PI / 2, -Math.PI / 2]) {
    for (const side of [-1, 1]) {
      for (const along of [HALF + 6, HALF + 17, HALF + 28]) {
        const w = between(8, 11);
        const d = between(7, 10);
        const h = between(8, 30);
        // Along the arm (local -Z), on one side of it, then turned onto the arm.
        v3.set(side * (SIDE + 0.4 + d / 2), 0, -along).applyAxisAngle(UP, yaw);
        corner.push({ x: v3.x, z: v3.z, w, h, d, yaw, along });
      }
    }
  }
  // The blocks along the straight arm past its first tile: they sink when a beach covers it.
  const underSand = corner.flatMap((c, i) => (c.yaw === 0 && c.along > HALF + TILE ? [i] : []));
  const instanced = [];
  const crossings = [0, 1].map(() => {
    const group = add(new THREE.Group(), root);
    group.name = 'crossroad';
    group.visible = false;
    const [, , straight] = [[sideArmsGeo, crossRoadMat], [firstTileGeo, crossRoadMat], [straightGeo, crossRoadMat], [squareGeo, squareMat]].map(([geometry, material]) => {
      const mesh = add(new THREE.Mesh(geometry, material), group);
      mesh.position.y = 0.02;
      mesh.receiveShadow = true;
      return mesh;
    });
    const corners = add(new THREE.InstancedMesh(cornerGeo, buildMat, corner.length), group);
    corners.castShadow = !!tier.shadows;
    corners.receiveShadow = true;
    corners.frustumCulled = false;
    corner.forEach((c, i) => {
      standBlock(corners, i, 1);
      corners.setColorAt(i, new THREE.Color(WALLS[(i + 3) % WALLS.length]));
    });
    instanced.push(corners);
    // sinking: a beach covers the straight arm past its first tile; its blocks there go down
    // into the sand as it comes up.
    group.userData = { straight, corners, sinking: false, sunk: false };
    return group;
  });

  // A corner block at the given share of its height (0: gone).
  function standBlock(corners, i, share) {
    const c = corner[i];
    if (share <= 1e-3) corners.setMatrixAt(i, HIDDEN);
    else corners.setMatrixAt(i, m4.compose(v3.set(c.x, 0, c.z), quat.setFromAxisAngle(UP, c.yaw), scl.set(c.d, c.h * share, c.w)));
  }
  // A crossing taken up again stands whole.
  function restore(group) {
    const { straight, corners } = group.userData;
    straight.visible = true;
    for (const i of underSand) standBlock(corners, i, 1);
    corners.instanceMatrix.needsUpdate = true;
    group.userData.sinking = group.userData.sunk = false;
  }
  // The straight arm under the beach goes down with the sand's fade, as the street does.
  function sinkStraight(group) {
    const data = group.userData;
    if (!data.sinking || data.sunk) return;
    const share = 1 - smooth(sandIn);
    for (const i of underSand) standBlock(data.corners, i, share);
    data.corners.instanceMatrix.needsUpdate = true;
    data.sunk = sandIn >= 1;
  }

  // ----- the beach: sand from where the street ends, the sea, a pier -----
  const sandMap = keep(sandTexture());
  const sandMat = keep(new THREE.MeshStandardMaterial({ map: sandMap, roughness: 1 }));
  const sand = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), sandMat), root);
  sand.name = 'beach';
  sand.position.y = 0.01;
  sand.receiveShadow = true;
  sand.visible = false;
  const oceanMat = keep(seaMaterial(uniforms));
  // Its near edge (uv.y = 0) is the shore.
  const ocean = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(OCEAN_WIDTH, OCEAN_DEPTH).rotateX(-Math.PI / 2)), oceanMat), root);
  ocean.name = 'ocean';
  ocean.position.y = -0.04;
  ocean.visible = false;
  const pier = add(new THREE.Mesh(keep(pierGeometry()), solid), root);
  pier.name = 'pier';
  pier.visible = false;
  pier.castShadow = !!tier.shadows;

  // ----- far away: the downtown skyline, the hill with the sign, smoke in the sky -----
  const skylineMat = keep(buildingMaterial(uniforms, { fog: false }));
  skylineMat.color.set(0x8a6a5a);
  const towers = Array.from({ length: 26 }, (_, i) => ({ x: -260 + i * 20 + between(-6, 6), z: between(-300, -240), w: between(12, 22), h: between(40, 150) }));
  const skyline = add(new THREE.InstancedMesh(keep(box()), skylineMat, towers.length));
  skyline.name = 'skyline';
  skyline.frustumCulled = false;
  towers.forEach((t, i) => {
    m4.compose(v3.set(t.x, -1, t.z), quat.identity(), scl.set(t.w, t.h, t.w));
    skyline.setMatrixAt(i, m4);
    skyline.setColorAt(i, new THREE.Color(0x3a2a26).lerp(new THREE.Color(0x9a6a50), (i % 5) / 6));
  });
  const hill = add(new THREE.Mesh(keep(hillGeometry()), keep(new THREE.MeshStandardMaterial({ color: 0x2e140d, roughness: 1, fog: false }))));
  hill.position.set(-55, -2, -360);
  hill.scale.set(90, 34, 46);
  const SIGN = 'AFANDI';
  const signMap = keep(signTexture(SIGN));
  const sign = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(56, 14)), keep(new THREE.MeshBasicMaterial({ map: signMap, transparent: true, fog: false, toneMapped: false }))));
  sign.name = 'hill-sign';
  sign.userData.text = SIGN;
  sign.position.set(-55, 39, -332);
  const puffMap = keep(puffTexture('rgba(48, 22, 14, 0.92)', 'rgba(48, 22, 14, 0)'));
  const clouds = Array.from({ length: 6 }, (_, i) => {
    const cloud = add(new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: puffMap, fog: false, depthWrite: false, opacity: 0.85 }))));
    cloud.position.set(-280 + i * 110 + between(-20, 20), between(60, 110), between(-420, -340));
    cloud.scale.set(between(120, 180), between(50, 80), 1);
    return cloud;
  });

  // ----- meteors: a hot head, a fading trail and a flash where they land -----
  const meteorCount = tier.meteors;
  const headMat = keep(new THREE.MeshBasicMaterial({ color: 0xffd08a, fog: false, toneMapped: false }));
  const heads = add(new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 1)), headMat, meteorCount));
  heads.name = 'meteors';
  heads.frustumCulled = false;
  const trailGeo = keep(new THREE.ConeGeometry(1, 1, 10, 1, true).translate(0, 0.5, 0));
  {
    const pos = trailGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const hot = new THREE.Color(0xff9a3a);
    for (let i = 0; i < pos.count; i++) {
      const k = 1 - (pos.getY(i) + 0) / 1;
      colors.set([hot.r * k, hot.g * k * k, hot.b * k * k], i * 3);
    }
    trailGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  const trailMat = keep(new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
  const trails = add(new THREE.InstancedMesh(trailGeo, trailMat, meteorCount));
  trails.name = 'meteor-trails';
  trails.frustumCulled = false;
  const flashMat = keep(new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  const flashes = add(new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 2)), flashMat, meteorCount));
  flashes.name = 'meteor-flashes';
  flashes.frustumCulled = false;
  const meteors = Array.from({ length: meteorCount }, (_, i) => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), wait: 0.4 + i * 0.7, falling: false, flash: 0, at: new THREE.Vector3() }));
  const flashColour = new THREE.Color();
  for (let i = 0; i < meteorCount; i++) {
    heads.setMatrixAt(i, HIDDEN);
    trails.setMatrixAt(i, HIDDEN);
    flashes.setMatrixAt(i, HIDDEN);
    flashes.setColorAt(i, flashColour.set(0x000000));
  }

  function launch(m) {
    m.pos.set(between(-90, 90), between(80, 110), between(-200, -90));
    const side = rand() < 0.5 ? -1 : 1;
    m.at.set(side * between(18, 80), 0, between(-160, -40));
    m.vel.subVectors(m.at, m.pos).normalize().multiplyScalar(between(48, 72));
    m.falling = true;
  }

  // ----- embers drifting up through the smoke -----
  const emberCount = tier.embers;
  const emberPos = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) emberPos.set([between(-40, 40), between(0, 30), between(-90, 10)], i * 3);
  const emberGeo = keep(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMap = keep(puffTexture('rgba(255, 190, 110, 1)', 'rgba(255, 120, 40, 0)'));
  const embers = add(new THREE.Points(emberGeo, keep(new THREE.PointsMaterial({ map: emberMap, size: 0.35, color: 0xffa040, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))));
  embers.frustumCulled = false;

  // ----- where things stand -----
  let D = 0;
  let clock = 0;
  // The junction ahead or being turned at, fixed in path space:
  // { at, exit (null until the donkey commits), leg, theta, turnT, turnSeconds, group }.
  let junction = null;
  // Crossroads already behind, drawn straight on until they are out of sight: { at, yaw, group, gap }.
  const trailing = [];
  // Stretches of path where street items keep away: behind a crossroad's own arms, the beach.
  const gaps = [];
  let beachGap = null;
  let oceanAlpha = 0;
  // The street ends close ahead, so the sand fades up from the ground's colour (and the sea
  // fades in) instead of popping up in the middle of the frame.
  let sandIn = 0;
  // The sand texture multiplies the material colour, so the fade starts from the colour that,
  // times the texture, is the ground's.
  const sandTint = new THREE.Color(SAND_TINT);
  const groundColour = new THREE.Color(...['r', 'g', 'b'].map((c) => Math.min(1, ground.material.color[c] / Math.max(sandTint[c], 1e-3))));
  const sandColour = new THREE.Color(0xffffff);
  let backwash = 0; // how far the sea has drawn back since the beach was told to end
  const out = { x: 0, z: 0, yaw: 0 };
  const jp = { x: 0, z: 0 }; // reused every frame, as `out` is

  // Where the junction stands: before it the donkey is on the old street; past it, on the exit street.
  function junctionPoint(uJ) {
    if (uJ >= 0 || junction.exit === null) {
      jp.x = 0;
      jp.z = -uJ;
    } else {
      jp.x = junction.leg.dx * uJ;
      jp.z = junction.leg.dz * uJ;
    }
    return jp;
  }

  // Where a point u ahead of the donkey along the path and x across it stands, in the frame
  // the city root has before it yaws.
  function place(u, x) {
    out.yaw = 0;
    if (!junction) {
      out.x = x;
      out.z = -u;
      return;
    }
    const uJ = junction.at - D;
    const { x: jx, z: jz } = junctionPoint(uJ);
    if (u <= uJ || junction.exit === null) {
      out.x = jx + x;
      out.z = jz - (u - uJ);
      return;
    }
    const { leg } = junction;
    const k = u - uJ;
    out.x = jx + leg.dx * k + leg.rx * x;
    out.z = jz + leg.dz * k + leg.rz * x;
    out.yaw = (-junction.exit * Math.PI) / 2;
  }

  // Whether an item at s is off the beach: false (it stands), true (gone) or SINK (going down
  // into the sand while the sand comes up, so the street never vanishes in one frame).
  function offBeach(g, s, clear, k) {
    if (k.beach) {
      // Palms keep to the first stretch of sand, which the sea never reaches. Further on
      // they would stand in the sea, or rise out of the surf as the shore runs ahead of the
      // donkey.
      if (s + clear <= g.from + SHORE_LEAD || s - clear >= g.to) return false;
    } else {
      const c = k.beachClear ?? clear;
      if (s + c <= g.from || s - c >= g.to) return false;
      if (k.overhead && s - DECK.depth / 2 < g.from) return false;
    }
    return sandIn < 1 && !k.noSink ? SINK : true;
  }

  // The junction square and the crossroad's own arms have their own blocks; the beach has sand.
  function hidden(u, clear, k) {
    const s = D + u;
    let sink = false;
    for (const g of gaps) {
      const h = g.beach ? offBeach(g, s, clear, k) : s + clear > g.from && s - clear < g.to;
      if (h === true) return true;
      if (h === SINK) sink = true;
    }
    if (junction) {
      const uJ = junction.at - D;
      if (u <= uJ ? u + clear > uJ - HALF : junction.exit === null || u - uJ - clear < STUB) return true;
    }
    return sink ? SINK : false;
  }

  function placeKinds() {
    for (const k of kinds) {
      const { mesh, items } = k;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const u = SPAN - BEHIND - wrap(it.s + D, SPAN);
        const h = hidden(u, it.clear ?? k.clear, k);
        if (h === true) {
          mesh.setMatrixAt(i, HIDDEN);
          continue;
        }
        let { y, sx, sy, sz } = it;
        if (k === smoke) {
          const rise = wrap(clock * 0.07 + it.base + it.column * 0.13, 1);
          y = 2 + rise * 28;
          sx = sy = sz = 3 + rise * 10;
        }
        if (h === SINK) {
          y *= 1 - smooth(sandIn);
          sy *= 1 - smooth(sandIn);
        }
        place(u, it.x);
        m4.compose(v3.set(out.x, y, out.z), quat.setFromAxisAngle(UP, out.yaw + it.r), scl.set(sx, sy, sz));
        mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  const freeCrossing = () => crossings.find((g) => g !== junction?.group && !trailing.some((t) => t.group === g)) ?? dropOldest();
  function dropOldest() {
    const t = trailing.shift();
    gaps.splice(gaps.indexOf(t.gap), 1);
    t.group.visible = false;
    return t.group;
  }

  // The turn is done and the junction is behind the camera: the path is straight again. The
  // crossroad's set stays where it was, turned, and its stretch stays clear, until out of sight.
  function straighten() {
    if (junction.exit === null) {
      junction.group.visible = false;
    } else {
      const gap = { from: junction.at - HALF, to: junction.at + STUB };
      gaps.push(gap);
      trailing.push({ at: junction.at, yaw: junction.theta, group: junction.group, gap });
    }
    junction = null;
    root.rotation.y = 0;
  }

  function placeCrossings() {
    // Dropped in place, not filtered into a new array every frame.
    for (let i = trailing.length - 1; i >= 0; i--) {
      const t = trailing[i];
      if (D - t.at < SPAN - BEHIND) continue;
      gaps.splice(gaps.indexOf(t.gap), 1);
      t.group.visible = false;
      trailing.splice(i, 1);
    }
    for (const t of trailing) {
      place(t.at - D, 0);
      t.group.position.set(out.x, 0, out.z);
      t.group.rotation.y = t.yaw + out.yaw;
      t.group.visible = true;
      sinkStraight(t.group);
    }
    if (!junction) return;
    const { x: jx, z: jz } = junctionPoint(junction.at - D);
    junction.group.position.set(jx, 0, jz);
    junction.group.rotation.y = 0;
    junction.group.visible = true;
    sinkStraight(junction.group);
  }

  function placeBeach(dt) {
    if (beachGap && beachGap.to !== Infinity && D - BEHIND - 40 > beachGap.to) {
      gaps.splice(gaps.indexOf(beachGap), 1);
      beachGap = null;
    }
    const open = !!beachGap && beachGap.to === Infinity;
    // When the beach ends the sea draws back (and fades) and the sand runs on to the street.
    if (!beachGap) backwash = 0;
    else if (open) backwash = Math.max(0, backwash - dt * BACKWASH);
    else backwash += dt * BACKWASH;
    oceanAlpha += ((open ? 1 : 0) - oceanAlpha) * Math.min(1, dt * 2.5);
    oceanMat.opacity = oceanAlpha;
    ocean.visible = oceanAlpha > 0.01;
    if (!beachGap) sandIn = 0;
    sandMat.color.copy(groundColour).lerp(sandColour, smooth(sandIn));
    sand.visible = false;
    pier.visible = false;
    const from = beachGap?.from ?? D;
    // The shore lies a little past where the street ended, until the donkey is OCEAN_NEAR
    // from it; from then on it stays that far ahead.
    const shore = Math.max(OCEAN_NEAR, from - D + SHORE_LEAD) + backwash;
    if (beachGap) {
      const near = Math.max(from - D, -40);
      // The sand stops at the shore, so it never covers the sea.
      const far = Math.min(beachGap.to - D, shore);
      if (far > near) {
        sand.visible = true;
        place((near + far) / 2, 0);
        sand.position.set(out.x, 0.01, out.z);
        sand.rotation.y = out.yaw;
        sand.scale.set(900, 1, far - near);
        sandMap.repeat.set(90, (far - near) / 10);
        sandMap.offset.set(0, wrap((D + near) / 10, 1));
      }
      const pu = from + 16 - D;
      pier.visible = pu > -170;
      place(pu, 26);
      pier.position.set(out.x, 0, out.z);
      pier.rotation.y = out.yaw;
      pier.scale.y = Math.max(1e-3, smooth(sandIn)); // it rises with the sand, not out of nowhere
    }
    if (ocean.visible) {
      place(shore + OCEAN_DEPTH / 2, 0);
      ocean.position.set(out.x, -0.04, out.z);
      ocean.rotation.y = out.yaw;
    }
  }

  function placeSky(dt) {
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      if (m.falling) {
        m.pos.addScaledVector(m.vel, dt);
        if (m.pos.y <= 0) {
          m.falling = false;
          m.flash = 0.7;
          m.at.copy(m.pos).setY(0.5);
          m.wait = between(0.5, 2.6);
        }
      } else if ((m.wait -= dt) <= 0) launch(m);
      if (m.falling) {
        heads.setMatrixAt(i, m4.compose(m.pos, quat.identity(), scl.setScalar(1.3)));
        quat.setFromUnitVectors(UP, v3.copy(m.vel).normalize().negate());
        trails.setMatrixAt(i, m4.compose(m.pos, quat, scl.set(1.1, 26, 1.1)));
      } else {
        heads.setMatrixAt(i, HIDDEN);
        trails.setMatrixAt(i, HIDDEN);
      }
      if (m.flash > 0) {
        m.flash -= dt;
        const k = Math.max(0, m.flash / 0.7);
        flashes.setMatrixAt(i, m4.compose(m.at, quat.identity(), scl.setScalar(2 + (1 - k) * 14)));
        flashes.setColorAt(i, flashColour.setRGB(k, 0.55 * k, 0.2 * k));
      } else flashes.setMatrixAt(i, HIDDEN);
    }
    heads.instanceMatrix.needsUpdate = true;
    trails.instanceMatrix.needsUpdate = true;
    flashes.instanceMatrix.needsUpdate = true;
    if (flashes.instanceColor) flashes.instanceColor.needsUpdate = true;

    const p = emberGeo.attributes.position;
    for (let i = 0; i < emberCount; i++) {
      let x = p.getX(i) + Math.sin(clock * 0.8 + i) * dt * 0.6;
      let y = p.getY(i) + dt * (1 + (i % 5) * 0.35);
      let z = p.getZ(i) + dt * 3;
      if (y > 30 || z > 12) {
        x = between(-40, 40);
        y = between(0, 4);
        z = between(-90, -10);
      }
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    clouds.forEach((c, i) => {
      c.position.x += dt * (1 + i * 0.2);
      if (c.position.x > 380) c.position.x = -380;
    });
  }

  function blink() {
    beaconItems.forEach((b, i) => {
      if (b.red) beaconColour.set(Math.sin(clock * 3 + i) > 0.4 ? 0xff2a1a : 0x220806);
      else beaconColour.set(Math.floor(clock * 4 + i) % 2 ? 0xff2030 : 0x2a5cff);
      beacons.mesh.setColorAt(i, beaconColour);
    });
    if (beacons.mesh.instanceColor) beacons.mesh.instanceColor.needsUpdate = true;
  }

  function newJunction(at) {
    const group = freeCrossing();
    restore(group);
    return { at, exit: null, leg: null, theta: 0, turnT: 1, turnSeconds: 0, group };
  }

  // Where a beach asked for now would start: a little ahead, and past any crossroad in sight.
  // Past one run straight through whose straight street still runs on ahead, it starts right
  // after that street's first tile (the rest sinks into the sand like the street), even if the
  // donkey is already past there: that stretch is the crossroad's own, with no street items on
  // it, and the asphalt then runs up to the sand. Past one turned at, only after its arms.
  function beachStart() {
    let from = D + BEACH_LEAD;
    if (junction?.exit === 0 && junction.at + STUB + TILE > from) from = junction.at + HALF + TILE;
    else if (junction) from = Math.max(from, junction.at + STUB + TILE);
    for (const t of trailing) from = Math.max(from, t.at + STUB + TILE);
    return from;
  }

  // A crossroad never stands on the sand: when the beach runs out over a junction ahead, the
  // sand ends before its side streets' corner blocks and the street runs up to it. A junction
  // the sand starts beyond (one just turned at) is left alone.
  function endBeachBefore(j) {
    if (!beachGap || !j || j.at - CORNER_REACH <= D || j.at + STUB + TILE <= beachGap.from) return;
    beachGap.to = Math.min(beachGap.to, Math.max(D + BEACH_TAIL_NEAR, j.at - (CORNER_REACH + TILE)));
  }

  return {
    // How far the donkey leans into a turn, for the driver to yaw it.
    get heading() {
      if (!junction || junction.exit === null || junction.turnT >= 1) return 0;
      return -junction.theta * Math.sin(Math.PI * junction.turnT) * 0.45;
    },
    // Whether the city is still yawing onto the street just turned into.
    get turning() {
      return !!junction && junction.exit !== null && junction.turnT < 1;
    },
    // Whether a beach asked for now would come up in reach and in one piece: not while the city
    // still turns or a crossroad is uncommitted or still ahead (the sand would start past it),
    // nor while closing sand still runs round the donkey that a new beach would have to drop.
    get beachReady() {
      // A crossroad not yet committed is still a question on its way: showBeach would take it back.
      if (junction && (junction.exit === null || junction.at > D || junction.turnT < 1)) return false;
      if (beachGap && beachGap.to !== Infinity && beachGap.to > D - BEHIND && beachGap.to <= beachStart()) return false;
      return true;
    },
    update(distance, dt = 0) {
      D = distance;
      clock += dt;
      uniforms.uTime.value = clock;
      if (junction && junction.exit !== null) {
        if (junction.turnT < 1) junction.turnT = Math.min(1, junction.turnT + dt / junction.turnSeconds);
        if (junction.turnT >= 1 && junction.at - D < -RESET_BEHIND) straighten();
      }
      root.rotation.y = junction && junction.exit !== null ? junction.theta * smooth(junction.turnT) : 0;
      // Before the street is placed, so what sinks and the sand's colour move together.
      if (beachGap) sandIn = Math.min(1, sandIn + dt / SAND_FADE);
      placeCrossings();
      placeKinds();
      placeBeach(dt);
      placeSky(dt);
      blink();
    },
    // z is where the junction is now (negative is ahead); null takes back one not yet turned at.
    showCrossroad(z) {
      if (z == null) {
        if (junction && junction.exit === null) straighten();
        return;
      }
      if (junction) straighten();
      junction = newJunction(D - z);
      endBeachBefore(junction);
    },
    showBeach(on) {
      if (on) {
        if (beachGap?.to === Infinity) return;
        if (junction && junction.exit === null) straighten();
        // A crossroad just turned at (or still in sight behind) keeps its corner blocks and
        // arms: the sand starts past them, never under them. (Callers wait for beachReady.)
        const from = beachStart();
        if (beachGap) {
          // A beach still closing carries on if its sand runs past where a new one would start
          // (a crossroad in between would have ended it short of its blocks). Otherwise it is
          // dropped, and the new beach fades up past the crossroad like any other.
          if (beachGap.to > from) {
            beachGap.to = Infinity;
            return;
          }
          gaps.splice(gaps.indexOf(beachGap), 1);
          sandIn = 0;
          backwash = 0;
        }
        beachGap = { from, to: Infinity, beach: true };
        gaps.push(beachGap);
        // Run straight through, the crossroad's straight street lies under the new sand: its
        // asphalt goes at once (as the street's tiles do), its blocks sink with the fade.
        if (junction?.exit === 0 && from < junction.at + STUB + TILE) {
          junction.group.userData.straight.visible = false;
          junction.group.userData.sinking = true;
        }
      } else if (beachGap) {
        if (beachGap.to === Infinity) beachGap.to = Math.max(D + BEACH_TAIL, beachGap.from + 20);
        endBeachBefore(junction);
      }
    },
    // Commit the exit at the junction (or turn on the spot if there is none) and yaw the city
    // so the new street ends up ahead over the given seconds.
    turn(dir, seconds = 0.6) {
      if (junction && junction.exit !== null) straighten();
      if (!junction) junction = newJunction(D);
      junction.exit = dir;
      junction.leg = LEGS[dir];
      junction.theta = (dir * Math.PI) / 2;
      junction.turnSeconds = seconds;
      junction.turnT = seconds > 0 && dir !== 0 ? 0 : 1;
    },
    dispose() {
      for (const obj of added) scene.remove(obj);
      for (const k of kinds) k.mesh.dispose();
      for (const mesh of [...instanced, skyline, heads, trails, flashes]) mesh.dispose();
      for (const item of disposables) item.dispose?.();
      if (scene.background === sky) scene.background = null;
      scene.fog = null;
    },
  };
}
