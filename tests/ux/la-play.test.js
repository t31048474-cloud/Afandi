// The Los Angeles run in the play view: open without theory, a crossroad on question 2, the
// tsunami's closed test on question 4. The quiz driver runs in jsdom; a recording fake stands
// in for the 3D scene where the test is about what the view asks of it.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderPlay, unmount as unmountPlay } from '../../src/views/play.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { markTheoryDone } from '../../src/store/progress.js';
import { WAVE_BONUS } from '../../src/game/logic.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const gl = vi.hoisted(() => ({ on: false, driver: null }));
vi.mock('../../src/ui/webgl.js', () => ({ hasWebGL: () => gl.on }));
vi.mock('../../src/game/scene.js', () => ({ createSceneDriver: () => gl.driver }));

const T = 'mat.alg.lin-eq';
const T2 = 'mat.alg.quad';
const text = (s) => ({ ru: s, uz: s });
const choice = (id, n = 4) => ({
  id,
  type: 'choice',
  q: text(`В ${id}`),
  options: ['1', '2', '3', '4'].slice(0, n),
  answer: 1,
  hint: text('П'),
  explain: text('Разбор'),
});
const makeTopic = (n = 4) => ({ id: T, title: text('Линейные уравнения'), runner: [...Array(30)].map((_, i) => choice(`${T}.run.${i}`, n)) });
const index = {
  subject: 'matematika',
  topics: [
    { id: T, title: text('Линейные уравнения'), grade: 7, stage: 'maktab', available: true },
    { id: T2, title: text('Квадратные уравнения'), grade: 8, stage: 'maktab', available: true },
    { id: 'mat.x.y', title: text('Другое'), grade: 8, stage: 'tuman', available: false },
  ],
};
const catalog = { subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }], stages: {} };
const profile = { donkeyName: 'Boy', grade: 7, createdAt: 1 };
const i18n = createI18n({ ru, uz }, 'ru');
// Level 1: eight seconds a question.
const SECONDS = 8;

function ctx(state = {}, topic = makeTopic()) {
  return {
    store: createStore({ ...initialState(), profile, ...state }),
    i18n,
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams('map=la'),
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => topic },
  };
}

const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const hearts = (el) => [...el.querySelector('.run-lives').textContent].length;
const amount = (el) => Number(el.querySelector('.run-score').dataset.amount);
const note = (el) => el.querySelector('.run-note');
const buttons = (el) => [...el.querySelectorAll('.run-answer')];
const taskOf = (el, topic) => topic.runner.find((t) => el.querySelector('.run-q').textContent === t.q.ru);
const rightButton = (el, topic) => buttons(el).find((b) => b.dataset.option === String(taskOf(el, topic).answer));
const wrongButton = (el, topic) => buttons(el).find((b) => b.dataset.option !== String(taskOf(el, topic).answer));
// With nothing opened both topics are in the run, so answers may be filed under either.
const attempts = (c) => Object.values(c.store.getState().progress).flatMap((p) => p.attempts);

async function startRun(c, el) {
  document.body.append(el);
  el.querySelector('[data-action="start"]').click();
  await vi.advanceTimersByTimeAsync(10);
}

beforeEach(() => {
  document.body.innerHTML = '';
  gl.on = false;
  gl.driver = null;
  vi.useFakeTimers();
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});
afterEach(() => {
  unmountPlay();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('always open', () => {
  test('a pupil with no opened topic gets a Start button, the maps and one chosen topic', async () => {
    const el = await renderPlay(ctx());
    expect(el.querySelector('h1').textContent).toBe(i18n.t('play.title'));
    const start = el.querySelector('[data-action="start"]');
    expect(start).not.toBeNull();
    expect(start.disabled).toBe(false);
    const topics = [...el.querySelectorAll('.play-topic input')].map((i) => i.value);
    expect(topics).toEqual([T, T2]);
    expect(el.querySelectorAll('.play-topic input:checked')).toHaveLength(1);
    expect([...el.querySelectorAll('.play-map input')].map((i) => i.value)).toEqual(['la', 'china']);
    // ?map=la was asked for, so Los Angeles is the one checked.
    expect(el.querySelector('.play-map input:checked').value).toBe('la');
  });

  test('the subject page lists only its own topics, and ?topic picks one', async () => {
    const c = ctx();
    c.params = { subject: 'matematika' };
    c.query = new URLSearchParams(`map=la&topic=${T2}`);
    const el = await renderPlay(c);
    expect(el.querySelector('h1').textContent).toBe(i18n.t('play.subjectTitle', { subject: 'Математика' }));
    expect(el.querySelector('.play-subject')).toBeNull();
    expect(el.querySelector('.play-topic input:checked').value).toBe(T2);
  });

  test('a run asks the chosen topic only', async () => {
    const loadTopic = vi.fn(async () => makeTopic());
    const c = ctx();
    c.content.loadTopic = loadTopic;
    c.query = new URLSearchParams(`map=la&topic=${T2}`);
    const el = await renderPlay(c);
    await startRun(c, el);
    expect(loadTopic.mock.calls.map(([, id]) => id)).toEqual([T2]);
  });

  test('a run starts without any theory', async () => {
    const c = ctx();
    const el = await renderPlay(c);
    await startRun(c, el);
    expect(el.querySelector('.run-q').textContent).not.toBe('');
    rightButton(el, makeTopic()).click();
    expect(attempts(c)).toHaveLength(1);
  });
});

describe('the crossroad', () => {
  test('question 2 shows three exits labelled with arrows and answers', async () => {
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(c, el);
    expect(el.querySelector('.run-crossroad')).toBeNull();
    expect(note(el).hidden).toBe(true);
    rightButton(el, topic).click();
    vi.advanceTimersByTime(1000);

    const exits = el.querySelectorAll('.run-crossroad .run-answer');
    expect(exits).toHaveLength(3);
    expect([...exits].map((b) => b.querySelector('.fan-key').textContent)).toEqual(['←', '↑', '→']);
    const names = ['play.exitLeft', 'play.exitStraight', 'play.exitRight'].map((k) => i18n.t(k));
    [...exits].forEach((b, i) => {
      expect(b.textContent).toContain(names[i]);
      expect(b.textContent).toContain(topic.runner[0].options[Number(b.dataset.option)]);
    });
    expect(note(el).hidden).toBe(false);
    expect(note(el).textContent).toBe(i18n.t('play.crossroad'));
  });

  test('a number key takes the exit, and the wrong street costs a heart without stopping the run', async () => {
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(c, el);
    rightButton(el, topic).click();
    vi.advanceTimersByTime(1000);
    key(String(Number(wrongButton(el, topic).dataset.lane) + 1));
    expect(attempts(c).at(-1)).toMatchObject({ correct: false });
    expect(hearts(el)).toBe(2);
    vi.advanceTimersByTime(1000);
    expect(el.querySelector('.run-result')).toBeNull();
    expect(el.querySelector('.run-crossroad')).toBeNull();
  });

  test('a two-option task on a crossroad slot runs through arches instead', async () => {
    const topic = makeTopic(2);
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(c, el);
    rightButton(el, topic).click();
    vi.advanceTimersByTime(1000);
    expect(el.querySelector('.run-crossroad')).toBeNull();
    expect(el.querySelectorAll('.run-gates .run-answer')).toHaveLength(2);
  });
});

describe('the tsunami', () => {
  async function toTsunami(topic = makeTopic(), state = {}) {
    const c = ctx(state, topic);
    const el = await renderPlay(c);
    await startRun(c, el);
    for (let i = 0; i < 3; i++) {
      rightButton(el, topic).click();
      // Just past the pause between questions, so the wave's clock has barely started.
      vi.advanceTimersByTime(400);
    }
    return { c, el, topic };
  }

  test('question 4 is the closed test with A–D buttons', async () => {
    const { el } = await toTsunami();
    const card = el.querySelector('.run-tsunami');
    expect(card).not.toBeNull();
    expect([...card.querySelectorAll('.run-answer .fan-key')].map((k) => k.textContent)).toEqual(['A', 'B', 'C', 'D']);
    expect(note(el).textContent).toBe(i18n.t('play.tsunami'));
  });

  test.each(['1', '4'])('key %s answers the closed test with its letter', async (k) => {
    const { c, el } = await toTsunami();
    key(k);
    expect(attempts(c)).toHaveLength(4);
    const chosen = el.querySelector(`.run-answer[data-lane="${Number(k) - 1}"]`);
    expect(chosen.disabled).toBe(true);
    expect(chosen.dataset.result).toBeDefined();
  });

  test('4 does nothing at an arch with three answers', async () => {
    const c = ctx();
    const el = await renderPlay(c);
    await startRun(c, el);
    key('4');
    expect(attempts(c)).toHaveLength(0);
    expect(buttons(el).every((b) => !b.disabled)).toBe(true);
  });

  test('a right answer jumps the wave: the HUD gains the answer and the wave bonus', async () => {
    const { el, topic } = await toTsunami();
    expect(i18n.t('play.waveJump')).toContain(String(WAVE_BONUS));
    // Three right answers at combo 1, 2, 3: 5 + 10 + 15.
    expect(amount(el)).toBe(30);
    rightButton(el, topic).click();
    expect(amount(el)).toBe(30 + 15 + WAVE_BONUS);
    expect(hearts(el)).toBe(3);
    expect(note(el).textContent).toBe(i18n.t('play.waveJump'));
  });

  test('the jump stays on screen longer than an arch before the next question', async () => {
    const { el, topic } = await toTsunami();
    rightButton(el, topic).click();
    vi.advanceTimersByTime(400);
    expect(el.querySelector('.run-tsunami')).not.toBeNull();
    expect(note(el).textContent).toBe(i18n.t('play.waveJump'));
    vi.advanceTimersByTime(600);
    expect(el.querySelector('.run-tsunami')).toBeNull();
    // Arches follow the wave: a crossroad never comes straight after it.
    expect(el.querySelector('.run-gates')).not.toBeNull();
  });

  test('a wrong answer lets the wave hit: a heart goes, no bonus', async () => {
    const { el, topic } = await toTsunami();
    wrongButton(el, topic).click();
    expect(hearts(el)).toBe(2);
    // The screen glows red for a moment when a life is lost.
    expect(el.querySelector('.run-hurt').classList.contains('is-on')).toBe(true);
    expect(amount(el)).toBe(30);
    expect(note(el).textContent).toBe(i18n.t('play.waveHit'));
    expect(rightButton(el, topic).dataset.result).toBe('correct');
  });

  test('a wave that reaches the donkey unanswered costs a heart', async () => {
    const { el } = await toTsunami();
    vi.advanceTimersByTime(SECONDS * 1000 - 100);
    expect(hearts(el)).toBe(3);
    vi.advanceTimersByTime(200);
    expect(hearts(el)).toBe(2);
    expect(note(el).textContent).toBe(i18n.t('play.waveHit'));
  });

  test('pause (Esc) freezes the wave timer too', async () => {
    const { el } = await toTsunami();
    vi.advanceTimersByTime(3000);
    key('Escape');
    vi.advanceTimersByTime(60000);
    expect(hearts(el)).toBe(3);
    expect(el.querySelector('.run-tsunami')).not.toBeNull();
    el.querySelector('[data-action="resume"]').click();
    vi.advanceTimersByTime(4900);
    expect(hearts(el)).toBe(3);
    vi.advanceTimersByTime(200);
    expect(hearts(el)).toBe(2);
  });

  test('with only three-option tasks, the closed test shows A–C and still pays the jump', async () => {
    const { el, topic } = await toTsunami(makeTopic(3));
    expect([...el.querySelectorAll('.run-tsunami .fan-key')].map((k) => k.textContent)).toEqual(['A', 'B', 'C']);
    rightButton(el, topic).click();
    expect(amount(el)).toBe(30 + 15 + WAVE_BONUS);
  });
});

describe('what the view asks of the 3D driver', () => {
  function fakeScene() {
    const calls = [];
    let arrive = null;
    const log = (name) => (...args) => calls.push([name, ...args]);
    return {
      mode: 'scene',
      calls,
      arrive: (...args) => arrive?.(...args),
      lastArrive: () => arrive,
      startGate(labels, seconds, cb) {
        calls.push(['startGate', labels, seconds]);
        arrive = cb;
      },
      startCrossroad(labels, seconds, cb) {
        calls.push(['startCrossroad', labels, seconds]);
        arrive = cb;
      },
      startTsunami(seconds, cb) {
        calls.push(['startTsunami', seconds]);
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
  const starts = (d) => d.calls.filter(([name]) => name.startsWith('start')).map(([name]) => name);
  const effects = (d) => d.calls.filter(([name]) => name === 'effect').map(([, kind]) => kind);
  const lane = (el, topic) => Number(rightButton(el, topic).dataset.lane);

  test('arches, a crossroad with arrow signs, arches, then the wave; effects for each outcome', async () => {
    gl.on = true;
    const driver = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(c, el);
    expect(el.querySelector('.run-fallback')).toBeNull();

    driver.arrive(lane(el, topic));
    vi.advanceTimersByTime(1000);
    const [, labels, seconds] = driver.calls.find(([name]) => name === 'startCrossroad');
    expect(labels.map((l) => l.letter)).toEqual(['←', '↑', '→']);
    expect(seconds).toBe(SECONDS);
    // A button press asks the driver to take that exit; the arrival answers.
    rightButton(el, topic).click();
    expect(driver.calls.at(-1)).toEqual(['choose', lane(el, topic)]);
    driver.arrive(lane(el, topic));
    vi.advanceTimersByTime(1000);
    driver.arrive(lane(el, topic) === 0 ? 1 : 0);
    vi.advanceTimersByTime(1000);
    expect(starts(driver)).toEqual(['startGate', 'startCrossroad', 'startGate', 'startTsunami']);
    expect(driver.calls.at(-1)).toEqual(['startTsunami', SECONDS]);

    // The closed test is answered on the card, not by steering.
    const chooses = driver.calls.filter(([name]) => name === 'choose').length;
    rightButton(el, topic).click();
    expect(driver.calls.filter(([name]) => name === 'choose')).toHaveLength(chooses);
    expect(effects(driver)).toEqual(['correct', 'correct', 'wrong', 'jump']);
  });

  test('with ?demo=1 the run goes arches, crossroad, wave, arches, crossroad, wave', async () => {
    gl.on = true;
    const driver = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    c.query = new URLSearchParams('map=la&demo=1');
    const el = await renderPlay(c);
    await startRun(c, el);
    for (let i = 0; i < 6; i++) {
      if (driver.calls.at(-1)[0] === 'startTsunami') {
        expect(el.querySelectorAll('.run-tsunami .run-answer')).toHaveLength(4);
        rightButton(el, topic).click();
      } else driver.arrive(lane(el, topic));
      vi.advanceTimersByTime(1000);
    }
    expect(starts(driver)).toEqual(['startGate', 'startCrossroad', 'startTsunami', 'startGate', 'startCrossroad', 'startTsunami', 'startGate']);
    expect(effects(driver)).toEqual(['correct', 'correct', 'jump', 'correct', 'correct', 'jump']);
  });

  test('without ?demo=1 the third question is arches, not the wave', async () => {
    gl.on = true;
    const driver = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    c.query = new URLSearchParams('map=la&demo=0');
    const el = await renderPlay(c);
    await startRun(c, el);
    for (let i = 0; i < 2; i++) {
      driver.arrive(lane(el, topic));
      vi.advanceTimersByTime(1000);
    }
    expect(starts(driver)).toEqual(['startGate', 'startCrossroad', 'startGate']);
  });

  test('the wave arriving is a miss, and a late arrival of an answered wave is ignored', async () => {
    gl.on = true;
    const driver = (gl.driver = fakeScene());
    const topic = makeTopic();
    const c = ctx({}, topic);
    const el = await renderPlay(c);
    await startRun(c, el);
    for (let i = 0; i < 3; i++) {
      driver.arrive(lane(el, topic));
      vi.advanceTimersByTime(1000);
    }
    const wave = driver.lastArrive();
    wave();
    expect(hearts(el)).toBe(2);
    expect(effects(driver).at(-1)).toBe('wave');
    vi.advanceTimersByTime(1000);
    // Question 5 is on: the old wave's callback must not answer it.
    wave();
    expect(hearts(el)).toBe(2);
    expect(attempts(c)).toHaveLength(4);
  });
});
