// Leaving a page that holds unfinished work: the router asks the view first.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRouter } from '../../src/router.js';
import { createXurjunHud } from '../../src/ui/xurjun-hud.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import en from '../../src/i18n/en.json';

const view = (text) => Object.assign(document.createElement('div'), { textContent: text });
let holding = false;
const routes = [
  { path: '/', load: async () => ({ render: () => view('home') }) },
  { path: '/mock', load: async () => ({ render: () => view('mock'), beforeLeave: () => !holding }) },
  { path: '/a', load: async () => ({ render: () => view('A') }) },
];
let router;
let outlet;

beforeEach(async () => {
  document.body.innerHTML = '';
  holding = false;
  window.history.replaceState({}, '', '/mock');
  outlet = document.createElement('main');
  document.body.append(outlet);
  router = createRouter({ routes, outlet, notFound: async () => ({ render: () => view('404') }), win: window });
  await router.start();
});
afterEach(() => router.stop());

test('a view that says no keeps the pupil on it, for links and for Back', async () => {
  holding = true;
  await router.navigate('/a');
  expect(outlet.textContent).toBe('mock');
  expect(window.location.pathname).toBe('/mock');

  window.history.pushState({}, '', '/a');
  window.dispatchEvent(new PopStateEvent('popstate'));
  await new Promise((r) => setTimeout(r, 0));
  expect(outlet.textContent).toBe('mock');
  expect(window.location.pathname).toBe('/mock');
});

test('a view that agrees, and a refresh, go ahead', async () => {
  holding = true;
  await router.refresh();
  expect(outlet.textContent).toBe('mock');
  holding = false;
  await router.navigate('/a');
  expect(outlet.textContent).toBe('A');
});

test('the play view asks before a running run is left, pausing it first', async () => {
  const play = await import('../../src/views/play.js');
  // Nothing running: leave freely.
  expect(play.beforeLeave()).toBe(true);
  expect(readFileSync('src/views/play.js', 'utf8')).toMatch(/session\.pause\(\);\s*return window\.confirm\(leaveWarning\)/);
});

test('the skip link hides with the compass during a run', () => {
  expect(readFileSync('src/styles/base.css', 'utf8')).toMatch(/body\.is-running \.skip-link \{\s*display: none;/);
});

test('the balance sentence is said once, then cleared, and cleared on a language switch', () => {
  vi.useFakeTimers();
  const store = createStore(initialState());
  const i18n = createI18n({ ru, en }, 'ru');
  const hud = createXurjunHud({ store, i18n, win: { innerWidth: 800, innerHeight: 600 } });
  const status = hud.querySelector('[role="status"]');
  store.setState((s) => ({ ...s, wallet: { tanga: 160, bilim: 10 } }));
  vi.advanceTimersByTime(700);
  expect(status.textContent).toContain('160');
  vi.advanceTimersByTime(3100);
  expect(status.textContent).toBe('');
  store.setState((s) => ({ ...s, wallet: { tanga: 170, bilim: 10 } }));
  vi.advanceTimersByTime(700);
  i18n.setLang('en');
  expect(status.textContent).toBe('');
  hud.destroy();
  vi.useRealTimers();
});

test('a skipped page animation is not reported as an error', async () => {
  const unhandled = vi.fn();
  window.addEventListener('unhandledrejection', unhandled);
  const skipped = () => Promise.reject(new DOMException('Transition was skipped', 'AbortError'));
  document.startViewTransition = (cb) => {
    cb();
    return { updateCallbackDone: Promise.resolve(), ready: skipped(), finished: skipped() };
  };
  await router.navigate('/a');
  await router.navigate('/');
  await new Promise((r) => setTimeout(r, 0));
  delete document.startViewTransition;
  window.removeEventListener('unhandledrejection', unhandled);
  expect(outlet.textContent).toBe('home');
  expect(unhandled).not.toHaveBeenCalled();
});
