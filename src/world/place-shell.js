// Shared pieces of the ground-floor places (garage, wardrobe, hall): the room shell with a
// wooden floor and panelled walls, the sun of a place, anchors, and the donkey on show.
//
// Place space: floor at y = 0, centred on x/z; the back wall at z = -depth / 2, the front open
// towards +z, where the camera stands (like the dollhouse cells of the villa).
import * as THREE from 'three';
import { createKit, canvasTexture, seeded } from './props-library.js';
import { createDonkey } from '../three/donkey.js';

const PI = Math.PI;

export const FONT = 'Onest, "Segoe UI", system-ui, sans-serif';
export const BRASS = '#C9A227';
export const CREAM = '#F4EFE6';
export const TRIM = '#F7F2EA';

const DEFAULT_QUALITY = { tier: 'mid', density: 0.7, shadows: 1024 };

export function qualityOf(quality) {
  const q = { ...DEFAULT_QUALITY, ...(quality ?? {}) };
  const density = Math.min(1, Math.max(0.2, Number(q.density) || DEFAULT_QUALITY.density));
  return { tier: q.tier, density, shadows: Number(q.shadows) > 0 ? Number(q.shadows) : 0 };
}

// A look always has the three slots; nothing worn is null.
export const lookOf = (look) => ({ skin: look?.skin || 'oddiy', back: look?.back ?? null, head: look?.head ?? null });

// Planks in rows with grain lines and dark joints; tone = [r, g, b] of the wood.
export function plankTexture(seed, tone, repeat) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rng = seeded(seed);
      const rows = 8;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rng() * 200;
        while (x < w) {
          const len = 160 + rng() * 180;
          const k = 0.86 + rng() * 0.2;
          ctx.fillStyle = `rgb(${tone.map((c) => Math.min(255, Math.round(c * k))).join(',')})`;
          ctx.fillRect(x, r * rh, len, rh);
          ctx.strokeStyle = 'rgba(60,36,18,0.13)';
          ctx.lineWidth = 1;
          for (let g = 0; g < 4; g++) {
            const gy = r * rh + 6 + rng() * (rh - 12);
            ctx.beginPath();
            ctx.moveTo(x + 4, gy);
            ctx.bezierCurveTo(x + len * 0.3, gy + rng() * 6 - 3, x + len * 0.7, gy + rng() * 6 - 3, x + len - 4, gy);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(50,30,15,0.5)';
          ctx.fillRect(x, r * rh, 2, rh);
          x += len;
        }
        ctx.fillStyle = 'rgba(50,30,15,0.45)';
        ctx.fillRect(0, r * rh, w, 2);
      }
    },
    { repeat },
  );
}

// Faint stripes and diamonds; tinted per vertex, so one texture serves every wall.
function wallTexture() {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.035)';
      for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 10, h);
      ctx.fillStyle = 'rgba(0,0,0,0.05)';
      for (let y = 16; y < h; y += 64) {
        for (let x = 21; x < w; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, y - 7);
          ctx.lineTo(x + 5, y);
          ctx.lineTo(x, y + 7);
          ctx.lineTo(x - 5, y);
          ctx.closePath();
          ctx.fill();
        }
      }
    },
    { repeat: [0.8, 0.8] },
  );
}

// A wall plane w × h whose uv runs in metres, so the wall texture keeps its scale.
function wallPlane(w, h) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  return g;
}

// Floor, back and side walls, ceiling, wainscot with chair rail, skirting and cornice.
// floor: { seed, tone, roughness, metalness }. Receives shadows only.
export function buildShell(parent, { width: W, depth: D, height: H, wall, wainscot, trim = TRIM, floor, density }) {
  const shell = new THREE.Group();
  shell.name = 'shell';
  parent.add(shell);
  const back = -D / 2;

  const floorMat = new THREE.MeshStandardMaterial({
    map: plankTexture(floor.seed, floor.tone, [W / 4, D / 4]),
    roughness: floor.roughness ?? 0.6,
    metalness: floor.metalness ?? 0,
  });
  floorMat.name = 'floor';
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floorMesh.rotation.x = -PI / 2;
  floorMesh.receiveShadow = true;
  floorMesh.name = 'floor';
  shell.add(floorMesh);

  const kit = createKit({ detail: density });
  const map = wallTexture();
  kit.define('wall', () => new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.92 }));
  kit.add(wallPlane(W, H), wall, new THREE.Matrix4().makeTranslation(0, H / 2, back), 'wall');
  kit.within([-W / 2, H / 2, 0], [0, PI / 2, 0], 1, () => kit.add(wallPlane(D, H), wall, new THREE.Matrix4(), 'wall'));
  kit.within([W / 2, H / 2, 0], [0, -PI / 2, 0], 1, () => kit.add(wallPlane(D, H), wall, new THREE.Matrix4(), 'wall'));
  kit.add(new THREE.PlaneGeometry(W, D), '#FBF7F0', new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, H, 0), 'matte');

  // A run along a wall: along x on the back wall, along z on a side wall (inward normal n).
  const run = (len, put) => {
    put(0.015, [len, 0.92, 0.03], 0.46, wainscot);
    put(0.035, [len, 0.05, 0.05], 0.945, trim);
    put(0.05, [len, 0.12, 0.04], 0.06, trim);
    put(0.05, [len, 0.1, 0.08], H - 0.05, trim);
    const count = Math.max(1, Math.round(len / 0.9));
    const pw = len / count;
    for (let i = 0; i < count; i++) put(0.034, [pw - 0.16, 0.56, 0.01], 0.5, trim, -len / 2 + pw * (i + 0.5));
  };
  run(W, (out, size, y, tint, along = 0) => kit.box(size, tint, [along, y, back + out], null, 'matte'));
  for (const n of [1, -1]) {
    run(D, (out, size, y, tint, along = 0) => kit.box([size[2], size[1], size[0]], tint, [-n * W / 2 + n * out, y, along], null, 'matte'));
  }
  kit.build(shell, { receiveShadow: true });
  return shell;
}

// The place's sun: a warm directional light that casts the shadows when the tier has them.
export function sunLight(parent, q, { color = 0xfff0d8, intensity = 2.2, position, target, size = 7 }) {
  const sun = new THREE.DirectionalLight(color, intensity);
  sun.name = 'sun';
  sun.position.set(...position);
  sun.target.position.set(...target);
  parent.add(sun, sun.target);
  if (q.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadows, q.shadows);
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: 30 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
  }
  return sun;
}

// anchor(name, position, eye, { panel, frame, rotation, face, panelAnchor, eyePortrait }): an
// Object3D the camera looks at, with the eye in the group's space. face: true turns its +Z
// towards the eye. eyePortrait: the eye on a portrait screen (see poseFor in director.js).
export function anchorMaker(group, anchors) {
  return (name, position, eye, { panel = null, frame, rotation = null, face = false, panelAnchor = null, eyePortrait = null } = {}) => {
    const a = new THREE.Object3D();
    a.name = `anchor:${name}`;
    a.position.set(...position);
    if (rotation) a.rotation.set(...rotation);
    if (face) a.lookAt(new THREE.Vector3(...eye));
    a.userData.eye = [...eye];
    if (eyePortrait) a.userData.eyePortrait = [...eyePortrait];
    if (panel) a.userData.panel = { ...panel };
    a.userData.frame = frame ?? (panel ? { width: panel.width * 1.12, height: panel.height * 1.12 } : null);
    if (panelAnchor) a.userData.panelAnchor = panelAnchor;
    group.add(a);
    anchors[name] = a;
    return a;
  };
}

// What the stage's own environment used to give every material before the world dropped it.
const ENV_INTENSITY = 0.45;

// A small painted room for metal to reflect: a light ceiling with a lamp, the walls with two
// bright windows on the horizon, a wooden floor. Equirectangular; the renderer makes its PMREM
// the first time a material asks for it.
export function roomEnvironment({ wall = '#E9DFD3', floor = '#9A6B44' } = {}) {
  const texture = canvasTexture(
    256,
    128,
    (ctx, w, h) => {
      const fall = ctx.createLinearGradient(0, 0, 0, h);
      fall.addColorStop(0, '#FFF8EE');
      fall.addColorStop(0.36, wall);
      fall.addColorStop(0.56, wall);
      fall.addColorStop(0.6, floor);
      fall.addColorStop(1, '#4A3020');
      ctx.fillStyle = fall;
      ctx.fillRect(0, 0, w, h);
      const lamp = ctx.createRadialGradient(w / 2, 0, 0, w / 2, 0, h * 0.4);
      lamp.addColorStop(0, 'rgba(255,244,220,1)');
      lamp.addColorStop(1, 'rgba(255,244,220,0)');
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, w, h * 0.4);
      ctx.fillStyle = '#FFFFFF';
      for (const x of [0.18, 0.68]) ctx.fillRect(x * w, h * 0.3, w * 0.12, h * 0.18);
    },
    { lean: true, anisotropy: 1 },
  );
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.name = 'room-environment';
  return texture;
}

// The donkey for a place: faces +z (the camera) turned by `turn`, scaled to the room, its body
// centred on the holder. The model arrives later; createDonkey adds it when it does and
// leaves it out when disposed first.
//
// The world's stage has no environment, so the donkey gets the place's own (`room` colours):
// light() puts it on every lit material — the coat, the eyes, what is worn. Call light() after
// each change of look, and light(false) every frame, which only looks for the model arriving.
// The place disposes `environment` with itself.
export function showDonkey(look, { scale, turn = 0, room } = {}) {
  const donkey = createDonkey(lookOf(look));
  donkey.group.name = 'donkey';
  donkey.group.scale.setScalar(scale);
  donkey.group.position.z = 0.35 * scale;
  const holder = new THREE.Group();
  holder.name = 'donkey-holder';
  holder.rotation.y = PI + turn;
  holder.add(donkey.group);
  const environment = roomEnvironment(room);
  let parts = 0;
  const light = (changed = true) => {
    const now = donkey.group.children.length;
    if (!changed && now === parts) return;
    parts = now;
    donkey.group.traverse((o) => {
      for (const m of [o.material].flat()) {
        if (!m?.isMeshStandardMaterial || m.envMap === environment) continue;
        m.envMap = environment;
        m.envMapIntensity = ENV_INTENSITY;
        m.needsUpdate = true;
      }
    });
  };
  return { donkey, holder, environment, light };
}
