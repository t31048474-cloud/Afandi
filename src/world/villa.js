// The villa: a warm three-storey mansion at sunset that is also the site map. Seen from the
// front it is a cream façade with columns, balconies, terracotta roof and glowing arched
// windows over a pool with palms; setOpen() slides the front wall into the ground and the
// house becomes a dollhouse cutaway of 20 cells (3 floors × 7 columns, the garage takes two).
// Each cell has its colour on the walls, a warm glow, a sign with a 2D emblem and its name in
// the UI language, and a few furniture silhouettes.
//
// Performance: static geometry is merged per material, repeats (windows, columns, balusters,
// palms, bushes, lamps, halos) are InstancedMesh, textures are small canvases, and only big
// shapes cast shadows. At density 1: about 40 draw calls (+5 shadow casters) and 80k
// triangles with the façade closed, 34 calls and 34k triangles as the open cutaway.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOV, CAPTION_BAND, fitBand } from './framing.js';

// ---------- dimensions (builder-local units ≈ metres) ----------
const COLS = 7;
const CELL_W = 4;
const FLOOR_H = 3.6;
const SLAB = 0.3;
const ROOM_H = FLOOR_H - SLAB;
const HALF_W = (COLS * CELL_W) / 2; // 14
// Rooms are shallow, like a dollhouse: from the cutaway eye the dividers then hide little of
// the outer rooms.
const FRONT = 2; // inner face of the front wall
const BACK = -2; // inner face of the back wall
const WALL = 0.3;
const FACE = FRONT + WALL; // outer face of the façade
const DIV = 0.08; // half a divider
const TOP = 3 * FLOOR_H; // underside of the roof slab
const EAVE = TOP + SLAB + 0.25; // top of the cornice, where the roof starts
const RIDGE = EAVE + 2.1;
const SLIDE = 14; // how far the façade sinks when open

const DEFAULT_QUALITY = { tier: 'mid', density: 0.7, shadows: 1024 };

// ---------- layout ----------
const GROUND = [
  { id: 'garage', col: 0, span: 2, path: '/garage' },
  { id: 'wardrobe', col: 2, span: 1, path: '/wardrobe' },
  { id: 'entrance', col: 3, span: 1, path: '/subjects' },
  { id: 'hall', col: 4, span: 1, path: '/me' },
  { id: 'cards', col: 5, span: 1, path: '/cards' },
  { id: 'garden', col: 6, span: 1, path: null },
];

const ROOM_NAMES = {
  garage: { ru: 'Гараж', uz: 'Garaj', en: 'Garage', de: 'Garage' },
  wardrobe: { ru: 'Гардероб', uz: 'Garderob', en: 'Wardrobe', de: 'Garderobe' },
  entrance: { ru: 'Вход', uz: 'Kirish', en: 'Entrance', de: 'Eingang' },
  hall: { ru: 'Профиль', uz: 'Profil', en: 'Profile', de: 'Profil' },
  cards: { ru: 'Карточки', uz: 'Kartochkalar', en: 'Cards', de: 'Karten' },
  garden: { ru: 'Зимний сад', uz: 'Qishki bogʻ', en: 'Winter garden', de: 'Wintergarten' },
};

const ROOM_COLORS = {
  garage: '#2E4A6B',
  wardrobe: '#A85B78',
  entrance: '#C08A3E',
  hall: '#8A5A34',
  cards: '#C9762E',
  garden: '#4E8A4F',
};

const subjectList = (subjects) => {
  const list = Array.isArray(subjects) ? subjects : (subjects?.subjects ?? []);
  return [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
};

// Ground floor rooms, then the subjects by catalog order: 7 on floor 1, 7 on floor 2.
export function villaLayout(subjects) {
  const cells = GROUND.map(({ id, col, span, path }) => ({ id, floor: 0, col, span, path }));
  subjectList(subjects)
    .slice(0, 2 * COLS)
    .forEach((s, i) => cells.push({ id: s.id, floor: 1 + Math.floor(i / COLS), col: i % COLS, span: 1, path: `/s/${s.id}` }));
  return cells;
}

const cellX0 = (cell) => -HALF_W + cell.col * CELL_W;
const cellX1 = (cell) => cellX0(cell) + cell.span * CELL_W;
const cellCx = (cell) => (cellX0(cell) + cellX1(cell)) / 2;
const roomY = (floor) => floor * FLOOR_H + SLAB;

// ---------- small helpers ----------
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const color = (c) => (c instanceof THREE.Color ? c.clone() : new THREE.Color(c));
const round3 = (v) => Math.round(v * 1000) / 1000;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Collects geometries for one material; build() merges them into one BufferGeometry with
// position, normal, uv and color. `paint` is a colour or (x, y, z, out) => void.
class Bucket {
  constructor(uv) {
    this.parts = [];
    this.uv = uv;
  }

  add(geometry, paint, matrix) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.morphAttributes = {};
    g.clearGroups();
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    if (!g.attributes.uv || this.uv) {
      const uv = new Float32Array(pos.count * 2);
      if (this.uv) {
        for (let i = 0; i < pos.count; i++) {
          const [u, v] = this.uv(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i));
          uv[i * 2] = u;
          uv[i * 2 + 1] = v;
        }
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const fixed = typeof paint === 'function' ? null : color(paint ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      if (fixed) c.copy(fixed);
      else paint(pos.getX(i), pos.getY(i), pos.getZ(i), c);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  box([x0, x1], [y0, y1], [z0, z1], paint) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return this.add(g, paint);
  }

  build() {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const merged = mergeGeometries(this.parts);
    for (const g of this.parts) g.dispose();
    this.parts = [];
    return merged;
  }
}

const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// UVs from world position along the dominant normal axis, `scale` world units per repeat.
const worldUV = (scale) => (x, y, z, nx, ny, nz) => {
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  if (ay >= ax && ay >= az) return [x / scale, z / scale];
  if (ax >= az) return [z / scale, y / scale];
  return [x / scale, y / scale];
};

// The outline of an arched opening of width w and height h, bottom centre at the origin.
function archPoints(w, h, segments = 12, sx = 1, sy = 1) {
  const r = w / 2;
  const spring = h - r;
  const pts = [new THREE.Vector2(-r, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r, spring)];
  for (let i = 1; i < segments; i++) {
    const a = (i / segments) * Math.PI;
    pts.push(new THREE.Vector2(Math.cos(a) * r, spring + Math.sin(a) * r));
  }
  pts.push(new THREE.Vector2(-r, spring));
  return pts.map((p) => new THREE.Vector2(p.x * sx, p.y * sy));
}

// ---------- canvas textures (degrade to blank textures without a 2D context) ----------
const FONT = 'Onest, "Segoe UI", Roboto, system-ui, sans-serif';

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function context2d(canvas) {
  try {
    return canvas?.getContext('2d') ?? null;
  } catch {
    return null;
  }
}

function drawScaled(ctx, scale, draw) {
  ctx.save();
  if (scale !== 1) ctx.scale(scale, scale);
  draw();
  ctx.restore();
}

// scale < 1 makes a smaller canvas for the same w × h picture (drawn under ctx.scale); lean
// drops the mipmaps, a third of a texture's memory.
function canvasTexture(w, h, draw, { repeat = false, srgb = true, scale = 1, lean = false, anisotropy = 4 } = {}) {
  const canvas = makeCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  const ctx = context2d(canvas);
  if (ctx) drawScaled(ctx, scale, () => draw(ctx, w, h));
  const texture = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture();
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (lean) {
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
  }
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function star(ctx, x, y, R, points = 5, inner = 0.45) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rr = i % 2 ? R * inner : R;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function glyph(ctx, text, size, dy = 0, family = FONT) {
  ctx.font = `800 ${size}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, dy);
}

// Simple subject symbols, drawn in light ink around (0, 0) within radius r; `accent` is the
// medallion colour, used to cut details out of the light shapes.
const EMBLEMS = {
  matematika: (ctx, r) => glyph(ctx, 'Σ', r * 1.55, r * 0.04),
  fizika: (ctx, r) => {
    ctx.lineWidth = r * 0.34;
    ctx.beginPath();
    ctx.moveTo(-0.45 * r, -0.5 * r);
    ctx.lineTo(-0.45 * r, 0.1 * r);
    ctx.arc(0, 0.1 * r, 0.45 * r, Math.PI, 0, true);
    ctx.lineTo(0.45 * r, -0.5 * r);
    ctx.stroke();
    ctx.fillStyle = '#E5484D';
    ctx.fillRect(-0.62 * r, -0.78 * r, 0.34 * r, 0.3 * r);
    ctx.fillStyle = '#3B4A66';
    ctx.fillRect(0.28 * r, -0.78 * r, 0.34 * r, 0.3 * r);
  },
  informatika: (ctx, r) => glyph(ctx, '</>', r * 1.05, r * 0.02, '"JetBrains Mono", Consolas, monospace'),
  'ingliz-tili': (ctx, r, accent) => {
    roundRect(ctx, -0.88 * r, -0.66 * r, 1.76 * r, 1.08 * r, 0.26 * r);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-0.45 * r, 0.38 * r);
    ctx.lineTo(-0.62 * r, 0.82 * r);
    ctx.lineTo(-0.08 * r, 0.4 * r);
    ctx.fill();
    ctx.fillStyle = accent;
    glyph(ctx, 'Hi!', Math.max(48, r * 0.86), -0.12 * r);
  },
  kimyo: (ctx, r, accent) => {
    const flask = () => {
      ctx.beginPath();
      ctx.moveTo(-0.2 * r, -0.78 * r);
      ctx.lineTo(0.2 * r, -0.78 * r);
      ctx.lineTo(0.2 * r, -0.28 * r);
      ctx.lineTo(0.68 * r, 0.62 * r);
      ctx.quadraticCurveTo(0.74 * r, 0.82 * r, 0.5 * r, 0.82 * r);
      ctx.lineTo(-0.5 * r, 0.82 * r);
      ctx.quadraticCurveTo(-0.74 * r, 0.82 * r, -0.68 * r, 0.62 * r);
      ctx.lineTo(-0.2 * r, -0.28 * r);
      ctx.closePath();
    };
    flask();
    ctx.fill();
    ctx.save();
    flask();
    ctx.clip();
    ctx.fillStyle = '#7CE0B5';
    ctx.fillRect(-r, 0.22 * r, 2 * r, r);
    ctx.restore();
    ctx.fillRect(-0.3 * r, -0.92 * r, 0.6 * r, 0.16 * r);
    ctx.fillStyle = accent;
    for (const [x, y, s] of [[-0.18, 0.5, 0.08], [0.16, 0.38, 0.06], [0.02, 0.62, 0.05]]) {
      ctx.beginPath();
      ctx.arc(x * r, y * r, s * r, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  biologiya: (ctx, r) => {
    const strand = (phase) => {
      ctx.beginPath();
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        ctx.lineTo(Math.sin(t * Math.PI * 2 + phase) * 0.42 * r, -0.86 * r + t * 1.72 * r);
      }
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.07 * r;
    for (let k = 1; k < 9; k++) {
      const t = k / 9;
      const y = -0.86 * r + t * 1.72 * r;
      const x = Math.sin(t * Math.PI * 2) * 0.42 * r;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(-x, y);
      ctx.stroke();
    }
    ctx.lineWidth = 0.14 * r;
    strand(0);
    strand(Math.PI);
  },
  'ona-tili': (ctx, r, accent) => {
    ctx.rotate(0.6);
    ctx.beginPath();
    ctx.moveTo(0, -0.95 * r);
    ctx.quadraticCurveTo(0.5 * r, -0.3 * r, 0.06 * r, 0.5 * r);
    ctx.lineTo(-0.06 * r, 0.5 * r);
    ctx.quadraticCurveTo(-0.5 * r, -0.3 * r, 0, -0.95 * r);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.05 * r;
    ctx.beginPath();
    ctx.moveTo(0, -0.78 * r);
    ctx.lineTo(0, 0.5 * r);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.07 * r, 0.5 * r);
    ctx.lineTo(0, 0.95 * r);
    ctx.lineTo(0.07 * r, 0.5 * r);
    ctx.fill();
  },
  adabiyot: (ctx, r, accent) => {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -0.42 * r);
      ctx.quadraticCurveTo(s * 0.42 * r, -0.62 * r, s * 0.9 * r, -0.5 * r);
      ctx.lineTo(s * 0.9 * r, 0.52 * r);
      ctx.quadraticCurveTo(s * 0.42 * r, 0.4 * r, 0, 0.6 * r);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.05 * r;
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const y = -0.26 * r + k * 0.2 * r;
        ctx.beginPath();
        ctx.moveTo(s * 0.14 * r, y);
        ctx.quadraticCurveTo(s * 0.45 * r, y - 0.12 * r, s * 0.76 * r, y - 0.05 * r);
        ctx.stroke();
      }
    ctx.beginPath();
    ctx.moveTo(0, -0.42 * r);
    ctx.lineTo(0, 0.6 * r);
    ctx.stroke();
  },
  'rus-tili': (ctx, r) => glyph(ctx, 'Я', r * 1.5, r * 0.04),
  'ozbekiston-tarixi': (ctx, r, accent) => {
    ctx.beginPath();
    ctx.moveTo(-0.44 * r, -0.12 * r);
    ctx.bezierCurveTo(-0.52 * r, -0.62 * r, -0.12 * r, -0.72 * r, 0, -0.96 * r);
    ctx.bezierCurveTo(0.12 * r, -0.72 * r, 0.52 * r, -0.62 * r, 0.44 * r, -0.12 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-0.42 * r, -0.16 * r, 0.84 * r, 0.24 * r);
    ctx.fillRect(-0.72 * r, 0.06 * r, 1.44 * r, 0.8 * r);
    for (const s of [-1, 1]) {
      ctx.fillRect(s * 0.86 * r - 0.08 * r, -0.5 * r, 0.16 * r, 1.36 * r);
      ctx.beginPath();
      ctx.arc(s * 0.86 * r, -0.52 * r, 0.11 * r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(-0.24 * r, 0.86 * r);
    ctx.lineTo(-0.24 * r, 0.46 * r);
    ctx.quadraticCurveTo(-0.24 * r, 0.24 * r, 0, 0.16 * r);
    ctx.quadraticCurveTo(0.24 * r, 0.24 * r, 0.24 * r, 0.46 * r);
    ctx.lineTo(0.24 * r, 0.86 * r);
    ctx.closePath();
    ctx.fill();
  },
  'jahon-tarixi': (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(-0.9 * r, -0.4 * r);
    ctx.lineTo(0, -0.86 * r);
    ctx.lineTo(0.9 * r, -0.4 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-0.82 * r, -0.36 * r, 1.64 * r, 0.14 * r);
    for (const x of [-0.62, -0.21, 0.21, 0.62]) ctx.fillRect((x - 0.08) * r, -0.18 * r, 0.16 * r, 0.8 * r);
    ctx.fillRect(-0.86 * r, 0.62 * r, 1.72 * r, 0.12 * r);
    ctx.fillRect(-0.96 * r, 0.76 * r, 1.92 * r, 0.12 * r);
  },
  geografiya: (ctx, r) => {
    const cy = -0.12 * r;
    ctx.lineWidth = 0.1 * r;
    ctx.beginPath();
    ctx.arc(0, cy, 0.6 * r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 0.06 * r;
    ctx.beginPath();
    ctx.ellipse(0, cy, 0.26 * r, 0.6 * r, 0, 0, Math.PI * 2);
    ctx.stroke();
    for (const y of [-0.3, 0, 0.3]) {
      const half = Math.sqrt(Math.max(0, 0.36 - y * y)) * r;
      ctx.beginPath();
      ctx.moveTo(-half, cy + y * r);
      ctx.lineTo(half, cy + y * r);
      ctx.stroke();
    }
    ctx.lineWidth = 0.09 * r;
    ctx.beginPath();
    ctx.arc(0, cy, 0.78 * r, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.fillRect(-0.05 * r, 0.64 * r, 0.1 * r, 0.18 * r);
    ctx.fillRect(-0.36 * r, 0.8 * r, 0.72 * r, 0.11 * r);
  },
  huquq: (ctx, r) => {
    ctx.fillRect(-0.05 * r, -0.74 * r, 0.1 * r, 1.46 * r);
    ctx.fillRect(-0.42 * r, 0.7 * r, 0.84 * r, 0.13 * r);
    ctx.fillRect(-0.78 * r, -0.64 * r, 1.56 * r, 0.09 * r);
    ctx.beginPath();
    ctx.arc(0, -0.8 * r, 0.1 * r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 0.035 * r;
    for (const s of [-1, 1]) {
      const x = s * 0.7 * r;
      ctx.beginPath();
      ctx.moveTo(x, -0.58 * r);
      ctx.lineTo(x - 0.28 * r, 0.08 * r);
      ctx.moveTo(x, -0.58 * r);
      ctx.lineTo(x + 0.28 * r, 0.08 * r);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, 0.08 * r, 0.3 * r, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
    }
  },
  astronomiya: (ctx, r, accent) => {
    ctx.lineWidth = 0.1 * r;
    ctx.beginPath();
    ctx.ellipse(0, 0.04 * r, 0.86 * r, 0.24 * r, -0.35, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.06 * r;
    ctx.beginPath();
    ctx.arc(0, 0.04 * r, 0.44 * r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 0.1 * r;
    ctx.beginPath();
    ctx.ellipse(0, 0.04 * r, 0.86 * r, 0.24 * r, -0.35, 0, Math.PI);
    ctx.stroke();
    star(ctx, -0.7 * r, -0.66 * r, 0.14 * r, 4, 0.35);
    star(ctx, 0.64 * r, -0.72 * r, 0.1 * r, 4, 0.35);
    star(ctx, 0.7 * r, 0.72 * r, 0.12 * r, 4, 0.35);
  },
  garage: (ctx, r, accent) => {
    ctx.rotate(-Math.PI / 4);
    roundRect(ctx, -0.13 * r, -0.2 * r, 0.26 * r, 1.0 * r, 0.12 * r);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -0.42 * r, 0.36 * r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0.82 * r, 0.22 * r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(-0.12 * r, -0.95 * r, 0.24 * r, 0.42 * r);
    ctx.beginPath();
    ctx.arc(0, -0.42 * r, 0.12 * r, 0, Math.PI * 2);
    ctx.arc(0, 0.82 * r, 0.1 * r, 0, Math.PI * 2);
    ctx.fill();
  },
  wardrobe: (ctx, r) => {
    ctx.lineWidth = 0.1 * r;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(0, -0.58 * r, 0.17 * r, Math.PI, Math.PI / 2);
    ctx.lineTo(0, -0.3 * r);
    ctx.lineTo(-0.86 * r, 0.36 * r);
    ctx.lineTo(0.86 * r, 0.36 * r);
    ctx.closePath();
    ctx.stroke();
  },
  entrance: (ctx, r, accent) => {
    ctx.beginPath();
    ctx.moveTo(-0.42 * r, 0.7 * r);
    ctx.lineTo(-0.42 * r, -0.3 * r);
    ctx.arc(0, -0.3 * r, 0.42 * r, Math.PI, 0);
    ctx.lineTo(0.42 * r, 0.7 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-0.62 * r, 0.7 * r, 1.24 * r, 0.1 * r);
    ctx.fillRect(-0.76 * r, 0.82 * r, 1.52 * r, 0.1 * r);
    ctx.fillStyle = accent;
    ctx.fillRect(-0.03 * r, -0.62 * r, 0.06 * r, 1.32 * r);
    ctx.beginPath();
    ctx.arc(0.2 * r, 0.24 * r, 0.06 * r, 0, Math.PI * 2);
    ctx.arc(-0.2 * r, 0.24 * r, 0.06 * r, 0, Math.PI * 2);
    ctx.fill();
  },
  hall: (ctx, r, accent) => {
    ctx.beginPath();
    ctx.moveTo(-0.5 * r, -0.72 * r);
    ctx.lineTo(0.5 * r, -0.72 * r);
    ctx.quadraticCurveTo(0.5 * r, 0.06 * r, 0, 0.14 * r);
    ctx.quadraticCurveTo(-0.5 * r, 0.06 * r, -0.5 * r, -0.72 * r);
    ctx.fill();
    ctx.lineWidth = 0.09 * r;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 0.5 * r, -0.46 * r, 0.2 * r, s < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, s < 0 ? Math.PI * 1.5 : Math.PI * 0.5);
      ctx.stroke();
    }
    ctx.fillRect(-0.07 * r, 0.1 * r, 0.14 * r, 0.38 * r);
    ctx.fillRect(-0.28 * r, 0.44 * r, 0.56 * r, 0.12 * r);
    roundRect(ctx, -0.4 * r, 0.56 * r, 0.8 * r, 0.2 * r, 0.05 * r);
    ctx.fill();
    ctx.fillStyle = accent;
    star(ctx, 0, -0.38 * r, 0.2 * r);
  },
  cards: (ctx, r, accent) => {
    ctx.save();
    ctx.rotate(-0.24);
    ctx.globalAlpha = 0.75;
    roundRect(ctx, -0.46 * r, -0.66 * r, 0.86 * r, 1.2 * r, 0.12 * r);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.rotate(0.14);
    ctx.translate(0.14 * r, 0.06 * r);
    roundRect(ctx, -0.43 * r, -0.62 * r, 0.86 * r, 1.2 * r, 0.12 * r);
    ctx.fill();
    ctx.fillStyle = accent;
    star(ctx, 0, -0.02 * r, 0.26 * r);
    ctx.restore();
  },
  garden: (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(-0.38 * r, 0.36 * r);
    ctx.lineTo(0.38 * r, 0.36 * r);
    ctx.lineTo(0.27 * r, 0.9 * r);
    ctx.lineTo(-0.27 * r, 0.9 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-0.44 * r, 0.26 * r, 0.88 * r, 0.13 * r);
    ctx.lineWidth = 0.08 * r;
    ctx.beginPath();
    ctx.moveTo(0, 0.28 * r);
    ctx.quadraticCurveTo(0.06 * r, -0.2 * r, 0, -0.5 * r);
    ctx.stroke();
    const leaf = (x, y, len, angle) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.5, -len * 0.32, len, 0);
      ctx.quadraticCurveTo(len * 0.5, len * 0.32, 0, 0);
      ctx.fill();
      ctx.restore();
    };
    leaf(0, -0.05 * r, 0.62 * r, -0.5);
    leaf(0, 0.05 * r, 0.6 * r, Math.PI + 0.45);
    leaf(0, -0.48 * r, 0.5 * r, -Math.PI / 2);
  },
};

// The largest font for the name: one line (104 px down to 48 px) or, when that is clearly
// bigger, two lines (76 px down to 48 px). 48 px is the floor; a word too long even then is
// squeezed horizontally by fillText's maxWidth rather than shrunk.
function fitName(ctx, name, maxWidth) {
  const font = (s) => `800 ${s}px ${FONT}`;
  const width = (t) => ctx.measureText(t).width;
  let single = null;
  for (let s = 104; s >= 48 && !single; s -= 4) {
    ctx.font = font(s);
    if (width(name) <= maxWidth) single = { size: s, lines: [name] };
  }
  const words = name.split(/\s+/).filter(Boolean);
  let double = null;
  let split = null;
  if (words.length > 1) {
    for (let s = 76; s >= 48 && !double; s -= 4) {
      ctx.font = font(s);
      split = null;
      for (let k = 1; k < words.length; k++) {
        const lines = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
        const m = Math.max(...lines.map(width));
        if (!split || m < split.m) split = { m, lines };
      }
      if (split.m <= maxWidth) double = { size: s, lines: split.lines };
    }
  }
  if (single && (!double || single.size + 12 > double.size)) return single;
  if (double) return double;
  return { size: 48, lines: split ? split.lines : [name] };
}

// The sign over each room: an ivory board with a gilt edge, the emblem on a medallion in the
// room colour, and the name.
const SIGN_PX = [768, 208];

function drawSign(ctx, w, h, { name, accent, id }) {
  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#FFFaEE');
  bg.addColorStop(1, '#F0E1C2');
  roundRect(ctx, 6, 6, w - 12, h - 12, 34);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#C9A24A';
  ctx.stroke();
  roundRect(ctx, 20, 20, w - 40, h - 40, 22);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(176, 134, 52, 0.75)';
  ctx.stroke();

  const cx = 108;
  const cy = h / 2;
  const R = 80;
  const medal = ctx.createRadialGradient(cx - 30, cy - 34, 10, cx, cy, R);
  medal.addColorStop(0, `#${color(accent).lerp(new THREE.Color('#ffffff'), 0.28).getHexString(THREE.SRGBColorSpace)}`);
  medal.addColorStop(1, accent);
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = medal;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#D9B45A';
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#FFF8EA';
  ctx.strokeStyle = '#FFF8EA';
  (EMBLEMS[id] ?? EMBLEMS.cards)(ctx, 56, accent);
  ctx.restore();

  const left = 206;
  const maxWidth = w - left - 30;
  const { size, lines } = fitName(ctx, name, maxWidth);
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2B1D12';
  const lead = size * 1.06;
  const x = left + maxWidth / 2;
  const y0 = cy - ((lines.length - 1) * lead) / 2 - 6;
  lines.forEach((line, i) => ctx.fillText(line, x, y0 + i * lead, maxWidth));
  ctx.fillStyle = accent;
  roundRect(ctx, x - 44, Math.min(h - 30, y0 + (lines.length - 1) * lead + size * 0.6), 88, 8, 4);
  ctx.fill();
}

function skyTexture(sunU, sunV, look) {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#121845');
    g.addColorStop(0.2, '#272863');
    g.addColorStop(0.33, '#5b3479');
    g.addColorStop(0.41, '#b44f7f');
    g.addColorStop(0.46, '#f57a52');
    g.addColorStop(0.5, '#ffc47c');
    g.addColorStop(0.53, '#d9805e');
    g.addColorStop(0.62, '#5b3654');
    g.addColorStop(1, '#2a1c31');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const sx = sunU * w;
    const sy = sunV * h;
    const rand = seeded(11);
    for (const dx of [-w, 0, w]) {
      const glow = ctx.createRadialGradient(sx + dx, sy, 4, sx + dx, sy, 300);
      glow.addColorStop(0, 'rgba(255, 236, 190, 0.95)');
      glow.addColorStop(0.12, 'rgba(255, 190, 120, 0.6)');
      glow.addColorStop(0.45, 'rgba(255, 120, 90, 0.18)');
      glow.addColorStop(1, 'rgba(255, 110, 90, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx + dx - 300, sy - 300, 600, 600);
    }
    // Cloud streaks near the horizon, lit from below.
    for (let i = 0; i < 18; i++) {
      const x = rand() * w;
      const y = h * (0.3 + rand() * 0.15);
      const cw = 60 + rand() * 170;
      const ch = 5 + rand() * 12;
      const near = 1 - Math.min(1, Math.abs(((x - sx + w * 1.5) % w) - w / 2) / (w * 0.45));
      for (const dx of [-w, 0, w]) {
        ctx.fillStyle = `rgba(110, 60, 120, ${0.35 + rand() * 0.2})`;
        ctx.beginPath();
        ctx.ellipse(x + dx, y, cw, ch, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, ${150 + Math.round(near * 70)}, ${120 + Math.round(near * 40)}, ${0.25 + near * 0.45})`;
        ctx.beginPath();
        ctx.ellipse(x + dx, y + ch * 0.45, cw * 0.85, ch * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = 0.25 + rand() * 0.6;
      const r = rand() < 0.15 ? 1.6 : 0.9;
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * h * 0.25, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff6dc';
    ctx.beginPath();
    ctx.arc(sx, sy, 14, 0, Math.PI * 2);
    ctx.fill();
  }, look);
}

function haloTexture(look) {
  return canvasTexture(128, 128, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  }, look);
}

function wallpaperTexture(look) {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#efe7da';
      for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 12, h);
      ctx.fillStyle = '#e6dccb';
      for (let y = 16; y < h; y += 64)
        for (let x = 22; x < w; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x, y - 8);
          ctx.lineTo(x + 6, y);
          ctx.lineTo(x, y + 8);
          ctx.lineTo(x - 6, y);
          ctx.fill();
        }
    },
    { repeat: true, ...look },
  );
}

function woodTexture(look) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = seeded(5);
      const rows = 8;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rand() * 200;
        while (x < w) {
          const len = 140 + rand() * 180;
          const tone = 150 + Math.round(rand() * 40);
          ctx.fillStyle = `rgb(${tone + 40}, ${tone - 10}, ${tone - 60})`;
          ctx.fillRect(x, r * rh, len, rh);
          ctx.strokeStyle = 'rgba(80, 45, 20, 0.25)';
          ctx.lineWidth = 1;
          for (let k = 0; k < 4; k++) {
            ctx.beginPath();
            const y = r * rh + 6 + rand() * (rh - 12);
            ctx.moveTo(x, y);
            ctx.bezierCurveTo(x + len * 0.3, y + 3, x + len * 0.6, y - 3, x + len, y + 1);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(60, 30, 10, 0.55)';
          ctx.fillRect(x, r * rh, 2, rh);
          x += len;
        }
        ctx.fillStyle = 'rgba(60, 30, 10, 0.6)';
        ctx.fillRect(0, r * rh, w, 2);
      }
    },
    { repeat: true, ...look },
  );
}

function roofTexture(look) {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = seeded(3);
      ctx.fillStyle = '#8e3b22';
      ctx.fillRect(0, 0, w, h);
      const rows = 8;
      const rh = h / rows;
      const tw = 32;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (tw / 2);
        for (let x = -tw; x < w + tw; x += tw) {
          const tone = rand();
          const g = ctx.createLinearGradient(x + off, 0, x + off + tw, 0);
          const base = [196 + tone * 30, 92 + tone * 25, 56 + tone * 15].map(Math.round);
          g.addColorStop(0, `rgb(${base[0] - 50}, ${base[1] - 30}, ${base[2] - 20})`);
          g.addColorStop(0.45, `rgb(${base[0]}, ${base[1]}, ${base[2]})`);
          g.addColorStop(1, `rgb(${base[0] - 60}, ${base[1] - 35}, ${base[2] - 25})`);
          ctx.fillStyle = g;
          roundRect(ctx, x + off + 1, r * rh + 1, tw - 2, rh + 6, 10);
          ctx.fill();
        }
      }
    },
    { repeat: true, ...look },
  );
}

function marbleTexture(look) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rand = seeded(9);
      ctx.fillStyle = '#f3ebdd';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        ctx.strokeStyle = `rgba(150, 135, 120, ${0.08 + rand() * 0.18})`;
        ctx.lineWidth = 0.6 + rand() * 1.8;
        ctx.beginPath();
        let x = rand() * w;
        let y = rand() * h;
        ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (rand() - 0.3) * 120;
          y += (rand() - 0.5) * 90;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(160, 140, 120, 0.55)';
      ctx.lineWidth = 3;
      for (const p of [0, w / 2]) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }
    },
    { repeat: true, ...look },
  );
}

function waterTexture(look) {
  return canvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const rand = seeded(21);
      ctx.fillStyle = '#1d8fb0';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        ctx.strokeStyle = `rgba(190, 250, 255, ${0.15 + rand() * 0.35})`;
        ctx.lineWidth = 1 + rand() * 2.5;
        const x = rand() * w;
        const y = rand() * h;
        const rr = 10 + rand() * 26;
        for (const dx of [-w, 0, w])
          for (const dy of [-h, 0, h]) {
            ctx.beginPath();
            ctx.ellipse(x + dx, y + dy, rr, rr * (0.5 + rand() * 0.4), rand() * Math.PI, 0, Math.PI * (1 + rand()));
            ctx.stroke();
          }
      }
    },
    { repeat: true, ...look },
  );
}

// Interior surfaces glow in their own vertex colour (the room's light), on top of being lit.
function glowsInVertexColor(material, key) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;',
    );
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// ---------- reusable shapes ----------
function columnGeometry(radial) {
  const profile = [
    [0.001, 0], [0.33, 0], [0.33, 0.14], [0.29, 0.18], [0.29, 0.24], [0.24, 0.3], [0.215, 0.36],
    [0.205, 1.6], [0.19, 2.9], [0.2, 2.96], [0.24, 3.04], [0.28, 3.12], [0.3, 3.18], [0.001, 3.18],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const b = new Bucket();
  b.add(new THREE.LatheGeometry(profile, radial), '#FBF3E4');
  b.box([-0.36, 0.36], [3.16, 3.3], [-0.36, 0.36], '#F6ECDB');
  return b.build();
}

function balusterGeometry(radial) {
  const profile = [
    [0.001, 0], [0.075, 0], [0.075, 0.08], [0.05, 0.12], [0.085, 0.3], [0.1, 0.42], [0.06, 0.58],
    [0.045, 0.66], [0.07, 0.72], [0.07, 0.8], [0.001, 0.8],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(profile, radial);
  g.computeVertexNormals();
  return g;
}

// A palm: a ringed, bending trunk, a crown of folded fronds and a few coconuts. Base at origin.
function palmGeometry(detail) {
  const b = new Bucket();
  const segs = 9;
  const height = 7.2;
  const bend = (t) => new THREE.Vector3(Math.sin(t * 1.2) * 1.1, t * height, 0);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const p0 = bend(t0);
    const p1 = bend(t1);
    const len = p0.distanceTo(p1);
    const seg = new THREE.CylinderGeometry(0.2 - t1 * 0.07, 0.24 - t0 * 0.07, len * 1.04, 7, 1, true);
    const dir = p1.clone().sub(p0).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    seg.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
    b.add(seg, (x, y, z, c) => c.set(y % 0.8 < 0.12 ? '#5a3d26' : '#8a6744').lerp(new THREE.Color('#6d5034'), (i % 2) * 0.3));
  }
  const top = bend(1);
  const fronds = detail > 0.6 ? 10 : 8;
  const steps = detail > 0.6 ? 7 : 5;
  for (let f = 0; f < fronds; f++) {
    const yaw = (f / fronds) * Math.PI * 2 + (f % 2) * 0.2;
    const length = 3.1 + (f % 3) * 0.35;
    const lift = f % 2 ? 0.55 : 0.25;
    const positions = [];
    for (let s = 0; s < steps; s++) {
      const a = s / steps;
      const c = (s + 1) / steps;
      const point = (t) => new THREE.Vector3(t * length, Math.sin(t * Math.PI * 0.9) * lift * 1.4 - t * t * 1.9, 0);
      const width = (t) => Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.42 + 0.04;
      const pa = point(a);
      const pc = point(c);
      for (const side of [-1, 1]) {
        // Each half of the leaf folds down from the midrib, like a real palm frond.
        const ea = pa.clone().add(new THREE.Vector3(0, -width(a) * 0.35, side * width(a)));
        const ec = pc.clone().add(new THREE.Vector3(0, -width(c) * 0.35, side * width(c)));
        positions.push(...pa.toArray(), ...ea.toArray(), ...pc.toArray(), ...pc.toArray(), ...ea.toArray(), ...ec.toArray());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    g.applyMatrix4(at(top.x, top.y, top.z, 0, yaw, 0));
    b.add(g, (x, y, z, c) => {
      const d = Math.hypot(x - top.x, z - top.z) / length;
      c.set('#2f6b2c').lerp(new THREE.Color('#9cbf4a'), clamp(d * 0.9, 0, 1));
    });
  }
  for (const [dx, dz] of [[0.18, 0.1], [-0.12, 0.16], [0.02, -0.2]]) {
    const nut = new THREE.IcosahedronGeometry(0.16, 0);
    nut.translate(top.x + dx, top.y - 0.22, top.z + dz);
    b.add(nut, '#5b4126');
  }
  return b.build();
}

function bushGeometry(rand) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 1).deleteAttribute('normal').deleteAttribute('uv'));
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 0.82 + rand() * 0.32;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.8, pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const flower = rand() < 0.18;
    c.set(flower ? '#e0508f' : '#3f7a33').lerp(new THREE.Color(flower ? '#ff86b4' : '#78a84a'), rand() * 0.6 + (pos.getY(i) > 0 ? 0.2 : 0));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

// A hip roof over x∈[-hw, hw], z∈[-hd, hd] from y0 up to the ridge.
function hipRoofGeometry(hw, hd, y0, y1) {
  const r = hw - hd;
  const A = [-hw, y0, hd], B = [hw, y0, hd], C = [hw, y0, -hd], D = [-hw, y0, -hd];
  const L = [-r, y1, 0], R = [r, y1, 0];
  const tris = [A, B, R, A, R, L, C, D, L, C, L, R, B, C, R, D, A, L];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  return g;
}

// Positions the camera along `dir` from `target` until `box` fits the view (with a margin).
function frameEye(target, box, aspect, dir, { minY = 1.2, margin = 0.05 } = {}) {
  const d = dir.clone().normalize();
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.05, 3000);
  const corners = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
  const p = new THREE.Vector3();
  const fits = (dist) => {
    camera.position.copy(target).addScaledVector(d, dist);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return corners.every((c) => {
      p.copy(c).project(camera);
      return Math.abs(p.x) <= 1 - margin && Math.abs(p.y) <= 1 - margin && p.z > -1 && p.z < 1;
    });
  };
  for (let tries = 0; tries < 8; tries++) {
    let lo = 0.5;
    let hi = 600;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    const eye = target.clone().addScaledVector(d, hi);
    if (eye.y >= minY) return eye.toArray().map(round3);
    d.y += 0.04;
    d.normalize();
  }
  return target.clone().addScaledVector(d, 30).toArray().map(round3);
}

// Phones in portrait: the whole house above the caption sheet (framing.js).
const PORTRAIT = { band: CAPTION_BAND };

// ---------- the villa ----------
export function buildVilla({ subjects = [], i18n, quality } = {}) {
  const q = { ...DEFAULT_QUALITY, ...(quality ?? {}) };
  const density = clamp(Number.isFinite(q.density) ? q.density : DEFAULT_QUALITY.density, 0.2, 1);
  const shadows = q.shadows > 0;
  // Canvas textures: the signs at half size on low (the same drawing under ctx.scale) and then
  // without mipmaps; no anisotropic filtering on low.
  const texScale = clamp(Number(q.texture) || 1, 0.25, 1);
  const look = { anisotropy: q.tier === 'low' ? 1 : 4 };
  const rand = seeded(1337);
  const cells = villaLayout(subjects);
  const subjectById = new Map(subjectList(subjects).map((s) => [s.id, s]));
  let lang = i18n;
  let disposed = false;

  const owned = { geometries: new Set(), materials: new Set(), textures: new Set(), instanced: new Set() };
  const G = (g) => (owned.geometries.add(g), g);
  const M = (m) => (owned.materials.add(m), m);
  const T = (t) => (owned.textures.add(t), t);
  const mesh = (geometry, material, { name, cast = false, receive = false } = {}) => {
    const m = new THREE.Mesh(G(geometry), M(material));
    if (name) m.name = name;
    m.castShadow = cast && shadows;
    m.receiveShadow = receive && shadows;
    return m;
  };
  const instanced = (geometry, material, items, { name, cast = false, receive = false } = {}) => {
    const m = new THREE.InstancedMesh(G(geometry), M(material), Math.max(1, items.length));
    m.count = items.length;
    items.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.instanceMatrix.needsUpdate = true;
    if (name) m.name = name;
    m.castShadow = cast && shadows;
    m.receiveShadow = receive && shadows;
    m.computeBoundingSphere();
    owned.instanced.add(m);
    return m;
  };

  const group = new THREE.Group();
  group.name = 'villa';
  const facade = new THREE.Group();
  facade.name = 'facade';
  group.add(facade);

  const cellColor = (cell) => color(subjectById.get(cell.id)?.color ?? ROOM_COLORS[cell.id] ?? '#B89B72');
  const cellName = (cell) => {
    const names = subjectById.get(cell.id)?.name ?? ROOM_NAMES[cell.id] ?? { ru: cell.id };
    return lang?.tx ? lang.tx(names) : (names.ru ?? cell.id);
  };

  // ---- lights: golden key light on the façade, pink rim from the sunset, warm sky fill ----
  const hemi = new THREE.HemisphereLight(0xffb796, 0x3f2d4c, 0.9);
  const sun = new THREE.DirectionalLight(0xffae70, 3);
  sun.position.set(-40, 20, 24);
  sun.target.position.set(0, 3, 2);
  sun.castShadow = shadows;
  if (shadows) {
    sun.shadow.mapSize.set(q.shadows, q.shadows);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 1, far: 120 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
  }
  const rim = new THREE.DirectionalLight(0xff8aa0, 0.9);
  rim.position.set(30, 16, -40);
  group.add(hemi, sun, sun.target, rim);

  // ---- materials ----
  const solidMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const wallpaper = T(wallpaperTexture(look));
  const wood = T(woodTexture(look));
  const marble = T(marbleTexture(look));
  const roofTex = T(roofTexture(look));
  const water = T(waterTexture(look));
  const halo = T(haloTexture(look));
  const SUN_U = 0.832;
  const SUN_V = 0.455;
  // One sunset texture paints the sky dome (a map ignores the mapping) and lights the villa's
  // materials (their own envMap), so the house gets the sky's pink and gold whatever neutral
  // environment the world sets on the scene: one upload instead of two.
  const sky = T(skyTexture(SUN_U, SUN_V, look));
  sky.mapping = THREE.EquirectangularReflectionMapping;

  // =====================================================================
  // Shell: back and side walls, slabs, chimneys, soffit. Cream stucco, white trim.
  // =====================================================================
  const STUCCO = '#EFD7B2';
  const TRIM = '#FFF3DE';
  const shell = new Bucket();
  shell.box([-HALF_W - WALL, HALF_W + WALL], [0, TOP + SLAB], [BACK - WALL, BACK], STUCCO);
  for (const s of [-1, 1]) shell.box([s * (HALF_W - DIV), s * (HALF_W + WALL)], [0, TOP + SLAB], [BACK - WALL, FACE], STUCCO);
  for (let f = 0; f <= 3; f++) {
    const y = f * FLOOR_H;
    shell.box([-HALF_W - WALL, HALF_W + WALL], [y, y + SLAB], [BACK - WALL, FACE], TRIM);
  }
  // Dividers between cells.
  for (let f = 0; f < 3; f++) {
    const y0 = roomY(f);
    for (let c = 1; c < COLS; c++) {
      if (f === 0 && c === 1) continue; // the garage spans two
      const x = -HALF_W + c * CELL_W;
      shell.box([x - DIV, x + DIV], [y0, y0 + ROOM_H], [BACK, FRONT + WALL], TRIM);
    }
  }
  // Cornice band round the back and sides, the soffit under the eaves, chimneys.
  const roofHW = HALF_W + WALL + 0.7;
  const roofHD = -BACK + WALL + 0.7;
  const soffit = new THREE.PlaneGeometry(2 * roofHW, 2 * roofHD);
  soffit.rotateX(Math.PI / 2).translate(0, EAVE - 0.01, 0);
  shell.add(soffit, '#f6e4c4');
  shell.box([-HALF_W - WALL - 0.35, HALF_W + WALL + 0.35], [TOP + SLAB, EAVE], [BACK - WALL - 0.35, BACK - WALL + 0.05], TRIM);
  for (const s of [-1, 1]) {
    shell.box([s * (HALF_W + WALL - 0.05), s * (HALF_W + WALL + 0.35)], [TOP + SLAB, EAVE], [BACK - WALL - 0.35, FACE], TRIM);
    shell.box([s * 8.6, s * 9.6], [EAVE, RIDGE + 1.1], [-1.5, -0.6], STUCCO);
    shell.box([s * 8.45, s * 9.75], [RIDGE + 1.1, RIDGE + 1.32], [-1.65, -0.45], TRIM);
  }
  const shellMesh = mesh(shell.build(), solidMat(), { name: 'shell', cast: true, receive: true });
  group.add(shellMesh);

  const roofB = new Bucket((x, y, z, nx, ny, nz) => (Math.abs(nx) > Math.abs(nz) ? [z / 1.3, (x * Math.sign(nx)) / 1.3] : [x / 1.3, (z * Math.sign(nz)) / 1.3]));
  roofB.add(hipRoofGeometry(roofHW, roofHD, EAVE, RIDGE), '#ffffff');
  roofB.box([-(roofHW - roofHD) - 0.1, roofHW - roofHD + 0.1], [RIDGE - 0.06, RIDGE + 0.12], [-0.14, 0.14], '#a34a2c');
  const roof = mesh(roofB.build(), new THREE.MeshStandardMaterial({ map: roofTex, vertexColors: true, roughness: 0.7 }), { name: 'roof', cast: true });
  group.add(roof);

  // =====================================================================
  // Interiors: walls and ceilings (wallpaper tinted in the cell colour, glowing), wood floors.
  // =====================================================================
  const interior = new Bucket(worldUV(1.6));
  const floors = new Bucket(worldUV(2.4));
  const props = new Bucket();
  const lampItems = [];
  const lampColors = [];
  const haloItems = [];
  const haloColors = [];
  const signs = [];
  const anchors = {};
  const picks = [];
  const cellById = new Map(cells.map((c) => [c.id, c]));
  const CREAM = new THREE.Color('#F7E9D3');
  const WALNUT = '#6E4527';
  const GOLD = '#D2A64A';

  const lamp = (x, y, z, r, tint = '#FFE3B5') => {
    lampItems.push(at(x, y, z, 0, 0, 0, r));
    lampColors.push(color(tint));
  };
  const glow = (x, y, z, size, tint, rx = 0) => {
    haloItems.push(at(x, y, z, rx, 0, 0, size));
    haloColors.push(color(tint));
  };

  for (const cell of cells) {
    const x0 = cellX0(cell) + DIV;
    const x1 = cellX1(cell) - DIV;
    const cx = (x0 + x1) / 2;
    const w = x1 - x0;
    const y0 = roomY(cell.floor);
    const tint = cellColor(cell);
    const wallTint = tint.clone().lerp(new THREE.Color('#ffe2b8'), 0.08);
    const sideTint = CREAM.clone().lerp(tint, 0.4);
    const sconceY = y0 + 2.25;
    const sconceZ = BACK + 1.0;
    // Light falls off from the two wall sconces and from the top of the room.
    const light = (x, y, z) => {
      const near = Math.max(
        Math.exp(-((x - x0) ** 2 + (y - sconceY) ** 2 + (z - sconceZ) ** 2) / 2.2),
        Math.exp(-((x - x1) ** 2 + (y - sconceY) ** 2 + (z - sconceZ) ** 2) / 2.2),
      );
      return 0.62 + 0.55 * near + 0.18 * ((y - y0) / ROOM_H);
    };

    const back = new THREE.PlaneGeometry(w, ROOM_H, 8, 5);
    back.translate(cx, y0 + ROOM_H / 2, BACK + 0.002);
    interior.add(back, (x, y, z, c) => c.copy(wallTint).multiplyScalar(light(x, y, z)));
    for (const side of [-1, 1]) {
      const wall = new THREE.PlaneGeometry(FRONT - BACK, ROOM_H, 5, 4);
      wall.rotateY(-side * Math.PI / 2);
      wall.translate(side < 0 ? x0 + 0.002 : x1 - 0.002, y0 + ROOM_H / 2, 0);
      interior.add(wall, (x, y, z, c) => c.copy(sideTint).multiplyScalar(light(x, y, z) * (0.9 - 0.12 * (z / FRONT))));
    }
    const ceiling = new THREE.PlaneGeometry(w, FRONT - BACK, 4, 3);
    ceiling.rotateX(Math.PI / 2).translate(cx, y0 + ROOM_H - 0.002, 0);
    interior.add(ceiling, (x, y, z, c) => c.copy(CREAM).multiplyScalar(0.8 + 0.25 * light(x, y, z) - 0.06 * (z / FRONT)));
    const floor = new THREE.PlaneGeometry(w, FRONT - BACK + WALL, 6, 4);
    floor.rotateX(-Math.PI / 2).translate(cx, y0 + 0.004, WALL / 2);
    const floorTint = cell.id === 'garage' ? new THREE.Color('#9a9aa4') : new THREE.Color('#fff2e2');
    floors.add(floor, (x, y, z, c) => c.copy(floorTint).multiplyScalar(0.72 + 0.35 * Math.exp(-((x - cx) ** 2 + (z + 0.6) ** 2) / 5)));

    // Sconces on the side walls, with halos in the cell colour.
    const haloTint = tint.clone().lerp(new THREE.Color('#ffd9a0'), 0.55);
    for (const xs of [x0 + 0.1, x1 - 0.1]) {
      props.box([xs - 0.05, xs + 0.05], [sconceY - 0.16, sconceY + 0.06], [sconceZ - 0.08, sconceZ + 0.08], GOLD);
      lamp(xs + (xs < cx ? 0.07 : -0.07), sconceY + 0.12, sconceZ, 0.1);
      glow(xs + (xs < cx ? 0.32 : -0.32), sconceY + 0.12, sconceZ + 0.2, 1.3, haloTint);
    }

    // The sign: emblem + name on a canvas, hung from the ceiling just inside the opening, so
    // no divider ever hides it from the cutaway eye. Gilt rods and a gilt backing.
    const sh = cell.span > 1 ? 1.06 : 0.92;
    const sw = sh * (SIGN_PX[0] / SIGN_PX[1]);
    const sy = y0 + ROOM_H - 0.14 - sh / 2;
    const sz = FRONT - 0.16;
    props.box([cx - sw / 2 - 0.04, cx + sw / 2 + 0.04], [sy - sh / 2 - 0.04, sy + sh / 2 + 0.04], [sz - 0.05, sz - 0.01], GOLD);
    for (const s of [-1, 1]) props.box([cx + s * sw * 0.36 - 0.02, cx + s * sw * 0.36 + 0.02], [sy + sh / 2, y0 + ROOM_H], [sz - 0.05, sz - 0.01], GOLD);
    const signTexture = T(canvasTexture(SIGN_PX[0], SIGN_PX[1], () => {}, { ...look, scale: texScale, lean: texScale < 1 }));
    const signMesh = mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshBasicMaterial({ map: signTexture, alphaTest: 0.5, toneMapped: false }), { name: `sign:${cell.id}` });
    signMesh.position.set(cx, sy, sz);
    signMesh.userData = { sign: true, cellId: cell.id };
    group.add(signMesh);
    signs.push({ cell, mesh: signMesh, texture: signTexture });

    furnish(cell, { x0, x1, cx, w, y0, tint });

    // Anchor: the camera looks into the cell from just outside its opening.
    const anchor = new THREE.Object3D();
    anchor.name = `anchor:${cell.id}`;
    anchor.position.set(cx, y0 + 1.5, -0.4);
    const opening = new THREE.Box3(new THREE.Vector3(x0 - 0.15, y0 - 0.12, FRONT), new THREE.Vector3(x1 + 0.15, y0 + ROOM_H + 0.12, FRONT));
    anchor.userData = {
      eye: frameEye(anchor.position, opening, 16 / 9, new THREE.Vector3(0, 0.08, 1), { minY: y0 + 1 }),
      eyePortrait: frameEye(anchor.position, opening, 9 / 16, new THREE.Vector3(0, 0.08, 1), { minY: y0 + 1 }),
      cellId: cell.id,
      path: cell.path,
    };
    group.add(anchor);
    anchors[cell.id] = anchor;
  }

  // Furniture silhouettes per room (merged into `props`).
  function furnish(cell, { x0, x1, cx, w, y0, tint }) {
    const deep = tint.clone().multiplyScalar(0.7);
    const soft = tint.clone().lerp(new THREE.Color('#fff4e6'), 0.45);
    const rug = (rx, rz, rw, rd, c) => props.box([rx - rw / 2, rx + rw / 2], [y0 + 0.004, y0 + 0.02], [rz - rd / 2, rz + rd / 2], c);
    const pot = (px, pz, s = 1) => {
      props.add(new THREE.CylinderGeometry(0.2 * s, 0.15 * s, 0.38 * s, 10).translate(px, y0 + 0.19 * s, pz), '#B5643A');
      props.add(bushGeometry(rand).scale(0.36 * s, 0.5 * s, 0.36 * s).translate(px, y0 + 0.62 * s, pz), (x, y, z, c) => c.set('#3d7a35').lerp(new THREE.Color('#86b54e'), clamp((y - y0) / (1.1 * s), 0, 1) * 0.7));
    };
    const table = (tx, tz, tw, td, th, c = WALNUT) => {
      props.box([tx - tw / 2, tx + tw / 2], [y0 + th - 0.05, y0 + th], [tz - td / 2, tz + td / 2], c);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) props.box([tx + sx * (tw / 2 - 0.06) - 0.03, tx + sx * (tw / 2 - 0.06) + 0.03], [y0, y0 + th - 0.05], [tz + sz * (td / 2 - 0.06) - 0.03, tz + sz * (td / 2 - 0.06) + 0.03], c);
    };
    const chair = (tx, tz, facing = -1) => {
      props.box([tx - 0.24, tx + 0.24], [y0 + 0.42, y0 + 0.5], [tz - 0.24, tz + 0.24], soft);
      props.box([tx - 0.24, tx + 0.24], [y0 + 0.5, y0 + 1.05], [tz - facing * 0.22 - 0.03, tz - facing * 0.22 + 0.03], WALNUT);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) props.box([tx + sx * 0.2 - 0.025, tx + sx * 0.2 + 0.025], [y0, y0 + 0.42], [tz + sz * 0.2 - 0.025, tz + sz * 0.2 + 0.025], WALNUT);
    };
    switch (cell.id) {
      case 'garage': {
        props.add(new THREE.CylinderGeometry(1.6, 1.7, 0.2, 40).translate(cx, y0 + 0.1, -0.2), '#2b2f38');
        props.add(new THREE.CylinderGeometry(1.45, 1.45, 0.06, 40).translate(cx, y0 + 0.23, -0.2), '#c9ccd4');
        props.add(new THREE.TorusGeometry(1.65, 0.035, 6, 48).rotateX(Math.PI / 2).translate(cx, y0 + 0.2, -0.2), GOLD);
        for (const s of [-1, 1]) {
          props.add(new THREE.CylinderGeometry(0.05, 0.08, 0.95, 8).translate(cx + s * 2.6, y0 + 0.48, 1.55), GOLD);
          props.add(new THREE.SphereGeometry(0.09, 10, 6).translate(cx + s * 2.6, y0 + 1.0, 1.55), GOLD);
          props.add(new THREE.ConeGeometry(0.22, 0.4, 12, 1, true).rotateX(Math.PI).translate(cx + s * 2.4, y0 + ROOM_H - 0.25, 0.2), '#1f232b');
          glow(cx + s * 0.8, y0 + 0.26, -0.2, 2.4, '#9cc6ff', -Math.PI / 2);
        }
        props.box([cx - 2.6, cx + 2.6], [y0 + 0.86, y0 + 0.9], [1.53, 1.57], '#a8262d');
        break;
      }
      case 'wardrobe': {
        props.box([cx - 1.3, cx + 1.1], [y0, y0 + 1.82], [BACK, BACK + 0.62], '#efe2cf');
        for (const dx of [-0.5, 0.3]) props.box([cx + dx - 0.012, cx + dx + 0.012], [y0 + 0.08, y0 + 1.74], [BACK + 0.62, BACK + 0.64], '#b89a74');
        for (const dx of [-0.6, -0.4, 0.2, 0.4]) props.box([cx + dx - 0.02, cx + dx + 0.02], [y0 + 0.85, y0 + 1.05], [BACK + 0.62, BACK + 0.68], GOLD);
        props.add(new THREE.CircleGeometry(0.42, 24).scale(1, 1.55, 1).translate(cx + 1.25, y0 + 1.05, 0.9), '#cfe0ea');
        props.add(new THREE.TorusGeometry(0.42, 0.04, 6, 28).scale(1, 1.55, 1).translate(cx + 1.25, y0 + 1.05, 0.89), GOLD);
        props.box([cx + 1.22, cx + 1.28], [y0, y0 + 0.4], [0.86, 0.92], GOLD);
        rug(cx - 0.1, 0.4, 2.6, 2.2, soft);
        break;
      }
      case 'entrance': {
        const steps = 11;
        const run = (w - 0.4) / steps;
        const rise = ROOM_H / steps;
        for (let i = 0; i < steps; i++) {
          const sx = x0 + 0.2 + i * run;
          props.box([sx, sx + run], [y0, y0 + (i + 1) * rise], [BACK, BACK + 1.0], '#efe6d8');
          props.box([sx, sx + run], [y0 + (i + 1) * rise, y0 + (i + 1) * rise + 0.02], [BACK + 0.2, BACK + 0.8], '#9b2730');
        }
        const rail = new THREE.BoxGeometry(Math.hypot(w - 0.4, ROOM_H) + 0.2, 0.06, 0.06);
        rail.rotateZ(Math.atan2(ROOM_H, w - 0.4)).translate(cx, y0 + ROOM_H / 2 + 0.9, BACK + 1.02);
        props.add(rail, GOLD);
        props.add(new THREE.CylinderGeometry(1.0, 1.0, 0.02, 32).translate(cx, y0 + 0.012, 0.6), '#9b2730');
        props.add(new THREE.TorusGeometry(0.86, 0.03, 4, 32).rotateX(Math.PI / 2).translate(cx, y0 + 0.024, 0.6), GOLD);
        props.add(new THREE.TorusGeometry(0.42, 0.03, 6, 24).rotateX(Math.PI / 2).translate(cx + 1.0, y0 + ROOM_H - 0.55, 0.3), GOLD);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2;
          lamp(cx + 1.0 + Math.cos(a) * 0.42, y0 + ROOM_H - 0.47, 0.3 + Math.sin(a) * 0.42, 0.07);
        }
        props.box([cx + 0.98, cx + 1.02], [y0 + ROOM_H - 0.55, y0 + ROOM_H], [0.28, 0.32], GOLD);
        glow(cx + 1.0, y0 + ROOM_H - 0.5, 0.6, 2.2, '#ffd9a0');
        break;
      }
      case 'hall': {
        props.box([cx - 1.4, cx + 1.4], [y0, y0 + 0.82], [BACK, BACK + 0.5], WALNUT);
        props.box([cx - 1.45, cx + 1.45], [y0 + 0.82, y0 + 0.86], [BACK, BACK + 0.54], '#4a2c17');
        const cup = [[0.001, 0], [0.16, 0], [0.16, 0.05], [0.05, 0.08], [0.04, 0.22], [0.08, 0.26], [0.2, 0.42], [0.22, 0.58], [0.001, 0.58]].map(([r, y]) => new THREE.Vector2(r, y));
        for (const [dx, s] of [[-0.9, 0.8], [0, 1.15], [0.9, 0.9]]) props.add(new THREE.LatheGeometry(cup, 14).scale(s, s, s).translate(cx + dx, y0 + 0.86, BACK + 0.27), '#e8b93c');
        rug(cx, 0.3, 2.8, 2.4, deep);
        for (const dx of [-1.0, 1.0]) {
          props.box([cx + dx - 0.4, cx + dx + 0.4], [y0, y0 + 0.45], [0.3, 1.1], soft);
          props.box([cx + dx - 0.4, cx + dx + 0.4], [y0 + 0.45, y0 + 0.95], [1.0, 1.15], deep);
        }
        break;
      }
      case 'cards': {
        props.box([cx - 1.0, cx + 1.0], [y0 + 1.0, y0 + 1.85], [BACK, BACK + 0.05], '#b57a48');
        const pin = ['#C2573A', '#1F4FA3', '#2BA3A0', '#B8860B', '#7A4FA3', '#3F8A4D'];
        pin.forEach((c, k) => {
          const px = cx - 0.7 + (k % 3) * 0.7;
          const py = y0 + 1.22 + Math.floor(k / 3) * 0.4;
          props.box([px - 0.22, px + 0.22], [py - 0.15, py + 0.15], [BACK + 0.05, BACK + 0.07], c);
        });
        props.add(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 28).translate(cx, y0 + 0.74, -0.3), WALNUT);
        props.add(new THREE.CylinderGeometry(0.08, 0.14, 0.72, 10).translate(cx, y0 + 0.36, -0.3), WALNUT);
        pin.forEach((c, k) => {
          const card = new THREE.BoxGeometry(0.26, 0.012, 0.36);
          card.rotateY(k * 0.7 - 1.6).translate(cx + Math.cos(k * 1.1) * 0.42, y0 + 0.78 + k * 0.004, -0.3 + Math.sin(k * 1.1) * 0.32);
          props.add(card, c);
        });
        for (const dx of [-1.25, 1.25]) {
          props.add(new THREE.CylinderGeometry(0.24, 0.2, 0.46, 14).translate(cx + dx, y0 + 0.23, -0.1), soft);
        }
        break;
      }
      case 'garden': {
        pot(cx - 1.25, BACK + 0.5, 1.4);
        pot(cx + 1.3, BACK + 0.55, 1.1);
        pot(cx + 1.4, 1.3, 0.9);
        props.add(new THREE.CylinderGeometry(0.8, 0.9, 0.4, 24).translate(cx - 0.1, y0 + 0.2, 0.1), '#e9e1d2');
        props.add(new THREE.CylinderGeometry(0.7, 0.7, 0.02, 24).translate(cx - 0.1, y0 + 0.38, 0.1), '#5fc4d8');
        props.add(new THREE.CylinderGeometry(0.08, 0.1, 0.7, 10).translate(cx - 0.1, y0 + 0.7, 0.1), '#e9e1d2');
        glow(cx - 0.1, y0 + 0.42, 0.1, 1.9, '#8fe6ff', -Math.PI / 2);
        break;
      }
      default: {
        // A subject room: blackboard, desk, chair, a rug and a plant.
        props.box([cx - 1.18, cx + 1.18], [y0 + 0.8, y0 + 1.82], [BACK, BACK + 0.05], '#7a5332');
        props.box([cx - 1.08, cx + 1.08], [y0 + 0.88, y0 + 1.74], [BACK + 0.05, BACK + 0.07], '#22433a');
        props.box([cx - 0.7, cx + 0.3], [y0 + 1.4, y0 + 1.43], [BACK + 0.07, BACK + 0.075], '#d8e6dc');
        props.box([cx - 0.7, cx + 0.6], [y0 + 1.22, y0 + 1.25], [BACK + 0.07, BACK + 0.075], '#d8e6dc');
        props.box([cx - 1.0, cx + 1.0], [y0 + 0.78, y0 + 0.82], [BACK + 0.04, BACK + 0.16], '#7a5332');
        table(cx, BACK + 0.85, 1.5, 0.72, 0.76);
        props.box([cx - 0.2, cx + 0.25], [y0 + 0.76, y0 + 0.8], [BACK + 0.75, BACK + 1.05], '#f4efe4');
        chair(cx, BACK + 1.65, -1);
        rug(cx, BACK + 1.25, 2.5, 2.2, soft);
        pot(x1 - 0.35, FRONT - 0.5, 1);
      }
    }
  }

  const interiorMat = glowsInVertexColor(new THREE.MeshStandardMaterial({ vertexColors: true, map: wallpaper, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.62 }), 'villa-interior-glow');
  group.add(mesh(interior.build(), interiorMat, { name: 'interior' }));
  group.add(mesh(floors.build(), new THREE.MeshStandardMaterial({ vertexColors: true, map: wood, roughness: 0.55 }), { name: 'floors' }));

  // =====================================================================
  // The façade: wall with arched openings, columns, balconies, cornice, pediment, door.
  // =====================================================================
  const UPPER = { w: 2.2, h: 2.6 };
  const GROUND_WIN = { sx: 2.4 / 2.2, sy: 2.75 / 2.6 };
  const DOOR = { sx: 2.6 / 2.2, sy: 2.95 / 2.6 };
  const openings = []; // { x, y, sx, sy, door }
  for (let f = 0; f < 3; f++)
    for (let c = 0; c < COLS; c++) {
      const x = -HALF_W + (c + 0.5) * CELL_W;
      if (f === 0) openings.push({ x, y: SLAB, ...(c === 3 ? DOOR : GROUND_WIN), door: c === 3 });
      else openings.push({ x, y: roomY(f), sx: 1, sy: 1, door: false });
    }
  const wallShape = new THREE.Shape([
    new THREE.Vector2(-HALF_W - WALL, 0),
    new THREE.Vector2(HALF_W + WALL, 0),
    new THREE.Vector2(HALF_W + WALL, TOP + SLAB),
    new THREE.Vector2(-HALF_W - WALL, TOP + SLAB),
  ]);
  for (const o of openings) {
    const pts = archPoints(UPPER.w, UPPER.h, 12, o.sx, o.sy).map((p) => new THREE.Vector2(p.x + o.x, p.y + o.y));
    wallShape.holes.push(new THREE.Path(pts));
  }
  const fac = new Bucket();
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: WALL, bevelEnabled: false, curveSegments: 12 });
  wallGeo.translate(0, 0, FRONT);
  fac.add(wallGeo, STUCCO);
  // Corner quoins and pilasters between the upper windows.
  for (const s of [-1, 1]) fac.box([s * (HALF_W + WALL + 0.06), s * (HALF_W + WALL - 0.5)], [0, TOP + SLAB], [FACE - 0.02, FACE + 0.12], TRIM);
  for (let c = 1; c < COLS; c++) {
    const x = -HALF_W + c * CELL_W;
    fac.box([x - 0.2, x + 0.2], [FLOOR_H + SLAB, TOP], [FACE - 0.02, FACE + 0.08], TRIM);
  }
  // String course at floor 2 and the crowning cornice with dentils.
  fac.box([-HALF_W - WALL - 0.1, HALF_W + WALL + 0.1], [2 * FLOOR_H - 0.1, 2 * FLOOR_H + 0.12], [FACE - 0.02, FACE + 0.14], TRIM);
  fac.box([-HALF_W - WALL - 0.12, HALF_W + WALL + 0.12], [TOP - 0.05, TOP + SLAB], [FACE - 0.02, FACE + 0.22], TRIM);
  fac.box([-HALF_W - WALL - 0.35, HALF_W + WALL + 0.35], [TOP + SLAB, EAVE], [FACE - 0.02, FACE + 0.5], TRIM);
  if (density >= 0.55) {
    for (let x = -HALF_W - 0.1; x <= HALF_W + 0.1; x += 0.5) fac.box([x - 0.1, x + 0.1], [TOP + SLAB - 0.16, TOP + SLAB], [FACE + 0.22, FACE + 0.36], TRIM);
  }
  // Keystones over the arches.
  for (const o of openings) {
    const top = o.y + UPPER.h * o.sy;
    fac.box([o.x - 0.16, o.x + 0.16], [top - 0.12, top + 0.22], [FACE - 0.02, FACE + 0.1], TRIM);
  }
  // Floor-1 balcony across the whole front, carried by the colonnade.
  const BAL1 = { y: FLOOR_H, z: FACE + 1.9 };
  fac.box([-HALF_W - WALL - 0.3, HALF_W + WALL + 0.3], [BAL1.y, BAL1.y + SLAB], [FACE, BAL1.z + 0.1], TRIM);
  fac.box([-HALF_W - WALL - 0.36, HALF_W + WALL + 0.36], [BAL1.y - 0.08, BAL1.y + 0.06], [FACE, BAL1.z + 0.16], '#efe2cc');
  const railTop = BAL1.y + SLAB + 0.95;
  const balusterItems = [];
  const rail = (xa, xb, za, zb, base) => {
    fac.box([xa, xb], [base, base + 0.1], [za, zb], TRIM);
    fac.box([xa - 0.03, xb + 0.03], [base + 0.86, base + 0.98], [za - 0.03, zb + 0.03], TRIM);
  };
  const L1 = -HALF_W - WALL - 0.15;
  const R1 = HALF_W + WALL + 0.15;
  rail(L1, R1, BAL1.z - 0.1, BAL1.z + 0.06, BAL1.y + SLAB);
  for (const xs of [L1, R1]) rail(xs - 0.08, xs + 0.08, FACE, BAL1.z, BAL1.y + SLAB);
  for (let x = L1 + 0.25; x < R1 - 0.1; x += 0.3) balusterItems.push(at(x, BAL1.y + SLAB + 0.1, BAL1.z - 0.02, 0, 0, 0, 1, 0.95, 1));
  for (const xs of [L1, R1]) for (let z = FACE + 0.25; z < BAL1.z - 0.1; z += 0.3) balusterItems.push(at(xs, BAL1.y + SLAB + 0.1, z, 0, 0, 0, 1, 0.95, 1));
  // Pedestals with potted flowers over each column.
  for (let c = 0; c <= COLS; c++) {
    const x = -HALF_W + c * CELL_W;
    fac.box([x - 0.2, x + 0.2], [BAL1.y + SLAB, railTop + 0.08], [BAL1.z - 0.2, BAL1.z + 0.16], TRIM);
    fac.add(new THREE.CylinderGeometry(0.2, 0.14, 0.3, 10).translate(x, railTop + 0.23, BAL1.z - 0.02), '#B5643A');
    fac.add(bushGeometry(rand).scale(0.32, 0.3, 0.32).translate(x, railTop + 0.5, BAL1.z - 0.02), (px, py, pz, out) => out.set(rand() < 0.4 ? '#e8558f' : '#3f7a33'));
  }
  // Floor-2 balconies, one per window, on corbels.
  const BAL2 = { y: 2 * FLOOR_H, z: FACE + 0.85 };
  for (let c = 0; c < COLS; c++) {
    const x = -HALF_W + (c + 0.5) * CELL_W;
    fac.box([x - 1.45, x + 1.45], [BAL2.y, BAL2.y + 0.22], [FACE, BAL2.z + 0.08], TRIM);
    for (const s of [-1, 1]) fac.box([x + s * 1.15 - 0.12, x + s * 1.15 + 0.12], [BAL2.y - 0.45, BAL2.y], [FACE, FACE + 0.55], TRIM);
    rail(x - 1.38, x + 1.38, BAL2.z - 0.08, BAL2.z + 0.06, BAL2.y + 0.22);
    for (const s of [-1, 1]) rail(x + s * 1.38 - 0.06, x + s * 1.38 + 0.06, FACE, BAL2.z, BAL2.y + 0.22);
    for (let bx = x - 1.2; bx <= x + 1.21; bx += 0.3) balusterItems.push(at(bx, BAL2.y + 0.32, BAL2.z - 0.01, 0, 0, 0, 1, 0.95, 1));
    for (const s of [-1, 1]) for (let z = FACE + 0.3; z < BAL2.z - 0.1; z += 0.3) balusterItems.push(at(x + s * 1.38, BAL2.y + 0.32, z, 0, 0, 0, 1, 0.95, 1));
  }
  // Pediment over the entrance bay with a glowing round window.
  const pedW = 9;
  const pedH = 2.1;
  const pedShape = new THREE.Shape([new THREE.Vector2(-pedW / 2, 0), new THREE.Vector2(pedW / 2, 0), new THREE.Vector2(0, pedH)]);
  pedShape.holes.push(new THREE.Path().absarc(0, pedH * 0.42, 0.46, 0, Math.PI * 2, true));
  const ped = new THREE.ExtrudeGeometry(pedShape, { depth: 0.55, bevelEnabled: false, curveSegments: 20 });
  ped.translate(0, EAVE, FACE - 0.1);
  fac.add(ped, TRIM);
  for (const s of [-1, 1]) {
    const slope = new THREE.BoxGeometry(Math.hypot(pedW / 2, pedH) + 0.3, 0.16, 0.7);
    slope.rotateZ(s * Math.atan2(pedH, pedW / 2)).translate((-s * pedW) / 4, EAVE + pedH / 2 + 0.06, FACE + 0.12);
    fac.add(slope, '#f6ead4');
  }
  fac.add(new THREE.TorusGeometry(0.5, 0.07, 6, 28).translate(0, EAVE + pedH * 0.42, FACE + 0.46), GOLD);
  // The front door: two panelled wooden leaves under a glass fanlight; lanterns either side.
  const doorTop = SLAB + 2.32;
  for (const s of [-1, 1]) {
    fac.box([s * 0.02, s * 1.28], [SLAB, doorTop], [FRONT + 0.1, FRONT + 0.2], '#6b3c20');
    for (const py of [SLAB + 0.25, SLAB + 1.25]) fac.box([s * 0.22, s * 1.08], [py, py + 0.85], [FRONT + 0.2, FRONT + 0.24], '#7d4a29');
    fac.add(new THREE.SphereGeometry(0.05, 8, 6).translate(s * 0.14, SLAB + 1.15, FRONT + 0.27), GOLD);
    fac.box([s * 1.62, s * 1.88], [2.2, 2.62], [FACE + 0.05, FACE + 0.3], '#2a2622');
  }
  fac.box([-1.3, 1.3], [doorTop, doorTop + 0.08], [FRONT + 0.08, FRONT + 0.22], '#4a2a16');
  const facadeSolid = mesh(fac.build(), solidMat(), { name: 'facade-wall', cast: true, receive: true });
  facade.add(facadeSolid);

  // Window glass (instanced): warm, a little transparent, so the lit rooms show through.
  const glassGeo = new THREE.ShapeGeometry(new THREE.Shape(archPoints(UPPER.w, UPPER.h, 12)), 12);
  const glassItems = openings.map((o) => at(o.x, o.y, FRONT + 0.12, 0, 0, 0, o.sx, o.sy, 1));
  const glass = instanced(glassGeo, new THREE.MeshStandardMaterial({ color: 0xffc47a, emissive: 0xff9a3c, emissiveIntensity: 1.25, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.62, depthWrite: false }), glassItems, { name: 'windows' });
  openings.forEach((o, i) => glass.setColorAt(i, color(['#ffe2b0', '#ffd08a', '#ffeccc'][i % 3])));
  glass.instanceColor.needsUpdate = true;
  glass.renderOrder = 2;
  facade.add(glass);

  // Window frames and open shutters (instanced, one shape for every window but the door).
  const frameB = new Bucket();
  {
    const { w, h } = UPPER;
    const outer = new THREE.Shape(archPoints(w, h, 12));
    outer.holes.push(new THREE.Path(archPoints(w - 0.18, h - 0.15, 12).map((p) => new THREE.Vector2(p.x, p.y + 0.06))));
    frameB.add(new THREE.ShapeGeometry(outer, 12).translate(0, 0, 0.02), '#fff8ee');
    frameB.box([-0.03, 0.03], [0, h - 0.05], [0, 0.05], '#fff8ee');
    frameB.box([-w / 2, w / 2], [h - w / 2 - 0.03, h - w / 2 + 0.03], [0, 0.05], '#fff8ee');
    frameB.box([-w / 2, w / 2], [(h - w / 2) * 0.48 - 0.025, (h - w / 2) * 0.48 + 0.025], [0, 0.05], '#fff8ee');
    for (const s of [-1, 1]) {
      frameB.box([s * (w / 2 + 0.08), s * (w / 2 + 0.6)], [0.05, h - w / 2 + 0.25], [0.2, 0.25], '#2f6b5e');
      for (let k = 1; k < 7; k++) {
        const y = 0.05 + (k / 7) * (h - w / 2 + 0.2);
        frameB.box([s * (w / 2 + 0.12), s * (w / 2 + 0.56)], [y - 0.012, y + 0.012], [0.25, 0.262], '#25574c');
      }
    }
  }
  const frameItems = openings.filter((o) => !o.door).map((o) => at(o.x, o.y, FRONT + 0.12, 0, 0, 0, o.sx, o.sy, 1));
  facade.add(instanced(frameB.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), frameItems, { name: 'window-frames' }));

  // Columns of the ground-floor colonnade.
  const columnItems = [];
  for (let c = 0; c <= COLS; c++) columnItems.push(at(-HALF_W + c * CELL_W, SLAB, BAL1.z - 0.02, 0, 0, 0, 1, (FLOOR_H - SLAB - 0.02) / 3.3, 1));
  facade.add(instanced(columnGeometry(density >= 0.6 ? 18 : 10), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), columnItems, { name: 'columns', cast: true }));
  facade.add(instanced(balusterGeometry(density >= 0.6 ? 8 : 5), new THREE.MeshStandardMaterial({ color: 0xfbf3e4, roughness: 0.6 }), balusterItems, { name: 'balusters' }));

  // Façade lights: the round pediment window and the door lanterns.
  const facGlow = new Bucket();
  facGlow.add(new THREE.CircleGeometry(0.47, 24).translate(0, EAVE + pedH * 0.42, FACE + 0.15), '#ffd38a');
  for (const s of [-1, 1]) facGlow.box([s * 1.66, s * 1.84], [2.26, 2.56], [FACE + 0.08, FACE + 0.32], '#ffe0a0');
  facade.add(mesh(facGlow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), { name: 'facade-lights' }));

  // =====================================================================
  // Grounds: lawn, marble terrace and pool deck, pool, palms, hedges, loungers, hills, sky.
  // =====================================================================
  const lawn = new THREE.RingGeometry(0.01, 320, 64, 10);
  lawn.rotateX(-Math.PI / 2);
  const lawnB = new Bucket();
  lawnB.add(lawn, (x, y, z, c) => {
    const d = Math.hypot(x, z);
    c.set('#557f37').lerp(new THREE.Color('#3b5634'), smooth(clamp((d - 30) / 90, 0, 1))).lerp(new THREE.Color('#3a2f45'), smooth(clamp((d - 120) / 200, 0, 1)));
  });
  group.add(mesh(lawnB.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), { name: 'ground', receive: true }));

  const stone = new Bucket(worldUV(3));
  const TERRACE_Z = 6.6;
  stone.box([-HALF_W - 2.2, HALF_W + 2.2], [0, SLAB], [FACE, TERRACE_Z], '#ffffff');
  stone.box([-5, 5], [0, SLAB / 2], [TERRACE_Z, TERRACE_Z + 0.45], '#f4ece0');
  const POOL = { x: 7.2, z0: 10.2, z1: 15.8 };
  stone.box([-9.6, 9.6], [0, 0.04], [8.6, 17.6], '#f0e6d6');
  const cope = 0.35;
  stone.box([-POOL.x - cope, POOL.x + cope], [0.04, 0.16], [POOL.z0 - cope, POOL.z0], '#fffaf2');
  stone.box([-POOL.x - cope, POOL.x + cope], [0.04, 0.16], [POOL.z1, POOL.z1 + cope], '#fffaf2');
  for (const s of [-1, 1]) stone.box([s * POOL.x, s * (POOL.x + cope)], [0.04, 0.16], [POOL.z0, POOL.z1], '#fffaf2');
  stone.box([-1.2, 1.2], [0, 0.04], [TERRACE_Z + 0.45, 8.6], '#efe4d2');
  group.add(mesh(stone.build(), new THREE.MeshStandardMaterial({ vertexColors: true, map: marble, roughness: 0.35 }), { name: 'terrace', receive: true }));

  const pool = new THREE.PlaneGeometry(2 * POOL.x, POOL.z1 - POOL.z0);
  pool.rotateX(-Math.PI / 2).translate(0, 0.1, (POOL.z0 + POOL.z1) / 2);
  const uv = pool.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.2);
  const waterMat = new THREE.MeshStandardMaterial({ map: water, emissiveMap: water, color: 0x7fe3ee, emissive: 0x22b8d8, emissiveIntensity: 0.95, roughness: 0.08, metalness: 0.05 });
  group.add(mesh(pool, waterMat, { name: 'pool' }));

  // Loungers, umbrellas, lantern posts and hedge planters along the terrace.
  for (const s of [-1, 1]) {
    for (const z of [11.2, 13.6]) {
      const lx = s * 8.55;
      props.box([lx - 0.36, lx + 0.36], [0.22, 0.32], [z - 0.95, z + 0.95], '#fbf7ef');
      const back = new THREE.BoxGeometry(0.72, 0.1, 0.7);
      back.rotateX(-0.6).translate(lx, 0.5, z - 0.95);
      props.add(back, '#fbf7ef');
      for (const dz of [-0.8, 0.8]) props.box([lx - 0.3, lx + 0.3], [0.04, 0.22], [z + dz - 0.04, z + dz + 0.04], '#8a6a4a');
    }
    const ux = s * 8.6;
    props.add(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6).translate(ux, 1.19, 12.4), '#f4efe4');
    const canopy = new THREE.ConeGeometry(1.25, 0.5, 12, 1, true);
    canopy.translate(ux, 2.35, 12.4);
    props.add(canopy, (x, y, z, c) => c.set(Math.floor(((Math.atan2(z - 12.4, x - ux) + Math.PI) / (Math.PI * 2)) * 12 + 0.5) % 2 ? '#c2573a' : '#fbf1de'));
    for (const z of [8.9, 17.3]) {
      props.add(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6).translate(s * 9.3, 0.55, z), '#2a2622');
      lamp(s * 9.3, 1.18, z, 0.13);
      glow(s * 9.3, 1.18, z + 0.05, 1.4, '#ffd59a');
    }
    for (const z of [3.8, TERRACE_Z - 0.3]) {
      props.add(new THREE.CylinderGeometry(0.05, 0.07, 1.0, 6).translate(s * (HALF_W + 1.9), SLAB + 0.5, z), '#2a2622');
      lamp(s * (HALF_W + 1.9), SLAB + 1.06, z, 0.12);
    }
  }
  group.add(mesh(props.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68 }), { name: 'props' }));

  // Palms (instanced; idle sway in update). The last one stands in the winter garden.
  // [x, z, scale, lean]: every palm leans outwards (and a little towards the camera), and all
  // stand far enough out that no crown covers a room from the cutaway eyes.
  const palmSpots = [
    [-16.8, 11.5, 1.05, 0.45], [16.8, 11.9, 1.0, 0.4], [-19.4, 4.6, 1.2, 0.25], [19.4, 4.2, 1.15, 0.3],
    [-15.8, 19, 0.95, 0.6], [15.8, 19.4, 1.0, 0.55], [-20.8, -0.8, 1.25, 0.1], [20.8, -0.4, 1.3, 0.15],
    [-23.5, 9, 1.1, 0.35], [23.5, 9.6, 1.05, 0.4], [-19.8, 15, 0.9, 0.7], [19.8, 14.6, 0.95, 0.65],
    [-26, 3, 1.2, 0.2], [26, 2.6, 1.15, 0.25],
  ].map(([x, z, s, lean]) => [x, z, s, x < 0 ? Math.PI + lean : -lean]);
  const palmCount = clamp(Math.round(palmSpots.length * density), 6, palmSpots.length);
  const palms = palmSpots.slice(0, palmCount).map(([x, z, s, yaw], i) => ({ x, y: 0, z, s, yaw, phase: i * 1.7, sway: true }));
  const gardenCell = cellById.get('garden');
  if (gardenCell) palms.push({ x: cellX0(gardenCell) + 0.6, y: roomY(0), z: 1.35, s: 0.25, yaw: 0.3, phase: 0, sway: false });
  // The sway runs every frame: it writes into scratch objects, so a frame allocates nothing.
  const sway = { matrix: new THREE.Matrix4(), position: new THREE.Vector3(), rotation: new THREE.Euler(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() };
  const palmMatrix = (p, t, out = new THREE.Matrix4()) => {
    const a = p.sway ? Math.sin(t * 0.8 + p.phase) * 0.022 : 0;
    const b = p.sway ? Math.cos(t * 0.6 + p.phase * 1.3) * 0.015 : 0;
    sway.quaternion.setFromEuler(sway.rotation.set(b, p.yaw, a));
    return out.compose(sway.position.set(p.x, p.y, p.z), sway.quaternion, sway.scale.setScalar(p.s));
  };
  const palmMesh = instanced(palmGeometry(density), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), palms.map((p) => palmMatrix(p, 0)), { name: 'palms', cast: true });
  group.add(palmMesh);

  // Hedges and flowering bushes.
  const bushItems = [];
  const hedgeStep = 1.25 / Math.max(0.5, density);
  for (const s of [-1, 1]) {
    for (let x = 5.8; x <= HALF_W + 1.8; x += hedgeStep) bushItems.push(at(s * x, 0.3, TERRACE_Z + 0.45, 0, rand() * 6, 0, 0.62 + rand() * 0.2, 0.55, 0.62));
    for (let z = 9.2; z <= 17; z += hedgeStep * 1.3) bushItems.push(at(s * 10.6, 0.25, z, 0, rand() * 6, 0, 0.5 + rand() * 0.2));
    for (let z = -2.4; z <= 2.4; z += hedgeStep) bushItems.push(at(s * (HALF_W + 1.0), 0.3, z, 0, rand() * 6, 0, 0.7, 0.8, 0.7));
  }
  group.add(instanced(bushGeometry(rand), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), bushItems, { name: 'bushes' }));

  // Distant hills: two rings of dusky silhouettes that melt into the sky.
  const hills = new Bucket();
  const ring = (radius, base, height, seed, c0, c1) => {
    const seg = 96;
    const positions = [];
    const h = (a) => base + height * (0.55 + 0.45 * Math.sin(a * 3 + seed) * Math.sin(a * 7.3 + seed * 2) + 0.25 * Math.sin(a * 17 + seed));
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, y) => [Math.cos(a) * radius, y, Math.sin(a) * radius];
      positions.push(...p(a0, -2), ...p(a1, -2), ...p(a1, h(a1)), ...p(a0, -2), ...p(a1, h(a1)), ...p(a0, h(a0)));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    hills.add(g, (x, y, z, c) => c.set(c0).lerp(new THREE.Color(c1), clamp(y / (base + height), 0, 1)));
  };
  ring(300, 6, 18, 1.3, '#5a3a5c', '#9a5c78');
  ring(200, 3, 12, 4.1, '#2f2440', '#5a3a5e');
  group.add(mesh(hills.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }), { name: 'hills' }));

  const skyMesh = mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false }), { name: 'sky' });
  skyMesh.renderOrder = -1;
  group.add(skyMesh);

  for (const m of owned.materials) {
    if (!m.isMeshStandardMaterial) continue;
    m.envMap = sky;
    m.envMapIntensity = m === waterMat ? 0.12 : 0.7;
  }

  // Bulbs (sconces, chandelier, lanterns) and their soft halos.
  group.add(instanced(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), lampItems, { name: 'lamps' }));
  const lamps = group.getObjectByName('lamps');
  lampColors.forEach((c, i) => lamps.setColorAt(i, c));
  if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
  const halos = instanced(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.85 }), haloItems, { name: 'halos' });
  haloColors.forEach((c, i) => halos.setColorAt(i, c));
  if (halos.instanceColor) halos.instanceColor.needsUpdate = true;
  halos.renderOrder = 1;
  group.add(halos);

  // =====================================================================
  // Picks (invisible boxes per routed cell), hover highlight, camera anchors.
  // =====================================================================
  const pickMat = M(new THREE.MeshBasicMaterial({ visible: false }));
  const pickGeos = new Map();
  for (const cell of cells) {
    if (!cell.path) continue;
    const w = cell.span * CELL_W - 2 * DIV;
    if (!pickGeos.has(cell.span)) pickGeos.set(cell.span, G(new THREE.BoxGeometry(w, ROOM_H, FRONT - BACK)));
    const box = new THREE.Mesh(pickGeos.get(cell.span), pickMat);
    box.name = `pick:${cell.id}`;
    box.position.set(cellCx(cell), roomY(cell.floor) + ROOM_H / 2, 0);
    box.userData = { cellId: cell.id, path: cell.path };
    group.add(box);
    picks.push({ object: box, path: cell.path });
  }

  const highlight = new THREE.Group();
  highlight.name = 'highlight';
  highlight.visible = false;
  const rimMat = M(new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }));
  const fillMat = M(new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const rimGeos = new Map();
  const rimGeo = (span) => {
    if (!rimGeos.has(span)) {
      const w = span * CELL_W - 2 * DIV;
      const b = new Bucket();
      const t = 0.12;
      b.box([-w / 2 - t, w / 2 + t], [ROOM_H / 2, ROOM_H / 2 + t], [0, 0.04], '#ffffff');
      b.box([-w / 2 - t, w / 2 + t], [-ROOM_H / 2 - t, -ROOM_H / 2], [0, 0.04], '#ffffff');
      b.box([-w / 2 - t, -w / 2], [-ROOM_H / 2, ROOM_H / 2], [0, 0.04], '#ffffff');
      b.box([w / 2, w / 2 + t], [-ROOM_H / 2, ROOM_H / 2], [0, 0.04], '#ffffff');
      rimGeos.set(span, G(b.build()));
    }
    return rimGeos.get(span);
  };
  const rimMesh = new THREE.Mesh(rimGeo(1), rimMat);
  const fillMesh = new THREE.Mesh(G(new THREE.PlaneGeometry(1, 1)), fillMat);
  fillMesh.renderOrder = 3;
  highlight.add(rimMesh, fillMesh);
  group.add(highlight);
  let lit = null;

  // eye: framed for 16:9; frame: what that eye sees at the anchor, so a narrower landscape
  // screen pulls the eye back along its line until the same is in view (the world's poseFor).
  // eyePortrait looks at targetPortrait: the whole house above a phone's caption sheet.
  const tanV = Math.tan((FOV * Math.PI) / 360);
  const anchorAt = (name, position, box, dir, portrait, margin = 0.05) => {
    const a = new THREE.Object3D();
    a.name = `anchor:${name}`;
    a.position.copy(position);
    const eye = frameEye(position, box, 16 / 9, dir, { margin });
    // A hair under the 16:9 view, so 16:9 itself keeps its eye.
    const seen = 2 * tanV * position.distanceTo(new THREE.Vector3(...eye)) * 0.999;
    const { eye: eyePortrait, target: targetPortrait } = fitBand(portrait.box, { ...PORTRAIT, dir: portrait.dir, minY: portrait.minY });
    a.userData = { eye, frame: { width: seen * (16 / 9), height: seen }, eyePortrait, targetPortrait };
    group.add(a);
    anchors[name] = a;
  };
  // The house with its roof and chimneys, as a phone shows it.
  const house = (front) => new THREE.Box3(new THREE.Vector3(-roofHW - 0.05, 0, -roofHD), new THREE.Vector3(roofHW + 0.05, RIDGE + 1.35, front));
  anchorAt(
    'facade',
    new THREE.Vector3(0, 6.4, FACE),
    new THREE.Box3(new THREE.Vector3(-HALF_W - 4.6, 0, FACE), new THREE.Vector3(HALF_W + 4.6, RIDGE + 0.4, FACE)),
    new THREE.Vector3(0, -0.15, 1),
    { box: house(BAL1.z + 0.2), dir: new THREE.Vector3(0, 0.04, 1), minY: 1.6 },
  );
  anchorAt(
    'cutaway',
    new THREE.Vector3(0, 6.1, 0),
    new THREE.Box3(new THREE.Vector3(-HALF_W - WALL - 0.4, 0, BACK - WALL), new THREE.Vector3(HALF_W + WALL + 0.4, RIDGE, FACE)),
    new THREE.Vector3(0, 0.07, 1),
    { box: house(FACE + 0.1), dir: new THREE.Vector3(0, 0.04, 1), minY: 3 },
    0.08,
  );

  // ---- labels ----
  function drawLabels() {
    for (const { cell, texture } of signs) {
      const canvas = texture.image;
      const ctx = context2d(canvas);
      if (ctx) drawScaled(ctx, texScale, () => drawSign(ctx, SIGN_PX[0], SIGN_PX[1], { name: cellName(cell), accent: `#${cellColor(cell).getHexString(THREE.SRGBColorSpace)}`, id: cell.id }));
      texture.needsUpdate = true;
    }
  }
  drawLabels();
  // Redraw once the web font has arrived, so the signs use it.
  if (typeof document !== 'undefined') document.fonts?.ready?.then?.(() => !disposed && drawLabels());

  // ---- behaviour ----
  let time = 0;
  const resolveCell = (target) => {
    if (target == null) return null;
    if (target.isObject3D) {
      for (let o = target; o; o = o.parent) if (o.userData?.cellId) return cellById.get(o.userData.cellId) ?? null;
      return null;
    }
    if (typeof target === 'string') return cellById.get(target) ?? cells.find((c) => c.path === target) ?? null;
    return null;
  };

  return {
    group,
    anchors,
    picks,
    cells,
    // 0 = closed façade, 1 = open dollhouse: the front wall sinks into the ground.
    setOpen(t) {
      const k = clamp(Number(t) || 0, 0, 1);
      const e = smooth(k);
      facade.position.set(0, -e * SLIDE, e * 0.9);
      facade.visible = k < 1;
    },
    // Hover: a gold rim and a soft glow on the room; null clears it.
    highlight(target) {
      const cell = resolveCell(target);
      if (lit) lit.mesh.material.color.setScalar(1);
      lit = null;
      if (!cell) {
        highlight.visible = false;
        return;
      }
      const w = cell.span * CELL_W - 2 * DIV;
      rimMesh.geometry = rimGeo(cell.span);
      fillMesh.scale.set(w, ROOM_H, 1);
      fillMat.color.copy(cellColor(cell)).lerp(new THREE.Color('#ffe2a8'), 0.5);
      highlight.position.set(cellCx(cell), roomY(cell.floor) + ROOM_H / 2, FACE + 0.02);
      highlight.visible = true;
      lit = signs.find((p) => p.cell === cell) ?? null;
      if (lit) lit.mesh.material.color.setScalar(1.18);
    },
    update(dt = 0, { reducedMotion = false } = {}) {
      if (reducedMotion || !(dt > 0) || disposed) return;
      time += dt;
      for (let i = 0; i < palms.length; i++) if (palms[i].sway) palmMesh.setMatrixAt(i, palmMatrix(palms[i], time, sway.matrix));
      palmMesh.instanceMatrix.needsUpdate = true;
      water.offset.set((time * 0.018) % 1, (time * 0.011) % 1);
    },
    relabel(next) {
      if (next) lang = next;
      if (!disposed) drawLabels();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.parent?.remove(group);
      for (const m of owned.instanced) m.dispose();
      for (const g of owned.geometries) g.dispose();
      for (const m of owned.materials) m.dispose();
      for (const t of owned.textures) t.dispose();
      for (const light of [hemi, sun, rim]) light.dispose();
    },
  };
}
