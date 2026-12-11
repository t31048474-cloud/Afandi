// Fictional rivals for the demo rating and mock olympiad until a server exists.

const NAMES = ['Aziza', 'Bekzod', 'Dilnoza', 'Jasur', 'Kamola', 'Laziz', 'Madina', 'Nodir', 'Oysha', 'Rustam', 'Sevara', 'Temur', 'Umida', 'Shaxzod', 'Zarina'];
const EPOCH = Date.UTC(2026, 0, 1);

export function demoRivals(day) {
  const [y, m, d] = day.split('-').map(Number);
  const days = Math.max(0, Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86400000));
  return NAMES.map((name, i) => ({
    name,
    points: 120 + i * 37 + days * (2 + ((i * 7) % 5)),
  }));
}

// Rival scores out of `total` for one week: stable, spread around the middle.
export function mockRivals(week, total) {
  let seed = 0;
  for (const ch of week) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  return NAMES.map((_, i) => {
    const value = ((seed + i * 2654435761) >>> 0) % 1000;
    return Math.round(((value / 1000) * 0.75 + 0.1) * total);
  });
}
