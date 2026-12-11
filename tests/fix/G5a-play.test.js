// Final-review fixes in the game rules and the play view (group G5a): a lost context in the
// gap between questions, the boost over the wave, quitting with the query, the crossroad
// order, the flat wave bonus, /play?go=1, the tier handed to the scene, the finish jingle,
// the setup hint, the pause dialog, same-named topics and the HUD question number.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderPlay, unmount as unmountPlay } from '../../src/views/play.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { KINDS, kindFor, WAVE_BONUS, createRun, resolveRun, collectCoin, runPayout, perksFrom, RUN_LENGTH } from '../../src/game/logic.js';
import { createAudio } from '../../src/game/audio.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const gl = vi.hoisted(() => ({ on: false, driver: null, opts: null }));
vi.mock('../../src/ui/webgl.js', () => ({ hasWebGL: () => gl.on }));
vi.mock('../../src/game/scene.js', () => ({
  createSceneDriver: (host, opts) => {
    gl.opts = opts;
    return gl.driver;
  },
}));

const T = 'mat.alg.lin-eq';
const T2 = 'mat.alg.quad';
const text = (s) => ({ ru: s, uz: s });
const choice = (id, n = 4) => ({ id, type: 'choice', q: text(`В ${id}`), options: ['1', '2', '3', '4'].slice(0, n), answer: 1, hint: text('П'), explain: text('Разбор') });
const makeTopic = (n = 4) => ({ id: T, title: text('Линейные уравнения'), runner: [...Array(30)].map((_, i) => choice(`${T}.run.${i}`, n)) });
const index = {
  subject: 'matematika',
  topics: [
    { id: T, title: text('Линейные уравнения'), grade: 7, stage: 'maktab', available: true },
    { id: T2, title: text('Квадратные уравнения'), grade: 8, stage: 'maktab', available: true },
  ],
};
const catalog = { subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }], stages: {} };
const profile = { donkeyName: 'Boy', grade: 7, createdAt: 1 };
const i18n = createI18n({ ru, uz }, 'ru');
const SECONDS = 8;

function ctx(state = {}, topic = makeTopic(), extra = {}) {
  return {
    store: createStore({ ...initialState(), profile, ...state }),
    i18n,
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams('map=la'),
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => topic },
    ...extra,
  };
}

const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const hearts = (el) => [...el.querySelector('.run-lives').textContent].length;
const buttons = (el) => [...el.querySelectorAll('.run-answer')];
const taskOf = (el, topic) => topic.runner.find((t) => el.querySelector('.run-q').textContent === t.q.ru);
const rightButton = (el, topic) => buttons(el).find((b) => b.dataset.option === String(taskOf(el, topic).answer));
const attempts = (c) => Object.values(c.store.getState().progress).flatMap((p) => p.attempts);
const gameEvents = (c) => c.store.getState().events.filter((e) => e.type === 'game');

async function startRun(el) {
  document.body.append(el);
  el.querySelector('[data-action="start"]').click();
  await vi.advanceTimersByTimeAsync(10);
}

function fakeScene() {
  let arrive = null;
  const calls = [];
  const log = (name) => (...args) => calls.push([name, ...args]);
  return {
    mode: 'scene',
    calls,
    arrive: (...a) => arrive?.(...a),
    startGate(l, s, cb) {
      calls.push(['startGate']);
      arrive = cb;
    },
    startCrossroad(l, s, cb) {
      calls.push(['startCrossroad']);
      arrive = cb;
    },
    startTsunami(s, cb) {
      calls.push(['startTsunami']);
      arrive = cb;
    },
    choose: log('choose'),
    move: log('move'),
    steerAt: log('steerAt'),
    skip: log('skip'),
    effect: log('effect'),
    pause: log('pause'),
    resume: log('resume'),
    dispose: log('dispose'),
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
  gl.on = false;
  gl.driver = null;
  gl.opts = null;
  vi.useFakeTimers();
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => {
  unmountPlay();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('game I2: WebGL lost in the gap between two questions', () => {
  // The probe's sequence: Q1 arrives, the context goes 50 ms later, the pupil taps at once,
  // then leaves the page.
  test('the run does not go on after leaving: no answers filed, nothing paid', async () => {
    gl.on = true;
    const d = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(el);
    d.arrive(Number(rightButton(el, topic).dataset.lane));
    await vi.advanceTimersByTimeAsync(50);
    gl.opts.onLost();
    rightButton(el, topic).click();
    const before = attempts(c).length;
    const wallet = c.store.getState().wallet.tanga;
    unmountPlay();
    el.remove();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(15 * 9000);
    expect(attempts(c)).toHaveLength(before);
    expect(c.store.getState().wallet.tanga).toBe(wallet);
    expect(gameEvents(c)).toHaveLength(0);
  });

  test('the quiz takes over with the next question once, after the usual pause', async () => {
    gl.on = true;
    const d = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(el);
    const first = el.querySelector('.run-q').textContent;
    d.arrive(Number(rightButton(el, topic).dataset.lane));
    await vi.advanceTimersByTimeAsync(50);
    gl.opts.onLost();
    expect(el.querySelector('.run-fallback')).not.toBeNull();
    // Still the gap: the answered question stays until the pause is over.
    expect(el.querySelector('.run-q').textContent).toBe(first);
    await vi.advanceTimersByTimeAsync(400);
    expect(el.querySelector('.run-q').textContent).not.toBe(first);
    rightButton(el, topic).click();
    await vi.advanceTimersByTimeAsync(400);
    expect(attempts(c)).toHaveLength(2);
    // Question 3 has one clock: it runs out once, a heart goes once.
    await vi.advanceTimersByTimeAsync(SECONDS * 1000 + 100);
    expect(attempts(c)).toHaveLength(3);
    expect(hearts(el)).toBe(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(attempts(c)).toHaveLength(3);
  });

  test('a context lost with a question open asks that question again in the quiz', async () => {
    gl.on = true;
    gl.driver = fakeScene();
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(el);
    const first = el.querySelector('.run-q').textContent;
    gl.opts.onLost();
    expect(el.querySelector('.run-q').textContent).toBe(first);
    rightButton(el, topic).click();
    expect(attempts(c)).toHaveLength(1);
  });

  test('a loss reported after leaving (the stage disposing) starts nothing', async () => {
    gl.on = true;
    gl.driver = fakeScene();
    const c = ctx();
    const el = await renderPlay(c);
    await startRun(el);
    unmountPlay();
    gl.opts.onLost();
    expect(el.querySelector('.run-fallback')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('game M3: a boost over the wave', () => {
  test('waits as long as a jump before the next question', async () => {
    const topic = makeTopic();
    const c = ctx({ inventory: { ...initialState().inventory, equipped: { ...initialState().inventory.equipped, back: 'metan' } } }, topic);
    const el = await renderPlay(c);
    await startRun(el);
    for (let i = 0; i < 3; i++) {
      rightButton(el, topic).click();
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(el.querySelector('.run-tsunami')).not.toBeNull();
    el.querySelector('.run-boost').click();
    await vi.advanceTimersByTimeAsync(400);
    expect(el.querySelector('.run-tsunami')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(600);
    expect(el.querySelector('.run-tsunami')).toBeNull();
  });

  test('a pause in the middle of the leap holds the rest of it: the next question waits after Resume', async () => {
    gl.on = true;
    const d = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(el);
    for (let i = 0; i < 3; i++) {
      d.arrive(Number(rightButton(el, topic).dataset.lane));
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(d.calls.at(-1)[0]).toBe('startTsunami');
    rightButton(el, topic).click();
    await vi.advanceTimersByTimeAsync(300);
    key('Escape');
    await vi.advanceTimersByTimeAsync(5000);
    el.querySelector('[data-action="resume"]').click();
    const starts = () => d.calls.filter(([name]) => name.startsWith('start')).length;
    expect(starts()).toBe(4);
    await vi.advanceTimersByTimeAsync(500);
    expect(starts()).toBe(4);
    await vi.advanceTimersByTimeAsync(200);
    expect(starts()).toBe(5);
  });
});

describe('game M5: quitting keeps the demo and topic query', () => {
  test('Quit goes back to /play with ?demo and ?topic, without ?go', async () => {
    const c = ctx({}, makeTopic(), { query: new URLSearchParams(`map=la&demo=1&topic=${T2}`) });
    const el = await renderPlay(c);
    await startRun(el);
    el.querySelector('[data-action="pause"]').click();
    const quit = el.querySelector('[data-action="quit"]');
    expect(quit.getAttribute('href')).toBe(`/play?map=la&demo=1&topic=${T2}`);
    quit.click();
    expect(c.navigate).toHaveBeenCalledWith(`/play?map=la&demo=1&topic=${T2}`, { replace: true });
  });

  test('a run started by ?go=1 does not start again on Quit', async () => {
    const c = ctx({}, makeTopic(), { query: new URLSearchParams('map=la&go=1&demo=1') });
    const el = await renderPlay(c);
    document.body.append(el);
    await vi.advanceTimersByTimeAsync(50);
    el.querySelector('[data-action="pause"]').click();
    el.querySelector('[data-action="quit"]').click();
    expect(c.navigate).toHaveBeenCalledWith('/play?map=la&demo=1', { replace: true });
  });
});

describe('game M6: crossroads are counted among the questions that are not the wave', () => {
  const { GATES, CROSSROAD, TSUNAMI } = KINDS;

  test('no crossroad comes right after (or right before) the wave', () => {
    const kinds = [...Array(4 * RUN_LENGTH)].map((_, i) => kindFor(i));
    kinds.forEach((k, i) => {
      if (k !== TSUNAMI) return;
      expect(kinds[i + 1]).not.toBe(CROSSROAD);
      if (i > 0) expect(kinds[i - 1]).not.toBe(CROSSROAD);
    });
  });

  test('of the questions that are not the wave, every third is a crossroad, starting with question 2', () => {
    const kinds = [...Array(RUN_LENGTH)].map((_, i) => kindFor(i));
    expect(kinds).toEqual([GATES, CROSSROAD, GATES, TSUNAMI, GATES, CROSSROAD, GATES, TSUNAMI, GATES, CROSSROAD, GATES, TSUNAMI, GATES, CROSSROAD, GATES]);
    const rest = kinds.filter((k) => k !== TSUNAMI);
    rest.forEach((k, i) => expect(k).toBe(i % 3 === 1 ? CROSSROAD : GATES));
  });

  test('the demo order stays arches, crossroad, wave', () => {
    expect([...Array(6)].map((_, i) => kindFor(i, { demo: true }))).toEqual([GATES, CROSSROAD, TSUNAMI, GATES, CROSSROAD, TSUNAMI]);
  });
});

describe('spec M13: the wave bonus is a flat £5', () => {
  const questions = (n) => [...Array(n)].map((_, i) => ({ topicId: 't', task: { id: `q${i}`, options: ['0', '1', '2', '3'], answer: 0 } }));

  test('the cart multiplies answers and road coins, not the jump over the wave', () => {
    const perks = perksFrom({ back: 'arava' });
    let run = createRun({ questions: questions(2), perks });
    run = resolveRun(run, 'correct', { wave: true });
    run = collectCoin(collectCoin(run));
    run = resolveRun(run, 'wrong');
    // (5 + 2 coins) × 1.5, rounded, plus the jump.
    expect(runPayout(run, perks)).toBe(Math.round(7 * 1.5) + WAVE_BONUS);
  });

  test('without the cart nothing changes', () => {
    const perks = perksFrom({});
    let run = createRun({ questions: questions(2), perks });
    run = resolveRun(run, 'correct', { wave: true });
    run = resolveRun(run, 'wrong');
    expect(runPayout(run, perks)).toBe(5 + WAVE_BONUS);
  });
});

describe('spec I1: /play?go=1 starts the run at once', () => {
  test('the run starts as soon as the page is on screen', async () => {
    const c = ctx({}, makeTopic(), { query: new URLSearchParams('map=la&go=1') });
    const el = await renderPlay(c);
    document.body.append(el);
    await vi.advanceTimersByTimeAsync(50);
    expect(el.querySelector('.run')).not.toBeNull();
    expect(el.querySelector('.run-q').textContent).not.toBe('');
  });

  test('with ?topic= it starts with only that topic', async () => {
    const loadTopic = vi.fn(async () => makeTopic());
    const c = ctx({}, makeTopic(), { query: new URLSearchParams(`map=la&go=1&topic=${T2}`) });
    c.content.loadTopic = loadTopic;
    const el = await renderPlay(c);
    document.body.append(el);
    await vi.advanceTimersByTimeAsync(50);
    expect(el.querySelector('.run')).not.toBeNull();
    expect(loadTopic.mock.calls.map(([, id]) => id)).toEqual([T2]);
  });

  test('a page that never reaches the screen, or is left first, never starts a run', async () => {
    const c = ctx({}, makeTopic(), { query: new URLSearchParams('map=la&go=1') });
    const el = await renderPlay(c);
    await vi.advanceTimersByTimeAsync(5000);
    expect(el.querySelector('.run')).toBeNull();
    expect(document.body.classList.contains('is-running')).toBe(false);

    const el2 = await renderPlay(c);
    unmountPlay();
    document.body.append(el2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(el2.querySelector('.run')).toBeNull();
    expect(document.body.classList.contains('is-running')).toBe(false);
  });

  test('once started, the address drops ?go=1 and keeps the rest, so a refresh does not start another run', async () => {
    history.replaceState({}, '', '/play?map=la&go=1&demo=1');
    try {
      const c = ctx({}, makeTopic(), { query: new URLSearchParams('map=la&go=1&demo=1') });
      const el = await renderPlay(c);
      document.body.append(el);
      await vi.advanceTimersByTimeAsync(50);
      expect(el.querySelector('.run')).not.toBeNull();
      expect(location.pathname + location.search).toBe('/play?map=la&demo=1');
    } finally {
      history.replaceState({}, '', '/');
    }
  });

  // The router hands the view router.current.query itself; a cancelled Back pushes the address
  // back from it, which must not bring ?go=1 back.
  test('once started, ?go is dropped from the query the router keeps too', async () => {
    const query = new URLSearchParams('map=la&go=1&demo=1');
    const c = ctx({}, makeTopic(), { query });
    const el = await renderPlay(c);
    document.body.append(el);
    await vi.advanceTimersByTimeAsync(50);
    expect(el.querySelector('.run')).not.toBeNull();
    expect(query.has('go')).toBe(false);
    expect(query.get('demo')).toBe('1');
  });

  test('without ?go=1 the setup waits for Start', async () => {
    const el = await renderPlay(ctx());
    document.body.append(el);
    await vi.advanceTimersByTimeAsync(50);
    expect(el.querySelector('.run')).toBeNull();
    expect(el.querySelector('[data-action="start"]')).not.toBeNull();
  });
});

describe('perf I2: the world tier reaches the game scene', () => {
  test('createSceneDriver gets quality: world.tier', async () => {
    gl.on = true;
    gl.driver = fakeScene();
    const c = ctx({}, makeTopic(), { world: { tier: 'low' } });
    const el = await renderPlay(c);
    await startRun(el);
    expect(gl.opts.quality).toBe('low');
  });

  test('with no world the scene decides for itself', async () => {
    gl.on = true;
    gl.driver = fakeScene();
    const el = await renderPlay(ctx());
    await startRun(el);
    expect(gl.opts.quality).toBeUndefined();
  });
});

describe('perf X: the finish jingle is heard', () => {
  function fakeAudioContext() {
    const made = [];
    class FakeContext {
      constructor() {
        this.currentTime = 0;
        this.destination = {};
        this.close = vi.fn();
        this.resume = vi.fn();
        made.push(this);
      }
      createOscillator() {
        return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n) => n, start() {}, stop() {} };
      }
      createGain() {
        return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n) => n };
      }
    }
    vi.stubGlobal('AudioContext', FakeContext);
    return made;
  }

  test('dispose right after the jingle closes the audio only once it has played', () => {
    const made = fakeAudioContext();
    const audio = createAudio(true);
    audio.play('finish');
    audio.dispose();
    expect(made[0].close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    expect(made[0].close).toHaveBeenCalledTimes(1);
  });

  test('with nothing playing, dispose closes at once', () => {
    const made = fakeAudioContext();
    const audio = createAudio(true);
    audio.play('coin');
    made[0].currentTime = 1;
    audio.dispose();
    expect(made[0].close).toHaveBeenCalledTimes(1);
  });
});

describe('i18n-a11y M5: the setup hint names every kind of question', () => {
  test.each([['ru', ru], ['uz', uz], ['en', en], ['de', de]])('%s play.hint.china names the red ring, keys 1–3 and Esc', (lang, dict) => {
    const hint = dict['play.hint.china'];
    expect(hint).toContain('1–3');
    expect(hint).toContain('Esc');
    expect(hint.length).toBeGreaterThan(60);
  });

  test.each([['ru', ru], ['uz', uz], ['en', en], ['de', de]])('%s play.hint.la covers arches, crossroads, the tsunami test and keys 1–4', (lang, dict) => {
    const hint = dict['play.hint.la'];
    expect(hint).toContain('1–3');
    expect(hint).toContain('1–4');
    expect(hint).toContain('A–D');
    expect(hint).toContain('Esc');
    const crossroad = { ru: 'перекрёст', uz: 'chorraha', en: 'crossroads', de: 'Kreuzung' }[lang];
    const tsunami = { ru: 'цунами', uz: 'tsunami', en: 'tsunami', de: 'Tsunami' }[lang];
    expect(hint.toLowerCase()).toContain(crossroad.toLowerCase());
    expect(hint.toLowerCase()).toContain(tsunami.toLowerCase());
  });
});

describe('i18n-a11y M8: the pause dialog is described', () => {
  test('aria-describedby points at the quit warning', async () => {
    const el = await renderPlay(ctx());
    await startRun(el);
    const dialog = el.querySelector('.run-pause');
    const id = dialog.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    expect(el.querySelector(`#${id}`).textContent).toBe(i18n.t('play.quitWarn'));
  });
});

describe('visual M10: topic chips and the HUD question number', () => {
  test('on /play the subject is chosen first, then one of its topics', async () => {
    const twoSubjects = {
      subjects: [
        { id: 'ona-tili', prefix: 'ona', name: text('Родной язык'), color: '#000', order: 1 },
        { id: 'rus-tili', prefix: 'rus', name: text('Русский язык'), color: '#000', order: 2 },
      ],
      stages: {},
    };
    const indexes = {
      'ona-tili': { topics: [{ id: 'ona.a', title: text('Части речи'), available: true }, { id: 'ona.b', title: text('Фонетика'), available: true }] },
      'rus-tili': { topics: [{ id: 'rus.a', title: text('Части речи'), available: true }] },
    };
    const c = ctx();
    c.content = { loadSubjects: async () => twoSubjects, loadSubjectIndex: async (id) => indexes[id], loadTopic: async () => makeTopic() };
    const el = await renderPlay(c);
    const subjects = [...el.querySelectorAll('.play-subject')].map((l) => l.textContent);
    expect(subjects).toEqual(['Родной язык', 'Русский язык']);
    const topics = () => [...el.querySelectorAll('.play-topic input')].map((i) => i.value);
    expect(topics()).toEqual(['ona.a', 'ona.b']);
    // One topic at a time: the radios share a name.
    expect(el.querySelectorAll('.play-topic input[type="radio"]:checked')).toHaveLength(1);
    const rus = el.querySelector('.play-subject input[value="rus-tili"]');
    rus.checked = true;
    rus.dispatchEvent(new Event('change'));
    expect(topics()).toEqual(['rus.a']);
  });

  test('the HUD counts the question on screen, not the next one, during the pause between', async () => {
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(el);
    const score = () => el.querySelector('.run-score').textContent;
    expect(score()).toBe(i18n.t('play.score', { n: '0', index: 1, total: 15 }));
    rightButton(el, topic).click();
    expect(score()).toBe(i18n.t('play.score', { n: '5', index: 1, total: 15 }));
    await vi.advanceTimersByTimeAsync(400);
    expect(score()).toBe(i18n.t('play.score', { n: '5', index: 2, total: 15 }));
  });
});
