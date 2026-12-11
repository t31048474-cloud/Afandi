// The Great Wall under siege, at dusk: the donkey runs along the walkway between crenellated
// parapets, past watchtowers and red banners, over green ridges where the wall winds on. The
// besiegers are never seen — only the smoke of their fires on the hills and what they shoot
// (game/projectiles.js). Same surface as la-world.js, so the scene driver runs either: no
// crossroads and no beach here, the walkway always runs straight ahead (-Z).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const LANE = 2.6;
const SEG = 24; // one stretch of wall
const SEGMENTS = 10;
const SPAN = SEG * SEGMENTS; // recycle window
const BEHIND = 24; // how far behind the donkey a stretch survives before it wraps ahead
const WALK = 4.9; // half the walkway, parapet inner face
const PARAPET = 0.6; // parapet thickness
const FALL = 9; // the wall's height above the hills
const TOWER_EVERY = 3; // a watchtower every this many stretches, alternating sides
const FOG = 0x6b4a5a;

const TIERS = {
  high: { smoke: 10, fires: 12, shadows: 2048, mountains: 22 },
  mid: { smoke: 7, fires: 9, shadows: 1024, mountains: 16 },
  low: { smoke: 4, fires: 6, shadows: 0, mountains: 10 },
};

let seed = 11;
const rand = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const between = (a, b) => a + rand() * (b - a);
const wrap = (v, n) => ((v % n) + n) % n;

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Dusk over the mountains: deep blue overhead, the smoke of the siege low and orange.
function skyTexture() {
  return canvasTexture(8, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1b2140');
    g.addColorStop(0.35, '#4a3a6a');
    g.addColorStop(0.62, '#b8607a');
    g.addColorStop(0.8, '#f09a5a');
    g.addColorStop(1, '#f6c27a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function puffTexture(inner, outer) {
  return canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
}

// A banner with a golden character-like emblem (abstract strokes, not real writing).
function bannerTexture() {
  return canvasTexture(64, 128, (ctx, w, h) => {
    ctx.fillStyle = '#b3261e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2b134';
    ctx.fillRect(0, 0, w, 8);
    ctx.fillRect(0, h - 14, w, 6);
    ctx.strokeStyle = '#f2b134';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, 56, 18, 0, Math.PI * 2);
    ctx.moveTo(w / 2, 34);
    ctx.lineTo(w / 2, 78);
    ctx.moveTo(w / 2 - 14, 56);
    ctx.lineTo(w / 2 + 14, 56);
    ctx.stroke();
  });
}

// Boxes with a colour each, merged into one geometry with vertex colours.
function boxes(list) {
  const parts = list.map(({ w, h, d, x, y, z, color, ry = 0 }) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    return g;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

const STONE = ['#9a8f80', '#8c8274', '#a59a8a', '#857b6e', '#958a7b'];
const stone = () => STONE[Math.floor(rand() * STONE.length)];

// One stretch of wall in its own space: z from 0 (near end) to -SEG (far end).
function segmentGeometry() {
  const list = [];
  // The walkway: paving stones in rows.
  const rows = SEG / 1.2;
  for (let r = 0; r < rows; r++) {
    const z = -r * 1.2 - 0.6;
    let x = -WALK;
    while (x < WALK - 0.01) {
      const w = Math.min(WALK - x, between(0.9, 1.6));
      list.push({ w: w - 0.04, h: 0.2, d: 1.16, x: x + w / 2, y: -0.1, z, color: stone() });
      x += w;
    }
  }
  for (const side of [-1, 1]) {
    const x = side * (WALK + PARAPET / 2);
    // Parapet base and merlons (the crenellations), the outer wall face down to the hills.
    list.push({ w: PARAPET, h: 0.95, d: SEG, x, y: 0.475, z: -SEG / 2, color: '#8a7f70' });
    for (let m = 0; m < SEG / 1.5; m++) list.push({ w: PARAPET + 0.04, h: 0.55, d: 0.8, x, y: 1.22, z: -m * 1.5 - 0.5, color: stone() });
    list.push({ w: 0.8, h: FALL, d: SEG, x: side * (WALK + 0.4), y: -FALL / 2 - 0.2, z: -SEG / 2, color: '#76695a' });
    // Coursing on the outer face: a darker band every metre and a half.
    for (let k = 1; k < 6; k++) list.push({ w: 0.84, h: 0.06, d: SEG, x: side * (WALK + 0.4), y: -k * 1.5, z: -SEG / 2, color: '#5e5347' });
  }
  return boxes(list);
}

// A two-storey watchtower on a bastion beside the walkway, with a sweeping tiled roof.
function towerGeometry() {
  const list = [];
  const x0 = WALK + PARAPET + 3.2;
  list.push({ w: 6, h: FALL + 4.2, d: 7, x: x0, y: (FALL + 4.2) / 2 - FALL - 0.2, z: -SEG / 2, color: '#8c8274' });
  for (let m = 0; m < 4; m++) list.push({ w: 0.9, h: 0.6, d: 0.6, x: x0 - 2.4 + m * 1.6, y: 4.3, z: -SEG / 2 + 3.3, color: stone() });
  list.push({ w: 4.4, h: 2.2, d: 5.2, x: x0, y: 5.1, z: -SEG / 2, color: '#a3362a' });
  list.push({ w: 5.8, h: 0.35, d: 6.6, x: x0, y: 6.35, z: -SEG / 2, color: '#2f6e52' });
  list.push({ w: 4.2, h: 0.9, d: 5, x: x0, y: 6.95, z: -SEG / 2, color: '#2f6e52' });
  list.push({ w: 2.2, h: 0.5, d: 2.6, x: x0, y: 7.6, z: -SEG / 2, color: '#2a6048' });
  // Eaves turned up at the corners.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) list.push({ w: 0.5, h: 0.25, d: 0.5, x: x0 + sx * 3, y: 6.6, z: -SEG / 2 + sz * 3.4, color: '#f2b134' });
  return boxes(list);
}

// A low-poly mountain: a cone with its rim jittered, flat-shaded.
function mountainGeometry() {
  const g = new THREE.ConeGeometry(1, 1, 9, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.49) {
      pos.setX(i, pos.getX(i) * between(0.75, 1.2));
      pos.setZ(i, pos.getZ(i) * between(0.75, 1.2));
      pos.setY(i, y + between(-0.06, 0.06));
    }
  }
  g.computeVertexNormals();
  return g;
}

export function createChinaWorld(scene, { quality = 'mid' } = {}) {
  seed = 11;
  const tier = TIERS[quality] ?? TIERS.mid;
  const added = [];
  const disposables = [];
  const add = (obj, parent = scene) => {
    parent.add(obj);
    if (parent === scene) added.push(obj);
    return obj;
  };
  const keep = (item) => (disposables.push(item), item);

  const sky = keep(skyTexture());
  scene.background = sky;
  scene.fog = new THREE.Fog(FOG, 40, 260);

  add(new THREE.HemisphereLight(0xb8a8d8, 0x3a2a24, 1.15));
  const sun = new THREE.DirectionalLight(0xffa06a, 2.2);
  sun.position.set(-18, 22, -10);
  sun.target.position.set(0, 0, -10);
  if (tier.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(tier.shadows, tier.shadows);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 18, bottom: -14, near: 1, far: 80 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
  }
  add(sun);
  add(sun.target);

  const root = add(new THREE.Group());
  root.name = 'wall';

  // The hills below the wall.
  const hills = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: 0x3f5a3a, roughness: 1 }))));
  hills.position.y = -FALL - 0.2;
  hills.receiveShadow = true;

  // ----- the wall: stretches recycled along the run -----
  const stoneMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  const segGeo = keep(segmentGeometry());
  const towerGeo = keep(towerGeometry());
  const bannerTex = keep(bannerTexture());
  const bannerMat = keep(new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide, roughness: 0.8 }));
  const bannerGeo = keep(new THREE.PlaneGeometry(0.7, 1.4, 1, 4));
  const poleGeo = keep(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 6));
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.7 }));
  const segments = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(segGeo, stoneMat);
    wall.castShadow = !!tier.shadows;
    wall.receiveShadow = true;
    g.add(wall);
    if (i % TOWER_EVERY === 0) {
      const tower = new THREE.Mesh(towerGeo, stoneMat);
      tower.scale.x = (i / TOWER_EVERY) % 2 ? -1 : 1;
      tower.castShadow = !!tier.shadows;
      tower.receiveShadow = true;
      g.add(tower);
    }
    // Banners on the parapets, every half stretch, both sides.
    const banners = [];
    for (const side of [-1, 1]) {
      for (const z of [-6, -18]) {
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(side * (WALK + PARAPET / 2), 2.9, z);
        g.add(pole);
        const banner = new THREE.Mesh(bannerGeo, bannerMat);
        banner.position.set(side * (WALK + PARAPET / 2) + side * 0.02, 3.6, z - 0.38);
        banner.rotation.y = Math.PI / 2;
        g.add(banner);
        banners.push(banner);
      }
    }
    add(g, root);
    segments.push({ group: g, s: i * SEG, banners });
  }

  // ----- mountains on both sides, with the wall winding on along a ridge -----
  const mountainGeo = keep(mountainGeometry());
  const mountainMats = [0x2f4a3a, 0x3a5640, 0x485e48, 0x5a6a58].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true })));
  const mountains = [];
  const RANGE = 900;
  for (let i = 0; i < tier.mountains; i++) {
    const m = new THREE.Mesh(mountainGeo, mountainMats[i % mountainMats.length]);
    const side = i % 2 ? 1 : -1;
    const far = between(40, 220);
    const height = between(18, 46) * (0.6 + far / 260);
    m.scale.set(between(26, 60), height, between(26, 60));
    m.userData = { s: (i / tier.mountains) * RANGE, x: side * far, y: -FALL - 0.2 + height / 2 - 1 };
    add(m, root);
    mountains.push(m);
  }
  // The wall far off on the ridge: a dark band climbing over two of the mountains.
  const farWall = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 2.2, 1)), keep(new THREE.MeshStandardMaterial({ color: 0x5c5248, roughness: 1 })));
  const farWalls = new THREE.InstancedMesh(farWall.geometry, farWall.material, 60);
  farWalls.frustumCulled = false;
  add(farWalls, root);
  const farPath = Array.from({ length: 60 }, (_, i) => {
    const t = i / 59;
    return { s: t * 520, x: -70 - Math.sin(t * Math.PI * 2.2) * 26, y: -FALL + 6 + Math.sin(t * Math.PI * 3.1) * 9, yaw: Math.cos(t * Math.PI * 2.2) * 0.5 };
  });
  const tmp = new THREE.Object3D();

  // ----- the siege: smoke columns and fires on the hills -----
  const smokeTex = keep(puffTexture('rgba(60,50,56,0.85)', 'rgba(60,50,56,0)'));
  const fireTex = keep(puffTexture('rgba(255,210,120,1)', 'rgba(255,90,30,0)'));
  const plumes = [];
  for (let i = 0; i < tier.smoke; i++) {
    const side = i % 2 ? 1 : -1;
    const base = { s: (i / tier.smoke) * 500, x: side * between(30, 120), y: -FALL + 1 };
    const puffs = [];
    for (let k = 0; k < 5; k++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true, opacity: 0.55, fog: true }));
      disposables.push(sprite.material);
      add(sprite, root);
      puffs.push({ sprite, phase: k / 5 });
    }
    plumes.push({ base, puffs });
  }
  const fires = [];
  for (let i = 0; i < tier.fires; i++) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, opacity: 0.9, fog: false }));
    disposables.push(sprite.material);
    const side = i % 2 ? 1 : -1;
    sprite.userData = { s: (i / tier.fires) * 500 + 13, x: side * between(26, 110), y: -FALL + 1.5, size: between(3, 7), phase: rand() * 6 };
    add(sprite, root);
    fires.push(sprite);
  }

  let D = 0;
  let clock = 0;

  // Path distance s → z ahead of the donkey; things wrap round the window.
  const zOf = (s, span) => -(wrap(s - D + BEHIND, span) - BEHIND);

  function place() {
    for (const seg of segments) seg.group.position.z = zOf(seg.s, SPAN) + 0;
    for (const m of mountains) {
      const { s, x, y } = m.userData;
      m.position.set(x, y, -(wrap(s - D * 0.9 + 60, RANGE) - 60));
    }
    farPath.forEach((p, i) => {
      tmp.position.set(p.x, p.y, -(wrap(p.s - D * 0.75 + 40, 520) - 40));
      tmp.rotation.set(0, p.yaw, 0);
      tmp.scale.set(1, 1, 9);
      tmp.updateMatrix();
      farWalls.setMatrixAt(i, tmp.matrix);
    });
    farWalls.instanceMatrix.needsUpdate = true;
    for (const plume of plumes) {
      const z = -(wrap(plume.base.s - D * 0.85 + 40, 500) - 40);
      for (const p of plume.puffs) {
        const k = (p.phase + clock * 0.06) % 1;
        p.sprite.position.set(plume.base.x + Math.sin(k * 3 + plume.base.x) * 3 * k, plume.base.y + k * 34, z - k * 6);
        p.sprite.scale.setScalar(6 + k * 16);
        p.sprite.material.opacity = 0.55 * (1 - k) * Math.min(1, k * 6);
      }
    }
    for (const f of fires) {
      const { s, x, y, size, phase } = f.userData;
      f.position.set(x, y, -(wrap(s - D * 0.85 + 40, 500) - 40));
      f.scale.setScalar(size * (0.85 + Math.sin(clock * 9 + phase) * 0.12));
    }
  }

  return {
    // The walkway never turns and has no beach: the driver's questions about them are answered here.
    heading: 0,
    turning: false,
    beachReady: true,
    update(distance, dt = 0) {
      D = distance;
      clock += dt;
      // The banners flutter.
      for (const seg of segments) for (const [i, b] of seg.banners.entries()) b.rotation.z = Math.sin(clock * 3 + i + seg.s) * 0.08;
      place();
    },
    showCrossroad() {},
    showBeach() {},
    turn() {},
    dispose() {
      for (const obj of added) scene.remove(obj);
      farWalls.dispose();
      for (const item of disposables) item.dispose?.();
      if (scene.background === sky) scene.background = null;
      scene.fog = null;
    },
  };
}
