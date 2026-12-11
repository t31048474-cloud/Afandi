// The subject room: a bright study in the villa. The back wall carries the slate board, the
// sideboard with the subject decor under a garden window, and the topic shelf under a cork
// wall; the desk with the tablet stands in front. Built from merged primitives, a few canvas
// textures and instanced books; about 30 draw calls.
//
// Room space: floor at y = 0, centred on x/z; the back wall at z = -4, the open front at z = +4.
import * as THREE from 'three';
import { topicProgress } from '../store/progress.js';
import { createKit, canvasTexture, disposeTree, propsFor, mix, seeded, roundRect } from './props-library.js';
import { SHEET_BAND, fitBand } from './framing.js';

const PI = Math.PI;
const TAU = PI * 2;

export const ROOM = { width: 11, depth: 8, height: 3.6 };
const W = ROOM.width;
const D = ROOM.depth;
const H = ROOM.height;
const BACK = -D / 2;

const DOOR = { x: -4.6, w: 1, h: 2.2 };
const BOARD = { x: -1.75, y: 1.8, w: 3.4, h: 1.95 };
const WINDOW = { x: 1.25, y: 1.88, w: 1.4, h: 1.8 };
const SIDEBOARD = { x: 1.25, w: 2, d: 0.5, h: 0.78 };
const SHELF = { x: 3.7, w: 2.6, d: 0.36 };
const ROWS = { bottom: 0.08, mid: 0.57, mine: 1.1 };
const CORK = { y: 2.55, w: 2.5, h: 1.7 };
export const DESK = Object.freeze({ x: -1.2, z: 0.1, w: 1.9, d: 0.9, top: 0.79 });
const TABLET_TILT = (50 * PI) / 180; // the screen normal rises 50° above the horizon
// Tablet body: 0.96 × 0.66, its back face 0.026 behind the screen. The screen centre is raised so
// the body's lowest (back-bottom) edge clears the desk top by 4 mm.
const TABLET_CENTRE = new THREE.Vector3(
  DESK.x,
  DESK.top + 0.004 + 0.33 * Math.cos(TABLET_TILT) + 0.026 * Math.sin(TABLET_TILT),
  DESK.z - 0.1,
);
const PULL = 0.07;
// The tablet eye stands this far out on the screen's axis: at 16:9 the screen then fills 74% of
// the height, inside the strip a docked panel may use (64 px HUD above, 88 px compass below).
const TABLET_EYE = 1.06;
// Likewise the board eye: at 16:9 the 1.8-high panel area then fills 74% of the height.
const BOARD_EYE = 3.15;

// Phones in portrait: a view fits its things above the page sheet (framing.js).
const PORTRAIT = { band: SHEET_BAND };

const PANELS = {
  board: { width: 3.2, height: 1.8 },
  tablet: { width: 0.9, height: 0.6 },
  wall: { width: 2.4, height: 1.6 },
};

const DEFAULT_QUALITY = { tier: 'mid', density: 0.7, shadows: 1024 };

const CREAM = '#F4EFE6';
const WHITE_TRIM = '#F7F2EA';
const OAK = '#C89B6D';
const WOOD = '#A0703F';
const FRAME = '#7A5230';
const DARK = '#2A2D34';
const BRASS = '#C9A227';

const FONT = 'Onest, "Segoe UI", system-ui, sans-serif';

// Language-neutral chalk doodles in the board corner (the "mini preview").
const DOODLES = {
  matematika: 'a² + b² = c²',
  fizika: 'F = m · a',
  informatika: 'for i in range(n):',
  'ingliz-tili': 'A  B  C',
  kimyo: '2H₂ + O₂ → 2H₂O',
  biologiya: 'A–T · G–C',
  'ona-tili': 'Aa  Bb  Oʻoʻ',
  adabiyot: '« … »',
  'rus-tili': 'А  Б  В',
  'ozbekiston-tarixi': '1370 · 1420',
  'jahon-tarixi': 'I · II · III',
  geografiya: 'N ↑  41° · 69°',
  huquq: '§ 1',
  astronomiya: '★  ☾  ☉',
};

const gradeOf = (topic) => (Number.isFinite(topic?.grade) ? topic.grade : Infinity);
const theoryDone = (state, id) => Boolean(state?.progress && topicProgress(state, id).theory);

// Books of the topic shelf: by grade, then in index order.
export function shelfLayout(index, state) {
  const topics = Array.isArray(index?.topics) ? index.topics : [];
  const grade = state?.profile?.grade;
  return topics
    .map((topic, order) => ({ topic, order }))
    .sort((a, b) => gradeOf(a.topic) - gradeOf(b.topic) || a.order - b.order)
    .map(({ topic }) => ({
      id: topic.id,
      grade: topic.grade,
      available: Boolean(topic.available),
      done: theoryDone(state, topic.id),
      mine: Number.isInteger(grade) && topic.grade === grade,
    }));
}

// ---------- textures ----------

function floorTexture(look) {
  return canvasTexture(
    512,
    512,
    (ctx, w, h) => {
      const rng = seeded('floor');
      const rows = 8;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rng() * 200;
        while (x < w) {
          const len = 150 + rng() * 170;
          const tone = 0.86 + rng() * 0.2;
          ctx.fillStyle = `rgb(${Math.round(201 * tone)},${Math.round(160 * tone)},${Math.round(118 * tone)})`;
          ctx.fillRect(x, r * rh, len, rh);
          ctx.strokeStyle = 'rgba(90,58,30,0.12)';
          ctx.lineWidth = 1;
          for (let g = 0; g < 4; g++) {
            const gy = r * rh + 6 + rng() * (rh - 12);
            ctx.beginPath();
            ctx.moveTo(x + 4, gy);
            ctx.bezierCurveTo(x + len * 0.3, gy + rng() * 6 - 3, x + len * 0.7, gy + rng() * 6 - 3, x + len - 4, gy);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(70,45,25,0.55)';
          ctx.fillRect(x, r * rh, 2, rh);
          x += len;
        }
        ctx.fillStyle = 'rgba(70,45,25,0.5)';
        ctx.fillRect(0, r * rh, w, 2);
      }
    },
    { repeat: [W / 2.4, D / 2.4], ...look },
  );
}

function wallTexture(look) {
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
    { repeat: [0.8, 0.8], ...look },
  );
}

function gardenTexture(look) {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rng = seeded('garden');
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
    sky.addColorStop(0, '#7DB9E8');
    sky.addColorStop(0.7, '#CFE6F2');
    sky.addColorStop(1, '#FBE9C8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    const sun = ctx.createRadialGradient(w * 0.72, h * 0.2, 4, w * 0.72, h * 0.2, 150);
    sun.addColorStop(0, 'rgba(255,248,220,0.95)');
    sun.addColorStop(1, 'rgba(255,248,220,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 4; i++) {
      const cx = rng() * w;
      const cy = 40 + rng() * 120;
      for (let j = 0; j < 4; j++) {
        ctx.beginPath();
        ctx.arc(cx + j * 22, cy + (j % 2) * 6, 16 + rng() * 10, 0, TAU);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#9CC59A';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.55);
    for (let x = 0; x <= w; x += 32) ctx.lineTo(x, h * 0.52 + Math.sin(x * 0.012) * 18);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();
    // Poplars and round trees.
    for (let i = 0; i < 9; i++) {
      const x = rng() * w;
      const base = h * 0.58 + rng() * 30;
      ctx.fillStyle = rng() > 0.5 ? '#3F7F45' : '#4E9452';
      ctx.beginPath();
      if (i % 3 === 0) ctx.ellipse(x, base - 70, 18, 80, 0, 0, TAU);
      else ctx.arc(x, base - 30, 34 + rng() * 18, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#6FAE5E';
    ctx.fillRect(0, h * 0.7, w, h * 0.3);
    ctx.fillStyle = '#3E7A40';
    for (let x = -20; x < w; x += 46) {
      ctx.beginPath();
      ctx.arc(x + 23, h * 0.74, 30, PI, 0);
      ctx.fill();
    }
    ctx.fillRect(0, h * 0.74, w, h * 0.08);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = ['#F2B134', '#E5484D', '#FFFFFF', '#C792EA'][i % 4];
      ctx.beginPath();
      ctx.arc(rng() * w, h * 0.84 + rng() * h * 0.14, 3 + rng() * 2, 0, TAU);
      ctx.fill();
    }
  }, look);
}

function haloTexture(look) {
  return canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h, 4, w / 2, h, w * 0.55);
    g.addColorStop(0, 'rgb(255,208,140)');
    g.addColorStop(0.5, 'rgb(150,110,60)');
    g.addColorStop(1, 'rgb(0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, look);
}

function plaqueTexture(color, look) {
  return canvasTexture(
    256,
    112,
    (ctx, w, h) => {
      roundRect(ctx, 4, 4, w - 8, h - 8, 22);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.fillStyle = '#FFFFFF';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // ← arrow
      ctx.beginPath();
      ctx.moveTo(118, 56);
      ctx.lineTo(40, 56);
      ctx.moveTo(66, 30);
      ctx.lineTo(40, 56);
      ctx.lineTo(66, 82);
      ctx.stroke();
      // A small villa: roof and body.
      ctx.beginPath();
      ctx.moveTo(146, 56);
      ctx.lineTo(182, 26);
      ctx.lineTo(218, 56);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(154, 54, 56, 34);
      ctx.fillStyle = color;
      ctx.fillRect(174, 66, 16, 22);
    },
    { transparent: true, ...look },
  );
}

const fontOf = (size, weight = 600) => `${weight} ${size}px ${FONT}`;

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function ellipsize(ctx, text, maxWidth) {
  let s = String(text);
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

// ---------- the room ----------

export function buildRoom({ subject, index, state, i18n, quality } = {}) {
  const q = { ...DEFAULT_QUALITY, ...(quality ?? {}) };
  const density = Math.min(1, Math.max(0.2, Number(q.density) || DEFAULT_QUALITY.density));
  const shadows = Number(q.shadows) > 0;
  const sid = subject?.id ?? 'subject';
  const color = /^#[0-9a-f]{6}$/i.test(subject?.color ?? '') ? subject.color : '#8A8A8A';
  const topics = Array.isArray(index?.topics) ? index.topics : [];
  const firstAvailable = topics.find((t) => t.available) ?? null;
  let grade = state?.profile?.grade;
  // Canvas textures: half size on low (the same picture, ctx.scale), then without mipmaps; no
  // anisotropic filtering on low.
  const texScale = Math.min(1, Math.max(0.25, Number(q.texture) || 1));
  const look = { anisotropy: q.tier === 'low' ? 1 : 4 };
  const lettering = { ...look, scale: texScale, lean: texScale < 1 };
  let docked = null;
  let lang = i18n;
  let current = firstAvailable;
  let disposed = false;
  let time = 0;
  let clockIn = 0;

  const tx = (obj) => (lang?.tx ? lang.tx(obj) : typeof obj === 'string' ? obj : (obj?.ru ?? ''));
  const t = (key, params) => (typeof lang?.t === 'function' ? lang.t(key, params) : '');

  const group = new THREE.Group();
  group.name = `room:${sid}`;
  const anchors = {};
  const picks = [];

  // ----- shell: floor, walls, ceiling, trims (receive shadows only) -----
  const shell = new THREE.Group();
  shell.name = 'room-shell';
  group.add(shell);

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture(look), roughness: 0.62 });
  floorMat.name = 'floor';
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  shell.add(floor);

  const shellKit = createKit({ detail: density });
  const wallMap = wallTexture(look);
  shellKit.define('wall', () => new THREE.MeshStandardMaterial({ map: wallMap, vertexColors: true, roughness: 0.92 }));
  const wallTint = mix(color, '#FFF8EE', 0.62);
  const wainscot = mix(color, '#FFFFFF', 0.1);
  const panelTint = mix(color, '#FFFFFF', 0.24);

  const back = new THREE.Shape([
    new THREE.Vector2(-W / 2, 0),
    new THREE.Vector2(W / 2, 0),
    new THREE.Vector2(W / 2, H),
    new THREE.Vector2(-W / 2, H),
  ]);
  const wx0 = WINDOW.x - WINDOW.w / 2;
  const wx1 = WINDOW.x + WINDOW.w / 2;
  const wy0 = WINDOW.y - WINDOW.h / 2;
  const wy1 = WINDOW.y + WINDOW.h / 2;
  back.holes.push(new THREE.Path([new THREE.Vector2(wx0, wy0), new THREE.Vector2(wx0, wy1), new THREE.Vector2(wx1, wy1), new THREE.Vector2(wx1, wy0)]));
  shellKit.add(new THREE.ShapeGeometry(back), wallTint, new THREE.Matrix4().makeTranslation(0, 0, BACK), 'wall');
  const side = new THREE.Shape([
    new THREE.Vector2(-D / 2, 0),
    new THREE.Vector2(D / 2, 0),
    new THREE.Vector2(D / 2, H),
    new THREE.Vector2(-D / 2, H),
  ]);
  shellKit.within([-W / 2, 0, 0], [0, PI / 2, 0], 1, () => shellKit.add(new THREE.ShapeGeometry(side), wallTint, new THREE.Matrix4(), 'wall'));
  shellKit.within([W / 2, 0, 0], [0, -PI / 2, 0], 1, () => shellKit.add(new THREE.ShapeGeometry(side), wallTint, new THREE.Matrix4(), 'wall'));
  shellKit.add(new THREE.PlaneGeometry(W, D), '#FBF7F0', new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, H, 0), 'matte');

  // Wainscot with raised panels, chair rail, skirting and cornice along a wall run.
  // A run goes along x on the back wall, along z on the side walls (inward normal n).
  const run = (from, to, at) => {
    const len = to - from;
    if (len <= 0.02) return;
    const mid = (from + to) / 2;
    const put = (along, out, size, y, tint) => {
      if (at.axis === 'x') shellKit.box([size[0], size[1], size[2]], tint, [along, y, at.wall + out], null, 'matte');
      else shellKit.box([size[2], size[1], size[0]], tint, [at.wall + out * at.n, y, along], null, 'matte');
    };
    if (at.skirting) {
      put(mid, 0.02, [len, 0.12, 0.04], 0.06, WHITE_TRIM);
      return;
    }
    put(mid, 0.015, [len, 0.92, 0.03], 0.46, wainscot);
    put(mid, 0.035, [len, 0.05, 0.05], 0.945, WHITE_TRIM);
    put(mid, 0.05, [len, 0.12, 0.04], 0.06, WHITE_TRIM);
    const count = Math.max(1, Math.round(len / 0.9));
    const pw = len / count;
    if (pw > 0.3) for (let i = 0; i < count; i++) put(from + pw * (i + 0.5), 0.034, [pw - 0.16, 0.56, 0.01], 0.5, panelTint);
  };
  const doorL = DOOR.x - DOOR.w / 2 - 0.08;
  const doorR = DOOR.x + DOOR.w / 2 + 0.08;
  const boardL = BOARD.x - BOARD.w / 2 - 0.1;
  const boardR = BOARD.x + BOARD.w / 2 + 0.1;
  run(-W / 2, doorL, { axis: 'x', wall: BACK });
  run(doorR, boardL, { axis: 'x', wall: BACK });
  run(boardL, boardR, { axis: 'x', wall: BACK, skirting: true });
  run(boardR, SHELF.x - SHELF.w / 2, { axis: 'x', wall: BACK });
  run(SHELF.x + SHELF.w / 2, W / 2, { axis: 'x', wall: BACK });
  run(-D / 2, D / 2, { axis: 'z', wall: -W / 2, n: 1 });
  run(-D / 2, D / 2, { axis: 'z', wall: W / 2, n: -1 });
  shellKit.box([W, 0.1, 0.08], WHITE_TRIM, [0, H - 0.05, BACK + 0.04], null, 'matte');
  shellKit.box([0.08, 0.1, D], WHITE_TRIM, [-W / 2 + 0.04, H - 0.05, 0], null, 'matte');
  shellKit.box([0.08, 0.1, D], WHITE_TRIM, [W / 2 - 0.04, H - 0.05, 0], null, 'matte');

  // Window: casing, reveals, muntins, sill.
  for (const x of [wx0 - 0.04, wx1 + 0.04]) {
    shellKit.box([0.08, WINDOW.h + 0.16, 0.025], WHITE_TRIM, [x, WINDOW.y, BACK + 0.0125], null, 'matte');
    shellKit.box([0.05, WINDOW.h, 0.3], WHITE_TRIM, [x + (x < WINDOW.x ? 0.015 : -0.015), WINDOW.y, BACK - 0.15], null, 'matte');
  }
  shellKit.box([WINDOW.w + 0.16, 0.08, 0.025], WHITE_TRIM, [WINDOW.x, wy1 + 0.04, BACK + 0.0125], null, 'matte');
  shellKit.box([WINDOW.w, 0.05, 0.3], WHITE_TRIM, [WINDOW.x, wy1 + 0.01, BACK - 0.15], null, 'matte');
  shellKit.box([WINDOW.w + 0.24, 0.05, 0.31], WHITE_TRIM, [WINDOW.x, wy0 - 0.025, BACK - 0.115], null, 'matte');
  shellKit.box([0.035, WINDOW.h, 0.035], WHITE_TRIM, [WINDOW.x, WINDOW.y, BACK - 0.13], null, 'matte');
  shellKit.box([WINDOW.w, 0.035, 0.035], WHITE_TRIM, [WINDOW.x, WINDOW.y + 0.22, BACK - 0.13], null, 'matte');
  // Door casing.
  for (const x of [doorL + 0.04, doorR - 0.04]) shellKit.box([0.08, DOOR.h + 0.08, 0.05], WHITE_TRIM, [x, (DOOR.h + 0.08) / 2, BACK + 0.025], null, 'matte');
  shellKit.box([DOOR.w + 0.16, 0.08, 0.05], WHITE_TRIM, [DOOR.x, DOOR.h + 0.04, BACK + 0.025], null, 'matte');
  // Rug under the desk.
  shellKit.box([3.0, 0.012, 2.3], mix(color, CREAM, 0.55), [DESK.x, 0.006, DESK.z + 0.35], null, 'matte');
  shellKit.box([2.7, 0.0135, 2.0], mix(color, CREAM, 0.18), [DESK.x, 0.00675, DESK.z + 0.35], null, 'matte');
  shellKit.build(shell, { receiveShadow: true });

  // Garden behind the window.
  const gardenMat = new THREE.MeshBasicMaterial({ map: gardenTexture(look) });
  gardenMat.name = 'garden';
  const garden = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3), gardenMat);
  garden.position.set(WINDOW.x, WINDOW.y + 0.1, BACK - 0.6);
  garden.name = 'garden';
  group.add(garden);

  // ----- furniture (casts shadows) -----
  const furniture = new THREE.Group();
  furniture.name = 'furniture';
  group.add(furniture);
  const kit = createKit({ detail: density });
  kit.define('lamp', () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));

  // Door with panels and a brass handle.
  kit.box([DOOR.w, DOOR.h, 0.05], '#9C6B43', [DOOR.x, DOOR.h / 2, BACK + 0.03], null, 'satin');
  kit.box([DOOR.w - 0.28, 0.7, 0.012], '#AD7B50', [DOOR.x, 0.6, BACK + 0.061], null, 'satin');
  kit.box([DOOR.w - 0.28, 0.9, 0.012], '#AD7B50', [DOOR.x, 1.55, BACK + 0.061], null, 'satin');
  kit.cyl(0.035, 0.035, 0.012, BRASS, [DOOR.x + 0.38, 1.02, BACK + 0.06], [PI / 2, 0, 0], 'metal', 14);
  kit.ball(0.032, BRASS, [DOOR.x + 0.38, 1.02, BACK + 0.1], null, 'metal', 14);

  // Board: backing, wooden frame, chalk tray with chalk and a duster.
  kit.box([BOARD.w, BOARD.h, 0.03], '#1E2622', [BOARD.x, BOARD.y, BACK + 0.015], null, 'matte');
  const fw = 0.07;
  for (const s of [-1, 1]) {
    kit.box([BOARD.w + fw * 2, fw, 0.05], FRAME, [BOARD.x, BOARD.y + s * (BOARD.h / 2 + fw / 2), BACK + 0.025], null, 'satin');
    kit.box([fw, BOARD.h, 0.05], FRAME, [BOARD.x + s * (BOARD.w / 2 + fw / 2), BOARD.y, BACK + 0.025], null, 'satin');
  }
  const trayY = BOARD.y - BOARD.h / 2 - fw - 0.0125;
  kit.box([BOARD.w - 0.1, 0.025, 0.1], FRAME, [BOARD.x, trayY, BACK + 0.1], null, 'satin');
  kit.box([BOARD.w - 0.1, 0.03, 0.012], FRAME, [BOARD.x, trayY + 0.02, BACK + 0.144], null, 'satin');
  const chalkTint = mix(color, '#FFFFFF', 0.45);
  [['#F7F5EF', -1.1], ['#F2DD7A', -0.95], [chalkTint, -0.8]].forEach(([c, dx], i) => {
    kit.cyl(0.009, 0.009, 0.085, c, [BOARD.x + dx, trayY + 0.022, BACK + 0.095], [0, 0.2 * i, PI / 2], 'matte', 8);
  });
  kit.box([0.15, 0.03, 0.055], '#4A4F57', [BOARD.x + 1.05, trayY + 0.028, BACK + 0.095], null, 'matte');
  kit.box([0.15, 0.02, 0.055], '#B08A5A', [BOARD.x + 1.05, trayY + 0.053, BACK + 0.095], null, 'satin');

  // Wall clock above the board.
  const clockAt = [BOARD.x, 3.12, BACK + 0.02];
  kit.cyl(0.2, 0.2, 0.03, CREAM, [clockAt[0], clockAt[1], clockAt[2] + 0.015], [PI / 2, 0, 0], 'satin', 28);
  kit.ring(0.2, 0.018, DARK, [clockAt[0], clockAt[1], clockAt[2] + 0.03], null, 'satin', TAU, 28);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    kit.box([0.012, i % 3 ? 0.025 : 0.045, 0.004], DARK, [clockAt[0] + Math.sin(a) * 0.16, clockAt[1] + Math.cos(a) * 0.16, clockAt[2] + 0.033], [0, 0, -a], 'matte');
  }
  const hourHand = kit.child([clockAt[0], clockAt[1], clockAt[2] + 0.04]);
  hourHand.box([0.02, 0.11, 0.005], DARK, [0, 0.045, 0], null, 'satin');
  const minuteHand = kit.child([clockAt[0], clockAt[1], clockAt[2] + 0.045]);
  minuteHand.box([0.012, 0.16, 0.005], color, [0, 0.07, 0], null, 'satin');
  kit.ball(0.014, DARK, [clockAt[0], clockAt[1], clockAt[2] + 0.05], null, 'satin', 10);
  const setClock = (date) => {
    const m = date.getMinutes() + date.getSeconds() / 60;
    const h = (date.getHours() % 12) + m / 60;
    hourHand.root.rotation.z = -(h / 12) * TAU;
    minuteHand.root.rotation.z = -(m / 60) * TAU;
  };

  // Sideboard under the window; the decor stands on it.
  const sbZ = BACK + SIDEBOARD.d / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) kit.cyl(0.016, 0.012, 0.1, DARK, [SIDEBOARD.x + sx * (SIDEBOARD.w / 2 - 0.08), 0.05, sbZ + sz * (SIDEBOARD.d / 2 - 0.06)], null, 'metal', 8);
  }
  kit.box([SIDEBOARD.w, 0.64, SIDEBOARD.d], '#F1E9DC', [SIDEBOARD.x, 0.42, sbZ], null, 'satin');
  kit.box([SIDEBOARD.w + 0.06, 0.04, SIDEBOARD.d + 0.03], OAK, [SIDEBOARD.x, SIDEBOARD.h - 0.02, sbZ + 0.015], null, 'satin');
  for (const sx of [-1, 1]) {
    kit.box([SIDEBOARD.w / 2 - 0.04, 0.56, 0.014], mix(color, '#FFFFFF', 0.2), [SIDEBOARD.x + sx * (SIDEBOARD.w / 4 - 0.005), 0.42, BACK + SIDEBOARD.d + 0.007], null, 'satin');
    kit.box([0.012, 0.14, 0.02], BRASS, [SIDEBOARD.x + sx * 0.06, 0.48, BACK + SIDEBOARD.d + 0.02], null, 'metal');
  }

  // Bookcase: the rows for the topic books, the top ledge is "your grade".
  const bcZ = BACK + SHELF.d / 2;
  for (const sx of [-1, 1]) kit.box([0.04, ROWS.mine, SHELF.d], WOOD, [SHELF.x + sx * (SHELF.w / 2 - 0.02), ROWS.mine / 2, bcZ], null, 'satin');
  kit.box([SHELF.w - 0.08, ROWS.mine - 0.04, 0.015], CREAM, [SHELF.x, ROWS.mine / 2, BACK + 0.0075], null, 'matte');
  kit.box([SHELF.w - 0.08, 0.08, SHELF.d], WOOD, [SHELF.x, 0.04, bcZ], null, 'satin');
  kit.box([SHELF.w - 0.08, 0.035, SHELF.d - 0.02], WOOD, [SHELF.x, ROWS.mid - 0.0175, bcZ - 0.01], null, 'satin');
  kit.box([SHELF.w + 0.04, 0.04, SHELF.d + 0.04], WOOD, [SHELF.x, ROWS.mine - 0.02, bcZ + 0.02], null, 'satin');

  // Cork wall above: the topic hub and the subject page dock here.
  kit.box([CORK.w, CORK.h, 0.03], '#C49A6C', [SHELF.x, CORK.y, BACK + 0.015], null, 'matte');
  for (const s of [-1, 1]) {
    kit.box([CORK.w + 0.1, 0.05, 0.045], FRAME, [SHELF.x, CORK.y + s * (CORK.h / 2 + 0.025), BACK + 0.0225], null, 'satin');
    kit.box([0.05, CORK.h, 0.045], FRAME, [SHELF.x + s * (CORK.w / 2 + 0.025), CORK.y, BACK + 0.0225], null, 'satin');
  }
  const notes = seeded(`${sid}:notes`);
  const noteCount = Math.round(4 + 5 * density);
  for (let i = 0; i < noteCount; i++) {
    const nx = SHELF.x - CORK.w / 2 + 0.25 + ((i % 5) + notes() * 0.4) * ((CORK.w - 0.5) / 5);
    const ny = CORK.y + 0.45 - Math.floor(i / 5) * 0.8 - notes() * 0.15;
    const tint = ['#FFF4B8', '#D8F0E0', '#FFDCD2', '#DDE8FF', CREAM][i % 5];
    kit.box([0.24 + notes() * 0.06, 0.26 + notes() * 0.06, 0.004], tint, [nx, ny, BACK + 0.032], [0, 0, (notes() - 0.5) * 0.18], 'matte');
    kit.ball(0.013, ['#E5484D', '#2F5FC4', '#3FBF6A', '#F2B134'][i % 4], [nx, ny + 0.11, BACK + 0.042], null, 'satin', 8);
  }

  // Desk, drawer, chair, pencil cup and a notebook.
  kit.box([DESK.w, 0.045, DESK.d], OAK, [DESK.x, DESK.top - 0.0225, DESK.z], null, 'satin');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) kit.box([0.045, DESK.top - 0.045, 0.045], DARK, [DESK.x + sx * 0.9, (DESK.top - 0.045) / 2, DESK.z + sz * 0.4], null, 'metal');
  }
  kit.box([DESK.w - 0.1, 0.04, 0.03], DARK, [DESK.x, 0.2, DESK.z - 0.4], null, 'metal');
  kit.box([0.46, 0.15, DESK.d - 0.1], '#F1E9DC', [DESK.x + 0.6, DESK.top - 0.12, DESK.z], null, 'satin');
  kit.box([0.16, 0.02, 0.015], BRASS, [DESK.x + 0.6, DESK.top - 0.12, DESK.z + DESK.d / 2 - 0.042], null, 'metal');
  const chairZ = DESK.z + 0.85;
  kit.box([0.5, 0.06, 0.48], color, [DESK.x, 0.47, chairZ], null, 'satin');
  kit.box([0.5, 0.4, 0.05], color, [DESK.x, 0.8, chairZ + 0.24], [-0.08, 0, 0], 'satin');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) kit.cyl(0.016, 0.014, 0.44, DARK, [DESK.x + sx * 0.21, 0.22, chairZ + sz * 0.2], null, 'metal', 8);
    kit.cyl(0.014, 0.014, 0.36, DARK, [DESK.x + sx * 0.2, 0.66, chairZ + 0.22], [-0.08, 0, 0], 'metal', 8);
  }
  kit.cyl(0.042, 0.04, 0.1, color, [DESK.x - 0.75, DESK.top + 0.05, DESK.z - 0.22], null, 'satin', 14);
  ['#F2B134', '#E5484D', '#2F5FC4'].forEach((c, i) => {
    kit.cyl(0.006, 0.006, 0.17, c, [DESK.x - 0.75 + (i - 1) * 0.015, DESK.top + 0.1, DESK.z - 0.22 + (i - 1) * 0.01], [(i - 1) * 0.12, 0, (i - 1) * 0.15], 'satin', 6);
  });
  kit.box([0.23, 0.014, 0.3], mix(color, '#FFFFFF', 0.3), [DESK.x - 0.62, DESK.top + 0.007, DESK.z + 0.15], [0, 0.25, 0], 'satin');
  kit.box([0.21, 0.004, 0.28], '#FBF8F1', [DESK.x - 0.62, DESK.top + 0.016, DESK.z + 0.15], [0, 0.25, 0], 'matte');

  // Tablet on a stand, the screen tilted towards the pupil.
  const normal = new THREE.Vector3(0, Math.sin(TABLET_TILT), Math.cos(TABLET_TILT));
  const up = new THREE.Vector3(0, Math.cos(TABLET_TILT), -Math.sin(TABLET_TILT));
  // Rx(-tilt) turns local +Z into `normal` and local +Y into `up`, so the screen, its body,
  // the stand and the panel anchor all share the eye's axis.
  const tabletRot = [-TABLET_TILT, 0, 0];
  const bodyAt = TABLET_CENTRE.clone().addScaledVector(normal, -0.0135);
  kit.box([0.96, 0.66, 0.025], '#1C1E24', bodyAt.toArray(), tabletRot, 'satin');
  const bottom = TABLET_CENTRE.clone().addScaledVector(up, -0.33);
  kit.box([0.56, 0.03, 0.05], DARK, [DESK.x, DESK.top + 0.015, bottom.z + 0.01], null, 'metal');
  kit.rod([DESK.x, DESK.top, bottom.z - 0.2], TABLET_CENTRE.clone().addScaledVector(normal, -0.03).toArray(), 0.012, DARK, 'metal', 8);
  kit.box([0.22, 0.012, 0.16], DARK, [DESK.x, DESK.top + 0.006, bottom.z - 0.2], null, 'metal');

  // Pendant lamps (glowing paper shades) and two slim plants beside the door and the shelf.
  for (const x of [-3.3, 0.2, 3.5]) {
    kit.cyl(0.005, 0.005, H - 2.86, DARK, [x, (H + 2.86) / 2, 0.4], null, 'matte', 5);
    kit.lathe([[0.03, 0.2], [0.09, 0.18], [0.17, 0.08], [0.21, 0]], '#FFF1D6', [x, 2.66, 0.4], null, 'lamp', 20);
    kit.ball(0.05, '#FFFDF4', [x, 2.7, 0.4], null, 'lamp', 10);
  }
  const leaves = Math.round(5 + 5 * density);
  for (const [px, pz] of [[(DOOR.x + DOOR.w / 2 + BOARD.x - BOARD.w / 2) / 2 + 0.04, BACK + 0.34], [W / 2 - 0.26, BACK + 0.32]]) {
    kit.cyl(0.13, 0.11, 0.36, CREAM, [px, 0.18, pz], null, 'satin', 16);
    kit.cyl(0.12, 0.12, 0.01, '#4A3423', [px, 0.35, pz], null, 'matte', 12);
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.39996;
      kit.ball(0.1, i % 2 ? '#3F8A4D' : '#5DA35E', [px + Math.cos(a) * 0.04, 0.62 + (i % 3) * 0.05, pz + Math.sin(a) * 0.04], [0.26, 2.7 + (i % 2) * 0.5, 0.08], 'satin', 8);
    }
  }

  // ----- textured parts -----
  const subjectName = () => tx(subject?.name) || sid;
  const titleOf = (topic) => (topic ? tx(topic.title) : '');

  const boardTex = canvasTexture(1024, 588, () => {}, lettering);
  const drawBoard = (ctx, w, h) => {
    ctx.fillStyle = '#2C3A34';
    ctx.fillRect(0, 0, w, h);
    const rng = seeded(`${sid}:board`);
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 18; i++) {
      ctx.globalAlpha = 0.025 + rng() * 0.035;
      ctx.beginPath();
      ctx.ellipse(rng() * w, rng() * h, 60 + rng() * 180, 20 + rng() * 60, rng() * PI, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'middle';
    const chalk = (text, x, y, size, { align = 'left', alpha = 0.95 } = {}) => {
      ctx.font = fontOf(size);
      ctx.textAlign = align;
      ctx.fillStyle = `rgba(244,241,234,${alpha * 0.3})`;
      ctx.fillText(text, x + 2, y + 2);
      ctx.fillStyle = `rgba(244,241,234,${alpha})`;
      ctx.fillText(text, x, y);
    };
    const title = titleOf(current);
    if (title) chalk(subjectName(), 56, 62, 34, { alpha: 0.72 });
    if (current && Number.isFinite(current.grade)) {
      chalk(t('subject.grade', { n: current.grade }) || String(current.grade), w - 56, 62, 34, { align: 'right', alpha: 0.72 });
    }
    const doodle = DOODLES[sid];
    if (doodle) chalk(doodle, w - 70, h - 84, 40, { align: 'right', alpha: 0.55 });
    // While the page sits on the board its own heading says it: the chalk title is wiped off.
    if (docked === 'board') return;
    const text = title || subjectName();
    const maxWidth = w - 180;
    let size = 96;
    let lines;
    for (;;) {
      ctx.font = fontOf(size);
      lines = wrap(ctx, text, maxWidth);
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if ((lines.length <= 2 && widest <= maxWidth) || size <= 44) break;
      size -= 6;
    }
    const lineH = size * 1.18;
    const top = h * 0.45 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, i) => chalk(line, w / 2, top + i * lineH, size, { align: 'center' }));
    // Chalk underline in the subject colour.
    ctx.font = fontOf(size);
    const lw = Math.min(maxWidth, ctx.measureText(lines[lines.length - 1]).width + 40);
    const y = top + (lines.length - 1) * lineH + size * 0.72;
    ctx.strokeStyle = chalkTint;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w / 2 - lw / 2, y);
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const x = w / 2 - lw / 2 + (lw * i) / steps;
      ctx.quadraticCurveTo(x - lw / steps / 2, y + (i % 2 ? 7 : -5), x, y + (i % 2 ? 2 : -1));
    }
    ctx.stroke();
  };
  const slateMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.92 });
  slateMat.name = 'slate';
  const slate = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.h), slateMat);
  slate.position.set(BOARD.x, BOARD.y, BACK + 0.031);
  slate.name = 'board';
  slate.receiveShadow = true;
  group.add(slate);

  const tabletTex = canvasTexture(512, 342, () => {}, lettering);
  const drawTablet = (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, mix(color, '#FFFFFF', 0.18));
    g.addColorStop(1, mix(color, '#000000', 0.35));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = fontOf(24);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    // While the page sits on the tablet its own heading says it; a second title would peek out.
    if (docked !== 'tablet') ctx.fillText(ellipsize(ctx, titleOf(current) || subjectName(), w - 60), 24, 28);
    for (let i = 0; i < 3; i++) {
      const y = 74 + i * 78;
      roundRect(ctx, 24, y, w - 48, 62, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.93)';
      ctx.fill();
      ctx.fillStyle = i === 0 ? '#3FBF6A' : color;
      ctx.beginPath();
      ctx.arc(56, y + 31, 15, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(40,44,52,0.28)';
      ctx.fillRect(86, y + 20, 220 - i * 40, 9);
      ctx.fillStyle = 'rgba(40,44,52,0.14)';
      ctx.fillRect(86, y + 36, 300 - i * 30, 8);
    }
    if (docked === 'tablet') {
      // The page's rounded device frame lies on the screen's edge: dark glass under its corners.
      const k = 18;
      ctx.fillStyle = '#15171C';
      ctx.fillRect(0, 0, w, k);
      ctx.fillRect(0, h - k, w, k);
      ctx.fillRect(0, 0, k, h);
      ctx.fillRect(w - k, 0, k, h);
    }
  };
  const screenMat = new THREE.MeshBasicMaterial({ map: tabletTex });
  screenMat.name = 'tablet-screen';
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), screenMat);
  screen.position.copy(TABLET_CENTRE).addScaledVector(normal, 0.001);
  screen.rotation.set(...tabletRot);
  screen.name = 'tablet';
  group.add(screen);

  const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTexture(mix(color, '#000000', 0.1), look), transparent: true });
  plaqueMat.name = 'door-plaque';
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.245), plaqueMat);
  plaque.position.set(DOOR.x, DOOR.h + 0.32, BACK + 0.012);
  group.add(plaque);

  // ----- topic books -----
  // Each book keeps its size and tone; the pupil's grade and progress (setProgress) only decide
  // which row it stands on and whether it carries a ribbon.
  const rng = seeded(`${sid}:books`);
  const sizes = new Map(shelfLayout(index, {}).map((b) => [b.id, { h: 0.33 + rng() * 0.08, t: 0.09 + rng() * 0.045, d: 0.26 + rng() * 0.03, tone: rng() }]));
  const inner = SHELF.w - 0.16;
  const SIGN_W = 0.5;
  const lengthOf = (list) => list.reduce((sum, b, i) => sum + b.t + 0.008 + (i && list[i - 1].grade !== b.grade ? 0.07 : 0), 0);
  let rows = { mine: [], mid: [], bottom: [] };
  let placed = [];
  const arrange = (progress) => {
    rows = { mine: [], mid: [], bottom: [] };
    for (const book of shelfLayout(index, progress)) {
      const b = { ...book, ...sizes.get(book.id) };
      if (b.mine) rows.mine.push(b);
      else if (lengthOf([...rows.mid, b]) <= inner - 0.35) rows.mid.push(b);
      else rows.bottom.push(b);
    }
    placed = [];
    for (const [row, list] of Object.entries(rows)) {
      const start = row === 'mine' ? SIGN_W + 0.08 : 0;
      const total = lengthOf(list);
      const squeeze = total > inner - start ? (inner - start) / total : 1;
      let x = SHELF.x - inner / 2 + start;
      list.forEach((b, i) => {
        if (i && list[i - 1].grade !== b.grade) x += 0.07 * squeeze;
        const thick = b.t * squeeze;
        placed.push({ ...b, row, x: x + thick / 2, y: ROWS[row] + b.h / 2, z: BACK + 0.035 + b.d / 2, thick });
        x += (b.t + 0.008) * squeeze;
      });
    }
  };
  arrange(state);
  // Small things at the free end of the rows, shown while the row leaves room for them.
  const midTrinket = kit.child([SHELF.x + inner / 2 - 0.12, ROWS.mid, bcZ]);
  midTrinket.cyl(0.05, 0.035, 0.03, '#5E3B22', [0, 0.015, 0], null, 'satin', 12);
  midTrinket.cyl(0.012, 0.012, 0.07, BRASS, [0, 0.065, 0], null, 'metal', 8);
  midTrinket.lathe([[0, 0], [0.03, 0.005], [0.065, 0.06], [0.07, 0.11], [0.066, 0.11], [0.025, 0.02], [0, 0.02]], BRASS, [0, 0.1, 0], null, 'metal', 18);
  const bottomTrinket = kit.child([SHELF.x + inner / 2 - 0.2, ROWS.bottom, bcZ]);
  ['#7A8B99', CREAM, '#B5A58C'].forEach((c, i) => {
    bottomTrinket.box([0.3 - i * 0.02, 0.05, 0.22], c, [(i - 1) * 0.01, 0.025 + i * 0.05, 0], [0, (i - 1) * 0.08, 0], 'satin');
  });

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const bookMat = new THREE.MeshStandardMaterial({ roughness: 0.55 });
  bookMat.name = 'books';
  const bandMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 });
  bandMat.name = 'book-bands';
  const ribbonMat = new THREE.MeshStandardMaterial({ color: '#2FA35A', roughness: 0.5 });
  ribbonMat.name = 'ribbons';
  // Room for every book (and a ribbon on each) whatever the progress becomes.
  const n = Math.max(1, placed.length);
  const bookMesh = new THREE.InstancedMesh(unit, bookMat, n);
  bookMesh.name = 'books';
  const bandMesh = new THREE.InstancedMesh(unit, bandMat, n * 2);
  bandMesh.name = 'book-bands';
  const ribbonMesh = new THREE.InstancedMesh(unit, ribbonMat, n);
  ribbonMesh.name = 'ribbons';
  bookMesh.count = placed.length;
  bandMesh.count = placed.length * 2;
  for (const mesh of [bookMesh, bandMesh, ribbonMesh]) {
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  proxyMat.name = 'pick-proxy';
  const proxies = new Map();
  for (const b of placed) {
    if (!b.available) continue;
    const proxy = new THREE.Mesh(unit, proxyMat);
    proxy.name = `book:${b.id}`;
    proxy.userData = { topic: b.id, row: b.row };
    group.add(proxy);
    proxies.set(b.id, proxy);
    picks.push({ object: proxy, path: `/s/${sid}/${b.id}` });
  }
  const tmpColor = new THREE.Color();
  // Colours follow the instance order, which the rows set.
  const paintBooks = () => {
    placed.forEach((b, i) => {
      const tint = b.available
        ? b.tone < 0.5
          ? mix(color, '#FFFFFF', b.tone * 0.4)
          : mix(color, '#000000', (b.tone - 0.5) * 0.3)
        : mix('#B3AEA6', '#8F8A83', b.tone);
      bookMesh.setColorAt(i, tmpColor.set(tint));
      const band = b.available ? '#F2D27A' : '#D9D5CE';
      bandMesh.setColorAt(i * 2, tmpColor.set(band));
      bandMesh.setColorAt(i * 2 + 1, tmpColor.set(band));
      const proxy = proxies.get(b.id);
      if (proxy) {
        proxy.userData.row = b.row;
        proxy.scale.set(b.thick + 0.02, b.h + 0.02, b.d + 0.02);
      }
    });
    if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
    if (bandMesh.instanceColor) bandMesh.instanceColor.needsUpdate = true;
    ribbonMesh.count = placed.filter((b) => b.done).length;
    midTrinket.root.visible = lengthOf(rows.mid) < inner - 0.3;
    bottomTrinket.root.visible = lengthOf(rows.bottom) < inner - 0.4;
  };
  const m4 = new THREE.Matrix4();
  const layBooks = () => {
    let r = 0;
    placed.forEach((b, i) => {
      const z = b.z + (current && b.id === current.id ? PULL : 0);
      bookMesh.setMatrixAt(i, m4.makeScale(b.thick, b.h, b.d).setPosition(b.x, b.y, z));
      bandMesh.setMatrixAt(i * 2, m4.makeScale(b.thick + 0.003, 0.016, b.d + 0.003).setPosition(b.x, b.y + b.h * 0.33, z));
      bandMesh.setMatrixAt(i * 2 + 1, m4.makeScale(b.thick + 0.003, 0.016, b.d + 0.003).setPosition(b.x, b.y - b.h * 0.33, z));
      if (b.done) {
        ribbonMesh.setMatrixAt(r++, m4.makeScale(Math.min(0.024, b.thick * 0.4), 0.16, 0.004).setPosition(b.x, b.y + b.h / 2 - 0.06, z + b.d / 2 + 0.003));
      }
      proxies.get(b.id)?.position.set(b.x, b.y, z);
    });
    for (const mesh of [bookMesh, bandMesh, ribbonMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };
  paintBooks();

  // The lit "your grade" ledge: an LED strip, a warm glow on the wall and a sign.
  const mineLight = new THREE.Group();
  mineLight.name = 'shelf-mine';
  const lightLedge = () => (mineLight.visible = Number.isInteger(grade) && rows.mine.length > 0);
  lightLedge();
  group.add(mineLight);
  const ledMat = new THREE.MeshBasicMaterial({ color: '#FFE3AE' });
  ledMat.name = 'led';
  const led = new THREE.Mesh(new THREE.BoxGeometry(SHELF.w - 0.1, 0.012, 0.012), ledMat);
  led.position.set(SHELF.x, ROWS.mine - 0.01, bcZ + 0.2 + 0.008);
  mineLight.add(led);
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTexture(look),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  haloMat.name = 'halo';
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(SHELF.w, 0.5), haloMat);
  halo.position.set(SHELF.x, ROWS.mine + 0.25, BACK + 0.006);
  mineLight.add(halo);
  const signTex = canvasTexture(512, 112, () => {}, { ...lettering, transparent: true });
  const drawSign = (ctx, w, h) => {
    const label = [t('subject.yourGrade'), Number.isInteger(grade) ? String(grade) : ''].filter(Boolean).join(' · ');
    roundRect(ctx, 6, 6, w - 12, h - 12, 26);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 6;
    ctx.stroke();
    let size = 48;
    do ctx.font = fontOf(size--, 700);
    while (size > 24 && ctx.measureText(label).width > w - 60);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 1);
  };
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true });
  signMat.name = 'shelf-sign';
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(SIGN_W, (SIGN_W * 112) / 512), signMat);
  sign.position.set(SHELF.x - inner / 2 + SIGN_W / 2 + 0.02, ROWS.mine + 0.07, bcZ + 0.04);
  sign.rotation.x = -0.22;
  mineLight.add(sign);

  // Invisible hit box over the door.
  const doorProxy = new THREE.Mesh(unit, proxyMat);
  doorProxy.name = 'door';
  doorProxy.scale.set(DOOR.w, DOOR.h, 0.12);
  doorProxy.position.set(DOOR.x, DOOR.h / 2, BACK + 0.06);
  group.add(doorProxy);

  kit.build(furniture, { castShadow: shadows, receiveShadow: true });

  // ----- subject decor on the sideboard -----
  const decor = propsFor(sid, { detail: density, castShadow: shadows && q.tier === 'high' });
  const box = new THREE.Box3().setFromObject(decor);
  const size = box.getSize(new THREE.Vector3());
  decor.scale.multiplyScalar(Math.min(1.3, (SIDEBOARD.w - 0.15) / Math.max(size.x, 0.01), (SIDEBOARD.d - 0.04) / Math.max(size.z, 0.01)));
  decor.position.set(SIDEBOARD.x, SIDEBOARD.h, BACK + SIDEBOARD.d / 2 + 0.02);
  group.add(decor);
  decor.traverse((o) => [o.material].flat().forEach((m) => m?.map && (m.map.anisotropy = look.anisotropy)));

  // ----- lights -----
  const lights = new THREE.Group();
  lights.name = 'room-lights';
  group.add(lights);
  lights.add(new THREE.HemisphereLight(0xfff6e6, 0xc9a27e, 1.05));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
  sun.name = 'sun';
  sun.position.set(-3.5, 8, 7);
  sun.target.position.set(0.5, 0, -2.5);
  lights.add(sun, sun.target);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadows, q.shadows);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 26 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
  }
  const lamp = new THREE.PointLight(0xffd6a0, 14, 14, 2);
  lamp.position.set(0.2, 2.55, 0.4);
  lights.add(lamp);
  const windowLight = new THREE.DirectionalLight(0xdff0ff, 0.55);
  windowLight.position.set(WINDOW.x, 3, BACK - 6);
  windowLight.target.position.set(WINDOW.x, 0.5, 0);
  lights.add(windowLight, windowLight.target);

  // ----- anchors -----
  // userData.frame: the area around the anchor a view should keep in shot (a hint for narrow screens).
  const anchor = (name, position, eye, { panel = null, rotation = null, frame } = {}) => {
    const a = new THREE.Object3D();
    a.name = `anchor:${name}`;
    a.position.copy(position);
    if (rotation) a.rotation.set(...rotation);
    a.userData.eye = eye.toArray();
    if (panel) a.userData.panel = { ...panel };
    a.userData.frame = frame ?? (panel ? { width: panel.width * 1.12, height: panel.height * 1.12 } : null);
    group.add(a);
    anchors[name] = a;
    return a;
  };
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  anchor('board', v(BOARD.x, BOARD.y, BACK + 0.032), v(BOARD.x, BOARD.y, BACK + 0.032 + BOARD_EYE), { panel: PANELS.board });
  anchor('tablet', TABLET_CENTRE.clone().addScaledVector(normal, 0.002), TABLET_CENTRE.clone().addScaledVector(normal, TABLET_EYE), {
    panel: PANELS.tablet,
    rotation: tabletRot,
  });
  // Panel eyes stand on the panel's own axis, so a panel projects as a clean rectangle (no keystone).
  anchor('wall', v(SHELF.x, CORK.y, BACK + 0.034), v(SHELF.x, CORK.y, BACK + 2.1), { panel: PANELS.wall });
  // The subject page (overview) and the topic hub (shelf) dock on the cork wall too.
  for (const [name, at, eye, frame] of [
    ['overview', v(0, 1.5, BACK + 0.5), v(0.3, 2.2, D / 2 - 0.1), { width: W - 0.4, height: H - 0.2 }],
    ['shelf', v(SHELF.x, 1.65, BACK + 0.2), v(SHELF.x - 0.35, 1.95, BACK + 3.8), { width: SHELF.w + 0.2, height: 3.4 }],
  ]) {
    const a = anchor(name, at, eye, { frame });
    a.lookAt(eye);
    a.userData.panelAnchor = 'wall';
  }
  // Portrait (phones): eyePortrait looks at targetPortrait, both fitted so the view's things sit
  // above the bottom sheet; the world's poseFor takes them as they are.
  const span = (x0, y0, z0, x1, y1, z1) => new THREE.Box3(v(x0, y0, z0), v(x1, y1, z1));
  const slateBox = span(BOARD.x - BOARD.w / 2 - fw, trayY - 0.03, BACK, BOARD.x + BOARD.w / 2 + fw, BOARD.y + BOARD.h / 2 + fw, BACK + 0.15);
  const deskBox = span(DESK.x - DESK.w / 2, DESK.top - 0.05, DESK.z - DESK.d / 2, DESK.x + DESK.w / 2, TABLET_CENTRE.y + 0.33 * Math.cos(TABLET_TILT) + 0.02, DESK.z + DESK.d / 2);
  const shelfBox = span(SHELF.x - SHELF.w / 2 - 0.02, 0, BACK, SHELF.x + SHELF.w / 2 + 0.02, ROWS.mine + 0.5, BACK + SHELF.d + 0.1);
  const corkBox = span(SHELF.x - CORK.w / 2 - 0.05, CORK.y - CORK.h / 2 - 0.05, BACK, SHELF.x + CORK.w / 2 + 0.05, CORK.y + CORK.h / 2 + 0.05, BACK + 0.05);
  for (const [name, box, dir] of [
    ['board', slateBox, v(0, 0.3, 1)],
    ['tablet', deskBox, v(0, 0.55, 1)],
    ['wall', corkBox, v(0, 0.1, 1)],
    ['overview', slateBox.clone().union(deskBox), v(0, 0.3, 1)],
    ['shelf', shelfBox, v(0, 0.3, 1)],
  ]) {
    const { eye, target } = fitBand(box, { ...PORTRAIT, dir, minY: 1.4, maxY: 3.3 });
    Object.assign(anchors[name].userData, { eyePortrait: eye, targetPortrait: target });
  }

  // ----- picks -----
  const boardPick = { object: slate, path: '' };
  const tabletPick = { object: screen, path: '' };
  // The door and the "back home" sign over it both lead to the villa's rooms (the subjects).
  const plaqueProxy = new THREE.Mesh(unit, proxyMat);
  plaqueProxy.name = 'door-sign';
  plaqueProxy.scale.set(0.9, 0.5, 0.12);
  plaqueProxy.position.set(DOOR.x, DOOR.h + 0.32, BACK + 0.07);
  group.add(plaqueProxy);
  picks.push(boardPick, tabletPick, { object: doorProxy, path: '/subjects' }, { object: plaqueProxy, path: '/subjects' });

  const paintAll = () => {
    boardTex.userData.paint(drawBoard);
    tabletTex.userData.paint(drawTablet);
    signTex.userData.paint(drawSign);
  };
  const setTopic = (topic) => {
    const id = typeof topic === 'string' ? topic : (topic?.id ?? null);
    current = (id && topics.find((x) => x.id === id)) || firstAvailable;
    const base = current ? `/s/${sid}/${current.id}` : `/s/${sid}`;
    boardPick.path = current ? `${base}/theory` : base;
    tabletPick.path = current ? `${base}/homework` : base;
    layBooks();
    if (!disposed) {
      boardTex.userData.paint(drawBoard);
      tabletTex.userData.paint(drawTablet);
    }
  };
  setTopic(null);
  signTex.userData.paint(drawSign);
  setClock(new Date());
  if (typeof document !== 'undefined') document.fonts?.ready?.then(() => !disposed && paintAll());

  return {
    group,
    anchors,
    picks,
    setTopic,
    // The pupil's grade and progress changed: books change rows, ribbons and the lit ledge follow.
    setProgress(next) {
      if (disposed) return;
      grade = next?.profile?.grade;
      arrange(next ?? {});
      paintBooks();
      layBooks();
      lightLedge();
      signTex.userData.paint(drawSign);
    },
    // The view whose surface holds the page now (null: none). The 3D tablet drops its title
    // while the page sits on it.
    setDocked(name) {
      const next = name ?? null;
      if (disposed || next === docked) return;
      const was = docked;
      docked = next;
      if (was === 'tablet' || next === 'tablet') tabletTex.userData.paint(drawTablet);
      if (was === 'board' || next === 'board') boardTex.userData.paint(drawBoard);
    },
    update(dt, { reducedMotion = false } = {}) {
      if (disposed || reducedMotion || !(dt > 0)) return;
      time += dt;
      decor.userData.update(dt);
      clockIn -= dt;
      if (clockIn <= 0) {
        clockIn = 1;
        setClock(new Date());
      }
      screenMat.color.setScalar(0.93 + 0.07 * Math.sin(time * 1.7));
    },
    relabel(next) {
      if (next) lang = next;
      if (!disposed) paintAll();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      disposeTree(group);
    },
  };
}
