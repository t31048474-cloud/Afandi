// The home page camera, keyed to scroll progress. Pure, so it can be tested without WebGL.

export const CHAPTER_COUNT = 6;

const KEYS = [
  { p: 0, position: [3.4, 1.9, -6.5], look: [0, 1.8, 0] },
  { p: 0.2, position: [6, 2.4, -1], look: [0, 1.7, -1] },
  { p: 0.45, position: [3.5, 3.6, 7], look: [0, 2, -6] },
  { p: 0.7, position: [0, 5.8, 11.5], look: [0, 2.4, -24] },
  { p: 1, position: [0, 15, 24], look: [0, 13, -120] },
];

const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export function cameraAt(progress) {
  const p = Math.min(1, Math.max(0, progress));
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = smooth((p - a.p) / (b.p - a.p));
  return { position: mix(a.position, b.position, t), look: mix(a.look, b.look, t) };
}

export function activeChapter(progress) {
  return Math.min(CHAPTER_COUNT - 1, Math.floor(Math.max(0, progress) * CHAPTER_COUNT));
}
