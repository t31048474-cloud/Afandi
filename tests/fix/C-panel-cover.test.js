// G3 review minor 1: the scene hides what the page covers (the board's chalk title, the
// tablet's own title) only while the page really sits on that surface. On a phone a docked
// page is a bottom sheet below the scene, and a surface too small to hold the page leaves it
// free beside the scene; there the 3D board must keep its title.
import { test, expect, vi, beforeEach } from 'vitest';
import { attachPanel, detachPanel, SHEET_QUERY } from '../../src/world/panel.js';
import { placeFor } from '../../src/world/places.js';

const T = 'mat.alg.lin-eq';
const theory = placeFor(`/s/matematika/${T}/theory`);
const big = { left: 300, top: 90, width: 700, height: 540 };
const small = { left: 600, top: 300, width: 200, height: 120 };

function fakeWin({ width = 1280, height = 720, phone = false } = {}) {
  const listeners = new Map();
  return {
    innerWidth: width,
    innerHeight: height,
    // A docked page is a sheet on phones and on portrait screens (G1 round 3: where the camera
    // takes its portrait eye); panel.js asks with SHEET_QUERY, the same query as world.css.
    matchMedia: (query) => ({ matches: query === SHEET_QUERY && (phone || width <= 640 || width < height), media: query }),
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    fire: (type) => listeners.get(type)?.(),
  };
}

function fakeWorld(rect) {
  return { place: theory, anchorRect: () => rect, onSettled: () => () => {}, cover: vi.fn() };
}

const page = () => {
  const outlet = document.createElement('main');
  outlet.innerHTML = '<section class="view"><h1>Theory</h1><p>Text</p></section>';
  document.body.append(outlet);
  return outlet;
};

beforeEach(() => {
  document.body.innerHTML = '';
});

test('docked on the board on a wide screen, the page tells the scene it covers the board', () => {
  const world = fakeWorld(big);
  const outlet = page();
  attachPanel(outlet, world, theory, { win: fakeWin() });
  expect(outlet.dataset.dock).toBe('docked');
  expect(world.cover).toHaveBeenLastCalledWith('board');
  detachPanel(outlet);
});

test('on a phone the docked page is a sheet below the board, so the board keeps its title', () => {
  const world = fakeWorld(big);
  const outlet = page();
  attachPanel(outlet, world, theory, { win: fakeWin({ width: 375, height: 812, phone: true }) });
  expect(world.cover).toHaveBeenLastCalledWith(null);
  expect(world.cover).not.toHaveBeenCalledWith('board');
  detachPanel(outlet);
});

test('on a portrait tablet the docked page is a sheet below the board too, so the board keeps its title', () => {
  const world = fakeWorld(big);
  const outlet = page();
  attachPanel(outlet, world, theory, { win: fakeWin({ width: 1024, height: 1366 }) });
  expect(outlet.dataset.dock).toBe('docked');
  expect(world.cover).toHaveBeenLastCalledWith(null);
  expect(world.cover).not.toHaveBeenCalledWith('board');
  detachPanel(outlet);
});

test('a surface too small for the page leaves it free and the board uncovered', () => {
  const world = fakeWorld(small);
  const outlet = page();
  attachPanel(outlet, world, theory, { win: fakeWin() });
  expect(outlet.dataset.dock).toBe('free');
  expect(world.cover).toHaveBeenLastCalledWith(null);
  detachPanel(outlet);
});

test('turning a tablet so the page no longer fits uncovers the board, and back covers it', () => {
  let rect = big;
  const world = { ...fakeWorld(big), anchorRect: () => rect };
  const win = fakeWin();
  const outlet = page();
  attachPanel(outlet, world, theory, { win });
  expect(world.cover).toHaveBeenLastCalledWith('board');
  rect = small;
  win.fire('resize');
  expect(world.cover).toHaveBeenLastCalledWith(null);
  rect = big;
  win.fire('resize');
  expect(world.cover).toHaveBeenLastCalledWith('board');
  detachPanel(outlet);
});

test('villa captions never cover a surface', () => {
  const world = fakeWorld(big);
  const outlet = page();
  attachPanel(outlet, world, placeFor('/'), { win: fakeWin() });
  expect(world.cover).not.toHaveBeenCalledWith('caption');
  expect(world.cover).not.toHaveBeenCalledWith(expect.any(String));
});
