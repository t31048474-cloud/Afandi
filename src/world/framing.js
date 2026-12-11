// Portrait framing shared by the villa and the rooms. On a phone held upright the page lies
// over the bottom of the screen and the HUD over the top, so a view fits its things into the
// band of NDC y left free between them.
import * as THREE from 'three';

// The vertical field of view the eyes are framed for (createStage's default).
export const FOV = 42;

// The narrowest common phone (375×812 is 0.46) and the bands world.css leaves free under the
// 64 px HUD (NDC y 0.84): above the villa caption sheet (at most 470 of 812 px, NDC y 0.16)
// and above a room's page sheet (62dvh, NDC y 0.24). Keep them in step with world.css.
export const PORTRAIT_ASPECT = 0.45;
export const CAPTION_BAND = [0.2, 0.82];
export const SHEET_BAND = [0.26, 0.82];

const round3 = (v) => Math.round(v * 1000) / 1000;

// The portrait camera that shows `box` as large as it goes inside the band [lo, hi] of NDC y,
// seen along -dir (dir points from the scene to the eye). The camera is shifted down rather
// than turned: it looks along dir at a point below the box, so the box lands in the upper band.
// The pitch steepens or flattens until the eye height is within [minY, maxY].
export function fitBand(box, { aspect = PORTRAIT_ASPECT, band: [lo, hi], margin = 0.04, dir, minY = -Infinity, maxY = Infinity }) {
  const tanV = Math.tan((FOV * Math.PI) / 360);
  const centre = box.getCenter(new THREE.Vector3());
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z).sub(centre));
  const d = dir.clone().normalize();
  let best = null;
  for (let tries = 0; tries < 40; tries++) {
    const right = new THREE.Vector3(0, 1, 0).cross(d).normalize();
    const up = d.clone().cross(right);
    const rel = corners.map((c) => [c.dot(right), c.dot(up), c.dot(d)]);
    // At distance D a corner is D − rz in front of the eye; with the eye s below the centre it
    // shows at NDC y = (ry + s) / (depth · tanV). The s that fit every corner, or null.
    const shift = (D) => {
      let sLo = -Infinity;
      let sHi = Infinity;
      for (const [rx, ry, rz] of rel) {
        const depth = D - rz;
        if (depth < 0.1 || Math.abs(rx) > (1 - margin) * depth * tanV * aspect) return null;
        sLo = Math.max(sLo, lo * depth * tanV - ry);
        sHi = Math.min(sHi, hi * depth * tanV - ry);
      }
      return sLo <= sHi ? (sLo + sHi) / 2 : null;
    };
    // The fit only gets easier as the camera backs off, so the nearest distance that fits is
    // found by halving.
    let near = 0.1;
    let far = 1000;
    for (let i = 0; i < 60; i++) {
      const mid = (near + far) / 2;
      if (shift(mid) === null) near = mid;
      else far = mid;
    }
    const target = centre.clone().addScaledVector(up, -shift(far));
    const eye = target.clone().addScaledVector(d, far);
    best = { eye, target };
    if (eye.y < minY) d.y += 0.02;
    else if (eye.y > maxY) d.y -= 0.02;
    else break;
    d.normalize();
  }
  return { eye: best.eye.toArray().map(round3), target: best.target.toArray().map(round3) };
}

// On a landscape screen wider than a phone the villa caption is a 360 px sheet 16 px from the
// left edge (world.css). The façade and the cutaway keep this much of the left side free, so
// no room hides behind the sheet (the top-left subject did before).
export const CAPTION_RESERVE_PX = 392;
export const CAPTION_RESERVE_MIN_WIDTH = 641;
