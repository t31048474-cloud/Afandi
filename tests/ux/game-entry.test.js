// Entering and pausing the game: pause on Esc, tab switch and blur; topic picking; the
// onboarding hand-off; the home call to action.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { render as renderPlay, unmount as unmountPlay } from '../../src/views/play.js';
import { render as renderStart } from '../../src/views/start.js';
import { render as renderHome, unmount as unmountHome } from '../../src/views/home.js';
import { attachRunInput } from '../../src/game/input.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { markTheoryDone, recordRunnerAttempt } from '../../src/store/progress.js';
import { dayKey } from '../../src/economy/streak.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const stage = vi.hoisted(() => ({ tick: null, world: null }));
vi.mock('../../src/three/renderer.js', () => ({
  createStage: () => ({
    scene: (stage.scene = new THREE.Scene()),
    camera: (stage.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400)),
    start(fn) {
      stage.tick = fn;
    },
    halt() {
      stage.halted = true;
    },
    resume() {
      stage.halted = false;
    },
    dispose() {},
  }),
}));
vi.mock('../../src/game/la-world.js', () => ({
  LANE: 2.6,
  createLAWorld: () => (stage.world = { update: vi.fn(), showCrossroad() {}, showBeach() {}, turn() {}, dispose() {}, heading: 0 }),
}));
vi.mock('../../src/game/tsunami.js', () => ({
  WAVE_HEIGHT: 27,
  createTsunami: () => ({ active: false, crest: 0, prepare() {}, start() {}, hurry() {}, update() {}, jumpOver() {}, crash() {}, setAspect() {}, reset() {}, dispose() {} }),
}));
vi.mock('../../src/three/donkey.js', () => ({
  createDonkey: () => ({ group: new THREE.Group(), update() {}, dispose() {} }),
}));
vi.mock('../../src/game/gates.js', () => ({
  createGateKit: () => ({
    make: () => ({ group: new THREE.Group(), draw() {}, dispose() {} }),
    dispose() {},
  }),
}));

const T = 'mat.alg.lin-eq';
const T2 = 'mat.alg.quad';
const text = (s) => ({ ru: s, uz: s });
const choice = (id) => ({ id, type: 'choice', q: text(`В ${id}`), options: ['1', '2', '3', '4'], answer: 1, hint: text('П'), explain: text('Разбор') });
const topic = { id: T, title: text('Линейные уравнения'), runner: [...Array(30)].map((_, i) => choice(`${T}.run.${i}`)) };
const index = {
  subject: 'matematika',
  topics: [
    { id: T, title: topic.title, grade: 7, stage: 'maktab', available: true },
    { id: T2, title: text('Квадратные уравнения'), grade: 8, stage: 'maktab', available: true },
    { id: 'mat.x.y', title: text('Другое'), grade: 8, stage: 'tuman', available: false },
  ],
};
const catalog = { subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }], stages: {} };
const profile = { donkeyName: 'Boy', grade: 7, createdAt: 1 };
const i18n = createI18n({ ru, uz }, 'ru');

function ctx(state = {}, extra = {}) {
  return {
    store: createStore({ ...initialState(), profile, ...state }),
    i18n,
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(),
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => topic },
    ...extra,
  };
}

const unlocked = (state = { ...initialState(), profile }) => markTheoryDone(state, T);
const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const hearts = (el) => [...el.querySelector('.run-lives').textContent].length;
const overlay = (el) => el.querySelector('.run-pause');
const isPaused = (el) => overlay(el) && !overlay(el).hidden;

// jsdom reports an unfocused document; a pupil pressing Start has focus.
beforeEach(() => {
  document.body.innerHTML = '';
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

describe('pausing a run', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    unmountPlay();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function startRun(c = ctx(unlocked())) {
    const el = await renderPlay(c);
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    await vi.advanceTimersByTimeAsync(10);
    return { c, el };
  }

  test('a run that starts in an unfocused window starts paused', async () => {
    document.hasFocus.mockReturnValue(false);
    const { el } = await startRun();
    expect(isPaused(el)).toBe(true);
    vi.advanceTimersByTime(30000);
    el.querySelector('[data-action="resume"]').click();
    expect(hearts(el)).toBe(3);
    expect(el.querySelector('.run-clock').textContent).not.toBe('0');
  });

  test('after leaving, the overlay that is still on screen cannot restart the clock', async () => {
    const { el } = await startRun();
    key('Escape');
    unmountPlay();
    const clock = el.querySelector('.run-clock').textContent;
    el.querySelector('[data-action="resume"]').click();
    vi.advanceTimersByTime(5000);
    expect(el.querySelector('.run-clock').textContent).toBe(clock);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('Esc stops the gate timer and the countdown, and Resume continues the time that was left', async () => {
    const { el } = await startRun();
    expect(isPaused(el)).toBe(false);
    vi.advanceTimersByTime(3000);
    key('Escape');
    expect(isPaused(el)).toBe(true);
    expect(el.querySelector('.run').hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.dataset.action).toBe('resume');
    const clock = el.querySelector('.run-clock').textContent;
    const width = el.querySelector('.run-time-fill').style.width;
    vi.advanceTimersByTime(30000);
    expect(hearts(el)).toBe(3);
    expect(el.querySelector('.run-clock').textContent).toBe(clock);
    expect(el.querySelector('.run-time-fill').style.width).toBe(width);

    el.querySelector('[data-action="resume"]').click();
    expect(isPaused(el)).toBe(false);
    expect(el.querySelector('.run').hasAttribute('inert')).toBe(false);
    vi.advanceTimersByTime(4900);
    expect(hearts(el)).toBe(3);
    vi.advanceTimersByTime(200);
    expect(hearts(el)).toBe(2);
  });

  test('Esc again resumes, like the button', async () => {
    const { el } = await startRun();
    key('Escape');
    expect(isPaused(el)).toBe(true);
    key('Escape');
    expect(isPaused(el)).toBe(false);
  });

  test('a hidden tab and a window blur pause too', async () => {
    const { el } = await startRun();
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(isPaused(el)).toBe(true);
    vis.mockRestore();
    el.querySelector('[data-action="resume"]').click();
    expect(isPaused(el)).toBe(false);
    window.dispatchEvent(new Event('blur'));
    expect(isPaused(el)).toBe(true);
  });

  test('coming back to the tab does not resume by itself', async () => {
    const { el } = await startRun();
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    expect(isPaused(el)).toBe(true);
  });

  test('while paused, answer buttons, number keys and boost do nothing', async () => {
    const { c, el } = await startRun();
    key('Escape');
    el.querySelector('.run-answer').click();
    key('1');
    key(' ');
    expect(c.store.getState().progress[T].attempts).toHaveLength(0);
    expect(el.querySelector('.run-answer').disabled).toBe(false);
  });

  test('a pause between two gates holds the next question until Resume', async () => {
    const { el } = await startRun();
    const first = el.querySelector('.run-q').textContent;
    const task = topic.runner.find((t) => first.includes(t.q.ru));
    [...el.querySelectorAll('.run-answer')].find((b) => b.dataset.option === String(task.answer)).click();
    key('Escape');
    vi.advanceTimersByTime(5000);
    expect(el.querySelector('.run-q').textContent).toBe(first);
    el.querySelector('[data-action="resume"]').click();
    vi.advanceTimersByTime(400);
    expect(el.querySelector('.run-q').textContent).not.toBe(first);
    expect(el.querySelector('.run-answer').disabled).toBe(false);
  });

  test('the HUD pause button opens the same overlay, whose Quit warns and leaves without a new history entry', async () => {
    const { c, el } = await startRun();
    el.querySelector('[data-action="pause"]').click();
    expect(isPaused(el)).toBe(true);
    expect(overlay(el).textContent).toContain(i18n.t('play.quitWarn'));
    el.querySelector('[data-action="quit"]').click();
    expect(c.navigate).toHaveBeenCalledWith('/play', { replace: true });
    expect(c.store.getState().wallet.tanga).toBe(0);
  });

  function trackListeners() {
    const live = new Map();
    for (const target of [window, document]) {
      const add = target.addEventListener.bind(target);
      const remove = target.removeEventListener.bind(target);
      vi.spyOn(target, 'addEventListener').mockImplementation((type, fn, opts) => {
        if (['keydown', 'blur', 'visibilitychange'].includes(type)) live.set(fn, type);
        return add(type, fn, opts);
      });
      vi.spyOn(target, 'removeEventListener').mockImplementation((type, fn, opts) => {
        live.delete(fn);
        return remove(type, fn, opts);
      });
    }
    return live;
  }

  test('leaving the view removes every pause listener', async () => {
    const live = trackListeners();
    await startRun();
    // Two keydowns: the run input (Esc, arrows, 1–3) and the closed test's fourth letter.
    expect([...live.values()].sort()).toEqual(['blur', 'keydown', 'keydown', 'visibilitychange']);
    unmountPlay();
    expect(live.size).toBe(0);
  });

  test('the end of a run removes every pause listener', async () => {
    const live = trackListeners();
    const { el } = await startRun();
    await vi.advanceTimersByTimeAsync(3 * 9000);
    expect(el.querySelector('.run-result')).not.toBeNull();
    expect(live.size).toBe(0);
    window.dispatchEvent(new Event('blur'));
    expect(el.querySelector('.run-pause')).toBeNull();
  });
});

describe('scene driver pause', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createRadialGradient: () => ({ addColorStop() {} }),
      fillRect() {},
    });
  });
  afterEach(() => vi.restoreAllMocks());

  const frames = (n) => {
    for (let i = 0; i < n; i++) stage.tick(0.05);
  };

  test('pausing freezes the gate and the road, and resuming carries on from where it stopped', async () => {
    const { createSceneDriver } = await import('../../src/game/scene.js');
    const driver = createSceneDriver(document.createElement('div'), { equipped: {} });
    const labels = [{ letter: 'A', text: '1' }, { letter: 'B', text: '2' }, { letter: 'C', text: '3' }];
    const arrive = vi.fn();
    driver.startGate(labels, 2, arrive);
    frames(20); // 1 s of the 2 s gate
    driver.pause();
    const roadCalls = stage.world.update.mock.calls.length;
    frames(200);
    expect(arrive).not.toHaveBeenCalled();
    expect(stage.world.update.mock.calls.length).toBe(roadCalls);
    driver.resume();
    frames(19);
    expect(arrive).not.toHaveBeenCalled();
    frames(2);
    expect(arrive).toHaveBeenCalledTimes(1);
    driver.dispose();
  });

  // Where lane i is drawn on screen, as fractions of the stage, at depth z and height y.
  const onScreen = (camera, x, y, z) => {
    camera.updateMatrixWorld();
    const p = new THREE.Vector3(x, y, z).project(camera);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  };

  test('a tap steers to the lane drawn under it, without hurrying the gate', async () => {
    const { createSceneDriver } = await import('../../src/game/scene.js');
    const driver = createSceneDriver(document.createElement('div'), { equipped: {} });
    const camera = stage.camera;
    camera.aspect = 1280 / 720;
    camera.updateProjectionMatrix();
    const labels = [{ letter: 'A', text: '1' }, { letter: 'B', text: '2' }, { letter: 'C', text: '3' }];
    const arrive = vi.fn();
    driver.startGate(labels, 1, arrive);
    frames(1);
    // On a wide screen the left lane at the donkey sits well inside the middle third.
    const [nx, ny] = onScreen(camera, -2.6, 0.6, 0);
    expect(nx).toBeGreaterThan(1 / 3);
    driver.steerAt(nx, ny);
    frames(18);
    expect(arrive).not.toHaveBeenCalled();
    frames(2);
    expect(arrive).toHaveBeenCalledWith(0);
    driver.dispose();
  });

  test('a tap on a far arch steers to that arch', async () => {
    const { createSceneDriver } = await import('../../src/game/scene.js');
    const driver = createSceneDriver(document.createElement('div'), { equipped: {} });
    const camera = stage.camera;
    camera.aspect = 1280 / 720;
    camera.updateProjectionMatrix();
    const labels = [{ letter: 'A', text: '1' }, { letter: 'B', text: '2' }, { letter: 'C', text: '3' }];
    const arrive = vi.fn();
    driver.startGate(labels, 2, arrive);
    frames(4);
    const z = stage.scene.children.find((c) => c.isGroup && c.visible && c.position.z < -20)?.position.z ?? -50;
    const [nx, ny] = onScreen(camera, 2.6, 2.2, z);
    driver.steerAt(nx, ny);
    frames(60);
    expect(arrive).toHaveBeenCalledWith(2);
    driver.dispose();
  });

  test('a paused run stops drawing and resumes drawing', async () => {
    const { createSceneDriver } = await import('../../src/game/scene.js');
    const driver = createSceneDriver(document.createElement('div'), { equipped: {} });
    driver.pause();
    expect(stage.halted).toBe(true);
    driver.resume();
    expect(stage.halted).toBe(false);
    driver.dispose();
  });
});

describe('run input', () => {
  const setup = () => {
    const target = document.createElement('div');
    target.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 600 });
    const handlers = { onMove: vi.fn(), onChoose: vi.fn(), onBoost: vi.fn(), onPause: vi.fn(), onTap: vi.fn() };
    const detach = attachRunInput(target, document, handlers);
    const pointer = (type, clientX, clientY = 300) => target.dispatchEvent(new MouseEvent(type, { clientX, clientY }));
    return { target, handlers, detach, pointer };
  };

  test('Esc asks for a pause', () => {
    const { handlers, detach } = setup();
    key('Escape');
    expect(handlers.onPause).toHaveBeenCalledTimes(1);
    detach();
    key('Escape');
    expect(handlers.onPause).toHaveBeenCalledTimes(1);
  });

  test('a held Esc does not flip the pause at the key-repeat rate', () => {
    const { handlers, detach } = setup();
    key('Escape');
    for (let i = 0; i < 5; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true }));
    expect(handlers.onPause).toHaveBeenCalledTimes(1);
    detach();
  });

  test('a tap reports where across the road it landed; a swipe does not', () => {
    const { handlers, pointer } = setup();
    pointer('pointerdown', 250);
    pointer('pointerup', 255);
    expect(handlers.onTap).toHaveBeenCalledWith(255 / 300, 300 / 600);
    pointer('pointerdown', 100);
    pointer('pointerup', 180);
    expect(handlers.onMove).toHaveBeenCalledWith(1);
    expect(handlers.onTap).toHaveBeenCalledTimes(1);
    pointer('pointerdown', 100, 100);
    pointer('pointerup', 105, 300);
    expect(handlers.onTap).toHaveBeenCalledTimes(1);
  });
});

describe('choosing topics', () => {
  afterEach(() => {
    unmountPlay();
    vi.useRealTimers();
  });

  test('with every topic unchecked, Start is disabled and says why', async () => {
    const el = await renderPlay(ctx(unlocked()));
    const start = el.querySelector('[data-action="start"]');
    const hint = el.querySelector('#play-none');
    expect(start.disabled).toBe(false);
    expect(hint.hidden).toBe(true);
    for (const box of el.querySelectorAll('.play-topic input')) {
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    expect(start.disabled).toBe(true);
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe(i18n.t('play.pickTopic'));
    expect(start.getAttribute('aria-describedby')).toBe('play-none');
    const box = el.querySelector('.play-topic input');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(start.disabled).toBe(false);
    expect(hint.hidden).toBe(true);
  });

  test('an exhausted daily limit says the run is practice only', async () => {
    const daily = { date: dayKey(Date.now()), gameTanga: 300, riddleDone: false };
    const el = await renderPlay(ctx({ ...unlocked(), daily }));
    expect(el.textContent).toContain(i18n.t('play.dailyDone'));
    expect(el.textContent).not.toContain(i18n.t('play.daily', { n: '0' }));
  });

  test('the result names the weak topics of the run, with a link back to each', async () => {
    vi.useFakeTimers();
    let state = unlocked();
    for (let i = 0; i < 5; i++) state = recordRunnerAttempt(state, { topicId: T, taskId: `${T}.run.${i}`, correct: false, at: i });
    const el = await renderPlay(ctx(state));
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(3 * 9000);
    const weak = el.querySelector('.run-weak');
    expect(weak).not.toBeNull();
    expect(weak.textContent).toContain(i18n.t('me.radar'));
    expect(weak.querySelector(`a[href="/s/matematika/${T}"]`).textContent).toBe('Линейные уравнения');
  });
});

describe('onboarding hand-off', () => {
  test('after the form, the next page replaces /start so Back does not return to it', async () => {
    const c = ctx({ profile: null }, { query: new URLSearchParams('next=%2Fplay') });
    const el = await renderStart(c);
    el.querySelector('#player-name').value = 'Ali';
    el.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(c.navigate).toHaveBeenCalledWith('/play', { replace: true });
  });
});

describe('home call to action', () => {
  afterEach(() => unmountHome());
  // The study buttons; the hero's "straight to the game" link always goes to /play?go=1.
  const ctas = (el) => [...el.querySelectorAll('a.btn-primary:not([href^="/play"])')];

  test('the page draws before the content has loaded, with an honest default button', async () => {
    let release;
    const c = ctx(unlocked());
    c.content.loadSubjects = () => new Promise((r) => (release = () => r(catalog)));
    const el = await renderHome(c);
    for (const a of ctas(el)) {
      expect(a.getAttribute('href')).toBe('/subjects');
      expect(a.textContent).toBe(i18n.t('play.toSubjects'));
    }
    unmountHome();
    release();
    await el.ready;
    // Left before the content arrived: the old page is not touched any more.
    expect(ctas(el)[0].getAttribute('href')).toBe('/subjects');
  });

  test('a returning pupil continues at the next unfinished topic of the subject they studied last', async () => {
    const el = await renderHome(ctx(unlocked()));
    await el.ready;
    for (const a of ctas(el)) {
      expect(a.getAttribute('href')).toBe(`/s/matematika/${T2}`);
      expect(a.textContent).toBe(i18n.t('home.continue'));
    }
    expect(el.textContent).toContain(i18n.t('home.nextStop', { topic: 'Квадратные уравнения' }));
  });

  test('with every topic of that subject done, it goes to the subjects and says so', async () => {
    const el = await renderHome(ctx(markTheoryDone(unlocked(), T2)));
    await el.ready;
    for (const a of ctas(el)) {
      expect(a.getAttribute('href')).toBe('/subjects');
      expect(a.textContent).toBe(i18n.t('play.toSubjects'));
    }
  });

  test('a pupil who has not studied yet starts from the subjects', async () => {
    const el = await renderHome(ctx());
    await el.ready;
    for (const a of ctas(el)) {
      expect(a.getAttribute('href')).toBe('/subjects');
      expect(a.textContent).toBe(i18n.t('home.cta'));
    }
  });

  test('if the content fails to load, the button still leads somewhere honest', async () => {
    const c = ctx(unlocked());
    c.content.loadSubjects = () => Promise.reject(new Error('offline'));
    const el = await renderHome(c);
    await el.ready;
    for (const a of ctas(el)) {
      expect(a.getAttribute('href')).toBe('/subjects');
      expect(a.textContent).toBe(i18n.t('play.toSubjects'));
    }
  });
});

describe('long words in answer buttons', () => {
  const css = readFileSync('src/styles/game.css', 'utf8');

  test('answers may break a long word anywhere and hyphenate, at every width', () => {
    const rule = css.match(/\.run-answer \{[^}]*\}/)[0];
    expect(rule).toContain('overflow-wrap: anywhere');
    expect(rule).toContain('hyphens: auto');
    expect(css).not.toMatch(/overflow-wrap:\s*normal/);
  });
});

describe('requests from the topic hub and the result screen', () => {
  afterEach(() => unmountPlay());

  test('/play?topic= ticks only that topic', async () => {
    const state = markTheoryDone(unlocked(), T2);
    const el = await renderPlay(ctx(state, { query: new URLSearchParams(`topic=${T2}`) }));
    const ticked = [...el.querySelectorAll('.play-topic')].filter((l) => l.querySelector('input').checked).map((l) => l.textContent);
    expect(ticked).toEqual([expect.stringContaining('Квадратные уравнения')]);
  });

  test('an unknown ?topic= keeps every topic ticked', async () => {
    const state = markTheoryDone(unlocked(), T2);
    const el = await renderPlay(ctx(state, { query: new URLSearchParams('topic=nope') }));
    expect([...el.querySelectorAll('.play-topic input')].every((i) => i.checked)).toBe(true);
  });

  test('results and touch targets do not rest on colour or tiny buttons', () => {
    const css = readFileSync('src/styles/game.css', 'utf8');
    expect(css).toMatch(/\.run-answer\[data-result='correct'\]::after \{\s*content: '✓'/);
    expect(css).toMatch(/\.run-tools \.btn,\s*\.chip \{\s*min-height: 44px/);
  });
});
