// Camera poses for places and the flights between them. A pose is { position, target } as
// [x, y, z] arrays in world space. The flight is stepped by the world's frame loop; the last
// fly() wins and the one it replaces reports that it did not arrive.
import * as THREE from 'three';
import { CAPTION_RESERVE_PX, CAPTION_RESERVE_MIN_WIDTH } from './framing.js';

export const FLIGHT_SECONDS = 0.9;
const FOV = 42;

export const ease = (t) => {
  const k = Math.min(1, Math.max(0, t));
  return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
};

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export const lerpPose = (a, b, t) => ({ position: mix(a.position, b.position, t), target: mix(a.target, b.target, t) });

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const samePose = (a, b) => distance(a.position, b.position) < 1e-4 && distance(a.target, b.target) < 1e-4;

// The camera for a place: from the anchor's eye (in its builder group's space) at the anchor.
// A portrait screen takes eyePortrait, looking at targetPortrait when there is one (both in the
// group's space, fitted by the builder for a phone, the scene between the HUD and the bottom
// sheet), so neither is changed here. Otherwise userData.frame pulls the eye back along its own
// line until the frame fits the narrower view.
//
// An anchor with userData.reserveLeft (the villa's façade and cutaway) keeps the caption sheet's
// strip on the left free on a landscape screen: the frame fits the rest of the width, and the
// eye and its target slide left together so the house sits in the middle of what is left.
export function poseFor(place, anchors, { aspect = 16 / 9, fov = FOV, width = 0 } = {}) {
  const anchor = anchors?.[place?.view];
  const data = anchor?.userData ?? {};
  const portrait = aspect < 1 && Array.isArray(data.eyePortrait);
  const local = portrait ? data.eyePortrait : data.eye;
  if (!anchor || !Array.isArray(local)) return null;
  anchor.updateWorldMatrix?.(true, false);
  const toWorld = (point) => {
    const v = new THREE.Vector3(...point);
    return anchor.parent ? anchor.parent.localToWorld(v) : v;
  };
  const target = portrait && Array.isArray(data.targetPortrait) ? toWorld(data.targetPortrait) : anchor.getWorldPosition(new THREE.Vector3());
  const eye = toWorld(local);
  const frame = data.frame;
  if (frame && !portrait) {
    const tanV = Math.tan(((fov / 2) * Math.PI) / 180);
    const reserve = data.reserveLeft && width >= CAPTION_RESERVE_MIN_WIDTH ? Math.min(0.45, CAPTION_RESERVE_PX / width) : 0;
    const usable = aspect * (1 - reserve);
    const need = Math.max(frame.width / 2 / (tanV * usable), frame.height / 2 / tanV);
    const offset = eye.clone().sub(target);
    if (offset.length() > 1e-6 && offset.length() < need) eye.copy(target).addScaledVector(offset.normalize(), need);
    if (reserve > 0) {
      // The middle of the free part is `reserve` right of the screen's middle in NDC x: the
      // camera slides that far left, in world units at the target's distance.
      const back = eye.clone().sub(target);
      const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
      const shift = reserve * back.length() * tanV * aspect;
      eye.addScaledVector(right, -shift);
      target.addScaledVector(right, -shift);
    }
  }
  return { position: eye.toArray(), target: target.toArray() };
}

// open: a number carried along the flight (the villa's façade, 0 closed … 1 open).
export function createDirector({ duration = FLIGHT_SECONDS, instant = false } = {}) {
  let pose = null;
  let open = 0;
  let flight = null;

  const end = (arrived) => {
    const f = flight;
    flight = null;
    f?.resolve(arrived);
  };

  return {
    get pose() {
      return pose;
    },
    get open() {
      return open;
    },
    get flying() {
      return Boolean(flight);
    },
    cut(to, toOpen = open) {
      end(false);
      pose = { position: [...to.position], target: [...to.target] };
      open = toOpen;
    },
    // Resolves true on arrival, false when a newer fly() or cut() replaced it.
    fly(to, toOpen = open) {
      end(false);
      if (instant || !pose || (samePose(pose, to) && open === toOpen)) {
        pose = { position: [...to.position], target: [...to.target] };
        open = toOpen;
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        flight = { from: pose, to, fromOpen: open, toOpen, t: 0, resolve };
      });
    },
    // Advances the flight; returns true while the camera moved this frame.
    step(dt) {
      if (!flight) return false;
      flight.t = Math.min(1, flight.t + Math.max(0, dt) / duration);
      const k = flight.t >= 1 - 1e-6 ? 1 : ease(flight.t);
      pose = lerpPose(flight.from, flight.to, k);
      open = flight.fromOpen + (flight.toOpen - flight.fromOpen) * k;
      if (k === 1) end(true);
      return true;
    },
    stop() {
      end(false);
    },
  };
}
