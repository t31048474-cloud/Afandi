// The wardrobe: on the left the donkey stands before a tall cheval mirror and tries on whatever
// is tapped; then the built-in closet along the back wall: a hanger per skin (a little robe in
// the skin's palette), the accessories on open shelves, and the door that carries the wardrobe
// page. About 25 draw calls without the donkey.
//
// The page sits on the right of the screen (on the door, or free beside the scene) and at the
// bottom on a phone. So the try-on comes first from the left — on a short landscape phone the
// free sheet leaves only the left third — then everything there is to tap, all left of the
// sheet; on a portrait screen the try-on is framed above the bottom sheet.
//
// Place space: floor at y = 0, centred on x/z; the back wall at z = -3.25, the open front at +3.25.
import * as THREE from 'three';
import { createKit, disposeTree, mix } from './props-library.js';
import { qualityOf, lookOf, buildShell, sunLight, anchorMaker, showDonkey, BRASS, CREAM } from './place-shell.js';
import { SKINS, ACCESSORIES, findItem } from '../economy/catalog.js';
import { PALETTES } from '../three/palettes.js';

const PI = Math.PI;
const TAU = PI * 2;

export const WARDROBE = Object.freeze({ width: 8.4, depth: 6.5, height: 3.4 });
const W = WARDROBE.width;
const D = WARDROBE.depth;
const H = WARDROBE.height;
const BACK = -D / 2;

// The closet: hanging section | shelves | door. x ranges, the carcass depth and height.
const CLOSET = { hang: [-2.55, -0.15], shelves: [-0.15, 0.75], door: [0.75, 2.65], d: 0.62, h: 2.62 };
const FRONT = BACK + CLOSET.d;
const RAILS = [
  { y: 2.32, drop: 0.7 },
  { y: 1.32, drop: 0.62 },
];
const SHELF_Y = [0.12, 0.62, 1.22, 1.82];
// Accessories by shelf (bottom shelf first) and slot (x from the shelves' middle).
const SLOTS = {
  arava: [0, 0],
  raketa: [1, -0.22],
  metan: [1, 0.22],
  soyabon: [2, -0.22],
  propeller: [2, 0.22],
  doppi: [3, -0.22],
  kozoynak: [3, 0.22],
};
// A cheval mirror left of the closet, turned towards the camera (radians about y), so that the
// glass reflects the room's front; the donkey on its rug before it.
const MIRROR = { x: -3.4, z: -2.85, turn: 0.45, w: 0.9, h: 1.9, foot: 0.3 };
const DONKEY = { x: -3.0, z: -1.85, scale: 0.4, turn: -0.75 };
// The camera. Landscape: the eye looks at TARGET, with FRAME pulling it back on a narrower
// screen. Portrait: its own eye and target, the try-on between the HUD and the bottom sheet.
// (Searched with the real donkey's vertices for 1024×768 up to 1920×1080, 812×375 and 844×390,
// and 360×740 up to 414×896; the eyes outside the open front see the room through it.)
const EYE = [0.4, 1.5, 4.6];
const TARGET = [0.3, 1.42, -2.6];
// Wide enough to leave a 16:9 screen as it is and pull back on a narrower one.
const FRAME = { width: 9.7, height: 0.5 };
const EYE_PORTRAIT = [-3.0, 2.3, 5.5];
const TARGET_PORTRAIT = [-3.0, 0.2, 0.8];
// Seen only by the mirror's snapshot: the room's open front, so the glass shows a wall there.
const MIRROR_LAYER = 1;

const ROSE = '#A85B78';
const CARCASS = '#EFE3D0';
const INSIDE = '#E2CCAF';
const LACQUER = '#F3EADB';
const WOOD = '#8A5A33';
const INK = '#23262E';
const STEEL_HUB = '#3A3F48';
const TRIM_CROWN = '#F7F2EA';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
const centre = ([a, b]) => (a + b) / 2;

// A little robe on a brass hanger in the skin's colours: body, a front band (belly), a collar
// (mane) and a hem (hoof). top = the rail height.
function robe(k, id, x, top, w, len) {
  const p = PALETTES[id] ?? PALETTES.oddiy;
  const z = FRONT - CLOSET.d / 2 + 0.02;
  const body = id === 'oltin' ? 'metal' : 'satin';
  k.ring(0.028, 0.0055, BRASS, [x, top + 0.02, z], null, 'metal', PI * 1.25, 10);
  k.rod([x - w * 0.46, top - 0.07, z], [x, top - 0.01, z], 0.0055, BRASS, 'metal', 5);
  k.rod([x + w * 0.46, top - 0.07, z], [x, top - 0.01, z], 0.0055, BRASS, 'metal', 5);
  k.rod([x - w * 0.46, top - 0.07, z], [x + w * 0.46, top - 0.07, z], 0.0055, BRASS, 'metal', 5);
  const mid = top - 0.07 - len / 2;
  k.within([x, mid, z], null, [1, 1, 0.34], () => k.cyl(w * 0.4, w * 0.56, len, hex(p.body), [0, 0, 0], null, body, 16));
  k.within([x, top - 0.075, z], null, [1, 0.42, 0.34], () => k.ball(w * 0.42, hex(p.body), [0, 0, 0], null, body, 12));
  k.within([x, top - 0.07 - len + 0.025, z], null, [1, 1, 0.34], () => k.cyl(w * 0.565, w * 0.57, 0.05, hex(p.hoof), [0, 0, 0], null, 'satin', 16));
  const band = id === 'kiber' ? 'glow' : 'satin';
  k.box([w * 0.16, len * 0.9, 0.012], hex(p.belly), [x, mid - 0.01, z + w * 0.17 + 0.006], [-0.035, 0, 0], band);
  k.box([w * 0.52, 0.035, 0.05], hex(p.mane), [x, top - 0.09, z + 0.02], null, 'satin');
}

// The accessories, each standing on its shelf at (x, y, z): small models of what the donkey wears.
const GEAR = {
  doppi(k, x, y, z) {
    k.cyl(0.018, 0.045, 0.12, WOOD, [x, y + 0.06, z], null, 'satin', 10);
    k.cyl(0.085, 0.092, 0.075, '#1E1E24', [x, y + 0.155, z], [0, PI / 8, 0], 'satin', 8);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + PI / 4;
      k.ball(0.022, CREAM, [x + Math.sin(a) * 0.088, y + 0.155, z + Math.cos(a) * 0.088], [1, 1.5, 0.35], 'satin', 8);
    }
  },
  kozoynak(k, x, y, z) {
    k.box([0.22, 0.05, 0.12], CREAM, [x, y + 0.025, z], null, 'satin');
    for (const s of [-1, 1]) {
      k.ring(0.045, 0.007, INK, [x + s * 0.055, y + 0.1, z], null, 'satin', TAU, 18);
      k.cyl(0.042, 0.042, 0.004, '#9FC4E8', [x + s * 0.055, y + 0.1, z], [PI / 2, 0, 0], 'glass', 16);
      k.rod([x + s * 0.1, y + 0.11, z], [x + s * 0.1, y + 0.06, z - 0.1], 0.005, INK, 'satin', 4);
    }
    k.rod([x - 0.012, y + 0.11, z], [x + 0.012, y + 0.11, z], 0.006, INK, 'satin', 4);
  },
  soyabon(k, x, y, z) {
    k.rod([x, y, z], [x, y + 0.44, z], 0.008, '#4A2F1A', 'satin', 6);
    k.cyl(0.012, 0.06, 0.26, '#C2573A', [x, y + 0.3, z], null, 'satin', 10);
    k.ball(0.012, BRASS, [x, y + 0.45, z], null, 'metal', 6);
    k.ring(0.03, 0.007, '#4A2F1A', [x + 0.03, y + 0.01, z], null, 'satin', PI, 8);
  },
  propeller(k, x, y, z) {
    k.cyl(0.07, 0.08, 0.025, INK, [x, y + 0.0125, z], null, 'satin', 14);
    k.rod([x, y + 0.02, z], [x, y + 0.24, z], 0.01, '#8E949E', 'metal', 6);
    k.ball(0.028, STEEL_HUB, [x, y + 0.26, z + 0.01], null, 'metal', 10);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.3;
      k.within([x, y + 0.26, z + 0.025], [0, 0, a], 1, () => k.box([0.17, 0.04, 0.008], '#D9A92E', [0.095, 0, 0], [0.3, 0, 0], 'satin'));
    }
  },
  raketa(k, x, y, z) {
    k.box([0.24, 0.02, 0.12], INK, [x, y + 0.01, z], null, 'satin');
    for (const s of [-1, 1]) {
      const rx = x + s * 0.055;
      k.cyl(0.034, 0.034, 0.22, CREAM, [rx, y + 0.13, z], null, 'satin', 12);
      k.cyl(0.0, 0.034, 0.08, '#C2573A', [rx, y + 0.28, z], null, 'satin', 12);
      for (let f = 0; f < 3; f++) {
        const a = (f / 3) * TAU;
        k.box([0.004, 0.06, 0.04], '#C2573A', [rx + Math.sin(a) * 0.036, y + 0.05, z + Math.cos(a) * 0.036], [0, a, 0], 'satin');
      }
    }
  },
  metan(k, x, y, z) {
    k.box([0.3, 0.02, 0.14], INK, [x, y + 0.01, z], null, 'satin');
    k.cyl(0.06, 0.06, 0.2, '#7A8A99', [x, y + 0.085, z], [0, 0, PI / 2], 'metal', 14);
    for (const s of [-1, 1]) k.ball(0.06, '#7A8A99', [x + s * 0.1, y + 0.085, z], [0.5, 1, 1], 'metal', 12);
    k.ring(0.062, 0.008, '#C2573A', [x, y + 0.085, z], [0, PI / 2, 0], 'satin', TAU, 16);
    k.rod([x + 0.1, y + 0.12, z], [x + 0.13, y + 0.2, z], 0.012, '#8E949E', 'metal', 6);
    k.cyl(0.02, 0.032, 0.05, INK, [x + 0.135, y + 0.22, z], null, 'satin', 10);
  },
  arava(k, x, y, z) {
    k.box([0.34, 0.05, 0.2], WOOD, [x, y + 0.15, z], null, 'satin');
    for (const s of [-1, 1]) k.box([0.34, 0.06, 0.012], '#A0703F', [x, y + 0.2, z + s * 0.094], null, 'satin');
    for (const s of [-1, 1]) {
      const wz = z + s * 0.125;
      k.ring(0.12, 0.011, '#5E3B22', [x, y + 0.125, wz], null, 'satin', TAU, 20);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI;
        k.rod([x - Math.cos(a) * 0.115, y + 0.125 - Math.sin(a) * 0.115, wz], [x + Math.cos(a) * 0.115, y + 0.125 + Math.sin(a) * 0.115, wz], 0.006, '#5E3B22', 'satin', 4);
      }
    }
    for (const s of [-1, 1]) k.rod([x - 0.17, y + 0.16, z + s * 0.06], [x - 0.38, y + 0.1, z + s * 0.05], 0.008, '#5E3B22', 'satin', 4);
  },
};
export function buildWardrobe({ inventory, item = null, quality } = {}) {
  const q = qualityOf(quality);
  const shadows = q.shadows > 0;
  let disposed = false;
  let worn = lookOf(inventory?.equipped);
  let trying = null;

  const group = new THREE.Group();
  group.name = 'place:wardrobe';
  const anchors = {};
  const anchor = anchorMaker(group, anchors);
  const picks = [];

  buildShell(group, {
    width: W,
    depth: D,
    height: H,
    wall: mix(ROSE, '#FFF4EC', 0.72),
    wainscot: mix(ROSE, '#FFFFFF', 0.38),
    floor: { seed: 'wardrobe', tone: [204, 162, 118], roughness: 0.6 },
    density: q.density,
  });

  const furniture = new THREE.Group();
  furniture.name = 'furniture';
  group.add(furniture);
  const kit = createKit({ detail: q.density });
  // The scene has no environment of its own, so a mirror of polished metal would show black: the
  // glass shows a cube snapshot of the room taken from where it hangs (see the end).
  const snapshot = new THREE.WebGLCubeRenderTarget(q.tier === 'low' ? 128 : 256);
  kit.define('mirror', () => new THREE.MeshBasicMaterial({ vertexColors: true, envMap: snapshot.texture }));

  // ----- the closet carcass -----
  const [x0] = CLOSET.hang;
  const x1 = CLOSET.door[1];
  const cz = BACK + CLOSET.d / 2;
  // The inner back stands proud of the wall's wainscot and rail, which would show through.
  kit.box([x1 - x0, CLOSET.h, 0.02], INSIDE, [centre([x0, x1]), CLOSET.h / 2, BACK + 0.075], null, 'matte');
  for (const x of [x0, CLOSET.shelves[0], CLOSET.shelves[1], x1]) kit.box([0.04, CLOSET.h, CLOSET.d], CARCASS, [x, CLOSET.h / 2, cz], null, 'satin');
  kit.box([x1 - x0 + 0.04, 0.04, CLOSET.d], CARCASS, [centre([x0, x1]), CLOSET.h - 0.02, cz], null, 'satin');
  kit.box([x1 - x0 + 0.16, 0.1, CLOSET.d + 0.06], TRIM_CROWN, [centre([x0, x1]), CLOSET.h + 0.05, cz + 0.03], null, 'satin');
  kit.box([x1 - x0 + 0.04, 0.1, CLOSET.d - 0.02], mix(CARCASS, '#000000', 0.12), [centre([x0, x1]), 0.05, cz], null, 'satin');
  // A shelf between the two rails, the rails, the light strips.
  kit.box([CLOSET.hang[1] - CLOSET.hang[0] - 0.04, 0.03, CLOSET.d - 0.04], CARCASS, [centre(CLOSET.hang), 1.43, cz], null, 'satin');
  for (const rail of RAILS) {
    kit.rod([CLOSET.hang[0] + 0.02, rail.y, cz + 0.02], [CLOSET.hang[1] - 0.02, rail.y, cz + 0.02], 0.014, BRASS, 'metal', 10);
  }
  for (const range of [CLOSET.hang, CLOSET.shelves]) {
    kit.box([range[1] - range[0] - 0.06, 0.012, 0.02], '#FFE6B8', [centre(range), CLOSET.h - 0.05, FRONT - 0.04], null, 'glow');
  }
  for (const y of SHELF_Y.slice(1)) kit.box([CLOSET.shelves[1] - CLOSET.shelves[0] - 0.04, 0.025, CLOSET.d - 0.04], CARCASS, [centre(CLOSET.shelves), y - 0.0125, cz], null, 'satin');

  // The door: cream lacquer, a gold frame around the page, a knob.
  const doorX = centre(CLOSET.door);
  const doorW = CLOSET.door[1] - CLOSET.door[0] - 0.04;
  const doorY = 0.1 + (CLOSET.h - 0.14) / 2;
  kit.box([doorW, CLOSET.h - 0.14, 0.04], LACQUER, [doorX, doorY, FRONT + 0.02], null, 'satin');
  const PANEL = { width: 1.6, height: 2.0 };
  const fw = 0.025;
  for (const s of [-1, 1]) {
    kit.box([PANEL.width + fw * 4, fw, 0.012], BRASS, [doorX, doorY + s * (PANEL.height / 2 + fw), FRONT + 0.046], null, 'metal');
    kit.box([fw, PANEL.height + fw * 2, 0.012], BRASS, [doorX + s * (PANEL.width / 2 + fw), doorY, FRONT + 0.046], null, 'metal');
  }
  kit.ball(0.025, BRASS, [doorX + doorW / 2 - 0.035, 1.1, FRONT + 0.07], null, 'metal', 12);

  // ----- hangers: one per skin, the first ten on the upper rail -----
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  proxyMat.name = 'pick-proxy';
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const proxy = (name, size, pos, id) => {
    const mesh = new THREE.Mesh(unit, proxyMat);
    mesh.name = name;
    mesh.scale.set(...size);
    mesh.position.set(...pos);
    mesh.userData.item = id;
    group.add(mesh);
    picks.push({ object: mesh, path: `/wardrobe?item=${id}` });
  };
  const rows = [SKINS.slice(0, 10), SKINS.slice(10)];
  rows.forEach((row, r) => {
    const { y, drop } = RAILS[r];
    const span = CLOSET.hang[1] - CLOSET.hang[0] - 0.12;
    const step = span / row.length;
    row.forEach((skin, i) => {
      const x = CLOSET.hang[0] + 0.06 + step * (i + 0.5);
      const w = Math.min(0.2, step * 0.86);
      robe(kit, skin.id, x, y, w, drop - 0.12);
      proxy(`hanger:${skin.id}`, [step * 0.96, drop + 0.04, 0.24], [x, y - drop / 2, cz + 0.02], skin.id);
    });
  });

  // ----- accessories on the shelves -----
  for (const gear of ACCESSORIES) {
    const [shelf, dx] = SLOTS[gear.id] ?? [0, 0];
    const x = centre(CLOSET.shelves) + dx;
    const y = SHELF_Y[shelf];
    GEAR[gear.id]?.(kit, x, y, cz + 0.04);
    proxy(`gear:${gear.id}`, [0.4, 0.5, 0.36], [x, y + 0.25, cz + 0.04], gear.id);
  }

  // ----- the mirror: an arched glass in a gold frame on two feet, a round rug -----
  const GLASS = '#F2F6F8';
  const { w: mw, h: mh, foot } = MIRROR;
  kit.within([MIRROR.x, 0, MIRROR.z], [0, MIRROR.turn, 0], 1, () => {
    kit.box([mw, mh, 0.02], GLASS, [0, foot + mh / 2, 0], null, 'mirror');
    kit.cyl(mw / 2, mw / 2, 0.02, GLASS, [0, foot + mh, 0], [PI / 2, 0, 0], 'mirror', 28);
    for (const s of [-1, 1]) {
      kit.box([0.05, foot + mh, 0.05], BRASS, [s * (mw / 2 + 0.025), (foot + mh) / 2, 0], null, 'metal');
      kit.box([0.07, 0.04, 0.46], BRASS, [s * (mw / 2 + 0.025), 0.02, 0], null, 'metal');
    }
    kit.box([mw + 0.1, 0.06, 0.06], BRASS, [0, foot - 0.03, 0], null, 'metal');
    kit.ring(mw / 2 + 0.025, 0.028, BRASS, [0, foot + mh, 0], null, 'metal', PI, 28);
  });
  kit.cyl(0.75, 0.75, 0.012, mix(ROSE, CREAM, 0.45), [DONKEY.x, 0.006, DONKEY.z + 0.1], null, 'matte', 40);
  kit.ring(0.68, 0.012, BRASS, [DONKEY.x, 0.013, DONKEY.z + 0.1], [PI / 2, 0, 0], 'satin', TAU, 40);

  // A tufted pouf and a plant by the right wall, a chandelier.
  kit.cyl(0.36, 0.34, 0.42, mix(ROSE, '#FFFFFF', 0.2), [3.75, 0.21, -1.2], null, 'satin', 20);
  kit.cyl(0.33, 0.33, 0.04, mix(ROSE, '#000000', 0.1), [3.75, 0.44, -1.2], null, 'satin', 20);
  kit.cyl(0.24, 0.18, 0.44, '#E8DCC8', [3.8, 0.22, -2.75], null, 'satin', 16);
  [[0, 0.85, 0.32], [0.14, 1.12, 0.26], [-0.12, 1.32, 0.22]].forEach(([dx, y, r], i) => {
    kit.ball(r, i % 2 ? '#3F7A45' : '#4E8A4F', [3.8 + dx, y, -2.75], [1, 1.2, 1], 'matte', 12);
  });
  kit.ring(0.42, 0.02, BRASS, [0.2, H - 0.62, -0.4], [PI / 2, 0, 0], 'metal', TAU, 32);
  kit.rod([0.2, H - 0.62, -0.4], [0.2, H, -0.4], 0.012, BRASS, 'metal', 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    kit.ball(0.05, '#FFE9C2', [0.2 + Math.cos(a) * 0.42, H - 0.56, -0.4 + Math.sin(a) * 0.42], [1, 1.4, 1], 'glow', 8);
  }

  kit.build(furniture, { castShadow: shadows, receiveShadow: true });

  // ----- the donkey before the mirror -----
  const { donkey, holder, environment, light } = showDonkey(worn, {
    scale: DONKEY.scale,
    turn: DONKEY.turn,
    room: { wall: mix(ROSE, '#FFF4EC', 0.72), floor: '#CCA276' },
  });
  holder.position.set(DONKEY.x, 0.012, DONKEY.z);
  group.add(holder);
  // Picks see only pick boxes, not the donkey: it stands where no hanger or shelf is behind it
  // on any framed screen, so a tap on it opens no card (tests/fix/G4-wardrobe-picks.test.js).

  // ----- lights -----
  const lights = new THREE.Group();
  lights.name = 'wardrobe-lights';
  group.add(lights);
  lights.add(new THREE.HemisphereLight(0xfff4ea, 0xc39a86, 1.05));
  sunLight(lights, q, { color: 0xfff0d8, intensity: 2.1, position: [-2.5, 7.5, 6.5], target: [0, 0.8, -2], size: 6 });
  const lamp = new THREE.PointLight(0xffd6a0, 12, 12, 2);
  lamp.position.set(0.2, H - 0.75, -0.4);
  lights.add(lamp);
  const mirrorLight = new THREE.SpotLight(0xfff0dc, 18, 7, 0.6, 0.7, 2);
  mirrorLight.position.set(DONKEY.x + 0.6, H - 0.2, DONKEY.z + 1.4);
  mirrorLight.target.position.set(DONKEY.x, 0.6, DONKEY.z);
  lights.add(mirrorLight, mirrorLight.target);

  // ----- the mirror's snapshot -----
  // The open front, for the snapshot only: without it the glass would show the void there. Its
  // bright window, which the turned glass shows back to the camera, makes it read as a mirror.
  const front = new THREE.Group();
  front.name = 'mirror-room';
  group.add(front);
  const frontKit = createKit({ detail: q.density });
  const fz = D / 2;
  frontKit.box([W, H, 0.02], mix(ROSE, '#FFF4EC', 0.72), [0, H / 2, fz], null, 'matte');
  frontKit.box([W, 0.92, 0.04], mix(ROSE, '#FFFFFF', 0.38), [0, 0.46, fz - 0.03], null, 'matte');
  const win = { x: EYE[0] - 0.2, y: 1.75, w: 1.6, h: 1.5 };
  frontKit.box([win.w + 0.16, win.h + 0.16, 0.05], TRIM_CROWN, [win.x, win.y, fz - 0.04], null, 'matte');
  frontKit.box([win.w, win.h, 0.02], '#CFE6F5', [win.x, win.y, fz - 0.07], null, 'glow');
  frontKit.box([0.05, win.h, 0.03], TRIM_CROWN, [win.x, win.y, fz - 0.09], null, 'matte');
  frontKit.box([win.w, 0.05, 0.03], TRIM_CROWN, [win.x, win.y + 0.2, fz - 0.09], null, 'matte');
  frontKit.build(front);
  front.traverse((o) => o.layers.set(MIRROR_LAYER));
  const cubeCamera = new THREE.CubeCamera(0.05, 20, snapshot);
  cubeCamera.name = 'mirror-camera';
  // Just in front of the middle of the glass, along its normal.
  const ahead = 0.06;
  cubeCamera.position.set(MIRROR.x + Math.sin(MIRROR.turn) * ahead, foot + mh / 2, MIRROR.z + Math.cos(MIRROR.turn) * ahead);
  for (const camera of cubeCamera.children) camera.layers.enable(MIRROR_LAYER);
  group.add(cubeCamera);
  // Taken when the glass is first drawn, and again when the donkey changes (its model arrives,
  // it tries something on). The glass is hidden meanwhile: it cannot sample what it draws into.
  // The shadow map of this frame is already drawn; the six faces reuse it (as three's
  // Reflector does) instead of drawing it six times more.
  const glass = furniture.getObjectByName('mirror');
  let due = true;
  let shotWith = -1;
  glass.onBeforeRender = (renderer, scene) => {
    const parts = donkey.group.children.length;
    if (disposed || !(due || parts !== shotWith)) return;
    due = false;
    shotWith = parts;
    const shadows = renderer.shadowMap;
    const auto = shadows?.autoUpdate;
    if (shadows) shadows.autoUpdate = false;
    glass.visible = false;
    try {
      cubeCamera.update(renderer, scene);
    } finally {
      if (shadows) shadows.autoUpdate = auto;
      glass.visible = true;
    }
  };

  // ----- anchors -----
  // The door carries the page, on its own axis; the camera of the place looks at TARGET and
  // docks the page on the door when it is big enough there (panelAnchor).
  anchor('door', [doorX, doorY, FRONT + 0.05], [doorX, doorY, FRONT + 5.4], { panel: PANEL });
  const closet = anchor('closet', TARGET, EYE, { frame: FRAME, eyePortrait: EYE_PORTRAIT, panelAnchor: 'door' });
  closet.userData.targetPortrait = [...TARGET_PORTRAIT];

  const show = () => {
    due = true;
    const base = worn;
    if (!trying) donkey.setLook(base);
    else donkey.setLook(trying.kind === 'skin' ? { ...base, skin: trying.id } : { ...base, [trying.slot]: trying.id });
    light();
  };
  const tryOn = (id) => {
    if (disposed) return;
    trying = (id && findItem(id)) || null;
    show();
  };
  if (item) tryOn(item);

  return {
    group,
    anchors,
    picks,
    tryOn,
    setLook(next) {
      if (disposed) return;
      worn = lookOf(next);
      trying = null;
      show();
    },
    update(dt, { reducedMotion = false } = {}) {
      if (disposed) return;
      light(false);
      if (reducedMotion || !(dt > 0)) return;
      donkey.update(dt, 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      donkey.dispose();
      group.removeFromParent();
      snapshot.dispose();
      environment.dispose();
      disposeTree(group);
    },
  };
}
