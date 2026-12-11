// Answer gates. Two styles share one kit:
// - 'ruin' (Los Angeles): a broken chunk of a Registan portal that fell into the street —
//   tiled pylons, a pointed arch, a jagged top with rebar — creaking as it comes closer.
//   At the last moment the wrong ones collapse; the right one holds just long enough for the
//   donkey to slip through. Three ways to fall: forward onto the road, toppling sideways over
//   one pylon, or crumbling down into its own dust.
// - 'china' (the Great Wall): a red lacquered archway (paifang) with a green tiled roof and
//   upturned eaves; the wrong ones are smashed by the siege.
// The answer sits on a panel inside the arch.
import * as THREE from 'three';

const WIDTH = 2.3;
const HEIGHT = 3.7;
const DEPTH = 0.36;

export const FALLS = ['forward', 'side', 'crumble'];
// How far each way of falling leans while the gate is still coming (radians, or metres down).
const LEAN = { forward: 0.07, side: 0.09, crumble: 0.06 };

function tileTexture({ cracked = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f4fa3';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#2ba3a0';
  ctx.lineWidth = 6;
  for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128], [64, 64]]) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 ? 20 : 34;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.fillStyle = '#f2b134';
  for (const [x, y] of [[64, 0], [0, 64], [128, 64], [64, 128]]) {
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath();
  ctx.arc(64, 64, 6, 0, Math.PI * 2);
  ctx.fill();
  if (cracked) {
    // Soot and cracks: the fire and the fall have been at it.
    const g = ctx.createRadialGradient(100, 20, 4, 100, 20, 70);
    g.addColorStop(0, 'rgba(20,12,8,0.55)');
    g.addColorStop(1, 'rgba(20,12,8,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(16,10,8,0.85)';
    ctx.lineWidth = 2.2;
    for (const path of [[[10, 0], [22, 26], [16, 48], [34, 70]], [[128, 40], [104, 58], [110, 84], [90, 128]], [[52, 128], [60, 104], [48, 92]]]) {
      ctx.beginPath();
      path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// The portal's outline with a pointed arch; broken: the top is torn off in a jagged line.
function archShape({ broken = false } = {}) {
  const half = WIDTH / 2;
  const inner = 0.62;
  const spring = 2.35;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  if (broken) {
    shape.lineTo(-half, HEIGHT - 0.1);
    shape.lineTo(-0.82, HEIGHT + 0.12);
    shape.lineTo(-0.55, HEIGHT - 0.22);
    shape.lineTo(-0.2, HEIGHT + 0.05);
    shape.lineTo(0.12, HEIGHT - 0.32);
    shape.lineTo(0.46, HEIGHT - 0.06);
    shape.lineTo(0.78, HEIGHT - 0.4);
    shape.lineTo(half, HEIGHT - 0.24);
  } else {
    shape.lineTo(-half, HEIGHT);
    shape.lineTo(half, HEIGHT);
  }
  shape.lineTo(half, 0);
  shape.lineTo(inner, 0);
  shape.lineTo(inner, spring);
  shape.quadraticCurveTo(inner, spring + 0.75, 0, spring + 1.0);
  shape.quadraticCurveTo(-inner, spring + 0.75, -inner, spring);
  shape.lineTo(-inner, 0);
  shape.lineTo(-half, 0);
  return shape;
}

// A roof with eaves that sweep up at the ends, seen from the front: one extruded profile.
function roofShape(halfWidth, height) {
  const s = new THREE.Shape();
  s.moveTo(-halfWidth - 0.35, 0.18);
  s.quadraticCurveTo(-halfWidth + 0.1, -0.02, -halfWidth + 0.5, 0.05);
  s.lineTo(halfWidth - 0.5, 0.05);
  s.quadraticCurveTo(halfWidth - 0.1, -0.02, halfWidth + 0.35, 0.18);
  s.lineTo(halfWidth - 0.25, height * 0.55);
  s.quadraticCurveTo(0, height * 0.78, -halfWidth + 0.25, height * 0.55);
  s.closePath();
  return s;
}

const easeIn = (k) => k * k * k;
const smooth = (k) => k * k * (3 - 2 * k);

export function createGateKit({ style = 'ruin' } = {}) {
  const china = style === 'china';
  const shared = [];
  const keep = (item) => (shared.push(item), item);

  const tiles = keep(tileTexture({ cracked: !china }));
  tiles.repeat.set(0.9, 0.9);
  const tileMat = keep(new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.4, metalness: 0.05 }));
  const gold = keep(new THREE.MeshStandardMaterial({ color: 0xf2b134, metalness: 0.85, roughness: 0.3 }));
  const brick = keep(new THREE.MeshStandardMaterial({ color: china ? 0x3a2a22 : 0xc9a676, roughness: 0.85 }));
  const rebarMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a3a32, roughness: 0.6, metalness: 0.4 }));
  const lacquer = keep(new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.45 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x2f7a5a, roughness: 0.5, metalness: 0.1 }));
  const rubbleMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.95 }));

  const frame = keep(new THREE.ExtrudeGeometry(archShape({ broken: !china }), { depth: DEPTH, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 18 }));
  frame.translate(0, 0, -DEPTH / 2);
  const pylon = keep(new THREE.CylinderGeometry(0.17, 0.19, HEIGHT + 0.5, 18));
  const pylonBroken = keep(new THREE.CylinderGeometry(0.17, 0.19, HEIGHT - 0.5, 18));
  const dome = keep(new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2));
  const finial = keep(new THREE.ConeGeometry(0.06, 0.32, 10));
  const ring = keep(new THREE.TorusGeometry(0.19, 0.03, 8, 24));
  const lintel = keep(new THREE.BoxGeometry(WIDTH + 0.5, 0.16, DEPTH + 0.14));
  const rebar = keep(new THREE.CylinderGeometry(0.018, 0.018, 0.7, 5));
  const rubble = keep(new THREE.DodecahedronGeometry(0.22, 0));
  const panelGeo = keep(new THREE.PlaneGeometry(1.5, 0.78));
  // China: two red columns, a beam, a plaque frame and a tiled roof.
  const column = keep(new THREE.CylinderGeometry(0.16, 0.18, HEIGHT, 16));
  const plinth = keep(new THREE.BoxGeometry(0.5, 0.36, 0.5));
  const beam = keep(new THREE.BoxGeometry(WIDTH + 0.9, 0.26, 0.32));
  const roof = keep(new THREE.ExtrudeGeometry(roofShape((WIDTH + 0.9) / 2, 1.0), { depth: 0.9, bevelEnabled: false, curveSegments: 10 }));
  roof.translate(0, 0, -0.45);
  const ridge = keep(new THREE.BoxGeometry(WIDTH + 0.4, 0.12, 0.16));

  function make(scene) {
    // group: where the gate stands on the road; body: what leans and falls.
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    const add = (geometry, material, x, y, z, { rx = 0, rz = 0, parent = body } = {}) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.rotation.z = rz;
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    if (china) {
      for (const x of [-WIDTH / 2 - 0.1, WIDTH / 2 + 0.1]) {
        add(column, lacquer, x, HEIGHT / 2, 0);
        add(plinth, brick, x, 0.18, 0);
      }
      add(beam, lacquer, 0, HEIGHT - 0.25, 0);
      add(beam, gold, 0, HEIGHT - 0.62, 0.02).scale.set(0.92, 0.35, 1.05);
      add(roof, roofMat, 0, HEIGHT - 0.12, 0);
      add(ridge, roofMat, 0, HEIGHT + 0.66, 0);
      for (const x of [-(WIDTH + 0.4) / 2, (WIDTH + 0.4) / 2]) add(finial, gold, x, HEIGHT + 0.82, 0);
    } else {
      add(frame, tileMat, 0, 0, 0);
      // The left pylon stands whole, the right one is snapped off; rebar sticks out of the break.
      const left = -WIDTH / 2 - 0.12;
      const right = WIDTH / 2 + 0.12;
      add(pylon, tileMat, left, (HEIGHT + 0.5) / 2, 0);
      add(ring, gold, left, HEIGHT + 0.48, 0, { rx: Math.PI / 2 });
      add(dome, gold, left, HEIGHT + 0.5, 0);
      add(finial, gold, left, HEIGHT + 0.88, 0);
      add(pylonBroken, tileMat, right, (HEIGHT - 0.5) / 2, 0);
      add(lintel, brick, -0.55, HEIGHT - 0.02, 0).scale.set(0.5, 1, 1);
      for (const [x, y, rz] of [[0.18, HEIGHT - 0.1, 0.4], [0.4, HEIGHT - 0.05, -0.3], [right, HEIGHT - 0.3, 0.2]]) add(rebar, rebarMat, x, y, 0.05, { rz });
      // Rubble at its feet stays on the road when the gate falls.
      for (const [x, z, s] of [[-1.35, 0.4, 1.1], [1.4, 0.3, 0.9], [-1.1, -0.35, 0.7], [1.25, -0.4, 1.2], [0.9, 0.55, 0.6]]) {
        const piece = add(rubble, rubbleMat, x, 0.12 * s, z, { parent: group });
        piece.scale.setScalar(s);
        piece.rotation.set(x, z * 3, s);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 200;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const panelMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, toneMapped: false });
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.set(0, china ? HEIGHT - 1.25 : 2.2, 0.2);
    body.add(panel);
    group.visible = false;
    scene.add(group);

    // At a crossroad the same arch carries a green street sign: the arrow of its exit and the answer.
    const draw = (letter, text, { sign = false } = {}) => {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 384, 200);
      ctx.fillStyle = sign ? '#1d6b3c' : china ? '#2a1a12' : '#f7f1e4';
      ctx.strokeStyle = sign ? '#f4efe6' : '#f2b134';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.roundRect(8, 8, 368, 184, 26);
      ctx.fill();
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = sign ? '#ffffff' : china ? '#f2b134' : '#a8452a';
      if (text) {
        ctx.font = '800 40px Tektur, sans-serif';
        ctx.fillText(letter, 42, 46);
        ctx.fillStyle = sign ? '#ffffff' : china ? '#fff4da' : '#1e1b18';
        let size = 66;
        do {
          ctx.font = `700 ${size}px Onest, sans-serif`;
          size -= 2;
        } while (ctx.measureText(text).width > 330 && size > 22);
        ctx.fillText(text, 192, 116);
      } else {
        ctx.font = '800 110px Tektur, sans-serif';
        ctx.fillText(letter, 192, 106);
      }
      texture.needsUpdate = true;
    };

    // ---- leaning and falling ----
    // fall: one of FALLS; side: which pylon a sideways fall turns over (-1 left, 1 right).
    const gate = { group, body, draw, fall: 'forward', side: 1, falling: -1 };
    const pivotX = () => gate.side * (WIDTH / 2 + 0.2);
    const turnAboutBase = (angle) => {
      // A rotation about the bottom of one pylon instead of the middle of the base.
      const px = pivotX();
      body.rotation.set(0, 0, angle);
      body.position.set(px - px * Math.cos(angle), -px * Math.sin(angle), 0);
    };
    // fall: one of FALLS (the wall's archways only fall forward or crumble: a sideways fall would
    // go through the neighbouring archway or the parapet). side: set by the lane, outward.
    gate.reset = (fall = (china ? ['forward', 'crumble'] : FALLS)[Math.floor(Math.random() * (china ? 2 : FALLS.length))], side = Math.random() < 0.5 ? -1 : 1) => {
      gate.fall = fall;
      gate.side = side;
      gate.falling = -1;
      gate.fallAt = -1;
      body.rotation.set(0, 0, 0);
      body.position.set(0, 0, 0);
      body.scale.set(1, 1, 1);
      body.visible = true;
      panelMat.color.setRGB(1, 1, 1);
    };
    // k: how far the gate has come (0 far off … 1 at the donkey); t: a clock for the shudder.
    gate.lean = (k, t = 0) => {
      if (gate.falling >= 0) return;
      const a = LEAN[gate.fall] * easeIn(Math.min(1, k)) + Math.sin(t * 31 + gate.side) * 0.004 * k;
      if (gate.fall === 'forward') {
        body.rotation.set(a, 0, 0);
        body.position.set(0, 0, 0);
      } else if (gate.fall === 'side') turnAboutBase(-gate.side * a);
      else {
        body.rotation.set(0, 0, Math.sin(t * 23) * 0.01 * k);
        body.position.set(Math.sin(t * 37) * 0.025 * k, -a * 0.6, 0);
      }
    };
    // k: 0 … 1 through the collapse (it accelerates like a real fall).
    gate.collapse = (k) => {
      gate.falling = k;
      const e = easeIn(Math.min(1, k));
      const start = LEAN[gate.fall];
      if (gate.fall === 'forward') {
        body.rotation.set(start + (Math.PI / 2 - start) * e, 0, 0);
        body.position.set(0, -0.15 * e, 0);
      } else if (gate.fall === 'side') {
        // Stops short of flat, leaning on the rubble, so it does not cut through its neighbour.
        turnAboutBase(-gate.side * (start + (Math.PI * 0.42 - start) * e));
      } else {
        // Crumbles into a heap where it stood: it squashes down onto the road, never through it.
        body.position.set(0, 0, 0);
        body.scale.set(1 + 0.25 * e, Math.max(0.08, 1 - 0.92 * e), 1 + 0.25 * e);
        body.rotation.set(0.08 * e, 0, gate.side * 0.1 * e);
      }
      // The answer on a falling gate greys out as it goes.
      const g = 1 - 0.6 * Math.min(1, k * 2);
      panelMat.color.setRGB(g, g, g);
    };
    gate.dispose = () => {
      texture.dispose();
      panelMat.dispose();
    };
    gate.reset('forward', 1);
    return gate;
  }

  return { make, style, height: HEIGHT, dispose: () => shared.forEach((item) => item.dispose()) };
}
