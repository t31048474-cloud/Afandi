import { test, expect, vi, beforeEach } from 'vitest';
import { matchRoute, createRouter } from '../src/router.js';

function view(text) {
  const el = document.createElement('div');
  el.append(Object.assign(document.createElement('h1'), { textContent: text }));
  return el;
}

const unmountA = vi.fn();
const routes = [
  { path: '/', load: async () => ({ render: () => view('home') }) },
  { path: '/a', load: async () => ({ render: () => view('A'), unmount: unmountA }) },
  { path: '/start', load: async () => ({ render: (ctx) => view('start:' + ctx.query.get('next')) }) },
  { path: '/secret', load: async () => ({ render: () => view('secret') }) },
  { path: '/s/:subject/:topic/theory', load: async () => ({ render: (ctx) => view(ctx.params.subject + '/' + ctx.params.topic) }) },
];
const notFound = async () => ({ render: () => view('404') });

const started = [];
function makeRouter(extra = {}) {
  const outlet = document.createElement('main');
  document.body.append(outlet);
  const router = createRouter({ routes, outlet, ctx: { tag: 'ctx' }, notFound, win: window, ...extra });
  started.push(router);
  return { router, outlet };
}

beforeEach(() => {
  started.splice(0).forEach((r) => r.stop());
  document.body.innerHTML = '';
  unmountA.mockClear();
  window.history.replaceState({}, '', '/');
});

test('matchRoute extracts params and ignores a trailing slash', () => {
  const m = matchRoute(routes, '/s/matematika/mat.alg.lin-eq/theory/');
  expect(m.route.path).toBe('/s/:subject/:topic/theory');
  expect(m.params).toEqual({ subject: 'matematika', topic: 'mat.alg.lin-eq' });
});

test('matchRoute returns null when nothing matches and prefers the first match', () => {
  expect(matchRoute(routes, '/x')).toBeNull();
  expect(matchRoute([{ path: '/a' }, { path: '/a' , second: true }], '/a').route.second).toBeUndefined();
});

test('navigate renders the matched view and pushes history', async () => {
  const { router, outlet } = makeRouter();
  const before = window.history.length;
  await router.navigate('/a');
  expect(outlet.textContent).toBe('A');
  expect(window.location.pathname).toBe('/a');
  expect(window.history.length).toBe(before + 1);
  expect(router.current.path).toBe('/a');
});

test('unknown paths render the notFound view', async () => {
  const { router, outlet } = makeRouter();
  await router.navigate('/missing');
  expect(outlet.textContent).toBe('404');
});

test('guard redirects and the target view sees the redirect query', async () => {
  const guard = (path) => (path === '/secret' ? '/start?next=' + encodeURIComponent('/secret') : null);
  const { router, outlet } = makeRouter({ guard });
  await router.navigate('/secret');
  expect(outlet.textContent).toBe('start:/secret');
  expect(router.current.path).toBe('/start');
  expect(router.current.query.get('next')).toBe('/secret');
});

test('the previous view is unmounted before the next renders', async () => {
  const { router } = makeRouter();
  await router.navigate('/a');
  await router.navigate('/');
  expect(unmountA).toHaveBeenCalledTimes(1);
});

test('start renders the current location and popstate re-renders', async () => {
  const { router, outlet } = makeRouter();
  await router.start();
  expect(outlet.textContent).toBe('home');
  window.history.pushState({}, '', '/a');
  window.dispatchEvent(new PopStateEvent('popstate'));
  await vi.waitFor(() => expect(outlet.textContent).toBe('A'));
});

test('refresh re-renders the current view in place', async () => {
  let renders = 0;
  const r = [{ path: '/', load: async () => ({ render: () => (renders++, view('v')) }) }];
  const outlet = document.createElement('main');
  const router = createRouter({ routes: r, outlet, ctx: {}, notFound, win: window });
  await router.navigate('/');
  const before = window.history.length;
  await router.refresh();
  expect(renders).toBe(2);
  expect(window.history.length).toBe(before);
});

test('clicks on same-origin links are routed without a page load', async () => {
  const { router, outlet } = makeRouter();
  await router.start();
  const a = document.createElement('a');
  a.href = '/s/fizika/fiz.mech.uniform-motion/theory';
  a.textContent = 'go';
  document.body.append(a);
  a.click();
  await vi.waitFor(() => expect(outlet.textContent).toBe('fizika/fiz.mech.uniform-motion'));
});

test('views receive the shared ctx plus params, query and navigate', async () => {
  let seen;
  const r = [{ path: '/p/:id', load: async () => ({ render: (ctx) => ((seen = ctx), view('p')) }) }];
  const outlet = document.createElement('main');
  const router = createRouter({ routes: r, outlet, ctx: { tag: 'ctx' }, notFound, win: window });
  await router.navigate('/p/7?x=1');
  expect(seen.tag).toBe('ctx');
  expect(seen.params).toEqual({ id: '7' });
  expect(seen.query.get('x')).toBe('1');
  expect(seen.navigate).toBe(router.navigate);
});
