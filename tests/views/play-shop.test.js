import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderShop } from '../../src/views/wardrobe.js';
import { render as renderMe } from '../../src/views/me.js';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { render as renderPlay, unmount as unmountPlay } from '../../src/views/play.js';
import { render as renderMock } from '../../src/views/mock.js';
import { createRiddleCard } from '../../src/ui/riddle-card.js';
import { demoRivals } from '../../src/store/seed.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { dayKey } from '../../src/economy/streak.js';
import { markTheoryDone } from '../../src/store/progress.js';
import { WAVE_BONUS } from '../../src/game/logic.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const T = 'mat.alg.lin-eq';
const text = (s) => ({ ru: s, uz: s });
const choice = (id) => ({ id, type: 'choice', q: text(`В ${id}`), options: ['1', '2', '3', '4'], answer: 1, hint: text('П'), explain: text('Разбор') });
const topic = {
  id: T,
  title: text('Линейные уравнения'),
  olympiad: { maktab: [...Array(6)].map((_, i) => choice(`${T}.ol-m.${i}`)), tuman: [...Array(6)].map((_, i) => choice(`${T}.ol-t.${i}`)) },
  runner: [...Array(30)].map((_, i) => choice(`${T}.run.${i}`)),
};
const index = { subject: 'matematika', topics: [{ id: T, title: topic.title, grade: 7, stage: 'maktab', available: true }, { id: 'mat.x.y', title: text('Другое'), grade: 7, stage: 'tuman', available: false }] };
const catalog = { subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }], stages: {} };

function ctx(state = {}, extra = {}) {
  const store = createStore({ ...initialState(), profile: { donkeyName: 'Boy', grade: 7, createdAt: 1 }, ...state });
  return {
    store,
    i18n: createI18n({ ru, uz }, 'ru'),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: { subject: 'matematika' },
    query: new URLSearchParams(),
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => topic },
    ...extra,
  };
}
const money = (tanga, bilim = 0) => ({ wallet: { tanga, bilim } });

beforeEach(() => (document.body.innerHTML = ''));

describe('Gardirob', () => {
  const card = (el, id) => el.querySelector(`[data-item="${id}"]`);

  test('lists every item, with a buy button only when affordable', async () => {
    const el = await renderShop(ctx(money(600)));
    expect(el.querySelectorAll('[data-item]')).toHaveLength(26);
    expect(card(el, 'afandi').querySelector('button').disabled).toBe(false);
    expect(card(el, 'kiber').querySelector('button').disabled).toBe(true);
    expect(card(el, 'oltin').textContent).toContain('15');
  });

  test('buying spends tanga and flips the card', async () => {
    const c = ctx(money(600));
    const el = await renderShop(c);
    card(el, 'afandi').querySelector('button').click();
    card(el, 'afandi').querySelector('[data-action="buy-yes"]').click();
    expect(c.store.getState().wallet.tanga).toBe(100);
    expect(c.store.getState().inventory.skins).toContain('afandi');
    expect(card(el, 'afandi').querySelector('button').textContent).toBe('Надеть');
    expect(card(el, 'kozoynak').querySelector('button').disabled).toBe(true);
  });

  test('the freeze is sold once', async () => {
    const c = ctx(money(500));
    const el = await renderShop(c);
    const btn = el.querySelector('[data-action="freeze"]');
    btn.click();
    el.querySelector('[data-action="buy-yes"]').click();
    expect(c.store.getState().inventory.freezes).toBe(1);
    expect(el.querySelector('[data-action="freeze"]').disabled).toBe(true);
  });
});

describe('Men', () => {
  test('shows the player, level, streak, history and a rating with the pupil in it', async () => {
    const c = ctx({
      profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 },
      wallet: { tanga: 70, bilim: 175 },
      streak: { days: 4, lastDay: dayKey(Date.now()), best: 9 },
      events: [{ id: 'theory:a', type: 'theory', source: 'a', tanga: 10, bilim: 10, at: 1 }, { id: 'buy:x', type: 'buy', source: 'doppi', tanga: -800, bilim: 0, at: 2 }],
    });
    const el = await renderMe(c);
    expect(el.querySelector('h1').textContent).toBe('Ali');
    expect(el.querySelector('[data-stat="level"]').textContent).toBe('2');
    expect(el.querySelector('[data-stat="streak"]').textContent).toBe('4');
    expect(el.querySelector('.history').textContent).toContain('−£800');
    expect(el.querySelector('.history').children[0].textContent).toContain('−£800');
    const rows = el.querySelectorAll('.board li');
    expect(rows).toHaveLength(16);
    expect(el.querySelector('.board li.is-me').textContent).toContain('Ali');
    expect(el.textContent).toContain('демо');
  });

  test('names weak topics with their accuracy', async () => {
    const attempts = [...Array(5)].map(() => ({ taskId: 'x', section: 'runner', correct: false, at: 1 }));
    const progress = { [T]: { theory: true, check: {}, homework: {}, olympiad: {}, attempts } };
    const el = await renderMe(ctx({ progress }));
    expect(el.querySelector('.radar').textContent).toContain('Линейные уравнения');
  });
});

test('demo rivals are stable within a day and drift between days', () => {
  expect(demoRivals('2026-11-02')).toEqual(demoRivals('2026-11-02'));
  expect(demoRivals('2026-11-02')).toHaveLength(15);
  expect(demoRivals('2026-11-03')[0].points).toBeGreaterThanOrEqual(demoRivals('2026-11-02')[0].points);
});

describe('riddle card', () => {
  const riddle = { q: text('Загадка'), options: [text('да'), text('нет')], answer: 1, explain: text('Потому что') };

  test('a right answer pays 20 and locks for the day', () => {
    const c = ctx();
    const el = createRiddleCard({ ctx: c, riddle, now: () => new Date(2026, 10, 2, 12).getTime() });
    el.querySelectorAll('.fan-card')[1].click();
    el.querySelector('[data-action="check"]').click();
    expect(c.store.getState().wallet.tanga).toBe(20);
    expect(el.textContent).toContain('Потому что');
    const again = createRiddleCard({ ctx: c, riddle, now: () => new Date(2026, 10, 2, 13).getTime() });
    expect(again.querySelector('.fan-card')).toBeNull();
  });

  test('a wrong answer pays nothing and leaves it open for another try', () => {
    const c = ctx();
    const el = createRiddleCard({ ctx: c, riddle, now: () => 1 });
    el.querySelectorAll('.fan-card')[0].click();
    el.querySelector('[data-action="check"]').click();
    expect(c.store.getState().wallet.tanga).toBe(0);
    expect(el.querySelector('.fan-card')).not.toBeNull();
  });
});

describe('Garaj without WebGL', () => {
  afterEach(() => unmountGarage());

  test('still lists owned items, equips them and renames the donkey', async () => {
    const c = ctx({ ...money(150), inventory: { ...initialState().inventory, skins: ['oddiy', 'afandi'], accessories: ['doppi'] } });
    const el = await renderGarage(c);
    expect(el.querySelector('.garage-fallback')).not.toBeNull();
    el.querySelector('[data-item="afandi"]').click();
    expect(c.store.getState().inventory.equipped.skin).toBe('afandi');
    el.querySelector('[data-item="doppi"]').click();
    expect(c.store.getState().inventory.equipped.head).toBe('doppi');
    expect(el.textContent).toContain('+1 жизнь');
    const input = el.querySelector('#rename');
    input.value = 'Yangi';
    el.querySelector('[data-action="rename"]').click();
    expect(c.store.getState().profile.donkeyName).toBe('Yangi');
  });
});

describe('Oʻyin', () => {
  const unlocked = () => markTheoryDone({ ...initialState(), profile: { donkeyName: 'Boy', grade: 7, createdAt: 1 } }, T);
  const answerRight = (el) => {
    const task = topic.runner.find((t) => el.querySelector('.run-q').textContent.includes(t.q.ru));
    [...el.querySelectorAll('.run-answer')].find((b) => b.dataset.option === String(task.answer)).click();
    vi.advanceTimersByTime(1000);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });
  afterEach(() => {
    unmountPlay();
    vi.useRealTimers();
  });

  test('with no unlocked topic the game is still open, with every available topic', async () => {
    const el = await renderPlay(ctx());
    expect(el.querySelector('[data-action="start"]').disabled).toBe(false);
    expect(el.textContent).not.toContain('Пройди теорию');
    expect(el.textContent).toContain('Линейные уравнения');
    expect(el.textContent).not.toContain('Другое');
  });

  test('offers only topics opened by theory', async () => {
    const el = await renderPlay(ctx(unlocked()));
    expect(el.textContent).toContain('Линейные уравнения');
    expect(el.textContent).not.toContain('Другое');
  });

  // 260 for fifteen right answers, plus three jumps over the tsunami.
  test('a clean quiz run pays 275 and logs one game event', async () => {
    const c = ctx(unlocked());
    const el = await renderPlay(c);
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    await vi.advanceTimersByTimeAsync(10);
    expect(el.querySelector('.run-fallback')).not.toBeNull();
    for (let i = 0; i < 15; i++) answerRight(el);
    await vi.advanceTimersByTimeAsync(10);
    expect(c.store.getState().wallet.tanga).toBe(260 + 3 * WAVE_BONUS);
    expect(c.store.getState().events.filter((e) => e.type === 'game')).toHaveLength(1);
    expect(el.querySelector('.run-result').textContent).toContain('275');
  });

  test('running out of time costs a life and three misses end the run', async () => {
    const c = ctx(unlocked());
    const el = await renderPlay(c);
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(3 * 9000);
    const result = el.querySelector('.run-result');
    expect(result).not.toBeNull();
    expect(result.querySelectorAll('.run-mistake')).toHaveLength(3);
    expect(c.store.getState().wallet.tanga).toBe(0);
  });

  test('leaving mid-run pays nothing and stops the timers', async () => {
    const c = ctx(unlocked());
    const el = await renderPlay(c);
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    await vi.advanceTimersByTimeAsync(10);
    answerRight(el);
    unmountPlay();
    await vi.advanceTimersByTimeAsync(60000);
    expect(c.store.getState().wallet.tanga).toBe(0);
    expect(c.store.getState().events.filter((e) => e.type === 'game')).toHaveLength(0);
  });

  test('the start button shows loading, and leaving while loading never starts a run', async () => {
    const c = ctx(unlocked());
    let release;
    const loadTopic = c.content.loadTopic;
    c.content.loadTopic = (...args) => new Promise((r) => (release = () => r(loadTopic(...args))));
    const el = await renderPlay(c);
    document.body.append(el);
    const btn = el.querySelector('[data-action="start"]');
    btn.click();
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    unmountPlay();
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(el.querySelector('.run')).toBeNull();
    expect(document.body.classList.contains('is-running')).toBe(false);
  });

  test('a failed load gives the button back and says why', async () => {
    const c = ctx(unlocked());
    c.content.loadTopic = () => Promise.reject(new Error('offline'));
    const shown = [];
    c.toast = { show: (text) => shown.push(text) };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const el = await renderPlay(c);
    const btn = el.querySelector('[data-action="start"]');
    btn.click();
    await vi.advanceTimersByTimeAsync(10);
    expect(btn.disabled).toBe(false);
    expect(shown.join()).toContain('Не удалось загрузить');
    spy.mockRestore();
  });

  test('answers feed the radar', async () => {
    const c = ctx(unlocked());
    const el = await renderPlay(c);
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    await vi.advanceTimersByTimeAsync(10);
    answerRight(el);
    expect(c.store.getState().progress[T].attempts.at(-1)).toMatchObject({ section: 'runner', correct: true });
  });
});

describe('mock olympiad', () => {
  const run = async (c, wrongAll = false) => {
    const el = await renderMock(c);
    document.body.append(el);
    el.querySelector('[data-action="start"]').click();
    for (let i = 0; i < 10; i++) {
      el.querySelectorAll('.fan-card')[wrongAll ? 0 : 1].click();
      el.querySelector('[data-action="check"]').click();
      el.querySelector('[data-action="next"]').click();
    }
    return el;
  };

  test('ten tasks, then a medal and a once-a-week reward', async () => {
    const c = ctx(markTheoryDone(initialState(), T));
    const el = await run(c);
    expect(el.querySelector('.mock-result').textContent).toContain('10');
    const event = c.store.getState().events.find((e) => e.type === 'mock');
    expect(event.bilim).toBe(150);
    expect(event.tanga).toBeGreaterThanOrEqual(300);
    const again = await renderMock(c);
    expect(again.querySelector('[data-action="start"]')).toBeNull();
    expect(again.textContent).toContain('на следующей неделе');
  });

  test('an unopened subject has no mock yet', async () => {
    const c = ctx();
    const el = await renderMock(c);
    expect(el.querySelector('[data-action="start"]')).toBeNull();
    expect(el.textContent).toContain('Пройди теорию');
  });
});
