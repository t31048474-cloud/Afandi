// What each skin does beyond its palette: painted patterns, ear shape, eyes, surface.
// paint(x, y, z) runs per vertex in model space and returns a hex colour or null.
import { PALETTES } from './palettes.js';

const dorsalStripe = (colour) => (x, y, z) => {
  const back = Math.abs(x) < 0.07 && y > 1.86 && z > -0.75;
  const cross = Math.abs(z + 0.5) < 0.07 && y > 1.72;
  return back || cross ? colour : null;
};

const tiles = (x, y, z) => {
  if (y < 0.5 || y > 2.1) return null;
  const a = Math.sin(z * 12) * Math.sin((y + Math.abs(x)) * 12);
  if (a > 0.62) return 0xf2b134;
  if (a < -0.62) return 0x2ba3a0;
  return Math.abs(a) < 0.06 ? 0xf4efe6 : null;
};

const SPECIAL = {
  oddiy: { paint: dorsalStripe(0x55555c) },
  afandi: { paint: dorsalStripe(0x5e4630) },
  shrek: { paint: dorsalStripe(0x4c4e54), eyes: { size: 1.4 } },
  yuliy: { eyes: { size: 1.1 } },
  samarqand: { paint: tiles, surface: { roughness: 0.32, fur: false } },
  kosmo: { surface: { roughness: 0.45, fur: false } },
  kiber: {
    paint: (x, y, z) => {
      const band = Math.abs(((y * 3 + z) % 1 + 1) % 1 - 0.5) < 0.03;
      return band && y > 0.4 && y < 2.2 ? 0x00e5ff : null;
    },
    glow: (hex) => (hex === 0x00e5ff ? 1 : 0),
    eyes: { iris: 0xff2bd6, glow: true },
    surface: { roughness: 0.35, fur: false },
  },
  oltin: { surface: { roughness: 0.26, metalness: 0.95, fur: false } },
  ia: {
    paint: dorsalStripe(0x565d70),
    ears: { droop: 1.25, spread: 0.5 },
    eyes: { lid: 0.52 },
  },
  bremen: { paint: dorsalStripe(0x655e55) },
  ogr: {
    ears: { scale: [1.2, 0.42, 1.2] },
    paint: (x, y) => (y > 0.92 && y < 1.34 ? 0x7a5a34 : null),
  },
  pikachu: {
    paint: (x, y, z) => {
      if (y > 3.28 && Math.abs(x) > 0.1) return 0x1f1e1d;
      const onBack = y > 1.82 && z > 0.05 && z < 1.05;
      return onBack && Math.sin(z * 9) > 0.5 ? 0x9a6a1e : null;
    },
    eyes: { size: 1.15, iris: 0x1f1a14 },
  },
  stich: { ears: { scale: [1.75, 0.82, 1] }, eyes: { size: 1.3, iris: 0x14182a } },
  cheburashka: { ears: { scale: [2.7, 0.56, 1.3], spread: 0.55 }, eyes: { size: 1.35, iris: 0x2a1a10 } },
  kot: {
    paint: (x, y, z) => {
      if (y < 0.62) return 0x1c1a18;
      return y > 1.3 && Math.sin(z * 11 + x * 3) > 0.74 ? 0xb65f14 : null;
    },
    eyes: { size: 1.3, iris: 0x2f6b33 },
  },
  luntik: { eyes: { size: 1.35, iris: 0x3a2a70 } },
  minion: {
    paint: (x, y, z) => {
      if (y < 1.22) return y < 0.25 ? 0x24241f : 0x3d6db5;
      const strap = Math.abs(Math.abs(x) - 0.26) < 0.05 && y < 1.92 && z < -0.3;
      return strap ? 0x3d6db5 : null;
    },
    surface: { fur: false, roughness: 0.55 },
  },
  panda: {
    paint: (x, y, z) => {
      if (y < 1.16 || (z < -0.34 && z > -0.84 && y < 2.1)) return 0x1f1e1d;
      return null;
    },
  },
};

export function skinFor(id) {
  const palette = PALETTES[id] ?? PALETTES.oddiy;
  return { id, palette, ...(SPECIAL[id] ?? {}) };
}
