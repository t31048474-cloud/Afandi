import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { cameraAt, activeChapter, CHAPTER_COUNT } from '../src/three/camera-path.js';
import { flyCoins } from '../src/ui/coin-flight.js';
import { cardFacts, cardLines } from '../src/ui/share-card.js';
import { render as renderHome, unmount as unmountHome } from '../src/views/home.js';
import { createRouter } from '../src/router.js';
import { createStore } from '../src/store/store.js';
import { initialState } from '../src/store/initial.js';
import { createI18n } from '../src/i18n/i18n.js';
import ru from '../src/i18n/ru.json';
import uz from '../src/i18n/uz.json';

const i18n = createI18n({ ru, uz }, 'ru');

describe('camera path', () => {
  test('starts low and ends high above the road', () => {
    const start = cameraAt(0);
    const end = cameraAt(1);
    expect(end.position[1]).toBeGreaterThan(start.position[1]);
  });

  test('clamps outside 0..1', () => {
    expect(cameraAt(-1)).toEqual(cameraAt(0));
    expect(cameraAt(2)).toEqual(cameraAt(1));
  });

  test('moves continuously with no jumps', () => {
    let prev = cameraAt(0);
    for (let p = 0.01; p <= 1; p += 0.01) {
      const next = cameraAt(p);
      const step = Math.hypot(...next.position.map((v, i) => v - prev.position[i]));
      expect(step).toBeLessThan(1.5);
      prev = next;
    }
  });

  test('chapters follow the scroll and stay in range', () => {
    expect(activeChapter(0)).toBe(0);
    expect(activeChapter(1)).toBe(CHAPTER_COUNT - 1);
    expect(activeChapter(0.5)).toBe(Math.floor(CHAPTER_COUNT / 2));
  });
});

describe('coin flight', () => {
  const rect = (x, y) => ({ left: x, top: y, width: 10, height: 10 });

  test('spawns coins, animates them to the target and cleans up', async () => {
    const root = document.createElement('div');
    const animate = vi.fn(() => ({ finished: Promise.resolve() }));
    HTMLElement.prototype.animate = animate;
    const done = flyCoins({ root, from: { x: 10, y: 10 }, to: rect(200, 20), count: 5 });
    expect(root.querySelectorAll('.coin-fly')).toHaveLength(5);
    expect(animate).toHaveBeenCalledTimes(5);
    await done;
    expect(root.querySelectorAll('.coin-fly')).toHaveLength(0);
    delete HTMLElement.prototype.animate;
  });

  test('does nothing where the Web Animations API is missing', async () => {
    const root = document.createElement('div');
    await flyCoins({ root, from: { x: 0, y: 0 }, to: rect(1, 1) });
    expect(root.children).toHaveLength(0);
  });
});

describe('share card', () => {
  const run = { index: 15, correct: 13, questions: Array(15).fill({}) };

  test('distance and accuracy come from the run', () => {
    expect(cardFacts(run)).toEqual({ meters: 1200, accuracy: 87 });
    expect(cardFacts({ index: 0, correct: 0, questions: [] })).toEqual({ meters: 0, accuracy: 0 });
  });

  test('lines name the donkey and the numbers', () => {
    const lines = cardLines({ name: 'Boy', ...cardFacts(run) }, i18n);
    expect(lines.join(' ')).toContain('Boy');
    expect(lines.join(' ')).toContain('1 200');
    expect(lines.join(' ')).toContain('87');
  });
});

describe('home', () => {
  afterEach(() => unmountHome());
  const ctx = (state = {}) => ({ store: createStore({ ...initialState(), ...state }), i18n });

  test('tells the story in text even without 3D', async () => {
    const el = await renderHome(ctx());
    expect(el.querySelector('h1').textContent).toBe(i18n.t('home.title'));
    expect(el.querySelectorAll('.chapter')).toHaveLength(CHAPTER_COUNT);
    expect(el.querySelector('.home-backdrop')).not.toBeNull();
    expect(el.querySelector('a[href="/subjects"]')).not.toBeNull();
  });

  test('a returning pupil is greeted by their own name', async () => {
    const el = await renderHome(ctx({ profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 } }));
    expect(el.textContent).toContain('Ali');
  });
});

describe('view transitions', () => {
  const view = (t) => Object.assign(document.createElement('h1'), { textContent: t });
  const routes = [
    { path: '/', load: async () => ({ render: () => view('home') }) },
    { path: '/a', load: async () => ({ render: () => view('A') }) },
  ];
  beforeEach(() => window.history.replaceState({}, '', '/'));
  afterEach(() => delete document.startViewTransition);

  test('page swaps run inside a view transition when available', async () => {
    const startViewTransition = vi.fn((cb) => {
      cb();
      return { updateCallbackDone: Promise.resolve() };
    });
    document.startViewTransition = startViewTransition;
    const outlet = document.createElement('main');
    const router = createRouter({ routes, outlet, ctx: {}, notFound: routes[0].load, error: routes[0].load, win: window });
    await router.navigate('/');
    expect(startViewTransition).not.toHaveBeenCalled();
    await router.navigate('/a');
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(outlet.textContent).toBe('A');
  });

  test('a language refresh does not animate', async () => {
    const startViewTransition = vi.fn((cb) => {
      cb();
      return { updateCallbackDone: Promise.resolve() };
    });
    document.startViewTransition = startViewTransition;
    const outlet = document.createElement('main');
    const router = createRouter({ routes, outlet, ctx: {}, notFound: routes[0].load, error: routes[0].load, win: window });
    await router.refresh();
    expect(startViewTransition).not.toHaveBeenCalled();
    expect(outlet.textContent).toBe('home');
  });

  test('the old page stays on screen until the new one is ready', async () => {
    let release;
    const slow = [
      { path: '/', load: async () => ({ render: () => view('home') }) },
      { path: '/a', load: async () => ({ render: () => new Promise((r) => (release = () => r(view('A')))) }) },
    ];
    const outlet = document.createElement('main');
    const router = createRouter({ routes: slow, outlet, ctx: {}, notFound: slow[0].load, error: slow[0].load, win: window });
    await router.navigate('/');
    const pending = router.navigate('/a');
    await vi.waitFor(() => expect(release).toBeTruthy());
    expect(outlet.textContent).toBe('home');
    release();
    await pending;
    expect(outlet.textContent).toBe('A');
  });
});
