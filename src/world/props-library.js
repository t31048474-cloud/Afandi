// Subject decor for the villa rooms, and the small kit the room is built with.
// Everything is procedural: primitives painted with vertex colours and merged per material,
// so a whole prop set costs a handful of draw calls. Canvas textures degrade to blank
// textures when there is no 2D context (jsdom, old devices).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;
const TAU = PI * 2;

// ---------- colours, randomness, transforms ----------

const rgb = (c) => {
  const s = typeof c === 'number' ? c.toString(16).padStart(6, '0') : String(c ?? '').replace('#', '');
  const parts = [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  return parts.every(Number.isFinite) && s.length >= 6 ? parts : [136, 136, 136];
};

// Mixes two colours in sRGB (as a painter would), t = 0 → a, t = 1 → b.
export function mix(a, b, t) {
  const pa = rgb(a);
  const pb = rgb(b);
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

// Deterministic random numbers in [0, 1) from a string seed.
export function seeded(seed) {
  let h = 1779033703 ^ String(seed).length;
  for (const ch of String(seed)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function matrixOf(pos, rot, scale) {
  _e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0);
  _q.setFromEuler(_e);
  _p.set(pos?.[0] ?? 0, pos?.[1] ?? 0, pos?.[2] ?? 0);
  if (typeof scale === 'number') _s.setScalar(scale);
  else _s.set(scale?.[0] ?? 1, scale?.[1] ?? 1, scale?.[2] ?? 1);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

// ---------- canvas textures ----------

// A texture drawn on a canvas. Without a 2D context (jsdom) it stays blank but valid.
// texture.userData.paint(draw?) repaints it (labels after a language change).
// scale < 1 draws the same picture (in width × height units) on a smaller canvas; lean drops
// the mipmaps, which add a third to the memory of a texture seen close up.
export function canvasTexture(width, height, draw, { repeat = null, transparent = false, scale = 1, lean = false, anisotropy = 4 } = {}) {
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const texture = canvas ? new THREE.CanvasTexture(canvas) : new THREE.Texture();
  if (canvas) {
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  if (lean) {
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
  }
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  let current = draw;
  const paint = (next = current) => {
    current = next;
    let ctx = null;
    try {
      ctx = canvas?.getContext('2d') ?? null;
    } catch {
      ctx = null;
    }
    if (!ctx) return false;
    ctx.save();
    if (scale !== 1) ctx.scale(scale, scale);
    if (transparent) ctx.clearRect(0, 0, width, height);
    current(ctx, width, height);
    ctx.restore();
    texture.needsUpdate = true;
    return true;
  };
  paint();
  texture.userData.paint = paint;
  return texture;
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// ---------- the kit ----------

const FACTORIES = {
  matte: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }),
  satin: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }),
  metal: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.65 }),
  glass: () =>
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.06,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  glow: () => new THREE.MeshBasicMaterial({ vertexColors: true }),
};

const KEEP = new Set(['position', 'normal', 'uv']);
const NO_SHADOW = new Set(['glow', 'glass', 'lamp']);

// Brings a primitive to one shape (indexed, position/normal/uv/color, no groups), moved into place.
function prep(geometry, color, matrix) {
  const g = geometry;
  for (const name of Object.keys(g.attributes)) if (!KEEP.has(name)) g.deleteAttribute(name);
  g.morphAttributes = {};
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  if (!g.index) {
    const index = new (count > 65535 ? Uint32Array : Uint16Array)(count);
    for (let i = 0; i < count; i++) index[i] = i;
    g.setIndex(new THREE.BufferAttribute(index, 1));
  }
  g.clearGroups();
  g.applyMatrix4(matrix);
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

// Collects coloured primitives per material kind and merges each kind into one mesh.
// Child kits are pivots (things that move); they share the parent's materials.
export function createKit({ detail = 1, store = null } = {}) {
  const shared = store ?? { materials: new Map(), factories: { ...FACTORIES } };
  const pieces = new Map();
  const meshes = [];
  const children = [];
  let frame = new THREE.Matrix4();
  const place = (pos, rot, scale) => new THREE.Matrix4().multiplyMatrices(frame, matrixOf(pos, rot, scale));

  const kit = {
    detail,
    root: null,
    seg: (n, min = 4) => Math.max(min, Math.round(n * (0.35 + 0.65 * Math.min(1, Math.max(0.1, detail))))),
    define(kind, factory) {
      shared.factories[kind] = factory;
      return kit;
    },
    material(kind) {
      if (!shared.materials.has(kind)) {
        const material = (shared.factories[kind] ?? FACTORIES.matte)();
        material.name = kind;
        shared.materials.set(kind, material);
      }
      return shared.materials.get(kind);
    },
    add(geometry, color, matrix, kind = 'matte') {
      const g = prep(geometry, color, new THREE.Matrix4().multiplyMatrices(frame, matrix));
      if (!pieces.has(kind)) pieces.set(kind, []);
      pieces.get(kind).push(g);
      return kit;
    },
    box(size, color, pos, rot, kind) {
      return kit.add(new THREE.BoxGeometry(size[0], size[1], size[2]), color, matrixOf(pos, rot), kind);
    },
    cyl(rTop, rBottom, h, color, pos, rot, kind, segs = 16) {
      return kit.add(new THREE.CylinderGeometry(rTop, rBottom, h, kit.seg(segs, 5)), color, matrixOf(pos, rot), kind);
    },
    ball(r, color, pos, scale, kind, segs = 16) {
      const geometry = new THREE.SphereGeometry(r, kit.seg(segs, 6), kit.seg(Math.ceil(segs * 0.7), 4));
      return kit.add(geometry, color, matrixOf(pos, null, scale), kind);
    },
    ring(r, tube, color, pos, rot, kind, arc = TAU, segs = 24) {
      const geometry = new THREE.TorusGeometry(r, tube, kit.seg(8, 4), kit.seg(segs, 6), arc);
      return kit.add(geometry, color, matrixOf(pos, rot), kind);
    },
    lathe(points, color, pos, rot, kind, segs = 20) {
      const profile = points.map(([x, y]) => new THREE.Vector2(x, y));
      return kit.add(new THREE.LatheGeometry(profile, kit.seg(segs, 6)), color, matrixOf(pos, rot), kind);
    },
    // A cylinder from point a to point b.
    rod(a, b, r, color, kind, segs = 8) {
      const from = new THREE.Vector3(...a);
      const dir = new THREE.Vector3(...b).sub(from);
      const length = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      const m = new THREE.Matrix4().compose(from.addScaledVector(dir, 0.5), q, new THREE.Vector3(1, 1, 1));
      return kit.add(new THREE.CylinderGeometry(r, r, length, kit.seg(segs, 4)), color, m, kind);
    },
    within(pos, rot, scale, fn) {
      const prev = frame;
      frame = place(pos, rot, scale);
      fn();
      frame = prev;
      return kit;
    },
    // A ready mesh with its own material (textured parts).
    mesh(geometry, material, pos, rot, scale) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.applyMatrix4(place(pos, rot, scale));
      meshes.push(mesh);
      return mesh;
    },
    child(pos, rot, scale) {
      const child = createKit({ detail, store: shared });
      child.root = new THREE.Group();
      child.root.applyMatrix4(place(pos, rot, scale));
      children.push(child);
      return child;
    },
    build(parent, { castShadow = false, receiveShadow = false } = {}) {
      for (const [kind, list] of pieces) {
        const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
        if (merged !== list[0]) for (const g of list) g.dispose();
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, kit.material(kind));
        mesh.name = kind;
        mesh.castShadow = castShadow && !NO_SHADOW.has(kind);
        mesh.receiveShadow = receiveShadow && !NO_SHADOW.has(kind);
        if (kind === 'glass') mesh.renderOrder = 2;
        parent.add(mesh);
      }
      pieces.clear();
      for (const mesh of meshes) {
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        parent.add(mesh);
      }
      meshes.length = 0;
      for (const child of children) {
        parent.add(child.root);
        child.build(child.root, { castShadow, receiveShadow });
      }
      children.length = 0;
      return parent;
    },
  };
  return kit;
}

// Releases every geometry, material and texture under root (each once).
export function disposeTree(root) {
  const seen = new Set();
  root.traverse((o) => {
    if (o.geometry && !seen.has(o.geometry)) {
      seen.add(o.geometry);
      o.geometry.dispose();
    }
    const materials = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of materials) {
      if (seen.has(m)) continue;
      seen.add(m);
      for (const value of Object.values(m)) {
        if (value?.isTexture && !seen.has(value)) {
          seen.add(value);
          value.dispose();
        }
      }
      m.dispose();
    }
    if (o.isInstancedMesh) o.dispose();
    if (o.isLight && typeof o.dispose === 'function') o.dispose();
  });
}

// ---------- shared pieces ----------

export const PAGES = '#F3EBDD';
const WOOD = '#8A5A33';
const WOOD_DARK = '#5E3B22';
const BRASS = '#C9A227';
const STEEL = '#BFC5CD';
const INK = '#23262E';
const CREAM = '#F4EFE6';
const GLASS = '#B9DCEB';

// A closed book lying flat: x = width (spine on -x), y = thickness, z = depth.
export function book(k, { w, t, d, color, pages = PAGES }, pos, rot) {
  k.within(pos, rot, 1, () => {
    k.box([w, 0.007, d], color, [0, t / 2 - 0.0035, 0], null, 'satin');
    k.box([w, 0.007, d], color, [0, -t / 2 + 0.0035, 0], null, 'satin');
    k.box([0.008, t, d], color, [-w / 2 + 0.004, 0, 0], null, 'satin');
    k.box([w - 0.014, t - 0.014, d - 0.01], pages, [0.001, 0, 0], null, 'matte');
  });
}

// Books lying on top of each other, spines to the front.
function stack(k, x, z, specs) {
  let y = 0;
  for (const s of specs) {
    book(k, s, [x + (s.dx ?? 0), y + s.t / 2, z], [0, PI / 2 + (s.ry ?? 0), 0]);
    y += s.t;
  }
  return y;
}

const stackSpecs = (rng, colors, n) =>
  Array.from({ length: n }, (_, i) => ({
    w: 0.2 + rng() * 0.05,
    t: 0.035 + rng() * 0.025,
    d: 0.27 + rng() * 0.07,
    color: colors[i % colors.length],
    ry: (rng() - 0.5) * 0.3,
    dx: (rng() - 0.5) * 0.02,
  }));

function inkwellAndQuill(k, pos) {
  k.within(pos, null, 1, () => {
    k.lathe(
      [[0, 0], [0.05, 0], [0.056, 0.02], [0.052, 0.045], [0.022, 0.058], [0.022, 0.072], [0, 0.072]],
      '#1E2A44',
      null,
      null,
      'satin',
      18,
    );
    k.within([0.005, 0.06, 0], [0.15, 0, -0.38], 1, () => {
      k.cyl(0.003, 0.0025, 0.34, '#E8DFC9', [0, 0.17, 0], null, 'matte', 6);
      k.ball(0.05, CREAM, [0.016, 0.24, 0], [0.5, 2.6, 0.14], 'matte', 12);
    });
  });
}

function pottedPlant(k, pos, size = 1, leaves = 9) {
  k.within(pos, null, size, () => {
    k.cyl(0.085, 0.065, 0.14, '#C2573A', [0, 0.07, 0], null, 'satin', 18);
    k.ring(0.086, 0.012, '#B04A30', [0, 0.14, 0], [PI / 2, 0, 0], 'satin', TAU, 18);
    k.cyl(0.078, 0.078, 0.01, '#4A3423', [0, 0.135, 0], null, 'matte', 14);
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.39996;
      const lift = 0.45 + (i % 3) * 0.22;
      k.within([0, 0.15, 0], [0, a, 0], 1, () => {
        k.within([0, 0, 0], [-lift, 0, 0], 1, () => {
          k.ball(0.05, i % 2 ? '#3F8A4D' : '#58A55C', [0, 0, 0.1], [0.42, 0.1, 1.15], 'satin', 10);
        });
      });
    }
  });
}

// ---------- textures for decor ----------

function codeTexture() {
  const lines = [
    'def solve(n):',
    '    total = 0',
    '    for i in range(1, n + 1):',
    '        if i % 3 == 0:',
    '            total += i',
    '    return total',
    '',
    'print(solve(10))  # 18',
  ];
  const KEYWORDS = new Set(['def', 'for', 'in', 'if', 'return', 'print', 'range']);
  return canvasTexture(512, 300, (ctx, w, h) => {
    ctx.fillStyle = '#1E2230';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2A3042';
    ctx.fillRect(0, 0, w, 26);
    for (const [i, c] of ['#E5484D', '#F2B134', '#3FBF6A'].entries()) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(16 + i * 18, 13, 5, 0, TAU);
      ctx.fill();
    }
    ctx.font = '18px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    lines.forEach((line, row) => {
      const y = 48 + row * 30;
      ctx.fillStyle = '#5C6680';
      ctx.fillText(String(row + 1).padStart(2, ' '), 10, y);
      let x = 46;
      for (const token of line.split(/(\s+|[A-Za-z_]+|\d+|#.*$|[^\sA-Za-z_\d])/).filter(Boolean)) {
        if (token.startsWith('#')) ctx.fillStyle = '#6F7A94';
        else if (KEYWORDS.has(token)) ctx.fillStyle = '#C792EA';
        else if (/^\d+$/.test(token)) ctx.fillStyle = '#F78C6C';
        else if (/^[A-Za-z_]+$/.test(token)) ctx.fillStyle = '#C3E88D';
        else ctx.fillStyle = '#89DDFF';
        ctx.fillText(token, x, y);
        x += ctx.measureText(token).width;
      }
    });
    ctx.fillStyle = '#FFCB6B';
    ctx.fillRect(46, 48 + 7 * 30 + 22, 10, 3);
  });
}

function unionFlagTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    const line = (x1, y1, x2, y2) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    ctx.fillStyle = '#012169';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = h * 0.2;
    line(0, 0, w, h);
    line(w, 0, 0, h);
    ctx.strokeStyle = '#C8102E';
    ctx.lineWidth = h * 0.066;
    line(0, 0, w, h);
    line(w, 0, 0, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(w / 2 - h * 0.167, 0, h * 0.333, h);
    ctx.fillRect(0, h / 2 - h * 0.167, w, h * 0.333);
    ctx.fillStyle = '#C8102E';
    ctx.fillRect(w / 2 - h * 0.1, 0, h * 0.2, h);
    ctx.fillRect(0, h / 2 - h * 0.1, w, h * 0.2);
  });
}

// Square tiles in one row: each a coloured cover with a big glyph.
function glyphAtlas(cells) {
  return canvasTexture(128 * cells.length, 128, (ctx) => {
    cells.forEach(({ glyph, bg, fg = '#FFFFFF', font = 'bold 84px Georgia, "Times New Roman", serif' }, i) => {
      const x = i * 128;
      ctx.fillStyle = bg;
      ctx.fillRect(x, 0, 128, 128);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 9, 9, 110, 110);
      ctx.fillStyle = fg;
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, x + 64, 70);
    });
  });
}

// Maps a geometry's 0..1 UVs onto cell i of an n-cell atlas row.
function atlasCell(geometry, i, n) {
  const uv = geometry.attributes.uv;
  for (let j = 0; j < uv.count; j++) uv.setX(j, (i + uv.getX(j)) / n);
  return geometry;
}

const CONTINENTS = [
  [[-165, 65], [-140, 70], [-95, 72], [-78, 62], [-58, 50], [-80, 26], [-97, 17], [-106, 22], [-124, 40], [-140, 58]],
  [[-80, 10], [-60, 8], [-35, -6], [-40, -22], [-57, -38], [-70, -54], [-75, -40], [-81, -5]],
  [[-10, 36], [-10, 55], [8, 62], [30, 70], [70, 73], [110, 76], [140, 72], [172, 66], [160, 58], [140, 50], [122, 30],
    [108, 18], [100, 6], [80, 8], [72, 20], [57, 24], [48, 30], [35, 36], [26, 38], [10, 44], [0, 40]],
  [[-17, 15], [-10, 32], [10, 37], [32, 31], [43, 12], [51, 11], [40, -15], [32, -28], [20, -35], [12, -18], [9, 4], [-8, 5]],
  [[113, -22], [130, -12], [142, -11], [153, -27], [146, -39], [135, -35], [115, -34]],
  [[-52, 60], [-20, 72], [-28, 82], [-62, 80]],
];

function globeTexture() {
  return canvasTexture(512, 256, (ctx, w, h) => {
    const sea = ctx.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, '#3C8DC4');
    sea.addColorStop(0.5, '#2B76B0');
    sea.addColorStop(1, '#3C8DC4');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
    const px = (lon, lat) => [((lon + 180) / 360) * w, ((90 - lat) / 180) * h];
    CONTINENTS.forEach((shape, i) => {
      ctx.fillStyle = i === 3 ? '#C9B27C' : '#7FB069';
      ctx.beginPath();
      shape.forEach(([lon, lat], j) => (j ? ctx.lineTo(...px(lon, lat)) : ctx.moveTo(...px(lon, lat))));
      ctx.closePath();
      ctx.fill();
    });
    ctx.fillStyle = '#F4F6F8';
    ctx.fillRect(0, h * 0.9, w, h * 0.1);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      ctx.moveTo(0, ((90 - lat) / 180) * h);
      ctx.lineTo(w, ((90 - lat) / 180) * h);
      ctx.stroke();
    }
  });
}

// ---------- the 14 subjects (spec §6) ----------
// Each recipe builds on a surface at y = 0, front towards +z, about 1.5 × 0.45 in footprint.

function matematika(k, o) {
  // Abacus.
  const rows = o.mini ? 3 : 5;
  const beads = o.mini ? 6 : 10;
  const W = 0.6;
  const H = 0.5;
  k.within([o.mini ? -0.2 : -0.42, 0, 0], [0, 0.18, 0], 1, () => {
    k.box([0.04, H, 0.05], WOOD, [-W / 2, H / 2, 0], null, 'satin');
    k.box([0.04, H, 0.05], WOOD, [W / 2, H / 2, 0], null, 'satin');
    k.box([W + 0.04, 0.04, 0.05], WOOD, [0, H - 0.02, 0], null, 'satin');
    k.box([W + 0.04, 0.04, 0.05], WOOD, [0, 0.06, 0], null, 'satin');
    k.box([0.05, 0.03, 0.22], WOOD_DARK, [-W / 2, 0.015, 0], null, 'satin');
    k.box([0.05, 0.03, 0.22], WOOD_DARK, [W / 2, 0.015, 0], null, 'satin');
    const colors = ['#E5484D', '#F2B134', '#3F8A4D', '#1F4FA3', '#7A4FA3'];
    const pushed = [3, 7, 2, 8, 5];
    for (let r = 0; r < rows; r++) {
      const y = 0.08 + ((H - 0.12) * (r + 0.5)) / rows;
      k.cyl(0.005, 0.005, W, STEEL, [0, y, 0], [0, 0, PI / 2], 'metal', 6);
      const left = Math.min(beads, pushed[r % pushed.length]);
      for (let b = 0; b < beads; b++) {
        const x = b < left ? -W / 2 + 0.04 + b * 0.034 : W / 2 - 0.04 - (beads - 1 - b) * 0.034;
        k.ball(0.019, colors[r % colors.length], [x, y, 0], [0.7, 1, 1], 'satin', 10);
      }
    }
  });
  // Compass (dividers), standing open.
  k.within([o.mini ? 0.28 : 0.1, 0, 0.04], [0, -0.3, 0], 1, () => {
    const L = 0.34;
    for (const side of [-1, 1]) {
      k.within([0, 0.33, 0], [0, 0, side * 0.32], 1, () => {
        k.cyl(0.011, 0.004, L, STEEL, [0, -L / 2, 0], null, 'metal', 8);
        if (side > 0) k.cyl(0.005, 0.001, 0.03, INK, [0, -L - 0.01, 0], null, 'matte', 6);
      });
    }
    k.cyl(0.028, 0.028, 0.03, BRASS, [0, 0.335, 0], [PI / 2, 0, 0], 'metal', 16);
    k.cyl(0.008, 0.008, 0.07, STEEL, [0, 0.38, 0], null, 'metal', 8);
  });
  if (o.mini) return;
  // Set square leaning back, and wooden solids.
  const triangle = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.34, 0), new THREE.Vector2(0, 0.24)]);
  triangle.holes.push(
    new THREE.Path([new THREE.Vector2(0.04, 0.03), new THREE.Vector2(0.04, 0.15), new THREE.Vector2(0.21, 0.03)]),
  );
  const square = new THREE.ExtrudeGeometry(triangle, { depth: 0.008, bevelEnabled: false });
  k.add(square, '#E8C15A', matrixOf([0.2, 0.005, -0.14], [-0.22, 0, 0]), 'satin');
  k.box([0.11, 0.11, 0.11], CREAM, [0.6, 0.055, 0.02], [0, 0.4, 0], 'satin');
  k.cyl(0, 0.08, 0.14, '#C2573A', [0.58, 0.18, 0.02], [0, 0.2, 0], 'satin', 4);
  k.ball(0.055, '#1F4FA3', [0.42, 0.055, 0.12], null, 'satin', 16);
}

function fizika(k, o) {
  // Pendulum on a frame.
  const px = o.mini ? -0.18 : -0.3;
  k.within([px, 0, 0], null, 1, () => {
    k.box([0.5, 0.035, 0.2], '#3B3F46', [0, 0.0175, 0], null, 'satin');
    for (const x of [-0.22, 0.22]) k.cyl(0.012, 0.012, 0.6, STEEL, [x, 0.33, 0], null, 'metal', 10);
    k.cyl(0.01, 0.01, 0.46, STEEL, [0, 0.62, 0], [0, 0, PI / 2], 'metal', 10);
  });
  const arm = k.child([px, 0.62, 0]);
  arm.cyl(0.0025, 0.0025, 0.42, '#E8E2D6', [0, -0.21, 0], null, 'matte', 4);
  arm.ball(0.055, BRASS, [0, -0.46, 0], null, 'metal', 20);
  o.anim.push((dt, t) => {
    arm.root.rotation.z = 0.32 * Math.sin(t * 3.2);
  });
  // Horseshoe magnet standing on its poles: red north half, blue south half.
  k.within([o.mini ? 0.25 : 0.25, 0, 0.02], [0, -0.35, 0], 1, () => {
    const R = 0.085;
    const T = 0.032;
    k.ring(R, T, '#2F5FC4', [0, 0.2, 0], null, 'satin', PI / 2, 12);
    k.ring(R, T, '#D93A3A', [0, 0.2, 0], [0, 0, PI / 2], 'satin', PI / 2, 12);
    k.box([T * 2, 0.15, T * 2], '#D93A3A', [-R, 0.125, 0], null, 'satin');
    k.box([T * 2, 0.15, T * 2], '#2F5FC4', [R, 0.125, 0], null, 'satin');
    k.box([T * 2, 0.05, T * 2], STEEL, [-R, 0.025, 0], null, 'metal');
    k.box([T * 2, 0.05, T * 2], STEEL, [R, 0.025, 0], null, 'metal');
  });
  if (o.mini) return;
  // Inclined plane with a ball.
  const wedge = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.36, 0), new THREE.Vector2(0, 0.16)]);
  k.add(new THREE.ExtrudeGeometry(wedge, { depth: 0.12, bevelEnabled: false }), '#C2A27A', matrixOf([0.42, 0, -0.06]), 'satin');
  k.ball(0.03, '#E5484D', [0.5, 0.157, 0], null, 'satin', 14);
}

function informatika(k, o) {
  const mx = o.mini ? 0 : -0.15;
  k.within([mx, 0, -0.02], null, 1, () => {
    k.box([0.28, 0.015, 0.17], '#2A2D34', [0, 0.0075, 0], null, 'satin');
    k.box([0.05, 0.22, 0.03], '#2A2D34', [0, 0.12, -0.04], null, 'satin');
    k.box([0.76, 0.46, 0.035], '#1C1E24', [0, 0.44, -0.02], null, 'satin');
    k.box([0.06, 0.008, 0.004], '#3FBF6A', [0.3, 0.218, 0], null, 'glow');
  });
  const screen = new THREE.MeshBasicMaterial({ map: codeTexture() });
  screen.name = 'code-screen';
  k.mesh(new THREE.PlaneGeometry(0.72, 0.42), screen, [mx, 0.44, -0.0215]);
  // Keyboard and mouse.
  k.within([mx - 0.02, 0, 0.17], [0.06, 0, 0], 1, () => {
    k.box([0.5, 0.02, 0.15], '#2A2D34', [0, 0.01, 0], null, 'satin');
    if (o.mini) return;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 12; c++) k.box([0.032, 0.01, 0.028], '#E6E8EC', [-0.22 + c * 0.04, 0.024, -0.05 + r * 0.033], null, 'satin');
    }
  });
  if (o.mini) return;
  k.ball(0.032, '#E6E8EC', [0.37, 0.013, 0.17], [0.65, 0.42, 1], 'satin', 12);
  // A mug of tea.
  k.within([0.58, 0, 0.02], null, 1, () => {
    k.cyl(0.042, 0.038, 0.1, '#2BA3A0', [0, 0.05, 0], null, 'satin', 16);
    k.cyl(0.036, 0.036, 0.004, '#8A5A33', [0, 0.092, 0], null, 'satin', 14);
    k.ring(0.028, 0.008, '#2BA3A0', [0.045, 0.05, 0], null, 'satin', TAU, 12);
  });
}

function inglizTili(k, o) {
  // Desk flag.
  const fx = o.mini ? -0.18 : -0.45;
  k.within([fx, 0, 0], null, 1, () => {
    k.cyl(0.07, 0.08, 0.025, WOOD_DARK, [0, 0.0125, 0], null, 'satin', 20);
    k.cyl(0.008, 0.008, 0.62, BRASS, [0, 0.335, 0], null, 'metal', 8);
    k.ball(0.016, BRASS, [0, 0.655, 0], null, 'metal', 10);
  });
  const cloth = new THREE.PlaneGeometry(0.4, 0.24, o.mini ? 6 : 14, 4);
  const p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 0.2;
    p.setZ(i, Math.sin(x * 15) * 0.02 * (x / 0.4));
  }
  cloth.translate(0.208, 0, 0);
  cloth.computeVertexNormals();
  const flagMat = new THREE.MeshStandardMaterial({ map: unionFlagTexture(), side: THREE.DoubleSide, roughness: 0.8 });
  const flag = k.mesh(cloth, flagMat, [fx, 0.52, 0]);
  const rest = flag.rotation.y;
  o.anim.push((dt, t) => {
    flag.rotation.y = rest + Math.sin(t * 1.3) * 0.12;
  });
  // Dictionary standing with its A–Z cover to the front, another lying.
  const bx = o.mini ? 0.2 : 0.02;
  book(k, { w: 0.24, t: 0.075, d: 0.32, color: '#1F3A6E' }, [bx, 0.16, 0], [PI / 2 - 0.12, 0, 0]);
  const cover = new THREE.MeshStandardMaterial({
    map: glyphAtlas([{ glyph: 'A–Z', bg: '#1F3A6E', fg: '#F2B134', font: 'bold 46px Georgia, serif' }]),
    roughness: 0.5,
  });
  k.within([bx, 0.16, 0], [PI / 2 - 0.12, 0, 0], 1, () => {
    k.mesh(new THREE.PlaneGeometry(0.2, 0.2), cover, [0.004, 0.0383, -0.02], [-PI / 2, 0, 0]);
  });
  if (o.mini) return;
  book(k, { w: 0.3, t: 0.06, d: 0.22, color: '#B8322F' }, [0.32, 0.03, 0.05], [0, PI / 2 - 0.15, 0]);
  // Tea cup on a saucer.
  k.within([0.6, 0, 0.06], null, 1, () => {
    k.cyl(0.075, 0.06, 0.012, CREAM, [0, 0.006, 0], null, 'satin', 20);
    k.lathe([[0, 0.012], [0.032, 0.012], [0.05, 0.05], [0.056, 0.075], [0.052, 0.075], [0, 0.03]], CREAM, null, null, 'satin', 18);
    k.ring(0.02, 0.006, CREAM, [0.058, 0.05, 0], null, 'satin', TAU, 10);
  });
}

function kimyo(k, o) {
  // Erlenmeyer flask with green liquid.
  k.within([o.mini ? -0.12 : -0.5, 0, 0], null, 1, () => {
    k.lathe([[0.09, 0], [0.095, 0.01], [0.09, 0.02], [0.03, 0.17], [0.028, 0.23], [0.034, 0.24]], GLASS, null, null, 'glass', 22);
    k.lathe([[0, 0.006], [0.084, 0.006], [0.062, 0.07], [0, 0.07]], '#7FD14F', null, null, 'satin', 18);
  });
  // Test tubes in a rack.
  k.within([o.mini ? 0.16 : 0.28, 0, 0], null, 1, () => {
    k.box([0.3, 0.02, 0.08], WOOD, [0, 0.01, 0], null, 'satin');
    k.box([0.3, 0.016, 0.08], WOOD, [0, 0.12, 0], null, 'satin');
    for (const x of [-0.14, 0.14]) k.box([0.016, 0.12, 0.08], WOOD, [x, 0.07, 0], null, 'satin');
    const colors = ['#E5484D', '#2F5FC4', '#F2B134', '#7A4FA3'];
    const tubes = o.mini ? 2 : 4;
    for (let i = 0; i < tubes; i++) {
      const x = -0.09 + i * 0.06;
      k.cyl(0.017, 0.017, 0.2, GLASS, [x, 0.12, 0], null, 'glass', 12);
      k.cyl(0.013, 0.013, 0.05 + i * 0.02, colors[i], [x, 0.045 + (0.05 + i * 0.02) / 2, 0], null, 'satin', 10);
    }
  });
  if (o.mini) return;
  // Round-bottom flask on a cork ring, bubbling.
  k.within([-0.14, 0, 0.02], null, 1, () => {
    k.ring(0.05, 0.016, '#B08A5A', [0, 0.016, 0], [PI / 2, 0, 0], 'matte', TAU, 16);
    k.ball(0.09, GLASS, [0, 0.11, 0], null, 'glass', 22);
    k.cyl(0.022, 0.024, 0.12, GLASS, [0, 0.25, 0], null, 'glass', 12);
    k.ball(0.078, '#F2A93B', [0, 0.08, 0], [0.92, 0.6, 0.92], 'satin', 18);
  });
  const bubbles = k.child([-0.14, 0.12, 0.02]);
  for (let i = 0; i < 3; i++) bubbles.ball(0.008 + i * 0.002, '#FFF4D6', [(i - 1) * 0.02, i * 0.03, 0], null, 'glow', 6);
  o.anim.push((dt, t) => {
    bubbles.root.position.y = 0.12 + ((t * 0.05) % 0.08);
  });
  // Beaker with blue solution.
  k.within([0.6, 0, 0.04], null, 1, () => {
    k.cyl(0.06, 0.06, 0.13, GLASS, [0, 0.065, 0], null, 'glass', 18);
    k.cyl(0.055, 0.055, 0.075, '#3FA7E0', [0, 0.04, 0], null, 'satin', 16);
  });
}

function biologiya(k, o) {
  // Microscope.
  k.within([o.mini ? -0.14 : -0.38, 0, 0], [0, -1.15, 0], 1, () => {
    const white = '#EDEFF2';
    k.box([0.2, 0.03, 0.26], white, [0, 0.015, 0], null, 'satin');
    k.cyl(0.022, 0.022, 0.012, '#FFF2B8', [0, 0.036, 0.05], null, 'glow', 14);
    k.box([0.05, 0.32, 0.06], white, [0, 0.19, -0.09], [0.1, 0, 0], 'satin');
    k.box([0.15, 0.012, 0.13], INK, [0, 0.13, 0.03], null, 'satin');
    k.box([0.1, 0.004, 0.03], '#CFE3F2', [0, 0.138, 0.04], null, 'satin');
    for (const x of [-0.045, 0.045]) k.cyl(0.035, 0.035, 0.02, STEEL, [x, 0.17, -0.09], [0, 0, PI / 2], 'metal', 16);
    k.cyl(0.04, 0.04, 0.03, STEEL, [0, 0.25, 0.03], null, 'metal', 16);
    for (const [dx, dz] of [[0, 0.022], [-0.02, -0.012], [0.02, -0.012]]) {
      k.cyl(0.011, 0.008, 0.06, STEEL, [dx, 0.21, 0.03 + dz], null, 'metal', 8);
    }
    k.within([0, 0.3, -0.03], [0.5, 0, 0], 1, () => {
      k.cyl(0.03, 0.03, 0.2, white, [0, 0.05, 0], null, 'satin', 16);
      k.cyl(0.022, 0.022, 0.06, INK, [0, 0.17, 0], null, 'satin', 12);
    });
  });
  // Plant.
  pottedPlant(k, [o.mini ? 0.2 : 0.12, 0, 0], o.mini ? 0.8 : 1.15, Math.round(6 + 8 * k.detail));
  if (o.mini) return;
  // DNA model, turning slowly.
  k.within([0.55, 0, 0], null, 1, () => {
    k.cyl(0.07, 0.08, 0.02, WOOD_DARK, [0, 0.01, 0], null, 'satin', 18);
    k.cyl(0.006, 0.006, 0.46, STEEL, [0, 0.24, 0], null, 'metal', 6);
  });
  const helix = k.child([0.55, 0.06, 0]);
  const steps = Math.round(8 + 6 * k.detail);
  for (let i = 0; i < steps; i++) {
    const a = i * 0.6;
    const y = i * (0.38 / steps);
    const c = Math.cos(a) * 0.06;
    const s = Math.sin(a) * 0.06;
    helix.ball(0.014, '#2F5FC4', [c, y, s], null, 'satin', 8);
    helix.ball(0.014, '#E5484D', [-c, y, -s], null, 'satin', 8);
    helix.rod([c, y, s], [-c, y, -s], 0.004, i % 2 ? '#F2B134' : '#3FBF6A', 'satin', 5);
  }
  o.anim.push((dt, t) => {
    helix.root.rotation.y = t * 0.6;
  });
}

function onaTili(k, o) {
  const rng = seeded('ona-tili');
  stack(k, o.mini ? -0.12 : -0.45, 0, stackSpecs(rng, ['#A8452F', '#2F5FC4', '#3F8A4D', '#F2B134', '#7A4FA3'], o.mini ? 3 : 5));
  inkwellAndQuill(k, [o.mini ? 0.2 : 0.42, 0, 0.02]);
  if (o.mini) return;
  stack(k, 0.02, -0.02, stackSpecs(rng, ['#C2573A', '#2BA3A0', '#1F4FA3'], 3));
  // A sheet of lined paper.
  k.within([0.15, 0, 0.12], [0, 0.25, 0], 1, () => {
    k.box([0.21, 0.003, 0.28], '#FBF8F1', [0, 0.0015, 0], null, 'matte');
    for (let i = 0; i < 7; i++) k.box([0.17, 0.001, 0.003], '#9DB3D6', [0, 0.0035, -0.1 + i * 0.033], null, 'matte');
  });
}

function adabiyot(k, o) {
  // Open book on a lectern.
  k.within([o.mini ? -0.1 : -0.32, 0, 0], null, 1, () => {
    k.box([0.3, 0.03, 0.22], WOOD_DARK, [0, 0.015, 0], null, 'satin');
    k.box([0.04, 0.16, 0.04], WOOD_DARK, [0, 0.1, -0.02], null, 'satin');
    k.within([0, 0.2, 0], [0.55, 0, 0], 1, () => {
      k.box([0.38, 0.02, 0.27], WOOD, [0, 0, 0], null, 'satin');
      k.box([0.38, 0.03, 0.02], WOOD, [0, 0.02, 0.13], null, 'satin');
      k.box([0.36, 0.006, 0.25], '#8C3B5E', [0, 0.013, 0], null, 'satin');
      for (const side of [-1, 1]) {
        k.within([side * 0.085, 0.026, 0], [0, 0, side * 0.08], 1, () => {
          k.box([0.165, 0.016, 0.235], PAGES, [0, 0, 0], null, 'matte');
          for (let i = 0; i < 8; i++) k.box([0.12, 0.001, 0.005], '#9A9086', [0, 0.0085, -0.09 + i * 0.024], null, 'matte');
        });
      }
    });
  });
  inkwellAndQuill(k, [o.mini ? 0.24 : 0.12, 0, 0.06]);
  if (o.mini) return;
  const rng = seeded('adabiyot');
  stack(k, 0.42, -0.02, stackSpecs(rng, ['#8C3B5E', '#F2B134', '#1F4FA3', '#3F8A4D'], 4));
  // Candle with a flickering flame.
  k.within([0.66, 0, 0.08], null, 1, () => {
    k.cyl(0.05, 0.055, 0.012, BRASS, [0, 0.006, 0], null, 'metal', 16);
    k.cyl(0.018, 0.018, 0.13, '#F6EBD2', [0, 0.077, 0], null, 'satin', 12);
  });
  const flame = k.child([0.66, 0.16, 0.08]);
  flame.ball(0.012, '#FFC94D', [0, 0, 0], [0.7, 1.6, 0.7], 'glow', 8);
  o.anim.push((dt, t) => {
    flame.root.scale.y = 1 + Math.sin(t * 11) * 0.12 + Math.sin(t * 17) * 0.06;
  });
}

function rusTili(k, o) {
  const cells = [
    { glyph: 'А', bg: '#C2573A' },
    { glyph: 'Б', bg: '#1F4FA3' },
    { glyph: 'В', bg: '#3F8A4D' },
    { glyph: 'Я', bg: '#B8860B' },
  ];
  const atlas = glyphAtlas(cells);
  k.define('letters', () => new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.55 }));
  // Books standing with a big letter on each cover.
  const books = o.mini ? 2 : 3;
  for (let i = 0; i < books; i++) {
    const x = (o.mini ? -0.2 : -0.55) + i * 0.24;
    const lean = (i - 1) * 0.05;
    book(k, { w: 0.2, t: 0.05, d: 0.28, color: cells[i].bg }, [x, 0.14, 0], [PI / 2 - 0.1, 0, lean]);
    k.within([x, 0.14, 0], [PI / 2 - 0.1, 0, lean], 1, () => {
      k.add(atlasCell(new THREE.PlaneGeometry(0.16, 0.16), i, cells.length), '#FFFFFF', matrixOf([0.004, 0.0255, -0.02], [-PI / 2, 0, 0]), 'letters');
    });
  }
  // Letter blocks.
  const blocks = o.mini ? [[3, 0.16, 0.045, 0.06]] : [[3, 0.28, 0.045, 0.04], [0, 0.39, 0.045, 0.06], [1, 0.335, 0.135, 0.05]];
  for (const [cell, x, y, z] of blocks) {
    k.add(atlasCell(new THREE.BoxGeometry(0.09, 0.09, 0.09), cell, cells.length), '#FFFFFF', matrixOf([x, y, z], [0, 0.2 - x * 0.4, 0]), 'letters');
  }
  if (o.mini) return;
  stack(k, 0.62, 0, stackSpecs(seeded('rus-tili'), ['#1F4FA3', '#F4EFE6', '#C2573A'], 3));
}

function ozbekistonTarixi(k, o) {
  // Registan-style madrasa: portal with a pointed arch, ribbed turquoise dome, minarets.
  const sand = '#DCC096';
  const tile = '#1F4FA3';
  const turq = '#2BA3A0';
  const gold = '#F2B134';
  const s = o.mini ? 0.8 : 1;
  k.within([0, 0, 0], null, s, () => {
    k.box([1.2, 0.04, 0.42], '#B9A27E', [0, 0.02, 0], null, 'matte');
    k.box([0.9, 0.2, 0.3], sand, [0, 0.14, -0.02], null, 'matte');
    k.box([0.34, 0.42, 0.06], sand, [0, 0.25, 0.14], null, 'matte');
    k.box([0.18, 0.24, 0.012], tile, [0, 0.18, 0.172], null, 'satin');
    k.box([0.127, 0.127, 0.012], tile, [0, 0.3, 0.172], [0, 0, PI / 4], 'satin');
    for (const x of [-0.115, 0.115]) k.box([0.016, 0.38, 0.014], turq, [x, 0.24, 0.174], null, 'satin');
    k.box([0.246, 0.016, 0.014], turq, [0, 0.43, 0.174], null, 'satin');
    if (!o.mini) {
      for (const side of [-1, 1]) {
        for (let c = 0; c < 3; c++) {
          for (let r = 0; r < 2; r++) {
            k.box([0.06, 0.06, 0.008], tile, [side * (0.23 + c * 0.075), 0.09 + r * 0.085, 0.132], null, 'satin');
          }
        }
      }
    }
    k.cyl(0.12, 0.12, 0.2, tile, [0, 0.34, -0.06], null, 'satin', 24);
    k.ring(0.121, 0.008, turq, [0, 0.42, -0.06], [PI / 2, 0, 0], 'satin', TAU, 24);
    k.lathe([[0.12, 0], [0.138, 0.04], [0.134, 0.09], [0.105, 0.14], [0.055, 0.18], [0, 0.2]], turq, [0, 0.44, -0.06], null, 'satin', 24);
    k.cyl(0.006, 0.006, 0.06, gold, [0, 0.67, -0.06], null, 'metal', 6);
    k.ball(0.014, gold, [0, 0.705, -0.06], null, 'metal', 8);
    for (const x of [-0.52, 0.52]) {
      k.cyl(0.03, 0.038, 0.56, sand, [x, 0.32, 0.08], null, 'matte', 14);
      for (const y of [0.18, 0.36, 0.52]) k.cyl(0.04, 0.04, 0.02, y === 0.36 ? turq : tile, [x, y, 0.08], null, 'satin', 14);
      k.cyl(0.046, 0.04, 0.04, sand, [x, 0.62, 0.08], null, 'matte', 14);
      k.ball(0.036, turq, [x, 0.64, 0.08], [1, 0.9, 1], 'satin', 12);
    }
  });
}

function jahonTarixi(k, o) {
  const marble = '#EEEAE2';
  // Bust on a pedestal, with a laurel wreath.
  k.within([o.mini ? -0.1 : -0.36, 0, 0], [0, 0.25, 0], 1, () => {
    k.box([0.2, 0.06, 0.2], '#4E3A2C', [0, 0.03, 0], null, 'satin');
    k.box([0.1, 0.03, 0.004], BRASS, [0, 0.03, 0.101], null, 'metal');
    k.cyl(0.06, 0.075, 0.07, '#5E4636', [0, 0.095, 0], null, 'satin', 16);
    k.ball(0.13, marble, [0, 0.19, 0], [1.25, 0.62, 0.7], 'satin', 18);
    k.cyl(0.036, 0.04, 0.08, marble, [0, 0.29, 0], null, 'satin', 12);
    k.ball(0.075, marble, [0, 0.37, 0], [0.86, 1.06, 0.95], 'satin', 18);
    k.box([0.018, 0.035, 0.03], marble, [0, 0.36, 0.07], [0.3, 0, 0], 'satin');
    k.ring(0.068, 0.009, '#9BB04F', [0, 0.405, 0], [PI / 2 - 0.15, 0, 0], 'satin', TAU, 18);
  });
  // An open scroll.
  k.within([o.mini ? 0.2 : 0.12, 0, 0.04], [0, -0.2, 0], 1, () => {
    k.box([0.32, 0.003, 0.2], '#EAD9B0', [0, 0.0015, 0.01], null, 'matte');
    k.cyl(0.026, 0.026, 0.34, '#E2CFA2', [0, 0.026, -0.1], [0, 0, PI / 2], 'matte', 14);
    for (const x of [-0.185, 0.185]) k.cyl(0.009, 0.009, 0.03, WOOD_DARK, [x, 0.026, -0.1], [0, 0, PI / 2], 'satin', 8);
    for (let i = 0; i < 6; i++) k.box([0.24 - (i % 2) * 0.05, 0.001, 0.005], '#8C6A3A', [-(i % 2) * 0.025, 0.0035, -0.05 + i * 0.024], null, 'matte');
  });
  if (o.mini) return;
  // Sealed scroll and a fluted column.
  k.cyl(0.024, 0.024, 0.28, '#E8D7AE', [0.42, 0.024, 0.1], [0, 0.6, PI / 2], 'matte', 12);
  k.ring(0.026, 0.005, '#B8322F', [0.42, 0.024, 0.1], [0, 0.6 + PI / 2, 0], 'satin', TAU, 12);
  k.within([0.64, 0, -0.04], null, 1, () => {
    k.box([0.13, 0.03, 0.13], '#E4DED2', [0, 0.015, 0], null, 'satin');
    k.cyl(0.048, 0.052, 0.32, '#E9E4D9', [0, 0.19, 0], null, 'satin', 12);
    k.box([0.14, 0.035, 0.14], '#E4DED2', [0, 0.367, 0], null, 'satin');
  });
}

function geografiya(k, o) {
  const map = new THREE.MeshStandardMaterial({ map: globeTexture(), roughness: 0.55 });
  map.name = 'world-map';
  // Globe on a stand, turning on its tilted axis.
  const gx = o.mini ? 0 : -0.2;
  k.within([gx, 0, 0], null, 1, () => {
    k.cyl(0.1, 0.12, 0.025, WOOD_DARK, [0, 0.0125, 0], null, 'satin', 22);
    k.cyl(0.012, 0.016, 0.12, BRASS, [0, 0.085, 0], null, 'metal', 10);
  });
  const tilt = k.child([gx, 0.32, 0], [0, 0, 0.41]);
  tilt.ring(0.176, 0.007, BRASS, [0, 0, 0], [0, -PI / 2, PI / 2], 'metal', PI, 28);
  tilt.cyl(0.004, 0.004, 0.37, BRASS, [0, 0, 0], null, 'metal', 6);
  const spin = tilt.child();
  spin.mesh(new THREE.SphereGeometry(0.16, k.seg(32, 10), k.seg(20, 8)), map);
  o.anim.push((dt, t) => {
    spin.root.rotation.y = t * 0.35;
  });
  if (o.mini) return;
  // A world map standing on the sideboard, rolled at both ends.
  k.within([0.36, 0, -0.08], [-0.18, -0.15, 0], 1, () => {
    k.cyl(0.018, 0.018, 0.54, '#E2CFA2', [0, 0.018, 0], [0, 0, PI / 2], 'matte', 12);
    k.cyl(0.018, 0.018, 0.54, '#E2CFA2', [0, 0.3, 0], [0, 0, PI / 2], 'matte', 12);
  });
  k.mesh(new THREE.PlaneGeometry(0.5, 0.27), map, [0.36, 0.16, -0.06], [-0.18, -0.15, 0]);
  // Pocket compass with a quivering needle.
  k.within([0.66, 0, 0.1], null, 1, () => {
    k.cyl(0.06, 0.062, 0.022, BRASS, [0, 0.011, 0], null, 'metal', 20);
    k.cyl(0.052, 0.052, 0.004, CREAM, [0, 0.023, 0], null, 'satin', 20);
  });
  const needle = k.child([0.66, 0.027, 0.1]);
  needle.box([0.008, 0.003, 0.045], '#D93A3A', [0, 0, -0.022]);
  needle.box([0.008, 0.003, 0.045], '#F4F6F8', [0, 0, 0.022]);
  o.anim.push((dt, t) => {
    needle.root.rotation.y = Math.sin(t * 2.1) * 0.15;
  });
}

function huquq(k, o) {
  // Scales of justice, gently balancing.
  const sx = o.mini ? -0.08 : -0.22;
  k.within([sx, 0, 0], null, 1, () => {
    k.cyl(0.09, 0.11, 0.03, BRASS, [0, 0.015, 0], null, 'metal', 22);
    k.cyl(0.013, 0.016, 0.5, BRASS, [0, 0.27, 0], null, 'metal', 10);
    k.ball(0.026, BRASS, [0, 0.54, 0], null, 'metal', 12);
  });
  const beam = k.child([sx, 0.49, 0]);
  beam.cyl(0.008, 0.008, 0.46, BRASS, [0, 0, 0], [0, 0, PI / 2], 'metal', 8);
  const pans = [-0.22, 0.22].map((x) => {
    const pan = beam.child([x, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      pan.rod([0, 0, 0], [Math.cos(a) * 0.065, -0.22, Math.sin(a) * 0.065], 0.0018, BRASS, 'metal', 4);
    }
    pan.lathe([[0, -0.255], [0.05, -0.25], [0.075, -0.225], [0.072, -0.222], [0.048, -0.246], [0, -0.25]], BRASS, null, null, 'metal', 20);
    return pan;
  });
  o.anim.push((dt, t) => {
    const a = Math.sin(t * 0.9) * 0.06;
    beam.root.rotation.z = a;
    for (const pan of pans) pan.root.rotation.z = -a;
  });
  // Gavel on its sound block.
  k.within([o.mini ? 0.25 : 0.26, 0, 0.06], [0, 0.5, 0], 1, () => {
    k.cyl(0.07, 0.07, 0.025, WOOD_DARK, [0, 0.0125, 0], null, 'satin', 20);
    k.cyl(0.032, 0.032, 0.13, WOOD, [0, 0.057, 0], [0, 0, PI / 2], 'satin', 14);
    k.cyl(0.009, 0.009, 0.22, WOOD, [0.02, 0.05, 0.11], [PI / 2, 0, 0.1], 'satin', 8);
  });
  if (o.mini) return;
  // The law book, § on the cover.
  book(k, { w: 0.22, t: 0.08, d: 0.3, color: '#7A1F2B' }, [0.6, 0.15, -0.02], [PI / 2 - 0.12, 0, 0]);
  const cover = new THREE.MeshStandardMaterial({
    map: glyphAtlas([{ glyph: '§', bg: '#7A1F2B', fg: '#F2B134' }]),
    roughness: 0.5,
  });
  k.within([0.6, 0.15, -0.02], [PI / 2 - 0.12, 0, 0], 1, () => {
    k.mesh(new THREE.PlaneGeometry(0.16, 0.16), cover, [0.004, 0.0408, -0.02], [-PI / 2, 0, 0]);
  });
}

function astronomiya(k, o) {
  // Telescope on a tripod, aimed at the window.
  const tx = o.mini ? -0.14 : -0.36;
  const apex = [tx, 0.42, 0];
  for (let i = 0; i < 3; i++) {
    const a = PI / 2 + (i / 3) * TAU;
    k.rod(apex, [tx + Math.cos(a) * 0.2, 0, Math.sin(a) * 0.17], 0.008, WOOD, 'satin', 6);
  }
  k.box([0.06, 0.05, 0.06], INK, [tx, 0.44, 0], null, 'satin');
  k.within([tx, 0.47, 0], [-0.75, 0.5, 0], 1, () => {
    k.cyl(0.045, 0.045, 0.56, '#EDEFF2', [0, 0.06, 0], null, 'satin', 18);
    k.cyl(0.051, 0.051, 0.1, '#1F3A6E', [0, 0.36, 0], null, 'satin', 18);
    k.cyl(0.035, 0.035, 0.005, '#203048', [0, 0.41, 0], null, 'glow', 16);
    k.cyl(0.014, 0.014, 0.05, INK, [0, -0.24, 0], null, 'satin', 10);
    k.cyl(0.012, 0.012, 0.16, INK, [0.06, 0.12, 0], null, 'satin', 8);
  });
  // Orrery: the sun in the middle, Earth and Saturn on arms.
  const ox = o.mini ? 0.2 : 0.34;
  k.within([ox, 0, 0], null, 1, () => {
    k.cyl(0.09, 0.1, 0.025, WOOD_DARK, [0, 0.0125, 0], null, 'satin', 20);
    k.cyl(0.006, 0.006, 0.22, BRASS, [0, 0.13, 0], null, 'metal', 6);
    k.ball(0.055, '#FFC94D', [0, 0.27, 0], null, 'glow', 18);
  });
  const earth = k.child([ox, 0.2, 0]);
  earth.cyl(0.003, 0.003, 0.16, BRASS, [0.08, 0, 0], [0, 0, PI / 2], 'metal', 4);
  earth.ball(0.024, '#2F7FD0', [0.16, 0.02, 0], null, 'satin', 14);
  earth.ball(0.008, '#D8D8D8', [0.195, 0.03, 0], null, 'satin', 6);
  const saturn = k.child([ox, 0.17, 0], [0, 2, 0]);
  if (!o.mini) {
    saturn.cyl(0.003, 0.003, 0.27, BRASS, [0.135, 0, 0], [0, 0, PI / 2], 'metal', 4);
    saturn.ball(0.032, '#D9B98C', [0.27, 0.03, 0], null, 'satin', 14);
    saturn.ring(0.052, 0.005, '#C9A87A', [0.27, 0.03, 0], [PI / 2 - 0.4, 0, 0], 'satin', TAU, 24);
  }
  o.anim.push((dt, t) => {
    earth.root.rotation.y = t * 0.8;
    saturn.root.rotation.y = 2 + t * 0.32;
  });
}

function booksOnly(k, o) {
  const rng = seeded('books');
  stack(k, -0.2, 0, stackSpecs(rng, ['#C2573A', '#1F4FA3', '#3F8A4D', '#F2B134'], o.mini ? 3 : 4));
  if (!o.mini) stack(k, 0.2, 0, stackSpecs(rng, ['#7A4FA3', '#2BA3A0', '#8C3B5E'], 3));
}

const RECIPES = {
  matematika,
  fizika,
  informatika,
  'ingliz-tili': inglizTili,
  kimyo,
  biologiya,
  'ona-tili': onaTili,
  adabiyot,
  'rus-tili': rusTili,
  'ozbekiston-tarixi': ozbekistonTarixi,
  'jahon-tarixi': jahonTarixi,
  geografiya,
  huquq,
  astronomiya,
};

export const PROP_SUBJECTS = Object.keys(RECIPES);

// The decor set of a subject, standing on y = 0 and centred on x/z. mini: the main object(s)
// only, low detail and about half the size (villa cells, desk corners). An unknown id → books.
// group.userData: { props, update(dt), dispose() }.
export function propsFor(subjectId, { mini = false, detail = 1, castShadow = false } = {}) {
  const recipe = RECIPES[subjectId];
  const id = recipe ? subjectId : 'books';
  const group = new THREE.Group();
  group.name = `props:${id}`;
  const inner = new THREE.Group();
  group.add(inner);
  const kit = createKit({ detail: Math.min(1, Math.max(0.2, detail * (mini ? 0.6 : 1))) });
  const o = { mini, anim: [] };
  (recipe ?? booksOnly)(kit, o);
  kit.build(inner, { castShadow: castShadow && !mini, receiveShadow: !mini });
  const box = new THREE.Box3().setFromObject(inner);
  if (!box.isEmpty()) inner.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  if (mini) group.scale.setScalar(0.55);
  let time = 0;
  group.userData.props = id;
  group.userData.update = (dt) => {
    time += dt;
    for (const fn of o.anim) fn(dt, time);
  };
  group.userData.dispose = () => disposeTree(group);
  return group;
}
