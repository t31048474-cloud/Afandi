// G1 boot: the router starts first and the world joins when its chunk arrives, however late
// (spec I3, world I2, perf I1, ledger 7); the camera sets off before the page has loaded
// (spec I2, world I1); a language switch keeps an open sheet (world M6); a lost context draws
// the page again without the world (world M8); an old address keeps its query (world M7).
// WebGL is said to work and the world chunk is held back until a test lets it arrive.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { initialState } from '../../src/store/initial.js';
import { STORAGE_KEY } from '../../src/store/persist.js';
import { placeFor } from '../../src/world/places.js';
import en from '../../src/i18n/en.json';

vi.mock('../../src/ui/webgl.js', () => ({ hasWebGL: () => true, probeGpu: () => '' }));
const heroScene = vi.hoisted(() => ({ createHeroScene: vi.fn(() => ({ dispose: vi.fn() })) }));
vi.mock('../../src/three/hero-scene.js', () => heroScene);
// The garage's own donkey stage, drawn when there is no world.
const garageStage = vi.hoisted(() => ({ createGarageStage: vi.fn(() => ({ setLook: vi.fn(), dispose: vi.fn() })) }));
vi.mock('../../src/three/garage-stage.js', () => garageStage);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const createWorld = vi.fn((host, opts) => {
  const listeners = new Set();
  const world = {
    opts,
    host,
    // What the page showed when the world was made.
    pageAtCreate: document.querySelector('#outlet h1')?.textContent ?? null,
    goTo: vi.fn(),
    rect: null,
    anchorRect: () => world.rect,
    onSettled: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    // The camera arrives.
    settle: (place) => {
      world.place = place;
      [...listeners].forEach((fn) => fn(place));
    },
    call: vi.fn(),
    cover: vi.fn(),
    halt: vi.fn(),
    resume: vi.fn(),
    dispose: vi.fn(),
    place: null,
  };
  return world;
});

let release;
let bootstrap;
let ROUTES;
let booted;
let app;
// A bootstrap that waits for the chunk shows up as 'waiting' instead of hanging the test. 5 s
// leaves room for a loaded machine and is still under the old 6 s cut-off.
const boot = async () => {
  booted = bootstrap();
  const result = await Promise.race([booted, new Promise((resolve) => setTimeout(() => resolve('waiting'), 5000))]);
  expect(result, 'bootstrap waited for the world chunk').not.toBe('waiting');
  app = result;
  return app;
};
const outlet = () => document.getElementById('outlet');

beforeEach(async () => {
  // A fresh main.js per test, whose world chunk resolves only when the test releases it.
  vi.resetModules();
  const ready = new Promise((resolve) => (release = resolve));
  vi.doMock('../../src/world/world.js', async () => ({ createWorld: await ready }));
  ({ bootstrap, ROUTES } = await import('../../src/main.js'));
  createWorld.mockClear();
  heroScene.createHeroScene.mockClear();
  garageStage.createGarageStage.mockClear();
  localStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 } }));
  document.body.innerHTML = '<div id="app"></div>';
  document.body.className = '';
  app = null;
  booted = null;
});

afterEach(async () => {
  vi.useRealTimers();
  release(null);
  (await booted)?.router.stop();
});

test('the first page shows at once while the world chunk loads, with the progress bar', async () => {
  window.history.replaceState({}, '', '/subjects');
  await boot();
  expect(outlet().querySelector('h1')).not.toBeNull();
  expect(app.world).toBeNull();
  expect(document.body.classList.contains('has-world')).toBe(false);
  await vi.waitFor(() => expect(document.querySelector('.route-progress').hidden).toBe(false));
  release(createWorld);
  await vi.waitFor(() => expect(app.world).not.toBeNull());
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
  expect(document.querySelector('.route-progress').hidden).toBe(true);
  expect(document.body.classList.contains('has-world')).toBe(true);
  expect(document.body.classList.contains('no-world')).toBe(false);
  expect(app.world.goTo).toHaveBeenCalledWith(placeFor('/subjects'));
  expect(document.getElementById('app').firstElementChild.classList.contains('world-host')).toBe(true);
});

test('a chunk that arrives after 6 s still joins: no cut-off', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.history.replaceState({}, '', '/me');
  booted = bootstrap();
  await vi.advanceTimersByTimeAsync(7000);
  release(createWorld);
  vi.useRealTimers();
  app = await booted;
  await vi.waitFor(() => expect(app.world).not.toBeNull());
  expect(app.world.goTo).toHaveBeenLastCalledWith(placeFor('/me'));
  expect(document.body.classList.contains('has-world')).toBe(true);
});

test('a page shown before the world is drawn again with it: home drops its own hero scene', async () => {
  window.history.replaceState({}, '', '/');
  await boot();
  await vi.waitFor(() => expect(heroScene.createHeroScene).toHaveBeenCalledTimes(1));
  const hero = heroScene.createHeroScene.mock.results[0].value;
  const heading = outlet().querySelector('h1');
  heading.focus();
  release(createWorld);
  await vi.waitFor(() => expect(hero.dispose).toHaveBeenCalled());
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
  expect(heroScene.createHeroScene).toHaveBeenCalledTimes(1);
  // The redrawn heading takes the focus back.
  expect(outlet().querySelector('h1')).not.toBe(heading);
  expect(document.activeElement).toBe(outlet().querySelector('h1'));
  // A pupil who only looked gets the usual first view: the caption folded over the villa.
  expect(outlet().dataset.sheet).toBe('closed');
});

test('a world that arrives while the pupil is typing joins without redrawing the page', async () => {
  localStorage.clear();
  window.history.replaceState({}, '', '/me');
  await boot();
  // No sign-up: the profile opens at once, with the name field.
  expect(window.location.pathname).toBe('/me');
  await vi.waitFor(() => expect(document.getElementById('me-name')).not.toBeNull());
  const input = document.getElementById('me-name');
  input.focus();
  input.value = 'Al';
  release(createWorld);
  await vi.waitFor(() => expect(app.world).not.toBeNull());
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('wall'));
  await flush();
  expect(document.getElementById('me-name')).toBe(input);
  expect(document.activeElement).toBe(input);
});

test('a chunk that is quicker than the first page waits for it: the world never delays the first page', async () => {
  // Already there when the page starts loading (a warm cache): before, the world was made and
  // its villa started building while /subjects was still waiting for its content.
  release(createWorld);
  window.history.replaceState({}, '', '/subjects');
  await boot();
  await vi.waitFor(() => expect(app.world).not.toBeNull());
  expect(app.world.pageAtCreate).not.toBeNull();
  expect(app.world.goTo).toHaveBeenCalledWith(placeFor('/subjects'));
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
});

test('the camera sets off as soon as the address is known, before the page has loaded', async () => {
  release(createWorld);
  window.history.replaceState({}, '', '/subjects');
  await boot();
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
  const world = app.world;
  const before = outlet().querySelector('h1').textContent;
  const going = app.router.navigate('/me');
  expect(world.goTo).toHaveBeenLastCalledWith(placeFor('/me'));
  // /me has not arrived yet: the subjects page is still the one on screen.
  expect(app.router.pending).toBe(true);
  expect(outlet().querySelector('h1').textContent).toBe(before);
  await going;
  // Once: the page arriving does not restart the flight.
  expect(world.goTo.mock.calls.filter(([place]) => place.scene === 'hall' && place.view === 'wall')).toHaveLength(1);
  expect(outlet().dataset.panel).toBe('wall');
});

test('a language switch keeps an open caption sheet open', async () => {
  release(createWorld);
  window.history.replaceState({}, '', '/subjects');
  await boot();
  await vi.waitFor(() => expect(outlet().querySelector('.world-toggle')).not.toBeNull());
  outlet().querySelector('.world-toggle').click();
  expect(outlet().dataset.sheet).toBe('open');
  app.i18n.setLang('en');
  await vi.waitFor(() => expect(outlet().querySelector('.world-toggle')?.textContent).toBe(en['world.hideList']));
  expect(outlet().dataset.sheet).toBe('open');
});

test('after a lost context the page is drawn again without the world', async () => {
  release(createWorld);
  window.history.replaceState({}, '', '/');
  await boot();
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
  await flush();
  await flush();
  heroScene.createHeroScene.mockClear();
  app.world.opts.onLost();
  expect(app.world).toBeNull();
  expect(document.body.classList.contains('no-world')).toBe(true);
  await vi.waitFor(() => expect(heroScene.createHeroScene).toHaveBeenCalledTimes(1));
  expect(outlet().dataset.panel).toBeUndefined();
});

test('a world that joins a page that does not draw it (/me) keeps the page as it is, visible: free, then docked', async () => {
  window.history.replaceState({}, '', '/me');
  await boot();
  const heading = outlet().querySelector('h1');
  release(createWorld);
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('wall'));
  await flush();
  // Not drawn again: what the pupil reads (and where the focus is) stays.
  expect(outlet().querySelector('h1')).toBe(heading);
  // Beside the scene while the camera flies, never hidden.
  expect(outlet().dataset.dock).toBe('free');
  // The camera arrives at the wall: the page docks on it.
  app.world.rect = { left: 100, top: 80, width: 700, height: 500 };
  app.world.settle(placeFor('/me'));
  expect(outlet().dataset.dock).toBe('docked');
});

test('a late world does not fold the caption page the pupil is using: the focused card stays shown and focused', async () => {
  window.history.replaceState({}, '', '/subjects');
  await boot();
  await vi.waitFor(() => expect(outlet().querySelectorAll('a.peak').length).toBeGreaterThan(3));
  const card = outlet().querySelectorAll('a.peak')[3];
  card.focus();
  release(createWorld);
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
  expect(outlet().dataset.sheet).toBe('open');
  expect(card.closest('[data-caption-hide]') && outlet().dataset.sheet !== 'open').toBeFalsy();
  expect(document.activeElement).toBe(card);
});

test('a late world redraws the garage while a try-on button has the focus: one donkey (the world), focus back on it', async () => {
  window.history.replaceState({}, '', '/garage');
  await boot();
  await vi.waitFor(() => expect(garageStage.createGarageStage).toHaveBeenCalledTimes(1));
  const own = garageStage.createGarageStage.mock.results[0].value;
  const chip = outlet().querySelector('[data-action="try-on"]');
  const id = chip.id;
  chip.focus();
  release(createWorld);
  await vi.waitFor(() => expect(own.dispose).toHaveBeenCalled());
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('wall'));
  expect(outlet().querySelector('.garage-stage')).toBeNull();
  expect(document.activeElement).not.toBe(chip);
  expect(document.activeElement?.id).toBe(id);
});

test('a half-typed donkey name holds the garage redraw back; it follows once the field is left as it was', async () => {
  window.history.replaceState({}, '', '/garage');
  await boot();
  await vi.waitFor(() => expect(garageStage.createGarageStage).toHaveBeenCalledTimes(1));
  const own = garageStage.createGarageStage.mock.results[0].value;
  const input = document.getElementById('rename');
  input.focus();
  input.value = 'Bo';
  release(createWorld);
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('wall'));
  await flush();
  // Kept as it is: the same field, the focus and the text in it.
  expect(document.getElementById('rename')).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(own.dispose).not.toHaveBeenCalled();
  // The pupil gives the name up and leaves the field: the owed redraw follows.
  input.value = input.defaultValue;
  input.blur();
  await vi.waitFor(() => expect(own.dispose).toHaveBeenCalled());
  await vi.waitFor(() => expect(outlet().querySelector('.garage-stage')).toBeNull());
});

test('a late world keeps the reading position of a page the pupil has scrolled', async () => {
  window.history.replaceState({}, '', '/me');
  await boot();
  // Laid out by hand (jsdom has no layout): the pupil scrolled to the badges.
  const target = outlet().querySelector('h2') ?? outlet().querySelectorAll('p')[2];
  const tops = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
    const top = this === target ? 24 : this.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_PRECEDING ? 400 : -300;
    return { top, bottom: top + 20, left: 0, right: 100, width: 100, height: 20, x: 0, y: top };
  });
  Object.defineProperty(window, 'scrollY', { configurable: true, value: 900 });
  const scrolled = [];
  Element.prototype.scrollIntoView = function () {
    scrolled.push(this);
  };
  try {
    release(createWorld);
    await vi.waitFor(() => expect(outlet().dataset.panel).toBe('wall'));
    await flush();
    expect(scrolled).toContain(target);
  } finally {
    tops.mockRestore();
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    delete Element.prototype.scrollIntoView;
  }
});

test('a page that draws the world (the old wardrobe link, now the garage) is drawn again with it and stays visible meanwhile', async () => {
  window.history.replaceState({}, '', '/wardrobe');
  await boot();
  const heading = outlet().querySelector('h1');
  release(createWorld);
  await vi.waitFor(() => expect(outlet().querySelector('h1')).not.toBe(heading));
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('wall'));
  // The garage shop takes half the screen next to the donkey.
  expect(outlet().dataset.dock).toBe('half');
});

test('the world joins once any page is on screen, even if the first one never finishes loading', async () => {
  // The garage's view never arrives (a request that hangs); this main.js is fresh, so the patch
  // stays in this test.
  let unblock;
  const garage = ROUTES.find((route) => route.path === '/garage');
  garage.load = () => new Promise((resolve) => (unblock = () => resolve({ render: () => document.createElement('div') })));
  release(createWorld);
  window.history.replaceState({}, '', '/garage');
  booted = bootstrap();
  expect(unblock).toBeTypeOf('function');
  try {
    // The pupil gives up waiting for the garage and opens the subjects.
    const link = Object.assign(document.createElement('a'), { href: '/subjects' });
    document.body.append(link);
    link.click();
    // Room for a loaded machine: the subjects page loads its content first.
    await vi.waitFor(() => expect(outlet().querySelector('h1')).not.toBeNull(), { timeout: 5000 });
    await vi.waitFor(() => expect(createWorld).toHaveBeenCalled(), { timeout: 5000 });
    expect(document.querySelector('.route-progress').hidden).toBe(true);
  } finally {
    unblock();
  }
  app = await booted;
}, 20000);

test('the world part of the bar stops after 8 s; a chunk that comes later still joins', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.history.replaceState({}, '', '/subjects');
  booted = bootstrap();
  await vi.waitFor(() => expect(outlet().querySelector('h1')).not.toBeNull());
  await vi.advanceTimersByTimeAsync(200);
  expect(document.querySelector('.route-progress').hidden).toBe(false);
  await vi.advanceTimersByTimeAsync(9000);
  expect(document.querySelector('.route-progress').hidden).toBe(true);
  release(createWorld);
  vi.useRealTimers();
  app = await booted;
  await vi.waitFor(() => expect(app.world).not.toBeNull());
  expect(document.querySelector('.route-progress').hidden).toBe(true);
});

test('tapping Play keeps the world behind the old page until the game page is shown', async () => {
  release(createWorld);
  window.history.replaceState({}, '', '/subjects');
  await boot();
  await vi.waitFor(() => expect(outlet().dataset.panel).toBe('caption'));
  const world = app.world;
  const going = app.router.navigate('/play');
  expect(world.halt).not.toHaveBeenCalled();
  expect(document.body.classList.contains('world-off')).toBe(false);
  await going;
  expect(world.halt).toHaveBeenCalled();
  expect(document.body.classList.contains('world-off')).toBe(true);
  expect(outlet().dataset.panel).toBe('none');
  // Leaving the game wakes the world as soon as the next page is asked for.
  const back = app.router.navigate('/subjects');
  expect(world.resume).toHaveBeenCalled();
  expect(document.body.classList.contains('world-off')).toBe(false);
  await back;
});

test('an old address keeps its query: /wardrobe?item= opens the garage on that item, no sign-up first', async () => {
  release(createWorld);
  localStorage.clear();
  window.history.replaceState({}, '', '/wardrobe?item=kiber');
  await boot();
  expect(window.location.pathname).toBe('/garage');
  expect(new URLSearchParams(window.location.search).get('item')).toBe('kiber');
});

// Last in the file: the router of a failed boot keeps its listeners.
test('after a failed boot the world does not join over the "reload the page" message', async () => {
  // The address cannot be read: the first page never starts and bootstrap rejects.
  const broken = new Proxy(window, {
    get(target, key) {
      if (key === 'location') throw new Error('no location');
      const value = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  release(createWorld);
  await expect(bootstrap({ win: broken })).rejects.toThrow();
  await new Promise((resolve) => setTimeout(resolve, 300));
  // Only this boot counts (the test before may still be joining its own world).
  expect(createWorld.mock.calls.filter(([, opts]) => opts.win === broken)).toHaveLength(0);
  expect(document.querySelector('.world-host')).toBeNull();
});
