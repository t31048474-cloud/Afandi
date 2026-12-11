// Shell UX: loading feedback, page titles, skip link and landmarks, focus ring contrast,
// reward notices and the xurjun announcement.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRouter } from '../../src/router.js';
import { bootstrap } from '../../src/main.js';
import { setLanguage } from '../../src/ui/settings-corner.js';
import { createRewardNotices } from '../../src/ui/reward-notices.js';
import { createXurjunHud } from '../../src/ui/xurjun-hud.js';
import { touchStreak, dayKey } from '../../src/economy/streak.js';
import { ACCESSORIES, findItem } from '../../src/economy/catalog.js';
import { attachPersistence, STORAGE_KEY } from '../../src/store/persist.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const view = (t) => Object.assign(document.createElement('h1'), { textContent: t });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};

describe('route loading feedback', () => {
  let router, outlet, onBusy;
  const make = (routes) => {
    outlet = document.createElement('main');
    document.body.append(outlet);
    onBusy = vi.fn();
    router = createRouter({
      routes,
      outlet,
      ctx: {},
      notFound: async () => ({ render: () => view('404') }),
      error: async () => ({ render: () => view('oops') }),
      win: window,
      onBusy,
    });
  };
  const busy = () => outlet.getAttribute('aria-busy') === 'true';

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    window.history.replaceState({}, '', '/');
  });
  afterEach(() => {
    router?.stop();
    vi.useRealTimers();
  });

  test('a slow page marks the outlet busy after 150 ms and clears it once shown', async () => {
    const chunk = deferred();
    make([{ path: '/slow', load: () => chunk.promise }]);
    const done = router.navigate('/slow');
    await vi.advanceTimersByTimeAsync(149);
    expect(busy()).toBe(false);
    expect(onBusy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(busy()).toBe(true);
    expect(onBusy).toHaveBeenLastCalledWith(true);
    chunk.resolve({ render: () => view('slow') });
    await done;
    expect(outlet.textContent).toBe('slow');
    expect(outlet.hasAttribute('aria-busy')).toBe(false);
    expect(onBusy).toHaveBeenLastCalledWith(false);
  });

  test('a fast page never flashes the bar', async () => {
    make([{ path: '/', load: async () => ({ render: () => view('home') }) }]);
    await router.navigate('/');
    await vi.advanceTimersByTimeAsync(500);
    expect(onBusy).not.toHaveBeenCalled();
    expect(outlet.hasAttribute('aria-busy')).toBe(false);
  });

  test('a failed load clears the busy state along with the error page', async () => {
    const chunk = deferred();
    make([{ path: '/x', load: () => chunk.promise }]);
    const done = router.navigate('/x');
    await vi.advanceTimersByTimeAsync(200);
    expect(busy()).toBe(true);
    chunk.reject(new Error('net'));
    await done;
    expect(outlet.textContent).toBe('oops');
    expect(outlet.hasAttribute('aria-busy')).toBe(false);
  });

  test('a superseded navigation hands the busy state to the newer one', async () => {
    const stale = deferred();
    const fresh = deferred();
    make([
      { path: '/old', load: () => stale.promise },
      { path: '/new', load: () => fresh.promise },
    ]);
    router.navigate('/old');
    await vi.advanceTimersByTimeAsync(200);
    const done = router.navigate('/new');
    stale.resolve({ render: () => view('old') });
    await vi.advanceTimersByTimeAsync(200);
    expect(busy()).toBe(true);
    fresh.resolve({ render: () => view('new') });
    await done;
    expect(outlet.textContent).toBe('new');
    expect(outlet.hasAttribute('aria-busy')).toBe(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(outlet.hasAttribute('aria-busy')).toBe(false);
  });
});

describe('shell', () => {
  let app;
  beforeEach(async () => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="description" content="" /><meta property="og:description" content="" />';
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState({}, '', '/');
    app = await bootstrap();
  });
  afterEach(() => app.router.stop());

  const metaContent = (sel) => document.head.querySelector(sel).getAttribute('content');

  test('the tab title and description follow the page and the language', async () => {
    const lang = app.i18n.lang;
    expect(document.title).toBe(`${dicts[lang]['home.title']} · Afandi`);
    expect(metaContent('meta[name="description"]')).toBe(dicts[lang]['meta.description']);
    setLanguage({ store: app.store, i18n: app.i18n, doc: document }, 'de');
    await vi.waitFor(() => expect(document.title).toBe(`${de['home.title']} · Afandi`));
    expect(metaContent('meta[name="description"]')).toBe(de['meta.description']);
    expect(metaContent('meta[property="og:description"]')).toBe(de['meta.description']);
  });

  test('the first tab stop is a skip link to the compass', () => {
    const root = document.getElementById('app');
    const first = root.querySelector('a[href], button, input, [tabindex="0"]');
    expect(first.classList.contains('skip-link')).toBe(true);
    expect(first.textContent).toBe(dicts[app.i18n.lang]['nav.skip']);
    const entries = window.history.length;
    first.click();
    expect(document.activeElement).toBe(root.querySelector('.compass-trigger'));
    expect(window.history.length).toBe(entries);
  });

  test('the compass comes before the page and only the page is the main landmark', () => {
    const root = document.getElementById('app');
    const nav = root.querySelector('nav.compass');
    const main = root.querySelector('main#outlet');
    expect(main).not.toBeNull();
    expect(nav.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.contains(nav) || main.contains(root.querySelector('.xurjun'))).toBe(false);
    expect(readFileSync('index.html', 'utf8')).toMatch(/<div id="app"><\/div>/);
  });

  test('the loading bar is hidden once the first page is in', () => {
    const bar = document.querySelector('.route-progress');
    expect(bar).not.toBeNull();
    expect(bar.hidden).toBe(true);
    expect(document.getElementById('outlet').hasAttribute('aria-busy')).toBe(false);
  });
});

test('every language has its own description', () => {
  const texts = Object.values(dicts).map((d) => d['meta.description']);
  expect(texts.every(Boolean)).toBe(true);
  expect(new Set(texts).size).toBe(4);
});

test('index.html does not pin the description to one language', () => {
  const html = readFileSync('index.html', 'utf8');
  const description = html.match(/<meta name="description" content="([^"]*)"/)[1];
  for (const word of ['olimpiada', 'олимпиад', 'olympiad', 'Olympiade']) expect(description).toContain(word);
});

describe('focus ring', () => {
  const hex = { ink: '#1e1b18', saffron: '#f2b134', bone: '#f4efe6', white: '#ffffff', surface2: '#ebe4d6', night: '#0e1420', darkSurface: '#171f2e', darkSurface2: '#1f2a3c' };
  const lum = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  test('keeps 3:1 against light and dark surfaces and a saffron band in light', () => {
    const css = readFileSync('src/styles/base.css', 'utf8');
    const rings = [...css.matchAll(/--focus-ring:\s*var\(--(\w+)\)/g)].map((m) => m[1]);
    const bands = [...css.matchAll(/--focus-band:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(rings).toHaveLength(3);
    const [light, ...dark] = rings;
    for (const bg of ['bone', 'white', 'surface2', 'saffron']) expect([bg, contrast(hex[light], hex[bg]) >= 3]).toEqual([bg, true]);
    for (const ring of dark) {
      for (const bg of ['night', 'darkSurface', 'darkSurface2']) expect([bg, contrast(hex[ring], hex[bg]) >= 3]).toEqual([bg, true]);
    }
    expect(bands[0]).toBe('var(--saffron)');
    expect(css).toMatch(/:focus-visible[^{]*\{[^}]*outline:\s*3px solid var\(--focus-ring\)/);
  });
});

describe('reward notices', () => {
  const day = (d) => new Date(2026, 10, d, 12).getTime();
  const i18n = createI18n(dicts, 'uz');
  let stop;

  function setup(state, now, beforeNotices = () => {}) {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const store = createStore(state);
    beforeNotices(store);
    const shown = [];
    const toast = { show: (text, opts = {}) => shown.push([text, opts.kind]) };
    stop = createRewardNotices({ store, i18n, toast, win: window });
    return { store, shown };
  }
  const streakOf = (days, extra = {}) => {
    let s = { ...initialState(), ...extra };
    for (let d = 1; d <= days; d++) s = touchStreak(s, day(d));
    return s;
  };

  afterEach(() => {
    stop?.();
    vi.useRealTimers();
  });

  test('a streak bonus is announced in the pupil language', () => {
    const { store, shown } = setup(streakOf(2), day(3));
    store.setState((s) => touchStreak(s, day(3)));
    vi.runAllTimers();
    expect(shown).toEqual([[i18n.t('notice.streak', { days: '3', tanga: i18n.fmt(30) }), 'reward']]);
  });

  test('day seven opens the xurjun and names the prize', () => {
    const { store, shown } = setup(streakOf(6), day(7));
    store.setState((s) => touchStreak(s, day(7)));
    vi.runAllTimers();
    const chest = store.getState().events.find((e) => e.type === 'chest');
    const text = chest.item
      ? i18n.t('notice.chest', { item: i18n.tx(findItem(chest.item).name) })
      : i18n.t('notice.chestTanga', { tanga: i18n.fmt(chest.tanga) });
    if (chest.item) expect(store.getState().inventory.accessories).toContain(chest.item);
    expect(shown).toEqual([
      [i18n.t('notice.streak', { days: '7', tanga: i18n.fmt(150) }), 'reward'],
      [text, 'reward'],
    ]);
  });

  test('a full wardrobe turns the chest into tanga', () => {
    const owned = { ...initialState().inventory, accessories: ACCESSORIES.map((a) => a.id) };
    const { store, shown } = setup(streakOf(6, { inventory: owned }), day(7));
    store.setState((s) => touchStreak(s, day(7)));
    vi.runAllTimers();
    expect(shown.at(-1)).toEqual([i18n.t('notice.chestTanga', { tanga: i18n.fmt(100) }), 'reward']);
  });

  test('a freeze that saves the streak is written down once and announced', () => {
    const before = { ...streakOf(1), inventory: { ...initialState().inventory, freezes: 1 } };
    const { store, shown } = setup(before, day(3));
    store.setState((s) => touchStreak(s, day(3)));
    store.setState((s) => touchStreak(s, day(3) + 1000));
    vi.runAllTimers();
    const used = store.getState().events.filter((e) => e.type === 'freeze-used');
    expect(used).toEqual([expect.objectContaining({ id: `freeze-used:${dayKey(day(3))}`, tanga: 0, bilim: 0 })]);
    expect(store.getState().inventory.freezes).toBe(0);
    expect(shown).toEqual([[i18n.t('notice.freeze'), 'info']]);
  });

  test('events saved before boot or brought back from a file stay quiet', () => {
    const { store, shown } = setup(streakOf(3), day(20));
    store.setState((s) => ({ ...s, wallet: { ...s.wallet, tanga: 5 } }));
    store.setState(() => streakOf(7));
    vi.runAllTimers();
    expect(shown).toEqual([]);
  });

  test.each([['before'], ['after']])('a sync from another tab stays quiet with persistence attached %s', (order) => {
    const other = touchStreak(touchStreak(streakOf(1), day(2)), day(3));
    const saved = new Map([[STORAGE_KEY, JSON.stringify(other)]]);
    const storage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: () => {} };
    let detach;
    const { store, shown } = setup(streakOf(1), day(3), (s) => order === 'before' && (detach = attachPersistence(s, storage, { win: window })));
    if (order === 'after') detach = attachPersistence(store, storage, { win: window });
    window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: saved.get(STORAGE_KEY) }));
    vi.runAllTimers();
    expect(store.getState().streak.days).toBe(3);
    expect(shown).toEqual([]);
    detach();

    for (let d = 4; d <= 7; d++) {
      vi.setSystemTime(day(d));
      store.setState((s) => touchStreak(s, day(d)));
    }
    vi.runAllTimers();
    expect(shown[0]).toEqual([i18n.t('notice.streak', { days: '7', tanga: i18n.fmt(150) }), 'reward']);
  });
});

describe('xurjun announcement', () => {
  afterEach(() => vi.useRealTimers());

  test('the count-up is not live; the final balance is announced once', () => {
    vi.useFakeTimers();
    const frames = [];
    const win = { requestAnimationFrame: (fn) => frames.push(fn), matchMedia: () => ({ matches: false }), innerWidth: 400, innerHeight: 800 };
    const store = createStore({ ...initialState(), wallet: { tanga: 100, bilim: 0 } });
    const i18n = createI18n(dicts, 'en');
    const hud = createXurjunHud({ store, i18n, win });
    const status = hud.querySelector('[role="status"]');
    expect(hud.hasAttribute('aria-live')).toBe(false);
    expect(hud.querySelector('.hud-value').closest('[aria-live]')).toBeNull();
    expect(status.textContent).toBe('');

    store.setState({ wallet: { tanga: 130, bilim: 0 } });
    frames.splice(0).forEach((fn) => fn(performance.now() + 300));
    vi.advanceTimersByTime(300);
    expect(status.textContent).toBe('');
    store.setState({ wallet: { tanga: 160, bilim: 10 } });
    vi.advanceTimersByTime(300);
    expect(status.textContent).toBe('');
    vi.advanceTimersByTime(300);
    expect(status.textContent).toBe(i18n.t('hud.status', { tanga: i18n.fmt(160), bilim: i18n.fmt(10) }));

    // Relabelling for a new language is not news, and the old-language sentence goes.
    i18n.setLang('de');
    vi.advanceTimersByTime(1000);
    expect(status.textContent).toBe('');
    hud.destroy();
  });
});
