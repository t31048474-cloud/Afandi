import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderCards, unmount as unmountCards } from '../../src/views/cards.js';
import { render as renderSheet } from '../../src/views/sheet.js';
import { activityByDay, calendarGrid } from '../../src/study/calendar.js';
import { render as renderMe } from '../../src/views/me.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { markTheoryDone, recordAttempt } from '../../src/store/progress.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const T = 'mat.alg.lin-eq';
const text = (s) => ({ ru: s, uz: s });
const choice = (id, answer = 1) => ({ id, type: 'choice', q: text(`Q ${id}`), options: ['a', 'b', 'c', 'd'], answer, explain: text(`E ${id}`) });
const topic = {
  id: T,
  title: text('Линейные уравнения'),
  theory: { blocks: [{ type: 'h2', ...text('Формула') }, { type: 'math', latex: 'x = 1' }], check: [choice(`${T}.check.1`)] },
  homework: [],
  olympiad: {},
  runner: [choice(`${T}.run.1`, 0)],
};
const index = { subject: 'matematika', topics: [{ id: T, title: topic.title, grade: 7, stage: 'maktab', available: true }] };
const catalog = { subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }], stages: {} };

const ctx = (state = initialState()) => ({
  store: createStore({ ...state, profile: { donkeyName: 'B', grade: 7, createdAt: 1 } }),
  i18n: createI18n({ ru, uz }, 'ru'),
  toast: { show: vi.fn() },
  navigate: vi.fn(),
  params: { subject: 'matematika' },
  query: new URLSearchParams(),
  content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => topic, loadRiddles: async () => [] },
});

beforeEach(() => (document.body.innerHTML = ''));
afterEach(() => unmountCards());

describe('cards', () => {
  test('without an opened topic the hub points to subjects', async () => {
    const el = await renderCards(ctx());
    expect(el.textContent).toContain('пройди теорию');
    expect(el.querySelector('[data-action="start"]')).toBeNull();
  });

  test('a review shows the question, flips, grades and pays bilim once', async () => {
    const c = ctx(markTheoryDone(initialState(), T));
    const el = await renderCards(c);
    document.body.append(el);
    expect(el.querySelector('[data-stat="due"]').textContent).toBe('2');
    el.querySelector('[data-action="start"]').click();
    expect(el.querySelector('.flashcard-q').textContent).toContain(`Q ${T}.check.1`);
    expect(el.querySelector('[data-grade="good"]')).toBeNull();
    el.querySelector('[data-action="flip"]').click();
    expect(el.querySelector('.flashcard-a').textContent).toContain('b');
    el.querySelector('[data-grade="good"]').click();
    expect(c.store.getState().wallet.bilim).toBe(2);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));
    expect(c.store.getState().study.cards[`${T}.run.1`].interval).toBe(0);
    // "Again" brings the card back before the session ends.
    expect(el.querySelector('.flashcard-q').textContent).toContain(`Q ${T}.run.1`);
    expect(el.querySelector('.section-progress').textContent).toContain('3');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }));
    expect(el.textContent).toContain('закончено');
  });
});

test('the formula sheet lists formulas under the topic and offers print', async () => {
  const el = await renderSheet(ctx());
  expect(el.querySelector('h1').textContent).toContain('Шпаргалка');
  expect(el.querySelectorAll('.sheet-list dd')).toHaveLength(1);
  expect(el.querySelector('.katex')).not.toBeNull();
  expect(el.querySelector('[data-action="print"]')).not.toBeNull();
});

describe('calendar', () => {
  const day = (d, hour = 10) => new Date(2026, 10, d, hour).getTime();

  test('counts attempts and study events per local day inside the window', () => {
    let s = recordAttempt(initialState(), { topicId: T, section: 'homework', taskId: 'a', correct: true, at: day(2) });
    s = recordAttempt(s, { topicId: T, section: 'homework', taskId: 'b', correct: false, at: day(2, 23) });
    s = recordAttempt(s, { topicId: T, section: 'homework', taskId: 'c', correct: true, at: day(1) - 90 * 86400000 });
    const counts = activityByDay(s, day(3));
    expect(counts.get('2026-11-02')).toBe(2);
    expect(counts.size).toBe(1);
  });

  test('the grid ends today, spans twelve weeks and knows weekdays', () => {
    const cells = calendarGrid(new Map([['2026-11-03', 5]]), day(3));
    expect(cells).toHaveLength(84);
    expect(cells.at(-1)).toMatchObject({ key: '2026-11-03', count: 5, weekday: 1 });
    expect(cells[0].key).toBe('2026-08-12');
  });

  test('the profile shows the calendar with a level per day', async () => {
    const s = recordAttempt(initialState(), { topicId: T, section: 'homework', taskId: 'a', correct: true, at: Date.now() });
    const el = await renderMe(ctx(s));
    const days = el.querySelectorAll('.calendar-day');
    expect(days).toHaveLength(84);
    expect(days[days.length - 1].dataset.level).toBe('1');
  });
});
