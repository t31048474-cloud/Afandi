// G1: the router announces a page before it loads (spec I2 / world I1), the sign-up guard and
// old addresses keep the query (world M7), and the panel docks at once on a settled place.
import { test, expect, vi, beforeEach, describe } from 'vitest';
import { createRouter } from '../../src/router.js';
import { legacyRedirect, requireProfile } from '../../src/main.js';
import { attachPanel } from '../../src/world/panel.js';
import { placeFor } from '../../src/world/places.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const view = (text) => {
  const el = document.createElement('div');
  el.append(Object.assign(document.createElement('h1'), { textContent: text }));
  return el;
};

const routers = [];
beforeEach(() => {
  routers.splice(0).forEach((r) => r.stop());
  document.body.innerHTML = '';
  window.history.replaceState({}, '', '/');
});

describe('router onStart', () => {
  test('fires with the guarded path as soon as the address is known, before the page loads', async () => {
    let release;
    const routes = [
      { path: '/', load: async () => ({ render: () => view('home') }) },
      { path: '/slow', load: () => new Promise((resolve) => (release = () => resolve({ render: () => view('slow') }))) },
      { path: '/start', load: async () => ({ render: () => view('start') }) },
    ];
    const outlet = document.createElement('main');
    document.body.append(outlet);
    const onStart = vi.fn();
    const onNavigate = vi.fn();
    const guard = (path) => (path.startsWith('/secret') ? `/start?next=${encodeURIComponent(path)}` : null);
    const router = createRouter({ routes, outlet, guard, notFound: async () => ({ render: () => view('404') }), onStart, onNavigate, win: window });
    routers.push(router);
    const going = router.navigate('/slow');
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenLastCalledWith('/slow', { refresh: false });
    expect(window.location.pathname).toBe('/slow');
    expect(onNavigate).not.toHaveBeenCalled();
    release();
    await going;
    expect(onNavigate).toHaveBeenCalledTimes(1);

    await router.navigate('/secret?x=1');
    expect(onStart).toHaveBeenLastCalledWith('/start', { refresh: false });
    await router.refresh();
    expect(onStart).toHaveBeenLastCalledWith('/start', { refresh: true });
  });

  test('the guard sees the query, so a redirect can keep it', async () => {
    const routes = [{ path: '/wardrobe', load: async () => ({ render: (ctx) => view(`w:${ctx.query.get('item')}`) }) }];
    const outlet = document.createElement('main');
    const guard = vi.fn(() => null);
    const router = createRouter({ routes, outlet, guard, notFound: async () => ({ render: () => view('404') }), win: window });
    routers.push(router);
    await router.navigate('/wardrobe?item=skin.gold');
    expect(guard.mock.calls[0][0]).toBe('/wardrobe?item=skin.gold');
    expect(outlet.textContent).toBe('w:skin.gold');
  });
});

describe('the query survives the sign-up guard and old addresses', () => {
  const nobody = { profile: null };
  test('requireProfile keeps the query in next and still lets home and start through', () => {
    expect(requireProfile(nobody, '/wardrobe?item=skin.gold')).toBe(`/start?next=${encodeURIComponent('/wardrobe?item=skin.gold')}`);
    expect(requireProfile(nobody, '/?from=share')).toBeNull();
    expect(requireProfile(nobody, '/start?next=%2Fme')).toBeNull();
    expect(requireProfile(nobody, '/me')).toBe('/start?next=%2Fme');
  });

  test('legacyRedirect keeps the query', () => {
    expect(legacyRedirect('/shop?item=skin.gold')).toBe('/wardrobe?item=skin.gold');
    expect(legacyRedirect('/shop/?item=x')).toBe('/wardrobe?item=x');
    expect(legacyRedirect('/shop')).toBe('/wardrobe');
    expect(legacyRedirect('/me?x=1')).toBeNull();
  });
});

describe('attachPanel on a place the world already rests at', () => {
  const i18n = createI18n({ ru, uz, en, de }, 'en');
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1600 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
  });

  test('docks at once instead of waiting for a settle that already happened', () => {
    const outlet = document.createElement('main');
    outlet.innerHTML = '<section class="view"><h1>Theory</h1></section>';
    document.body.append(outlet);
    const place = placeFor('/s/fizika/fiz.mech.uniform-motion/theory');
    const world = { place: { ...place }, anchorRect: vi.fn(() => ({ left: 100, top: 80, width: 1200, height: 675 })), onSettled: () => () => {} };
    attachPanel(outlet, world, place, { i18n });
    expect(outlet.dataset.dock).toBe('docked');
    expect(outlet.style.getPropertyValue('--panel-w')).toBe('1200px');
  });

  test('a world still flying elsewhere leaves the panel waiting', () => {
    const outlet = document.createElement('main');
    document.body.append(outlet);
    const world = { place: placeFor('/subjects'), anchorRect: () => ({ left: 0, top: 0, width: 1200, height: 675 }), onSettled: () => () => {} };
    attachPanel(outlet, world, placeFor('/me'), { i18n });
    expect(outlet.dataset.dock).toBe('flying');
  });

  test("a page already on screen starts 'free' (visible) and docks when the place settles", () => {
    const outlet = document.createElement('main');
    document.body.append(outlet);
    const listeners = new Set();
    const world = { place: null, anchorRect: () => ({ left: 100, top: 80, width: 1200, height: 675 }), onSettled: (fn) => (listeners.add(fn), () => listeners.delete(fn)) };
    const place = placeFor('/me');
    attachPanel(outlet, world, place, { i18n, initial: 'free' });
    expect(outlet.dataset.dock).toBe('free');
    [...listeners].forEach((fn) => fn(place));
    expect(outlet.dataset.dock).toBe('docked');
  });
});

describe('a refresh that overtakes a page change', () => {
  test('draws the new page as a new page: onStart and onNavigate see no refresh, its heading takes the focus', async () => {
    let release;
    const slow = new Promise((resolve) => (release = () => resolve({ render: () => view('slow') })));
    const routes = [
      { path: '/', load: async () => ({ render: () => view('home') }) },
      { path: '/slow', load: () => slow },
    ];
    const outlet = document.createElement('main');
    document.body.append(outlet);
    const onStart = vi.fn();
    const onNavigate = vi.fn();
    const router = createRouter({ routes, outlet, notFound: async () => ({ render: () => view('404') }), onStart, onNavigate, win: window });
    routers.push(router);
    await router.navigate('/');
    const going = router.navigate('/slow');
    // A language switch while /slow is still loading.
    const redrawn = router.refresh();
    expect(onStart).toHaveBeenLastCalledWith('/slow', { refresh: false });
    release();
    await Promise.all([going, redrawn]);
    expect(outlet.textContent).toBe('slow');
    expect(onNavigate.mock.calls.at(-1)[1].refresh).toBe(false);
    expect(document.activeElement).toBe(outlet.querySelector('h1'));
  });
});
