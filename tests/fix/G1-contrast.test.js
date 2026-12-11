// G1: contrast on the panels the page docks on (i18n-a11y I1, I2, M3), read from world.css.
// The paper and wood panels keep their own light colours in either theme, so the focus ring
// must be set there too; the board is a dark slate in either theme.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles/world.css', 'utf8');

// The declarations of every rule with exactly this selector (phone rules too), later ones winning.
function rule(selector) {
  const decls = {};
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    if (m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim() !== selector) continue;
    for (const part of m[2].replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
      const i = part.indexOf(':');
      if (i > 0) decls[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
  }
  return decls;
}

const rgb = (hex) => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const luminance = (hex) =>
  rgb(hex)
    .map((c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a, b, t) => `#${rgb(a).map((v, i) => Math.round(v * t + rgb(b)[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}`;

const SAFFRON = '#f2b134';
const INK = '#1e1b18';
const resolve = (value) => ({ 'var(--ink)': INK, 'var(--saffron)': SAFFRON })[value] ?? value;

const PAPER = ['#fbf6ea', '#f1e8d6'];
const WOOD = ['#dcb683', '#c99a63'];
const SLATE = '#26352e';
const shared = rule(".has-world .outlet:is([data-panel='wall'], [data-panel='table'])");
const table = { ...shared, ...rule(".has-world .outlet[data-panel='table']") };
const board = rule(".has-world .outlet[data-panel='board']");

test('the focus ring keeps 3:1 on paper and wood in both themes, and on the slate', () => {
  // Without its own value a panel inherits the dark theme's saffron ring (1.3–1.7:1 here).
  const paperRing = resolve(shared['--focus-ring'] ?? SAFFRON);
  for (const bg of [...PAPER, ...WOOD]) expect(contrast(paperRing, bg), `ring on ${bg}`).toBeGreaterThanOrEqual(3);
  expect(shared['color-scheme']).toBe('light');
  // Inherited in the light theme: an ink ring on the slate (1.3:1).
  const boardRing = resolve(board['--focus-ring'] ?? INK);
  expect(contrast(boardRing, SLATE)).toBeGreaterThanOrEqual(3);
  expect(board['--focus-band']).toBe('transparent');
});

test('text on the wooden table keeps 4.5:1 down to its darkest grain', () => {
  for (const name of ['--fg', '--muted', '--link', '--accent', '--bad', '--ok', '--warn']) {
    for (const bg of WOOD) expect(contrast(table[name], bg), `${name} ${table[name]} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  }
  // White text on accent buttons still reads.
  expect(contrast(table['--accent-fg'], table['--accent'])).toBeGreaterThanOrEqual(4.5);
});

test('the caption lead keeps 4.5:1 over the darkest scene behind the sheet', () => {
  const caption = rule(".has-world .outlet[data-panel='caption']");
  const share = Number(/var\(--bg\)\s+(\d+(?:\.\d+)?)%/.exec(caption.background)?.[1]) / 100;
  // Light theme: muted on bone over a black scene; dark theme: muted on night over white.
  expect(contrast('#6b625a', mix('#f4efe6', '#000000', share))).toBeGreaterThanOrEqual(4.5);
  expect(contrast('#a8a094', mix('#0e1420', '#ffffff', share))).toBeGreaterThanOrEqual(4.5);
});
