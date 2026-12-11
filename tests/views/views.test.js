import { test, expect, vi, describe, beforeEach } from 'vitest';
import { render as renderTheory } from '../../src/views/theory.js';
import { createTaskSection } from '../../src/views/_task-section.js';
import { render as renderOlympiad } from '../../src/views/olympiad.js';
import { render as renderStart } from '../../src/views/start.js';
import { render as renderSubjects } from '../../src/views/subjects.js';
import { render as renderSubject } from '../../src/views/subject.js';
import { render as renderTopic } from '../../src/views/topic.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { markTheoryDone } from '../../src/store/progress.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const T = 'mat.alg.lin-eq';
const text = (s) => ({ ru: s, uz: s });
const choice = (id) => ({ id, type: 'choice', q: text('В'), options: ['да', 'нет'], answer: 0, hint: text('П'), explain: text('Р') });

const topic = {
  id: T,
  title: text('Линейные уравнения'),
  grade: 7,
  stage: 'maktab',
  theory: {
    blocks: [{ type: 'h2', ...text('Заголовок') }, { type: 'p', ...text('Текст $x^2$') }, { type: 'math', latex: 'x=1' }],
    check: [choice(`${T}.check.1`), choice(`${T}.check.2`), choice(`${T}.check.3`)],
  },
  homework: [choice(`${T}.hw.1`), choice(`${T}.hw.2`)],
  olympiad: { maktab: [choice(`${T}.ol-m.1`), choice(`${T}.ol-m.2`)], tuman: [choice(`${T}.ol-t.1`)], viloyat: [], respublika: [] },
  runner: [],
};

const index = {
  subject: 'matematika',
  topics: [
    { id: T, title: text('Линейные уравнения'), grade: 7, stage: 'maktab', available: true },
    { id: 'mat.geo.triangles', title: text('Треугольники'), grade: 7, stage: 'tuman', available: false },
    { id: 'mat.alg.quadratic', title: text('Квадратные'), grade: 8, stage: 'tuman', available: false },
  ],
};

const catalog = {
  subjects: [
    { id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 },
    { id: 'kimyo', prefix: 'kim', name: text('Химия'), color: '#7A4FA3', order: 5 },
  ],
  stages: Object.fromEntries(['maktab', 'tuman', 'viloyat', 'respublika'].map((k) => [k, { title: text(k), when: text('когда') }])),
};

function ctx(extra = {}) {
  const store = extra.store ?? createStore({ ...initialState(), profile: { donkeyName: 'B', grade: 7, createdAt: 1 } });
  return {
    store,
    i18n: createI18n({ ru, uz }, 'ru'),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: { subject: 'matematika', topic: T },
    query: new URLSearchParams(extra.search ?? ''),
    content: {
      loadTopic: async () => topic,
      loadSubjectIndex: async (id) => (id === 'matematika' ? index : { subject: id, topics: [{ ...index.topics[1], available: false }] }),
      loadSubjects: async () => catalog,
    },
    ...extra,
  };
}

const pickFirst = (root) => root.querySelector('.fan-card').click();
const check = (root) => root.querySelector('[data-action="check"]').click();
const next = (root) => root.querySelector('[data-action="next"]').click();
const answerCurrent = (root) => {
  pickFirst(root);
  check(root);
  next(root);
};

beforeEach(() => (document.body.innerHTML = ''));

describe('theory view', () => {
  const answerAll = (el, indexes) => {
    el.querySelectorAll('.check-q').forEach((q, i) => q.querySelectorAll('.fan-card')[indexes[i]].click());
    el.querySelector('[data-action="check-theory"]').click();
  };

  test('renders the title and formulas', async () => {
    const el = await renderTheory(ctx());
    expect(el.querySelector('h1').textContent).toBe('Линейные уравнения');
    expect(el.querySelector('.katex')).not.toBeNull();
  });

  test('three right answers finish theory, pay once and unlock the game', async () => {
    const c = ctx();
    const el = await renderTheory(c);
    answerAll(el, [0, 0, 0]);
    const s = c.store.getState();
    expect(s.wallet).toEqual({ tanga: 10, bilim: 10 });
    expect(s.progress[T].theory).toBe(true);
    el.querySelector('[data-action="check-theory"]')?.click();
    expect(c.store.getState().wallet.tanga).toBe(10);
  });

  test('road stops scroll through the shared scroller', async () => {
    const scrollToEl = vi.fn();
    const el = await renderTheory(ctx({ scrollToEl }));
    el.querySelectorAll('.road-stop')[1].click();
    expect(scrollToEl).toHaveBeenCalledWith(el.querySelector('.theory-check .theory-h2'));
  });

  test('a wrong answer does not finish and is marked', async () => {
    const c = ctx();
    const el = await renderTheory(c);
    answerAll(el, [0, 1, 0]);
    expect(c.store.getState().progress[T]?.theory ?? false).toBe(false);
    expect(el.querySelector('[data-result="wrong"]')).not.toBeNull();
  });
});

describe('task section', () => {
  test('homework pays 30 for a first-try answer and resumes at the next task', async () => {
    const c = ctx();
    const a = createTaskSection({ ctx: c, topic, section: 'homework', tasks: topic.homework, onAllDone: vi.fn() });
    pickFirst(a);
    check(a);
    expect(c.store.getState().wallet.tanga).toBe(30);
    expect(c.store.getState().events[0].id).toBe(`homework:${T}.hw.1`);
    const b = createTaskSection({ ctx: c, topic, section: 'homework', tasks: topic.homework, onAllDone: vi.fn() });
    expect(b.dataset.current).toBe(`${T}.hw.2`);
  });

  test('a wrong answer pays nothing and can be retried', async () => {
    const c = ctx();
    const el = createTaskSection({ ctx: c, topic, section: 'homework', tasks: topic.homework, onAllDone: vi.fn() });
    el.querySelectorAll('.fan-card')[1].click();
    check(el);
    expect(c.store.getState().wallet.tanga).toBe(0);
    el.querySelector('[data-action="retry"]').click();
    expect(el.dataset.current).toBe(`${T}.hw.1`);
    pickFirst(el);
    check(el);
    expect(c.store.getState().wallet.tanga).toBe(20);
  });

  test('onAllDone fires after the last task', () => {
    const c = ctx();
    const onAllDone = vi.fn();
    const el = createTaskSection({ ctx: c, topic, section: 'homework', tasks: topic.homework, onAllDone });
    answerCurrent(el);
    answerCurrent(el);
    expect(onAllDone).toHaveBeenCalledTimes(1);
  });
});

describe('olympiad view', () => {
  const finishAll = async (c, { hintOn } = {}) => {
    const el = await renderOlympiad(c);
    document.body.append(el);
    const tabs = [...el.querySelectorAll('[role="tab"]')];
    for (const name of ['maktab', 'tuman']) {
      tabs.find((t) => t.dataset.stage === name).click();
      while (el.querySelector('[data-action="check"]')) {
        if (hintOn === name) el.querySelector('[data-action="hint"]')?.click();
        answerCurrent(el);
      }
    }
    return el;
  };

  test('finishing all levels cleanly pays 150 for the set', async () => {
    const c = ctx();
    await finishAll(c);
    const set = c.store.getState().events.find((e) => e.type === 'olympiad-set');
    expect(set.tanga).toBe(150);
    expect(c.store.getState().wallet.tanga).toBe(30 + 150);
  });

  test('a hint keeps the set at 50', async () => {
    const c = ctx();
    await finishAll(c, { hintOn: 'tuman' });
    expect(c.store.getState().events.find((e) => e.type === 'olympiad-set').tanga).toBe(50);
  });

  test('the set pays only once every task is solved', async () => {
    const c = ctx();
    const el = await renderOlympiad(c);
    document.body.append(el);
    const tabs = [...el.querySelectorAll('[role="tab"]')];
    tabs.find((t) => t.dataset.stage === 'maktab').click();
    answerCurrent(el);
    answerCurrent(el);
    tabs.find((t) => t.dataset.stage === 'tuman').click();
    el.querySelectorAll('.fan-card')[1].click();
    check(el);
    expect(c.store.getState().events.some((e) => e.type === 'olympiad-set')).toBe(false);
    el.querySelector('[data-action="retry"]').click();
    answerCurrent(el);
    expect(c.store.getState().events.find((e) => e.type === 'olympiad-set').tanga).toBe(50);
  });

  test('a level with no tasks has no tab', async () => {
    const el = await renderOlympiad(ctx());
    expect(el.querySelector('[data-stage="viloyat"]')).toBeNull();
  });
});

describe('onboarding', () => {
  const fill = (el, name, grade) => {
    el.querySelector('#player-name').value = name;
    el.querySelector('#grade').value = String(grade);
    el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };

  test('creates a profile and honours ?next=', async () => {
    const c = ctx({ store: createStore(initialState()), search: 'next=%2Fs%2Fmatematika' });
    const el = await renderStart(c);
    fill(el, ' Boyvachcha ', 8);
    expect(c.store.getState().profile).toMatchObject({ playerName: 'Boyvachcha', grade: 8 });
    expect(c.navigate).toHaveBeenCalledWith('/s/matematika', { replace: true });
  });

  test('an external next is ignored', async () => {
    const c = ctx({ store: createStore(initialState()), search: 'next=https%3A%2F%2Fevil.example' });
    fill(await renderStart(c), 'Ali', 7);
    expect(c.navigate).toHaveBeenCalledWith('/subjects', { replace: true });
  });

  test('an empty name is refused', async () => {
    const c = ctx({ store: createStore(initialState()) });
    const el = await renderStart(c);
    fill(el, '   ', 8);
    expect(c.store.getState().profile).toBeNull();
    expect(el.querySelector('#player-name').getAttribute('aria-invalid')).toBe('true');
  });

  test('an existing profile is sent on to the catalog', async () => {
    const c = ctx({ store: createStore({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'B', grade: 7, createdAt: 1 } }) });
    await renderStart(c);
    expect(c.navigate).toHaveBeenCalledWith('/subjects', { replace: true });
  });
});

describe('catalog, trail and topic hub', () => {
  test('catalog shows each subject, with soon for empty ones', async () => {
    const el = await renderSubjects(ctx());
    const cards = el.querySelectorAll('.peak');
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute('href')).toBe('/s/matematika');
    expect(cards[0].textContent).toContain('Тем пройдено: 0 из 1');
    expect(cards[1].textContent).toContain('Скоро');
  });

  test('subject trail groups by grade and lights a finished stage', async () => {
    const before = await renderSubject(ctx());
    expect(before.querySelectorAll('.trail-grade')).toHaveLength(2);
    // The pupil in this test is in grade 7, so that heading also says it is theirs.
    expect(before.querySelector('.trail-grade h2').textContent).toBe(`7 класс, ${ru['subject.yourGrade']}`);
    expect(before.querySelectorAll('.stop.is-soon')).toHaveLength(2);
    expect(before.querySelector('[data-stage="maktab"]').classList.contains('is-lit')).toBe(false);
    const store = createStore(markTheoryDone({ ...initialState(), profile: { donkeyName: 'B', grade: 7, createdAt: 1 } }, T));
    const after = await renderSubject(ctx({ store }));
    expect(after.querySelector('[data-stage="maktab"]').classList.contains('is-lit')).toBe(true);
    expect(after.querySelector('[data-stage="tuman"]').classList.contains('is-lit')).toBe(false);
  });

  test('topic hub links its sections and the always-open game, saying when the topic joins it', async () => {
    const el = await renderTopic(ctx());
    expect(el.querySelector(`a[href="/s/matematika/${T}/theory"]`)).not.toBeNull();
    expect(el.querySelector(`a[href="/s/matematika/${T}/homework"]`)).not.toBeNull();
    expect(el.querySelector('a.camp-game[href="/play"]')).not.toBeNull();
    expect(el.textContent).toContain(ru['topic.game.locked']);
  });

  test('an unknown topic renders the not-found text instead of throwing', async () => {
    const c = ctx();
    c.content.loadTopic = async () => {
      throw new Error('topic not found');
    };
    const el = await renderTopic(c);
    expect(el.textContent).toContain('Такой тропы нет');
  });
});
