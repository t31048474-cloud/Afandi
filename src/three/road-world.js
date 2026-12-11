// The road to Chimgan: seamless scrolling terrain, a far mountain range, a rutted dirt road,
// poplar rows, junipers, blossoming apricots, yurts, tulips, grass, clouds and soft light.
// Shared by the runner and the home page. update(distance, dt) scrolls everything.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const LANE = 2.5;
const TILE = 160;
const SPAN = 150;
const ROAD_WIDTH = 9;
const SKY_TOP = '#5f9fd6';
const SKY_MID = '#a9cbe4';
const SKY_LOW = '#f4dcb2';

// ---------- noise (periodic along z, so terrain tiles repeat without a seam) ----------
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x, z, period) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const w = (v) => ((v % period) + period) % period;
  const a = hash(ix, w(iz));
  const b = hash(ix + 1, w(iz));
  const c = hash(ix, w(iz + 1));
  const d = hash(ix + 1, w(iz + 1));
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x, z, period, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * f, z * f, period * f);
    amp *= 0.5;
    f *= 2;
  }
  return sum / (1 - 0.5 ** octaves);
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- terrain ----------
function terrainHeight(x, z) {
  const ax = Math.abs(x);
  const lift = smoothstep(8.5, 60, ax);
  const hills = fbm(x / 40, z / 40, TILE / 40, 4);
  const ridge = 1 - Math.abs(2 * fbm(x / 20, z / 20, TILE / 20, 3) - 1);
  const ground = (fbm(x / 6, z / 5, TILE / 5, 2) - 0.5) * 0.35 * (1 - lift);
  return lift * lift * (3 + 30 * hills + 12 * ridge * lift) + ground - (ax < 5.6 ? 0.06 : 0);
}

const COLORS = {
  dry: new THREE.Color(0xcdb875),
  green: new THREE.Color(0x8ea353),
  dirt: new THREE.Color(0xb39a6a),
  rock: new THREE.Color(0x8a8178),
  snow: new THREE.Color(0xf4f2ec),
};

function buildTerrainTile() {
  const geometry = new THREE.PlaneGeometry(260, TILE, 104, 64);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const normals = new Float32Array(pos.count * 3);
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const e = 0.6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) + TILE / 2;
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    const nx = terrainHeight(x - e, z) - terrainHeight(x + e, z);
    const nz = terrainHeight(x, z - e) - terrainHeight(x, z + e);
    const len = Math.hypot(nx, 2 * e, nz);
    normals.set([nx / len, (2 * e) / len, nz / len], i * 3);
    const ny = (2 * e) / len;
    c.copy(COLORS.dry).lerp(COLORS.green, smoothstep(0.42, 0.68, fbm(x / 14, z / 12, TILE / 12, 3)));
    c.lerp(COLORS.dirt, smoothstep(5.4, 4.6, Math.abs(x)) * 0.6);
    c.lerp(COLORS.rock, Math.max(smoothstep(0.86, 0.7, ny), smoothstep(14, 22, y)));
    c.lerp(COLORS.snow, smoothstep(24, 30, y) * smoothstep(0.55, 0.75, ny));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function buildRange() {
  const geometry = new THREE.PlaneGeometry(1000, 300, 200, 50);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const haze = new THREE.Color(0xa6bcd6);
  const stone = new THREE.Color(0x6f7c93);
  const snow = new THREE.Color(0xf6f4f0);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const depth = (150 - z) / 300;
    const ridge = 1 - Math.abs(2 * fbm(x / 70 + 13, z / 55, 1e6, 5) - 1);
    const y = 8 + depth * 40 + ridge * ridge * (60 + depth * 70) * (1 - Math.abs(x) / 700);
    pos.setY(i, y);
    c.copy(stone).lerp(snow, smoothstep(62, 82, y)).lerp(haze, 0.25 + depth * 0.25);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// ---------- textures ----------
function canvasTexture(width, height, draw, repeat = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function skyTexture() {
  return canvasTexture(4, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SKY_TOP);
    g.addColorStop(0.42, SKY_MID);
    g.addColorStop(0.6, SKY_LOW);
    g.addColorStop(1, SKY_LOW);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function roadTexture() {
  return canvasTexture(
    256,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#a5805a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const shade = 120 + Math.random() * 70;
        ctx.fillStyle = `rgba(${shade}, ${shade * 0.78}, ${shade * 0.55}, ${0.12 + Math.random() * 0.2})`;
        ctx.fillRect(Math.random() * w, 4 + Math.random() * (h - 8), 1 + Math.random() * 3, 1 + Math.random() * 3);
      }
      // Ruts sit on the lane boundaries, so the three lanes read without painted lines.
      for (const fx of [0.361, 0.639]) {
        const g = ctx.createLinearGradient(fx * w - 9, 0, fx * w + 9, 0);
        g.addColorStop(0, 'rgba(70, 48, 30, 0)');
        g.addColorStop(0.5, 'rgba(70, 48, 30, 0.42)');
        g.addColorStop(1, 'rgba(70, 48, 30, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(fx * w - 9, 0, 18, h);
      }
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = `rgba(${200 + Math.random() * 40}, ${190 + Math.random() * 40}, ${170 + Math.random() * 30}, 0.85)`;
        ctx.beginPath();
        ctx.arc(0.1 * w + Math.random() * 0.8 * w, 8 + Math.random() * (h - 16), 1 + Math.random() * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const [x0, x1] of [[0, 0.14], [1, 0.86]]) {
        const g = ctx.createLinearGradient(x0 * w, 0, x1 * w, 0);
        g.addColorStop(0, 'rgba(176, 156, 98, 1)');
        g.addColorStop(1, 'rgba(176, 156, 98, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(Math.min(x0, x1) * w, 0, Math.abs(x1 - x0) * w, h);
      }
    },
    true,
  );
}

function puffTexture(inner, outer) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    for (const [x, y, r] of [[128, 150, 90], [80, 160, 60], [176, 162, 64], [110, 110, 62], [158, 118, 56]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
}

// ---------- props ----------
function paint(geometry, fn) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    fn(c, pos.getX(i), pos.getY(i), pos.getZ(i));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function lumpy(geometry, amount, freq) {
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = 1 + (fbm(x * freq + 7, (z + y) * freq + 3, 1e6, 2) - 0.5) * amount;
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const clean = (g) => {
  g.deleteAttribute('uv');
  return g;
};

// Icosahedra come unindexed with flat normals; welding them gives smooth, mergeable blobs.
const ico = (r, detail) => {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g);
};

function poplarGeometry() {
  const trunk = paint(clean(new THREE.CylinderGeometry(0.1, 0.16, 2.6, 7).translate(0, 1.3, 0)), (c) => c.set(0x6b4a30));
  const crown = lumpy(new THREE.SphereGeometry(1, 12, 16), 0.32, 2.2);
  crown.scale(0.95, 4.4, 0.95).translate(0, 5.6, 0);
  paint(clean(crown), (c, x, y) => c.set(0x2f6b39).lerp(new THREE.Color(0x8fbf4f), smoothstep(2.5, 9.5, y) * 0.8));
  return mergeGeometries([trunk, crown]);
}

function juniperGeometry() {
  const parts = [paint(clean(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 6).translate(0, 0.6, 0)), (c) => c.set(0x5a3e28))];
  [[1.5, 1.6], [1.2, 2.7], [0.8, 3.6]].forEach(([r, y]) => {
    const g = lumpy(ico(r, 2), 0.42, 1.8);
    g.scale(1, 0.9, 1).translate(0, y, 0);
    parts.push(paint(clean(g), (c, x, yy) => c.set(0x26503a).lerp(new THREE.Color(0x5e8a4c), smoothstep(1, 4.4, yy) * 0.7)));
  });
  return mergeGeometries(parts);
}

function apricotGeometry() {
  const parts = [paint(clean(new THREE.CylinderGeometry(0.1, 0.18, 1.8, 6).translate(0, 0.9, 0)), (c) => c.set(0x5d3f2a))];
  [[0, 2.4, 0, 1.2], [0.8, 2.1, 0.3, 0.8], [-0.7, 2.2, -0.2, 0.85], [0.1, 2.9, -0.5, 0.8]].forEach(([x, y, z, r]) => {
    const g = lumpy(ico(r, 2), 0.3, 2.4).translate(x, y, z);
    parts.push(paint(clean(g), (c, px, py, pz) => c.set(0xf3c6cf).lerp(new THREE.Color(0xffffff), (fbm(px * 3, pz * 3 + py, 1e6, 2) > 0.55 ? 0.7 : 0))));
  });
  return mergeGeometries(parts);
}

function rockGeometry() {
  const g = lumpy(ico(1, 2), 0.55, 1.3);
  g.scale(1.2, 0.7, 1);
  return paint(clean(g), (c, x, y) => c.set(0x8d847a).lerp(new THREE.Color(0x7d8c4d), smoothstep(0.2, 0.6, y) * 0.55));
}

function yurtGeometry() {
  const profile = [[0, 0], [1.9, 0], [1.96, 1.25], [1.7, 1.55], [0.42, 2.45], [0.3, 2.6], [0, 2.62]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(profile, 22);
  paint(clean(body), (c, x, y, z) => {
    if (y < 1.26) c.set(Math.abs(y - 1.0) < 0.12 ? 0xc2573a : 0xf2e8d6);
    else c.set(0xb04a30).lerp(new THREE.Color(0xe7d2ae), y > 2.4 ? 1 : 0);
  });
  body.computeVertexNormals();
  const door = paint(clean(new THREE.BoxGeometry(0.8, 1.15, 0.2).translate(0, 0.58, 1.9)), (c) => c.set(0x7a2e12));
  return mergeGeometries([body, door]);
}

function tulipGeometry() {
  const parts = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + i;
    const r = 0.18 + (i % 3) * 0.12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    parts.push(paint(clean(new THREE.CylinderGeometry(0.015, 0.02, 0.42, 4).translate(x, 0.21, z)), (c) => c.set(0x4e7a32)));
    const bloom = new THREE.ConeGeometry(0.075, 0.18, 6).rotateX(Math.PI).translate(x, 0.5, z);
    parts.push(paint(clean(bloom), (c) => c.set(i % 4 === 0 ? 0xf2b134 : 0xd9322c)));
  }
  return mergeGeometries(parts);
}

function grassGeometry() {
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.ConeGeometry(0.06, 0.7 + (i % 3) * 0.2, 3).translate(0, 0.35, 0);
    blade.rotateZ((i - 2) * 0.28).rotateY(i * 1.3);
    parts.push(paint(clean(blade), (c, x, y) => c.set(0x6f8a3a).lerp(new THREE.Color(0xd7c879), smoothstep(0.1, 0.8, y))));
  }
  return mergeGeometries(parts);
}

// Instanced props drift towards the camera and wrap around.
function scatter(count, place) {
  return Array.from({ length: count }, (_, i) => ({ ...place(i), r: Math.random() * Math.PI * 2 }));
}

const m4 = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const scl = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

const wrap = (v, n) => ((v % n) + n) % n;
// Terrain noise coordinate under a world z, given how far the road has scrolled.
const groundZ = (z, distance) => wrap(z - distance - 30, TILE);

function placeAll(mesh, items, offset) {
  items.forEach((item, i) => {
    const z = ((item.z + offset) % SPAN) - SPAN + 14;
    pos.set(item.x, terrainHeight(item.x, groundZ(z, offset)) - 0.08, z);
    quat.setFromAxisAngle(up, item.r);
    scl.setScalar(item.s);
    m4.compose(pos, quat, scl);
    mesh.setMatrixAt(i, m4);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

// Sway from the instance position, scaled by height, so trunks stay put and tops move.
function addWind(material, uniforms, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
          float sway = sin(uTime * 1.6 + root.x * 0.35 + root.z * 0.21) + 0.4 * sin(uTime * 3.1 + root.z);
          transformed.x += sway * ${strength.toFixed(3)} * max(0.0, position.y - 0.6);
        #endif`,
      );
  };
}

export function createRoadWorld(scene, { shadows = true } = {}) {
  const uniforms = { uTime: { value: 0 } };
  const sky = skyTexture();
  scene.background = sky;
  scene.fog = new THREE.Fog(SKY_LOW, 55, 190);

  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0xa58459, 1.25));
  const sun = new THREE.DirectionalLight(0xffefd6, 2.6);
  sun.position.set(7, 15, 9);
  sun.target.position.set(0, 0, -6);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 18, bottom: -10, near: 1, far: 50 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const tileGeometry = buildTerrainTile();
  const tiles = [0, 1, 2].map(() => {
    const mesh = new THREE.Mesh(tileGeometry, groundMat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  });

  const range = new THREE.Mesh(buildRange(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false, fog: false }));
  range.position.set(0, -2, -360);
  scene.add(range);

  const roadMap = roadTexture();
  roadMap.repeat.set(1, (TILE * 2) / 9);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, TILE * 2), new THREE.MeshStandardMaterial({ map: roadMap, roughness: 0.92 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, -TILE + 20);
  road.receiveShadow = true;
  scene.add(road);

  const foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  addWind(foliage, uniforms, 0.018);
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  addWind(grassMat, uniforms, 0.16);
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

  const kinds = [];
  const kind = (geometry, material, items, cast = false) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.frustumCulled = false;
    mesh.castShadow = cast && shadows;
    mesh.receiveShadow = true;
    scene.add(mesh);
    kinds.push({ mesh, items });
  };

  const side = (i) => (i % 2 ? 1 : -1);
  kind(poplarGeometry(), foliage, scatter(40, (i) => ({ x: side(i) * (7.4 + Math.random() * 0.6), z: Math.floor(i / 2) * (SPAN / 20) + (i % 2) * 2, s: 0.85 + Math.random() * 0.3 })), true);
  kind(juniperGeometry(), foliage, scatter(22, (i) => ({ x: side(i) * (14 + Math.random() * 26), z: Math.random() * SPAN, s: 0.8 + Math.random() * 0.8 })));
  kind(apricotGeometry(), solid, scatter(12, (i) => ({ x: side(i) * (10.5 + Math.random() * 8), z: Math.random() * SPAN, s: 0.9 + Math.random() * 0.4 })));
  kind(rockGeometry(), solid, scatter(26, (i) => ({ x: side(i) * (5.6 + Math.random() * 30), z: Math.random() * SPAN, s: 0.3 + Math.random() * 0.9 })));
  kind(yurtGeometry(), solid, scatter(4, (i) => ({ x: side(i) * (17 + Math.random() * 6), z: (i * SPAN) / 4 + Math.random() * 20, s: 1 })));
  kind(tulipGeometry(), solid, scatter(70, (i) => ({ x: side(i) * (5.4 + Math.random() * 7), z: Math.random() * SPAN, s: 0.9 + Math.random() * 0.6 })));
  kind(grassGeometry(), grassMat, scatter(240, (i) => ({ x: side(i) * (4.8 + Math.random() * 16), z: Math.random() * SPAN, s: 0.7 + Math.random() * 0.8 })));

  const cloudMap = puffTexture('rgba(255,255,255,0.95)', 'rgba(255,255,255,0)');
  const clouds = Array.from({ length: 8 }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudMap, fog: false, depthWrite: false, opacity: 0.88 }));
    sprite.position.set(-260 + i * 70 + Math.random() * 30, 70 + Math.random() * 40, -380 + Math.random() * 120);
    sprite.scale.set(70 + Math.random() * 50, 36 + Math.random() * 18, 1);
    scene.add(sprite);
    return sprite;
  });
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: puffTexture('rgba(255,236,196,0.75)', 'rgba(255,220,170,0)'), fog: false, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  glow.position.set(-40, 40, -470);
  glow.scale.set(420, 160, 1);
  scene.add(glow);

  return {
    sun,
    update(distance, dt = 0) {
      uniforms.uTime.value += dt;
      // Three tiles keep ground under the camera and out to the fog line at every scroll offset.
      tiles.forEach((tile, i) => {
        tile.position.z = -3 * TILE + TILE / 2 + 30 + wrap(distance + i * TILE, 3 * TILE);
      });
      roadMap.offset.y = (distance / 9) % 1;
      for (const { mesh, items } of kinds) placeAll(mesh, items, distance);
      clouds.forEach((c, i) => {
        c.position.x += dt * (1.2 + i * 0.15);
        if (c.position.x > 320) c.position.x = -320;
      });
    },
  };
}
