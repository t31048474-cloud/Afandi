// The hall: the pupil's own room on the villa's ground floor. The back wall carries the trophy
// board (the profile page docks on it) between shelves of gold cups and medals, a door with a
// glowing fanlight leads back to the villa; the flashcards lie on a big walnut table in front.
// A sofa, a floor lamp, a rug, a chandelier. About 15 draw calls.
//
// Place space: floor at y = 0, centred on x/z; the back wall at z = -3.5, the open front at +3.5.
import * as THREE from 'three';
import { createKit, disposeTree, mix } from './props-library.js';
import { qualityOf, buildShell, sunLight, anchorMaker, BRASS, CREAM } from './place-shell.js';

const PI = Math.PI;
const TAU = PI * 2;

export const HALL = Object.freeze({ width: 9, depth: 7, height: 3.6 });
const W = HALL.width;
const D = HALL.depth;
const H = HALL.height;
const BACK = -D / 2;

const DOOR = { x: -3.6, w: 1.1, h: 2.3 };
const BOARD = { x: -0.6, y: 1.95, w: 2.4, h: 1.6 }; // its frame clears the chair rail
const TABLE = { x: 2.3, z: -0.4, w: 2.0, d: 1.3, top: 0.785 };
const PANELS = {
  wall: { width: 2.4, height: 1.6 },
  table: { width: 1.6, height: 1.0 },
};

const WALNUT = '#6E4527';
const WALNUT_LIGHT = '#8C5A34';
const FELT = '#1F3A33';
const RED = '#9B2730';
const BLUE = '#1F4FA3';

const CUP = [[0.001, 0], [0.1, 0], [0.1, 0.03], [0.03, 0.055], [0.024, 0.16], [0.055, 0.19], [0.12, 0.3], [0.13, 0.4], [0.001, 0.4]];

function trophy(k, x, y, z, s) {
  k.box([0.16 * s, 0.05 * s, 0.16 * s], '#2A2D34', [x, y + 0.025 * s, z], null, 'satin');
  k.within([x, y + 0.05 * s, z], null, s, () => {
    k.lathe(CUP, BRASS, [0, 0, 0], null, 'metal', 18);
    for (const side of [-1, 1]) k.ring(0.06, 0.008, BRASS, [side * 0.13, 0.31, 0], [0, 0, side < 0 ? PI / 2 : -PI / 2], 'metal', PI, 10);
  });
}

function medal(k, x, y, z, ribbon) {
  k.box([0.06, 0.12, 0.01], ribbon, [x, y + 0.2, z], null, 'satin');
  k.cyl(0.05, 0.05, 0.012, BRASS, [x, y + 0.11, z + 0.006], [PI / 2, 0, 0], 'metal', 18);
  k.box([0.08, 0.06, 0.06], '#2A2D34', [x, y + 0.03, z - 0.01], null, 'satin');
}

export function buildHall({ quality } = {}) {
  const q = qualityOf(quality);
  const shadows = q.shadows > 0;
  let disposed = false;

  const group = new THREE.Group();
  group.name = 'place:hall';
  const anchors = {};
  const anchor = anchorMaker(group, anchors);

  buildShell(group, {
    width: W,
    depth: D,
    height: H,
    wall: mix('#8A5A34', '#FFF6EA', 0.74),
    wainscot: WALNUT_LIGHT,
    trim: '#F2E6D2',
    floor: { seed: 'hall', tone: [196, 150, 104], roughness: 0.55 },
    density: q.density,
  });

  const furniture = new THREE.Group();
  furniture.name = 'furniture';
  group.add(furniture);
  const kit = createKit({ detail: q.density });

  // Door back to the villa: walnut leaf with panels, casing, a glowing fanlight under a brass arch.
  kit.box([DOOR.w, DOOR.h, 0.05], WALNUT, [DOOR.x, DOOR.h / 2, BACK + 0.04], null, 'satin');
  kit.box([DOOR.w - 0.3, 0.8, 0.012], WALNUT_LIGHT, [DOOR.x, 0.62, BACK + 0.071], null, 'satin');
  kit.box([DOOR.w - 0.3, 0.95, 0.012], WALNUT_LIGHT, [DOOR.x, 1.62, BACK + 0.071], null, 'satin');
  kit.ball(0.04, BRASS, [DOOR.x + DOOR.w / 2 - 0.15, 1.05, BACK + 0.1], null, 'metal', 12);
  for (const s of [-1, 1]) kit.box([0.08, DOOR.h + 0.08, 0.05], '#F2E6D2', [DOOR.x + s * (DOOR.w / 2 + 0.04), (DOOR.h + 0.08) / 2, BACK + 0.025], null, 'matte');
  kit.cyl(DOOR.w / 2, DOOR.w / 2, 0.02, '#F2B85A', [DOOR.x, DOOR.h, BACK + 0.012], [PI / 2, 0, 0], 'glow', 28);
  for (let i = 1; i < 4; i++) {
    const a = (i / 4) * PI;
    kit.rod([DOOR.x, DOOR.h, BACK + 0.03], [DOOR.x + Math.cos(a) * DOOR.w * 0.5, DOOR.h + Math.sin(a) * DOOR.w * 0.5, BACK + 0.03], 0.012, BRASS, 'metal', 6);
  }
  kit.ring(DOOR.w / 2 + 0.03, 0.035, BRASS, [DOOR.x, DOOR.h, BACK + 0.03], null, 'metal', PI, 28);

  // The trophy board: green felt in a gold frame, a picture light above it.
  kit.box([BOARD.w + 0.12, BOARD.h + 0.12, 0.03], FELT, [BOARD.x, BOARD.y, BACK + 0.015], null, 'matte');
  const fw = 0.07;
  for (const s of [-1, 1]) {
    kit.box([BOARD.w + 0.12 + fw * 2, fw, 0.05], BRASS, [BOARD.x, BOARD.y + s * (BOARD.h / 2 + 0.06 + fw / 2), BACK + 0.025], null, 'metal');
    kit.box([fw, BOARD.h + 0.12, 0.05], BRASS, [BOARD.x + s * (BOARD.w / 2 + 0.06 + fw / 2), BOARD.y, BACK + 0.025], null, 'metal');
  }
  kit.box([1.2, 0.05, 0.08], BRASS, [BOARD.x, BOARD.y + BOARD.h / 2 + 0.3, BACK + 0.16], null, 'metal');
  kit.box([1.1, 0.012, 0.05], '#FFF1D6', [BOARD.x, BOARD.y + BOARD.h / 2 + 0.274, BACK + 0.16], null, 'glow');
  for (const s of [-1, 1]) kit.rod([BOARD.x + s * 0.45, BOARD.y + BOARD.h / 2 + 0.3, BACK + 0.14], [BOARD.x + s * 0.45, BOARD.y + BOARD.h / 2 + 0.24, BACK + 0.01], 0.01, BRASS, 'metal', 6);

  // Floating shelves with cups and medals on both sides of the board.
  const shelves = [
    { x: -2.42, w: 0.72 },
    { x: 1.55, w: 1.1 },
  ];
  shelves.forEach(({ x, w }, side) => {
    [1.0, 1.6, 2.2].forEach((y, row) => {
      kit.box([w, 0.04, 0.26], WALNUT, [x, y - 0.02, BACK + 0.13], null, 'satin');
      const z = BACK + 0.14;
      if ((row + side) % 2 === 0) {
        trophy(kit, x - w * 0.22, y, z, 0.8 + row * 0.12);
        medal(kit, x + w * 0.25, y, z, row % 2 ? BLUE : RED);
      } else {
        medal(kit, x - w * 0.25, y, z, RED);
        trophy(kit, x + w * 0.2, y, z, 1.0);
      }
    });
  });

  // The card table: walnut top on turned legs, two chairs behind it.
  const legProfile = [[0.001, 0], [0.04, 0], [0.045, 0.06], [0.03, 0.12], [0.045, 0.3], [0.03, 0.55], [0.04, 0.68], [0.045, 0.735], [0.001, 0.735]];
  kit.box([TABLE.w, 0.05, TABLE.d], WALNUT_LIGHT, [TABLE.x, TABLE.top - 0.025, TABLE.z], null, 'satin');
  kit.box([TABLE.w - 0.16, 0.1, TABLE.d - 0.16], WALNUT, [TABLE.x, TABLE.top - 0.1, TABLE.z], null, 'satin');
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) kit.lathe(legProfile, WALNUT, [TABLE.x + sx * (TABLE.w / 2 - 0.12), 0, TABLE.z + sz * (TABLE.d / 2 - 0.12)], null, 'satin', 12);
  }
  for (const dx of [-0.5, 0.5]) {
    const cx = TABLE.x + dx;
    const cz = TABLE.z - TABLE.d / 2 - 0.35;
    kit.box([0.46, 0.08, 0.46], RED, [cx, 0.46, cz], null, 'satin');
    kit.box([0.46, 0.6, 0.06], WALNUT, [cx, 0.8, cz - 0.21], null, 'satin');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box([0.045, 0.42, 0.045], WALNUT, [cx + sx * 0.19, 0.21, cz + sz * 0.19], null, 'satin');
  }

  // Sofa along the left wall, facing the room; a floor lamp beside it.
  kit.within([-4.0, 0, 0.4], [0, PI / 2, 0], 1, () => {
    const velvet = '#6B2E3A';
    kit.box([2.0, 0.3, 0.85], velvet, [0, 0.27, 0], null, 'satin');
    kit.box([2.0, 0.56, 0.22], velvet, [0, 0.62, -0.33], null, 'satin');
    for (const s of [-1, 1]) kit.box([0.2, 0.5, 0.85], velvet, [s * 1.0, 0.37, 0], null, 'satin');
    for (const s of [-1, 1]) kit.box([0.88, 0.12, 0.62], mix(velvet, '#FFFFFF', 0.12), [s * 0.45, 0.48, 0.06], null, 'satin');
    for (const s of [-1, 1]) for (const sz of [-1, 1]) kit.cyl(0.03, 0.025, 0.12, WALNUT, [s * 0.92, 0.06, sz * 0.36], null, 'satin', 6);
  });
  kit.cyl(0.2, 0.22, 0.03, '#2A2D34', [-4.0, 0.015, 1.75], null, 'satin', 14);
  kit.rod([-4.0, 0.03, 1.75], [-4.0, 1.55, 1.75], 0.015, BRASS, 'metal', 6);
  kit.cyl(0.18, 0.26, 0.3, CREAM, [-4.0, 1.62, 1.75], null, 'matte', 18);
  kit.ball(0.06, '#FFE9C2', [-4.0, 1.52, 1.75], null, 'glow', 8);

  // Rug, plant, chandelier.
  kit.box([4.2, 0.012, 3.0], mix(RED, CREAM, 0.15), [0.2, 0.006, -0.2], null, 'matte');
  kit.box([3.9, 0.0135, 2.7], mix(RED, '#2A1A14', 0.25), [0.2, 0.00675, -0.2], null, 'matte');
  kit.cyl(0.26, 0.2, 0.46, '#E8DCC8', [4.0, 0.23, -3.0], null, 'satin', 16);
  [[0, 0.9, 0.34], [-0.15, 1.2, 0.28], [0.13, 1.42, 0.24], [0.02, 1.7, 0.2]].forEach(([dx, y, r], i) => {
    kit.ball(r, i % 2 ? '#3F7A45' : '#4E8A4F', [4.0 + dx, y, -3.0], [1, 1.2, 1], 'matte', 12);
  });
  const lampAt = [0.3, H - 0.7, -0.3];
  kit.rod([lampAt[0], lampAt[1], lampAt[2]], [lampAt[0], H, lampAt[2]], 0.012, BRASS, 'metal', 6);
  kit.ring(0.5, 0.022, BRASS, lampAt, [PI / 2, 0, 0], 'metal', TAU, 32);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const x = lampAt[0] + Math.cos(a) * 0.5;
    const z = lampAt[2] + Math.sin(a) * 0.5;
    kit.cyl(0.018, 0.018, 0.1, CREAM, [x, lampAt[1] + 0.07, z], null, 'matte', 6);
    kit.ball(0.03, '#FFE2AE', [x, lampAt[1] + 0.15, z], [1, 1.5, 1], 'glow', 6);
  }

  kit.build(furniture, { castShadow: shadows, receiveShadow: true });

  // ----- lights -----
  const lights = new THREE.Group();
  lights.name = 'hall-lights';
  group.add(lights);
  lights.add(new THREE.HemisphereLight(0xfff3e2, 0xa47a55, 1.0));
  sunLight(lights, q, { color: 0xfff0d8, intensity: 2.1, position: [-3, 7.5, 6.5], target: [0.3, 0.6, -1.5], size: 6.5 });
  const lamp = new THREE.PointLight(0xffd6a0, 13, 13, 2);
  lamp.position.set(lampAt[0], lampAt[1] + 0.1, lampAt[2]);
  lights.add(lamp);

  // ----- anchors: panels with the eye on their own axis -----
  anchor('wall', [BOARD.x, BOARD.y, BACK + 0.045], [BOARD.x, BOARD.y, BACK + 2.2], { panel: PANELS.wall });
  // The table panel lies on the top, its up towards the back; the eye looks down on it from a
  // little in front, so the view keeps a clear up direction.
  anchor('table', [TABLE.x, TABLE.top + 0.003, TABLE.z], [TABLE.x, TABLE.top + 1.45, TABLE.z + 0.3], {
    panel: PANELS.table,
    rotation: [-PI / 2, 0, 0],
  });

  // ----- picks: the door goes back to the villa -----
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  proxyMat.name = 'pick-proxy';
  const door = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), proxyMat);
  door.name = 'door';
  door.scale.set(DOOR.w, DOOR.h + DOOR.w / 2, 0.14);
  door.position.set(DOOR.x, (DOOR.h + DOOR.w / 2) / 2, BACK + 0.07);
  group.add(door);

  return {
    group,
    anchors,
    picks: [{ object: door, path: '/subjects' }],
    update() {},
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      disposeTree(group);
    },
  };
}
