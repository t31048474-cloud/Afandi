// Docks the page (the router's outlet) on the surface the camera looks at: the board, the
// tablet, a wall or a table get the anchor's rectangle on screen as --panel-x/-y/-w/-h once the
// flight has settled (and again on resize). The villa views get a caption sheet instead: the
// heading, lead and main button, and a toggle that opens the whole page, so the story and the
// subject list stay reachable from the keyboard and for screen readers.
import { h } from '../ui/dom.js';
import { panelFor, samePlace } from './places.js';

const VARS = ['--panel-x', '--panel-y', '--panel-w', '--panel-h'];
const EDGE = 8;
// Smaller than this (the far wall seen from the room overview), the page is unreadable on the
// surface and stays free on screen, beside the scene.
const MIN_W = 420;
const MIN_H = 280;
// Where world.css lays every page out as a sheet below the scene: phones, and every screen taller
// than wide, where director.js frames the scene above a sheet (its portrait eye, aspect < 1).
// The media query there must be exactly this (tests/fix/G1-layout.test.js checks it).
export const SHEET_QUERY = '(max-width: 640px), (aspect-ratio < 1/1)';
// A flight that never settles (a stalled scene) must not hide the page for long.
const FALLBACK_MS = 2500;
// The main buttons are links (home's "Straight to the game" and "Start"); a page's own form
// buttons stay in the full list (the riddle's Check). The error page's Reload is its only way
// on, so it stays too.
const KEEP = ['h1', '.eyebrow', '.lead', '.view-error .btn-primary'];
const MAIN = 'a.btn-primary';
const cleanups = new WeakMap();

// Some surfaces are smaller on screen than their pages need: the tablet on the desk (the olympiad collection, homework) and the blackboard (theory). The
// page grows round the surface's middle to at least this size, as far as the screen allows,
// clear of the HUD above (64 px) and the compass below (104 px).
const COMFORT = {
  garage: { podium: { w: 640, h: 560 } },
  room: { tablet: { w: 820, h: 520 }, board: { w: 900, h: 520 } },
};
const HALF = new Set(['room:overview', 'garage:podium']);
const TOP_CLEAR = 64;
const BOTTOM_CLEAR = 104;

export function grow(rect, place, win) {
  const want = COMFORT[place?.scene]?.[place?.view];
  if (!rect || !want) return rect;
  const vw = win.innerWidth || 0;
  const vh = win.innerHeight || 0;
  const w = Math.max(rect.w, Math.min(want.w, vw - 2 * EDGE));
  const hgt = Math.max(rect.h, Math.min(want.h, vh - TOP_CLEAR - BOTTOM_CLEAR));
  // Big enough already: the page stays exactly on its surface.
  if (w === rect.w && hgt === rect.h) return rect;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const x = clamp(rect.x + rect.w / 2 - w / 2, EDGE, Math.max(EDGE, vw - EDGE - w));
  const y = clamp(rect.y + rect.h / 2 - hgt / 2, TOP_CLEAR, Math.max(TOP_CLEAR, vh - BOTTOM_CLEAR - hgt));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hgt) };
}

const fit = (rect, win) => {
  if (!rect) return null;
  const x0 = Math.max(rect.left, EDGE);
  const y0 = Math.max(rect.top, EDGE);
  const x1 = Math.min(rect.left + rect.width, (win.innerWidth || 0) - EDGE);
  const y1 = Math.min(rect.top + rect.height, (win.innerHeight || 0) - EDGE);
  if (x1 - x0 < MIN_W || y1 - y0 < MIN_H) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
};

// The caption's bar sits inside the page, after the part it keeps.
const bars = (outlet) => [...outlet.querySelectorAll('.world-bar')];

export function detachPanel(outlet) {
  cleanups.get(outlet)?.();
  cleanups.delete(outlet);
  for (const name of VARS) outlet.style.removeProperty(name);
  for (const key of ['panel', 'dock', 'sheet', 'scene', 'lenisPrevent']) delete outlet.dataset[key];
  // A page's own back button lent to the bar goes home to the top of its page first.
  const view = outlet.querySelector('.view');
  for (const back of outlet.querySelectorAll('.world-bar > .back-link')) view?.prepend(back);
  bars(outlet).forEach((el) => el.remove());
  outlet.querySelectorAll('[data-caption-hide]').forEach((el) => el.removeAttribute('data-caption-hide'));
}

// The first main button and the main buttons beside it (one row of actions), not the repeat
// of a button further down the page.
function mainButtons(outlet) {
  const first = outlet.querySelector(MAIN);
  return first ? [...first.parentElement.children].filter((el) => el.matches(MAIN)) : [];
}

// Collapsed, the caption hides everything but the heading, the eyebrow, the lead and the main
// buttons (and what holds them). Returns what the toggle goes after: the block holding the last
// kept element, so the part the toggle opens follows it in the tab order. Null: nothing hidden.
function markCaption(outlet) {
  const keep = [...KEEP.map((sel) => outlet.querySelector(sel)), ...mainButtons(outlet)].filter(Boolean);
  if (!keep.length) return null;
  const holders = new Set();
  for (const el of keep) for (let p = el.parentElement; p && p !== outlet; p = p.parentElement) holders.add(p);
  let hidden = 0;
  const walk = (parent) => {
    for (const child of parent.children) {
      if (keep.includes(child)) continue;
      if (holders.has(child)) walk(child);
      else {
        child.setAttribute('data-caption-hide', '');
        hidden += 1;
      }
    }
  };
  walk(outlet);
  if (!hidden) return null;
  const last = keep.reduce((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? b : a));
  let common = keep[0].parentElement;
  while (common !== outlet && !keep.every((el) => common.contains(el))) common = common.parentElement;
  let after = last;
  while (after.parentElement !== common) after = after.parentElement;
  return after;
}

// refresh: the same page drawn again (a language switch), so an opened sheet stays open.
// initial: 'flying' hides a new page until the camera has arrived; 'free' keeps a page that is
// already on screen (the world joined it late) visible beside the scene until it can dock.
// open: a caption starts open, for a page the pupil is already using (a late world).
export function attachPanel(outlet, world, place, { i18n, win = window, refresh = false, initial = 'flying', open = false } = {}) {
  const wasOpen = refresh && outlet.dataset.sheet === 'open';
  detachPanel(outlet);
  const kind = panelFor(place.view);
  outlet.dataset.panel = kind;
  outlet.dataset.scene = place.scene;
  if (kind === 'none') return;
  // The panel scrolls on its own; Lenis leaves wheel and touch inside it alone.
  outlet.dataset.lenisPrevent = '';
  if (!outlet.id) outlet.id = 'outlet';
  const t = (key) => (typeof i18n?.t === 'function' ? i18n.t(key) : key);

  if (kind === 'caption') {
    // A sheet that opens by itself (the sign-up form) is the whole page: nothing to fold away.
    if (place.sheet === 'open') {
      outlet.dataset.sheet = 'open';
      return;
    }
    const after = markCaption(outlet);
    if (!after) {
      outlet.dataset.sheet = 'open';
      return;
    }
    const toggle = h('button', { type: 'button', class: 'btn world-toggle', aria: { controls: outlet.id } });
    const setOpen = (open) => {
      outlet.dataset.sheet = open ? 'open' : 'closed';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.textContent = t(open ? 'world.hideList' : 'world.showList');
    };
    toggle.addEventListener('click', () => setOpen(outlet.dataset.sheet !== 'open'));
    setOpen(wasOpen || open);
    after.after(h('div', { class: 'world-bar' }, toggle));
    return;
  }

  if (place.scene !== 'villa') {
    // The page's own way back (to the topic, to the subject) leads the bar, as a real button;
    // "To the villa" follows it.
    const own = outlet.querySelector('.view > .back-link');
    const bar = h('div', { class: 'world-bar' }, own, h('a', { class: 'world-back', href: '/subjects' }, t('world.backToVilla')));
    outlet.prepend(bar);
  }

  // The lesson menu is not docked on a surface: once the camera is in the room it stands in the
  // middle of the screen, as large as the screen allows (world.css), over the dimmed room. The
  // subject's trail and the garage shop take the right half of a wide screen instead of a small
  // board on the wall (on a phone every page is a sheet anyway).
  const half = HALF.has(`${place.scene}:${place.view}`);
  if (kind === 'lesson' || half) {
    const dock = half ? 'half' : 'center';
    const centre = () => {
      outlet.dataset.dock = dock;
      world?.cover?.(half ? kind : null);
    };
    outlet.dataset.dock = initial === 'free' ? dock : 'flying';
    const timer = win.setTimeout(centre, FALLBACK_MS);
    const off = world?.onSettled?.((settled) => {
      if (!samePlace(settled, place)) return;
      win.clearTimeout(timer);
      centre();
    });
    if (samePlace(world?.place, place)) {
      win.clearTimeout(timer);
      centre();
    }
    cleanups.set(outlet, () => {
      off?.();
      win.clearTimeout(timer);
    });
    return;
  }

  const update = () => {
    const rect = grow(fit(world?.anchorRect?.(place.view) ?? null, win), place, win);
    if (!rect) {
      for (const name of VARS) outlet.style.removeProperty(name);
      outlet.dataset.dock = 'free';
      world?.cover?.(null);
      return;
    }
    outlet.style.setProperty('--panel-x', `${rect.x}px`);
    outlet.style.setProperty('--panel-y', `${rect.y}px`);
    outlet.style.setProperty('--panel-w', `${rect.w}px`);
    outlet.style.setProperty('--panel-h', `${rect.h}px`);
    outlet.dataset.dock = 'docked';
    // The scene hides what the page covers; a sheet below it covers nothing.
    world?.cover?.(win.matchMedia?.(SHEET_QUERY)?.matches ? null : kind);
  };
  outlet.dataset.dock = initial === 'free' ? 'free' : 'flying';
  const timer = win.setTimeout(() => {
    if (outlet.dataset.dock === 'flying') outlet.dataset.dock = 'free';
  }, FALLBACK_MS);
  const off = world?.onSettled?.((settled) => {
    if (!samePlace(settled, place)) return;
    win.clearTimeout(timer);
    update();
  });
  // The camera sets off before the page loads, so it may already rest there.
  if (samePlace(world?.place, place)) {
    win.clearTimeout(timer);
    update();
  }
  const onResize = () => {
    if (outlet.dataset.dock !== 'flying') update();
  };
  win.addEventListener('resize', onResize);
  cleanups.set(outlet, () => {
    off?.();
    win.clearTimeout(timer);
    win.removeEventListener('resize', onResize);
  });
}
