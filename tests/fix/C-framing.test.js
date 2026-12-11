// The shared portrait framing: whatever fitBand frames lands inside the band left free by the
// page sheet and the HUD, within the screen's width, and the eye keeps to its height limits.
import { test, expect } from 'vitest';
import * as THREE from 'three';
import { fitBand, FOV, PORTRAIT_ASPECT, CAPTION_BAND, SHEET_BAND } from '../../src/world/framing.js';

function project(box, { eye, target }, aspect) {
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.05, 3000);
  camera.position.set(...eye);
  camera.lookAt(new THREE.Vector3(...target));
  camera.updateMatrixWorld(true);
  const out = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) out.push(new THREE.Vector3(x, y, z).project(camera));
  return out;
}

const house = new THREE.Box3(new THREE.Vector3(-9, 0, -3), new THREE.Vector3(9, 12, 5));
const board = new THREE.Box3(new THREE.Vector3(-1.8, 1.2, -1.9), new THREE.Vector3(1.8, 3.2, -1.7));

test.each([
  ['the villa above the caption sheet', house, CAPTION_BAND, new THREE.Vector3(0, 0.3, 1), {}],
  ['a room board above the page sheet', board, SHEET_BAND, new THREE.Vector3(0, 0.3, 1), { minY: 1.4, maxY: 3.3 }],
])('%s fits the band and the width', (_, box, band, dir, limits) => {
  const pose = fitBand(box, { band, dir, ...limits });
  const ndc = project(box, pose, PORTRAIT_ASPECT);
  const [lo, hi] = band;
  for (const p of ndc) {
    expect(p.y).toBeGreaterThanOrEqual(lo - 1e-3);
    expect(p.y).toBeLessThanOrEqual(hi + 1e-3);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(0.96 + 1e-3);
  }
  // As large as it goes: the box touches one edge of the band or the screen's side.
  const ys = ndc.map((p) => p.y);
  const xs = ndc.map((p) => Math.abs(p.x));
  const touches = Math.abs(Math.min(...ys) - lo) < 0.02 || Math.abs(Math.max(...ys) - hi) < 0.02 || Math.abs(Math.max(...xs) - 0.96) < 0.02;
  expect(touches).toBe(true);
  if (limits.minY !== undefined) {
    expect(pose.eye[1]).toBeGreaterThanOrEqual(limits.minY - 0.03);
    expect(pose.eye[1]).toBeLessThanOrEqual(limits.maxY + 0.03);
  }
});

test('a pitch that would put the eye too low steepens until it stands at minY', () => {
  const flat = fitBand(board, { band: SHEET_BAND, dir: new THREE.Vector3(0, 0, 1) });
  const raised = fitBand(board, { band: SHEET_BAND, dir: new THREE.Vector3(0, 0, 1), minY: flat.eye[1] + 1 });
  expect(raised.eye[1]).toBeGreaterThanOrEqual(flat.eye[1] + 1 - 0.03);
});
