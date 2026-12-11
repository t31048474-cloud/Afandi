#!/usr/bin/env node
// Sculpts the donkey from signed distance shapes into one smooth skinned mesh and writes
// public/models/donkey.bin. Run with `npm run model` after changing the anatomy.
//
// Faces -Z, stands on y = 0. Layout of the file: uint32 header length, JSON header, then the
// arrays named in the header, each aligned to 4 bytes.
import { writeFileSync, mkdirSync } from 'node:fs';
import { Cone, Ell, Blend, Warp, Meet, Offset, planeAt, unit, cross } from './sdf.js';
import { surfaceNets, smoothed, Local } from './mesher.js';

const GRID = 0.04;
const POWER = 7;

const smooth = (t) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};
const mid = (a, b, t = 0.5) => a.map((v, i) => v + (b[i] - v) * t);
const mirror = (p, side) => [p[0] * side, p[1], p[2]];

function frameAlong(base, tip, side) {
  const v = unit(tip.map((c, i) => c - base[i]));
  const hint = unit([side * 0.45, 0.05, -1]);
  const u = unit(cross(v, hint));
  const w = cross(u, v);
  return [u, v, w];
}

// ---------- anatomy ----------
// Proportions follow a real donkey: a long narrow head with a heavy jaw and pale muzzle,
// withers a touch above the croup, a round barrel, short erect mane, slim legs with
// clear knee, hock and fetlock, small hooves, and ears about a third of the height.
const EYE = [0.29, 2.7, -1.64];
const EAR_BASE = [0.19, 2.94, -1.26];
const EAR_TIP = [0.46, 3.72, -1.12];

const parts = {
  torso: new Blend([
    new Ell([0, 1.4, 0.08], [0.52, 0.5, 0.78]),
    { s: new Ell([0, 1.52, -0.52], [0.46, 0.55, 0.6]), k: 0.3 },
    { s: new Ell([0, 1.92, -0.62], [0.2, 0.2, 0.34]), k: 0.22 },
    { s: new Ell([0, 1.54, 0.74], [0.46, 0.5, 0.48]), k: 0.3 },
    { s: new Ell([0, 1.2, 0.12], [0.45, 0.34, 0.72]), k: 0.3 },
    { s: new Ell([0, 1.5, -1.0], [0.3, 0.36, 0.26]), k: 0.25 },
  ]),
  neck: new Blend([
    new Cone([0, 1.88, -0.86], [0, 2.52, -1.32], 0.33, 0.22),
    { s: new Cone([0, 1.62, -0.86], [0, 2.28, -1.3], 0.22, 0.16), k: 0.2 },
  ]),
  skull: new Blend([
    new Ell([0, 2.66, -1.42], [0.32, 0.32, 0.38]),
    { s: new Ell(mirror([0.19, 2.46, -1.5], 1), [0.15, 0.22, 0.3]), k: 0.12 },
    { s: new Ell(mirror([0.19, 2.46, -1.5], -1), [0.15, 0.22, 0.3]), k: 0.12 },
    { s: new Cone([0, 2.6, -1.66], [0, 2.36, -2.16], 0.24, 0.21), k: 0.2 },
    { s: new Ell([0, 2.3, -2.22], [0.25, 0.21, 0.2]), k: 0.12 },
    { s: new Ell([0, 2.12, -2.0], [0.17, 0.11, 0.24]), k: 0.1 },
    { s: new Ell(mirror([0.2, 2.84, -1.62], 1), [0.12, 0.06, 0.12]), k: 0.08 },
    { s: new Ell(mirror([0.2, 2.84, -1.62], -1), [0.12, 0.06, 0.12]), k: 0.08 },
    { s: new Ell(mirror(EYE, 1), [0.13, 0.13, 0.12]), k: 0.05, cut: true },
    { s: new Ell(mirror(EYE, -1), [0.13, 0.13, 0.12]), k: 0.05, cut: true },
    { s: new Ell([0.12, 2.36, -2.4], [0.045, 0.07, 0.05]), k: 0.02, cut: true },
    { s: new Ell([-0.12, 2.36, -2.4], [0.045, 0.07, 0.05]), k: 0.02, cut: true },
    { s: new Ell([0, 2.16, -2.22], [0.22, 0.028, 0.12]), k: 0.02, cut: true },
  ]),
  mane: new Warp(
    new Blend([
      new Cone([0, 3.08, -1.34], [0, 2.62, -1.06], 0.085, 0.1),
      { s: new Cone([0, 2.62, -1.06], [0, 2.12, -0.6], 0.1, 0.08), k: 0.04 },
      { s: new Ell([0, 3.0, -1.58], [0.09, 0.12, 0.14]), k: 0.08 },
    ]),
    (x, y, z) => 0.02 * Math.sin((y - z) * 19) * Math.cos(x * 24),
    0.03,
  ),
  tail: new Cone([0, 1.86, 1.18], [0, 1.0, 1.46], 0.06, 0.035),
  tuft: new Warp(new Ell([0, 0.78, 1.5], [0.12, 0.3, 0.12]), (x, y, z) => 0.025 * Math.sin(y * 19 + x * 7) * Math.cos(z * 15), 0.03),
};

const earShapes = {};
const earCups = {};
for (const side of [1, -1]) {
  const base = mirror(EAR_BASE, side);
  const tip = mirror(EAR_TIP, side);
  const axes = frameAlong(base, tip, side);
  const centre = mid(base, tip, 0.52);
  earShapes[side] = new Blend([
    new Ell(centre, [0.16, 0.54, 0.08], axes),
    { s: new Cone(base, mid(base, tip, 0.25), 0.1, 0.125), k: 0.08 },
  ]);
  earCups[side] = new Ell(centre.map((c, i) => c + axes[2][i] * 0.07), [0.1, 0.44, 0.065], axes);
}

function leg(hip, joint, ankle, foot, side, rUp, rJoint, hind) {
  const h = mirror(hip, side), j = mirror(joint, side), a = mirror(ankle, side), f = mirror(foot, side);
  return {
    upper: new Blend([new Cone(h, j, rUp, rJoint), { s: new Ell(j, [rJoint * 1.1, rJoint * 1.3, rJoint * 1.25]), k: 0.05 }]),
    lower: new Blend([
      new Cone(j, a, rJoint * 0.78, 0.075),
      { s: new Ell(a, [0.095, 0.1, 0.1]), k: 0.03 },
      { s: new Cone(a, f, 0.09, hind ? 0.13 : 0.135), k: 0.03 },
    ]),
    joints: { h, j, a, f },
  };
}

const legs = {
  FL: leg([0.25, 1.45, -0.66], [0.24, 0.78, -0.72], [0.24, 0.2, -0.7], [0.24, 0.05, -0.74], 1, 0.21, 0.1, false),
  FR: leg([0.25, 1.45, -0.66], [0.24, 0.78, -0.72], [0.24, 0.2, -0.7], [0.24, 0.05, -0.74], -1, 0.21, 0.1, false),
  HL: leg([0.28, 1.46, 0.7], [0.28, 0.8, 0.98], [0.27, 0.2, 0.8], [0.27, 0.05, 0.76], 1, 0.27, 0.11, true),
  HR: leg([0.28, 1.46, 0.7], [0.28, 0.8, 0.98], [0.27, 0.2, 0.8], [0.27, 0.05, 0.76], -1, 0.27, 0.11, true),
};

const fuse = (...items) => new Blend(items);
const body = new Meet(
  fuse(
    parts.torso,
    { s: parts.neck, k: 0.3 },
    { s: parts.skull, k: 0.2 },
    ...Object.values(legs).flatMap((l) => [{ s: l.upper, k: 0.22 }, { s: l.lower, k: 0.06 }]),
    { s: parts.mane, k: 0.035 },
    { s: earShapes[1], k: 0.09 },
    { s: earShapes[-1], k: 0.09 },
    { s: earCups[1], k: 0.04, cut: true },
    { s: earCups[-1], k: 0.04, cut: true },
    { s: parts.tail, k: 0.1 },
    { s: parts.tuft, k: 0.07 },
  ),
  planeAt([0, -1, 0], [0, 0, 0]),
  0.012,
);

// ---------- skeleton ----------
const bone = (name, parent, a, b, rho, side = 0) => ({ name, parent, a, b, rho, side });
const J = legs;
const BONES = [
  bone('hips', -1, [0, 1.5, 0.15], [0, 1.5, 0.95], 0.56),
  bone('spine', 0, [0, 1.46, 0.15], [0, 1.46, -0.65], 0.56),
  bone('neck', 1, [0, 1.86, -0.86], [0, 2.48, -1.3], 0.3),
  bone('head', 2, [0, 2.5, -1.3], [0, 2.3, -2.2], 0.44),
  bone('earL', 3, EAR_BASE, EAR_TIP, 0.13, 1),
  bone('earR', 3, mirror(EAR_BASE, -1), mirror(EAR_TIP, -1), 0.13, -1),
  bone('tailA', 0, [0, 1.84, 1.2], [0, 1.4, 1.36], 0.09),
  bone('tailB', 6, [0, 1.4, 1.36], [0, 0.56, 1.5], 0.14),
  bone('upFL', 1, J.FL.joints.h, J.FL.joints.j, 0.24, 1),
  bone('loFL', 8, J.FL.joints.j, J.FL.joints.f, 0.13, 1),
  bone('upFR', 1, J.FR.joints.h, J.FR.joints.j, 0.24, -1),
  bone('loFR', 10, J.FR.joints.j, J.FR.joints.f, 0.13, -1),
  bone('upHL', 0, J.HL.joints.h, J.HL.joints.j, 0.3, 1),
  bone('loHL', 12, J.HL.joints.j, J.HL.joints.f, 0.13, 1),
  bone('upHR', 0, J.HR.joints.h, J.HR.joints.j, 0.3, -1),
  bone('loHR', 14, J.HR.joints.j, J.HR.joints.f, 0.13, -1),
];

function segDistance({ a, b }, x, y, z) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t);
}

function skin(pos) {
  const n = pos.length / 3;
  const joints = new Uint8Array(n * 4);
  const weights = new Uint8Array(n * 4);
  const score = new Float64Array(BONES.length);
  const earTop = EAR_BASE[1] - 0.06;
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    BONES.forEach((b, i) => {
      if (b.side && x * b.side < -0.02) return void (score[i] = 0);
      score[i] = (b.rho / Math.max(segDistance(b, x, y, z), 0.01)) ** POWER;
    });
    // Ears ride only their own bone above the skull; the mane on the neck must not follow them.
    if (y < earTop) score[4] = score[5] = 0;
    else if (Math.abs(x) < 0.09) score[4] = score[5] = 0;
    if (y > earTop + 0.14 && Math.abs(x) >= 0.12) {
      const side = x > 0 ? 4 : 5;
      score.fill(0);
      score[side] = 1;
    }
    const order = [...score.keys()].sort((a, b) => score[b] - score[a]).slice(0, 4);
    const sum = order.reduce((s, i) => s + score[i], 0) || 1;
    let left = 255;
    order.forEach((i, slot) => {
      const w = slot === 3 ? left : Math.round((score[i] / sum) * 255);
      joints[v * 4 + slot] = i;
      weights[v * 4 + slot] = Math.min(w, left);
      left -= weights[v * 4 + slot];
    });
  }
  return { joints, weights };
}

// ---------- surface data ----------
function surfaceData(mesh, field) {
  const { pos, nor } = mesh;
  const n = pos.length / 3;
  const CHANNELS = 7; // belly, muzzle, eye ring, ear inside, mane, hoof, ambient occlusion
  const data = new Uint8Array(n * CHANNELS);
  const torsoNear = new Offset(parts.torso, 0.09);
  const dist = (x, y, z, p) => Math.hypot(x - p[0], y - p[1], z - p[2]);
  const hair = new Blend([parts.mane, parts.tuft]);

  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2];
    const belly = smooth((1.2 - y + nz * 0) / 0.26) * (torsoNear.at(x, y, z) < 0 ? 1 : 0);
    const muzzle = y > 1.9 ? smooth((-1.74 - z) / 0.17) : 0;
    const ring = 1 - smooth((Math.min(dist(x, y, z, mirror(EYE, 1)), dist(x, y, z, mirror(EYE, -1))) - 0.15) / 0.07);
    const cup = Math.min(earCups[1].at(x, y, z), earCups[-1].at(x, y, z));
    const earIn = 1 - smooth(cup / 0.035);
    const mane = 1 - smooth((hair.at(x, y, z) - 0.004) / 0.03);
    const hoof = smooth((0.235 - y) / 0.05);

    // Ambient occlusion from the field: walk out along the normal and see how fast space opens up.
    let occ = 0;
    for (let i = 1; i <= 5; i++) {
      const d = i * 0.07;
      occ += (d - field.at(x + nx * d, y + ny * d, z + nz * d)) / 2 ** i;
    }
    const ao = Math.max(0.28, Math.min(1, 1 - occ * 1.5));

    [belly, muzzle, ring, earIn, mane, hoof, ao].forEach((value, c) => {
      data[v * CHANNELS + c] = Math.round(Math.max(0, Math.min(1, value)) * 255);
    });
  }
  return { data, channels: CHANNELS };
}

// ---------- output ----------
function write(path, header, arrays) {
  const pad = (n) => (4 - (n % 4)) % 4;
  let offset = 0;
  const entries = {};
  for (const [name, array] of Object.entries(arrays)) {
    entries[name] = { type: array.constructor.name, offset, length: array.length };
    offset += array.byteLength + pad(array.byteLength);
  }
  const json = Buffer.from(JSON.stringify({ ...header, arrays: entries }));
  const jsonPad = pad(json.length);
  const out = Buffer.alloc(4 + json.length + jsonPad + offset, 0);
  out.writeUInt32LE(json.length + jsonPad, 0);
  json.copy(out, 4);
  out.fill(0x20, 4 + json.length, 4 + json.length + jsonPad);
  const start = 4 + json.length + jsonPad;
  for (const [name, array] of Object.entries(arrays)) {
    Buffer.from(array.buffer, array.byteOffset, array.byteLength).copy(out, start + entries[name].offset);
  }
  writeFileSync(path, out);
  return out.length;
}

const started = Date.now();
const raw = surfaceNets(body, [-1.1, -0.05, -2.5], [1.1, 3.9, 2.1], GRID);
const mesh = smoothed(raw, 1);
const field = new Local(body, GRID * 6);
const { joints, weights } = skin(mesh.pos);
const { data, channels } = surfaceData(mesh, field);

const SCALE = 8192;
const position = Int16Array.from(mesh.pos, (v) => Math.round(v * SCALE));
const normal = Int16Array.from(mesh.nor, (v) => Math.round(v * 32767));
const index = mesh.pos.length / 3 < 65536 ? Uint16Array.from(mesh.idx) : mesh.idx;

mkdirSync('public/models', { recursive: true });
const bytes = write(
  'public/models/donkey.bin',
  {
    scale: SCALE,
    channels,
    bones: BONES.map(({ name, parent, a }) => ({ name, parent, pos: a })),
    eye: EYE,
  },
  { position, normal, data, joints, weights, index },
);
console.log(
  `donkey: ${mesh.pos.length / 3} vertices, ${mesh.idx.length / 3} triangles, ${(bytes / 1024).toFixed(0)} kB, ${Date.now() - started} ms`,
);
