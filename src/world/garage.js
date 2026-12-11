// The garage: a showroom on the villa's ground floor. The donkey stands on a turntable under
// spotlights and a velvet rope, a roller door and a neon sign behind it; the garage page
// docks on the framed display on the back wall. About 25 draw calls without the donkey.
//
// Place space: floor at y = 0, centred on x/z; the back wall at z = -3.5, the open front at +3.5.
import * as THREE from 'three';
import { createKit, canvasTexture, disposeTree, mix } from './props-library.js';
import { qualityOf, lookOf, buildShell, sunLight, anchorMaker, showDonkey, BRASS, FONT } from './place-shell.js';

const PI = Math.PI;
const TAU = PI * 2;

export const GARAGE = Object.freeze({ width: 10, depth: 7, height: 3.6 });
const W = GARAGE.width;
const D = GARAGE.depth;
const H = GARAGE.height;
const BACK = -D / 2;

const PODIUM = { x: -1.2, z: -1.7, r: 1.25, base: 0.16 };
const SHUTTER = { x: -1.2, w: 2.6, h: 2.7 };
const SCREEN = { x: 1.7, y: 1.95, w: 2.4, h: 1.6 }; // its frame clears the chair rail
const DONKEY_SCALE = 0.46;
const SPIN = 0.35; // turntable, radians per second

const NAVY = '#2E4A6B';
const STEEL = '#3A3F48';
const DARK = '#1F232B';

function signTexture() {
  return canvasTexture(
    512,
    128,
    (ctx, w, h) => {
      ctx.font = `700 84px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255,190,90,0.9)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#FFD98A';
      ctx.fillText('AFANDI', w / 2, h / 2 + 4);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFF4DA';
      ctx.fillText('AFANDI', w / 2, h / 2 + 4);
    },
    { transparent: true },
  );
}

export function buildGarage({ look, quality } = {}) {
  const q = qualityOf(quality);
  const shadows = q.shadows > 0;
  let disposed = false;

  const group = new THREE.Group();
  group.name = 'place:garage';
  const anchors = {};
  const anchor = anchorMaker(group, anchors);

  buildShell(group, {
    width: W,
    depth: D,
    height: H,
    wall: mix(NAVY, '#F4EFE6', 0.45),
    wainscot: mix(NAVY, '#10141C', 0.15),
    trim: '#EADFC8',
    floor: { seed: 'garage', tone: [132, 88, 56], roughness: 0.34, metalness: 0.05 },
    density: q.density,
  });

  const furniture = new THREE.Group();
  furniture.name = 'furniture';
  group.add(furniture);
  const kit = createKit({ detail: q.density });

  // Roller door behind the podium: slats in a steel frame, a handle bar.
  for (let i = 0; i < 14; i++) {
    kit.box([SHUTTER.w, 0.18, 0.04], i % 2 ? '#C3C8D0' : '#B7BCC5', [SHUTTER.x, 0.1 + i * 0.19, BACK + 0.04], null, 'metal');
  }
  for (const s of [-1, 1]) kit.box([0.1, SHUTTER.h + 0.1, 0.08], STEEL, [SHUTTER.x + s * (SHUTTER.w / 2 + 0.05), (SHUTTER.h + 0.1) / 2, BACK + 0.04], null, 'satin');
  kit.box([SHUTTER.w + 0.3, 0.16, 0.12], STEEL, [SHUTTER.x, SHUTTER.h + 0.08, BACK + 0.06], null, 'satin');
  kit.box([0.6, 0.03, 0.04], BRASS, [SHUTTER.x, 0.42, BACK + 0.08], null, 'metal');

  // The display the page docks on: a dark board in a gold frame.
  kit.box([SCREEN.w + 0.16, SCREEN.h + 0.16, 0.03], '#1B2230', [SCREEN.x, SCREEN.y, BACK + 0.015], null, 'satin');
  const fw = 0.06;
  for (const s of [-1, 1]) {
    kit.box([SCREEN.w + 0.16 + fw * 2, fw, 0.05], BRASS, [SCREEN.x, SCREEN.y + s * (SCREEN.h / 2 + 0.08 + fw / 2), BACK + 0.025], null, 'metal');
    kit.box([fw, SCREEN.h + 0.16, 0.05], BRASS, [SCREEN.x + s * (SCREEN.w / 2 + 0.08 + fw / 2), SCREEN.y, BACK + 0.025], null, 'metal');
  }

  // Warm LED strips between the door and the display, and at the ends of the wall.
  for (const x of [-3.0, 0.26, 3.4]) {
    kit.box([0.05, 2.7, 0.02], '#FFD9A0', [x, 1.75, BACK + 0.04], null, 'glow');
  }

  // Spot cans over the podium.
  for (const [dx, dz] of [[-0.8, 0.4], [0.8, 0.4], [0, -0.6]]) {
    const at = [PODIUM.x + dx, H - 0.12, PODIUM.z + dz];
    kit.cyl(0.12, 0.16, 0.24, DARK, at, null, 'satin', 14);
    kit.cyl(0.11, 0.11, 0.01, '#FFF1D6', [at[0], at[1] - 0.125, at[2]], null, 'glow', 14);
  }

  // Podium base with a blue glow at its foot (static); the disc on top turns.
  kit.cyl(PODIUM.r + 0.05, PODIUM.r + 0.11, PODIUM.base, '#2B2F38', [PODIUM.x, PODIUM.base / 2, PODIUM.z], null, 'satin', 48);
  kit.ring(PODIUM.r + 0.12, 0.016, '#9CC6FF', [PODIUM.x, 0.03, PODIUM.z], [PI / 2, 0, 0], 'glow', TAU, 48);
  const disc = kit.child([PODIUM.x, PODIUM.base, PODIUM.z], [0, 0.6, 0]);
  disc.cyl(PODIUM.r, PODIUM.r, 0.05, '#C9CCD4', [0, 0.025, 0], null, 'metal', 48);
  disc.ring(PODIUM.r, 0.025, BRASS, [0, 0.05, 0], [PI / 2, 0, 0], 'metal', TAU, 48);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    disc.box([PODIUM.r * 0.8, 0.004, 0.025], '#8E949E', [Math.cos(a) * PODIUM.r * 0.5, 0.052, -Math.sin(a) * PODIUM.r * 0.5], [0, a, 0], 'satin');
  }
  const turntable = disc.root;
  turntable.name = 'turntable';

  const { donkey, holder, environment, light } = showDonkey(look, { scale: DONKEY_SCALE, room: { wall: mix(NAVY, '#F4EFE6', 0.45), floor: '#84583A' } });
  holder.position.y = 0.054;
  turntable.add(holder);

  // Velvet rope on two brass posts in front of the podium.
  const post = [[0.05, 0], [0.16, 0], [0.16, 0.03], [0.04, 0.06], [0.03, 0.82], [0.05, 0.86], [0.001, 0.9]];
  const ropeAt = [-1.55, 1.55].map((dx) => [PODIUM.x + dx, PODIUM.z + 1.6]);
  for (const [x, z] of ropeAt) {
    kit.lathe(post, BRASS, [x, 0, z], null, 'metal', 16);
    kit.ball(0.055, BRASS, [x, 0.92, z], null, 'metal', 12);
  }
  const sag = (t) => 0.84 - Math.sin(t * PI) * 0.16;
  for (let i = 0; i < 8; i++) {
    const t0 = i / 8;
    const t1 = (i + 1) / 8;
    const x = (t) => ropeAt[0][0] + (ropeAt[1][0] - ropeAt[0][0]) * t;
    kit.rod([x(t0), sag(t0), ropeAt[0][1]], [x(t1), sag(t1), ropeAt[0][1]], 0.022, '#A8262D', 'satin', 8);
  }

  // Red tool chest with chrome handles and a gold cup on top, by the left wall.
  const chest = { x: -4.2, z: -2.9 };
  kit.box([1.0, 1.0, 0.55], '#B3312C', [chest.x, 0.55, chest.z], null, 'satin');
  kit.box([1.04, 0.06, 0.58], DARK, [chest.x, 0.03, chest.z], null, 'satin');
  for (let i = 0; i < 4; i++) {
    const y = 0.2 + i * 0.23;
    kit.box([0.96, 0.008, 0.01], '#6E1A17', [chest.x, y + 0.1, chest.z + 0.28], null, 'matte');
    kit.box([0.4, 0.025, 0.03], '#D8DCE2', [chest.x, y, chest.z + 0.29], null, 'metal');
  }
  const cup = [[0.001, 0], [0.09, 0], [0.09, 0.03], [0.025, 0.05], [0.02, 0.15], [0.05, 0.18], [0.11, 0.28], [0.12, 0.36], [0.001, 0.36]];
  kit.lathe(cup, BRASS, [chest.x + 0.2, 1.05, chest.z], null, 'metal', 18);

  // A tall plant in the right corner.
  const plant = { x: 4.3, z: -2.8 };
  kit.cyl(0.28, 0.22, 0.5, '#E8DCC8', [plant.x, 0.25, plant.z], null, 'satin', 18);
  [[0, 1.05, 0, 0.38], [-0.18, 1.35, 0.06, 0.3], [0.16, 1.55, -0.05, 0.28], [0.02, 1.85, 0.04, 0.22]].forEach(([dx, y, dz, r], i) => {
    kit.ball(r, i % 2 ? '#3F7A45' : '#4E8A4F', [plant.x + dx, y, plant.z + dz], [1, 1.25, 1], 'matte', 14);
  });
  kit.rod([plant.x, 0.5, plant.z], [plant.x, 1.0, plant.z], 0.025, '#5E3B22', 'matte', 6);

  kit.build(furniture, { castShadow: shadows, receiveShadow: true });

  // Neon sign over the roller door (the brand name is the same in every language).
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true, depthWrite: false, toneMapped: false });
  signMat.name = 'sign';
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), signMat);
  sign.name = 'sign';
  sign.position.set(SHUTTER.x, 3.12, BACK + 0.03);
  group.add(sign);

  // ----- lights: warm key with the shadows, a spot on the podium, a cool rim from behind -----
  const lights = new THREE.Group();
  lights.name = 'garage-lights';
  group.add(lights);
  lights.add(new THREE.HemisphereLight(0xfff1e0, 0x4a3a2c, 0.9));
  sunLight(lights, q, { color: 0xfff0dc, intensity: 2.0, position: [3, 7.5, 5.5], target: [PODIUM.x, 0.6, PODIUM.z], size: 6 });
  const spot = new THREE.SpotLight(0xffe7c4, 38, 9, 0.55, 0.65, 2);
  spot.name = 'podium-spot';
  spot.position.set(PODIUM.x + 0.4, H - 0.15, PODIUM.z + 1.3);
  spot.target.position.set(PODIUM.x, 0.8, PODIUM.z);
  lights.add(spot, spot.target);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 0.6);
  rim.position.set(-5, 3, -7);
  rim.target.position.set(PODIUM.x, 0.8, PODIUM.z);
  lights.add(rim, rim.target);

  // ----- anchors -----
  // The display: a panel view on the panel's own axis (no keystone).
  anchor('wall', [SCREEN.x, SCREEN.y, BACK + 0.045], [SCREEN.x, SCREEN.y, BACK + 2.2], { panel: { width: SCREEN.w, height: SCREEN.h } });
  // The podium: the donkey on its turntable in the left of the shot, the display on the right,
  // so the garage page (docked on the wall) and the donkey are seen together.
  anchor('podium', [0.25, 1.25, -2.4], [-0.3, 1.8, 3.2], { face: true, frame: { width: 5.8, height: 3.2 }, panelAnchor: 'wall' });

  return {
    group,
    anchors,
    picks: [],
    setLook(next) {
      if (disposed) return;
      donkey.setLook(lookOf(next));
      light();
    },
    update(dt, { reducedMotion = false } = {}) {
      if (disposed) return;
      light(false);
      if (reducedMotion || !(dt > 0)) return;
      turntable.rotation.y = (turntable.rotation.y + dt * SPIN) % TAU;
      donkey.update(dt, 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      donkey.dispose();
      group.removeFromParent();
      environment.dispose();
      disposeTree(group);
    },
  };
}
