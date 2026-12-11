// The lesson screens: theory check feedback, the task runner's buttons and counters,
// olympiad level hand-offs, the mock olympiad's weekly try, the topic hub and the trail.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render as renderTheory } from '../../src/views/theory.js';
import { createTaskSection } from '../../src/views/_task-section.js';
import { createTaskPlayer } from '../../src/ui/task-player.js';
import { createProgressRoad } from '../../src/ui/progress-road.js';
import { render as renderOlympiad } from '../../src/views/olympiad.js';
import { render as renderMock, unmount as unmountMock, beforeLeave as mockBeforeLeave } from '../../src/views/mock.js';
import { render as renderTopic } from '../../src/views/topic.js';
import { render as renderSubject } from '../../src/views/subject.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { migrate } from '../../src/store/persist.js';
import { markTheoryDone, recordAttempt, topicProgress } from '../../src/store/progress.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const T = 'mat.alg.lin-eq';
const T2 = 'mat.alg.quad';
const text = (s) => ({ ru: s, uz: s });
const choice = (id, answer = 0) => ({ id, type: 'choice', q: text(`Вопрос ${id}`), options: ['да', 'нет', 'может'], answer, hint: text('Намёк'), explain: text(`Разбор ${id}`) });
const numeric = (id) => ({ id, type: 'numeric', q: text(`Сколько ${id}`), answer: 4, explain: text('Р') });

const topic = {
  id: T,
  title: text('Линейные уравнения'),
  grade: 7,
  stage: 'maktab',
  reviewed: true,
  theory: {
    blocks: [{ type: 'h2', ...text('Заголовок') }, { type: 'p', ...text('Текст') }],
    check: [choice(`${T}.check.1`), choice(`${T}.check.2`), choice(`${T}.check.3`)],
  },
  homework: [choice(`${T}.hw.1`), choice(`${T}.hw.2`), choice(`${T}.hw.3`)],
  olympiad: {
    maktab: [choice(`${T}.ol-m.1`), choice(`${T}.ol-m.2`), ...[3, 4, 5, 6].map((n) => choice(`${T}.ol-m.${n}`))],
    tuman: [1, 2, 3, 4, 5, 6].map((n) => choice(`${T}.ol-t.${n}`)),
    viloyat: [],
    respublika: [],
  },
  runner: [],
};

const index = {
  subject: 'matematika',
  topics: [
    { id: T, title: topic.title, grade: 7, stage: 'maktab', available: true },
    { id: T2, title: text('Квадратные'), grade: 8, stage: 'maktab', available: true },
    { id: 'mat.geo.tri', title: text('Треугольники'), grade: 8, stage: 'tuman', available: false },
  ],
};

const catalog = {
  subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }],
  stages: Object.fromEntries(['maktab', 'tuman', 'viloyat', 'respublika'].map((k) => [k, { title: text(`этап ${k}`), when: text('когда') }])),
};

const profile = { donkeyName: 'B', grade: 7, createdAt: 1 };
const i18n = createI18n({ ru, uz }, 'ru');

function ctx(state = {}, extra = {}) {
  return {
    store: createStore({ ...initialState(), profile, ...state }),
    i18n,
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: { subject: 'matematika', topic: T },
    query: new URLSearchParams(),
    content: {
      loadTopic: async (subject, id) => (id === T ? topic : { ...topic, id, olympiad: { maktab: [], tuman: [] } }),
      loadSubjectIndex: async () => index,
      loadSubjects: async () => catalog,
    },
    ...extra,
  };
}
const withState = (fn) => fn({ ...initialState(), profile });

const mount = (el) => {
  document.body.append(el);
  return el;
};
const cards = (root) => [...root.querySelectorAll('.fan-card')];
const action = (root, name) => root.querySelector(`[data-action="${name}"]`);
const click = (root, name) => action(root, name).click();

beforeEach(() => (document.body.innerHTML = ''));

describe('theory check feedback (#7, #36)', () => {
  const pick = (el, q, option) => el.querySelectorAll('.check-q')[q].querySelectorAll('.fan-card')[option].click();

  test('the status line is on the page before anything is checked', async () => {
    const el = await renderTheory(ctx());
    const status = el.querySelector('.theory-check [role="status"]');
    expect(status).not.toBeNull();
    expect(status.textContent).toBe('');
  });

  test('checking with questions left open marks them, says so and records nothing', async () => {
    const c = ctx();
    const el = mount(await renderTheory(c));
    pick(el, 0, 0);
    click(el, 'check-theory');
    expect(el.querySelector('.theory-check [role="status"]').textContent).toBe(ru['theory.check.missing']);
    const [first, second, third] = el.querySelectorAll('.check-q');
    expect(first.dataset.state).toBeUndefined();
    for (const q of [second, third]) {
      expect(q.dataset.state).toBe('missing');
      expect(q.textContent).toContain(ru['theory.check.noAnswer']);
    }
    expect(c.store.getState().progress[T]).toBeUndefined();
    expect(c.store.getState().streak.days).toBe(0);
  });

  test('a partly wrong check gives the score and names the wrong ones in text', async () => {
    const c = ctx();
    const el = mount(await renderTheory(c));
    pick(el, 0, 0);
    pick(el, 1, 1);
    pick(el, 2, 0);
    click(el, 'check-theory');
    const status = el.querySelector('.theory-check [role="status"]').textContent;
    expect(status).toContain('2');
    expect(status).toContain('3');
    const [first, second] = el.querySelectorAll('.check-q');
    expect(second.dataset.state).toBe('wrong');
    expect(second.querySelector('.check-verdict').textContent).toBe(ru['task.wrong']);
    expect(first.querySelector('.check-verdict').textContent).toBe(ru['task.correct']);
    // A wrong try still does not reveal the right option.
    expect(second.querySelector('[data-result="correct"]')).toBeNull();
    expect(c.store.getState().streak.days).toBe(1);
  });

  test('right answers stay locked and are not recorded again on the next check', async () => {
    const c = ctx();
    const el = mount(await renderTheory(c));
    pick(el, 0, 0);
    pick(el, 1, 1);
    pick(el, 2, 0);
    click(el, 'check-theory');
    expect(el.querySelectorAll('.check-q')[0].querySelector('.fan-card').disabled).toBe(true);
    pick(el, 1, 0);
    expect(el.querySelectorAll('.check-q')[1].dataset.state).toBeUndefined();
    click(el, 'check-theory');
    const attempts = topicProgress(c.store.getState(), T).attempts.filter((a) => a.taskId === `${T}.check.1`);
    expect(attempts).toHaveLength(1);
    expect(c.store.getState().progress[T].theory).toBe(true);
    expect(el.querySelector('.theory-check [role="status"]').textContent).toBe(ru['theory.check.done']);
  });

  test('checking an unchanged wrong answer again records nothing new', async () => {
    const c = ctx();
    const el = mount(await renderTheory(c));
    pick(el, 0, 1);
    pick(el, 1, 0);
    pick(el, 2, 0);
    click(el, 'check-theory');
    click(el, 'check-theory');
    expect(topicProgress(c.store.getState(), T).attempts).toHaveLength(3);
  });

  test('a passed theory shows the questions read-only with the right answers marked', async () => {
    const c = ctx(withState((s) => markTheoryDone(s, T)));
    const el = await renderTheory(c);
    for (const q of el.querySelectorAll('.check-q')) {
      expect([...q.querySelectorAll('.fan-card')].every((b) => b.disabled)).toBe(true);
      expect(q.querySelectorAll('.fan-card')[0].dataset.result).toBe('correct');
      expect(q.textContent).toContain(`${ru['task.answer']}: да`);
    }
    expect(action(el, 'check-theory').hidden).toBe(true);
    expect(el.querySelector('.theory-check [role="status"]').textContent).toBe(ru['theory.check.done']);
  });
});

describe('task runner buttons and counters (#14, #35, #31)', () => {
  const section = (c, tasks = topic.homework) =>
    mount(createTaskSection({ ctx: c, topic, section: 'homework', tasks, onAllDone: vi.fn() }));

  test('after a wrong answer, Try again reopens the task and Next problem moves on', () => {
    const c = ctx();
    const el = section(c);
    cards(el)[1].click();
    click(el, 'check');
    expect(action(el, 'retry').textContent).toBe(ru['task.retry']);
    expect(action(el, 'next').textContent).toBe(ru['task.nextTask']);
    expect(document.activeElement).toBe(action(el, 'retry'));
    click(el, 'retry');
    expect(el.dataset.current).toBe(`${T}.hw.1`);
    cards(el)[1].click();
    click(el, 'check');
    click(el, 'next');
    expect(el.dataset.current).toBe(`${T}.hw.2`);
  });

  test('next problem wraps round to an earlier unsolved task', () => {
    const c = ctx();
    const el = section(c);
    el.querySelectorAll('.strip-btn')[2].click();
    cards(el)[1].click();
    click(el, 'check');
    click(el, 'next');
    expect(el.dataset.current).toBe(`${T}.hw.1`);
  });

  test('a wrong answer on the only unsolved task offers just Try again', () => {
    const c = ctx();
    const el = section(c, [choice(`${T}.hw.only`)]);
    cards(el)[1].click();
    click(el, 'check');
    expect(action(el, 'retry')).not.toBeNull();
    expect(action(el, 'next')).toBeNull();
  });

  test('a right answer still says Next', () => {
    const el = section(ctx());
    cards(el)[0].click();
    click(el, 'check');
    expect(action(el, 'retry')).toBeNull();
    expect(action(el, 'next').textContent).toBe(ru['task.next']);
  });

  test('the section counter counts solved tasks, the card counts position', () => {
    const el = section(ctx());
    el.querySelectorAll('.strip-btn')[1].click();
    expect(el.querySelector('.section-progress').textContent).toBe('Решено: 0 из 3');
    expect(el.querySelector('.task-counter').textContent).toBe('Задача 2 из 3');
  });

  test('strip buttons name their state in text', () => {
    const el = section(ctx());
    cards(el)[0].click();
    click(el, 'check');
    const [first, second] = el.querySelectorAll('.strip-btn');
    expect(first.getAttribute('aria-label')).toBe('Задача 1, решена');
    expect(second.getAttribute('aria-label')).toBe('Задача 2');
  });

  test('switching tasks keeps a half-typed answer and moves focus to the task', () => {
    const tasks = [numeric(`${T}.hw.n1`), numeric(`${T}.hw.n2`)];
    const el = section(ctx(), tasks);
    const input = el.querySelector('.task-input');
    input.value = '12';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    el.querySelectorAll('.strip-btn')[1].click();
    expect(document.activeElement).toBe(el.querySelector('.task-counter'));
    el.querySelectorAll('.strip-btn')[0].click();
    expect(el.querySelector('.task-input').value).toBe('12');
    expect(action(el, 'check').disabled).toBe(false);
  });

  test('the verdict region is in place before the answer and filled after it', () => {
    const el = mount(
      createTaskPlayer({ task: choice('t'), i18n, onCheck: () => ({ correct: false }), onNext: vi.fn(), index: 1, total: 1 }),
    );
    const status = el.querySelector('[role="status"]');
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('');
    cards(el)[1].click();
    click(el, 'check');
    expect(el.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent).toBe(ru['task.wrong']);
  });

  test('a revealed hint takes the focus the hint button had', () => {
    const el = mount(createTaskPlayer({ task: choice('t'), i18n, onCheck: () => ({ correct: true }), onNext: vi.fn(), index: 1, total: 1 }));
    click(el, 'hint');
    expect(document.activeElement).toBe(el.querySelector('.task-hint'));
  });
});

describe('olympiad level hand-offs (#15)', () => {
  const solveLevel = (el) => {
    while (action(el, 'check')) {
      cards(el)[0].click();
      click(el, 'check');
      click(el, 'next');
    }
  };

  test('tabs and the panel point at each other', async () => {
    const el = mount(await renderOlympiad(ctx()));
    const tab = el.querySelector('[role="tab"][aria-selected="true"]');
    const panel = el.querySelector('[role="tabpanel"]');
    expect(tab.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id);
  });

  test('finishing a level offers the next level', async () => {
    const el = mount(await renderOlympiad(ctx()));
    solveLevel(el);
    const next = el.querySelector('.done-box [data-action="next-level"]');
    expect(next.textContent).toBe(`Дальше: ${ru['stage.tuman']}`);
    expect(document.activeElement).toBe(next);
    next.click();
    expect(el.querySelector('[data-stage="tuman"]').getAttribute('aria-selected')).toBe('true');
  });

  test('finishing the last level offers the mock olympiad and the game', async () => {
    const c = ctx(withState((s) => markTheoryDone(s, T)));
    const el = mount(await renderOlympiad(c));
    solveLevel(el);
    el.querySelector('.done-box [data-action="next-level"]').click();
    solveLevel(el);
    const box = el.querySelector('.done-box');
    expect(box.textContent).toContain(ru['olympiad.allDone']);
    expect(box.querySelector('a[href="/s/matematika/mock"]')).not.toBeNull();
    expect(box.querySelector(`a[href="/play/matematika?topic=${T}"]`)).not.toBeNull();
    expect(box.querySelector('[data-action="next-level"]')).toBeNull();
  });

  test('a topic with no olympiad tasks says so instead of an empty tab list', async () => {
    const c = ctx();
    c.content.loadTopic = async () => ({ ...topic, olympiad: { maktab: [], tuman: [] } });
    const el = await renderOlympiad(c);
    expect(el.querySelector('[role="tablist"]')).toBeNull();
    expect(el.textContent).toContain(ru['olympiad.empty']);
  });
});

describe('mock olympiad weekly try (#13)', () => {
  const NOW = new Date(2026, 10, 4, 10, 0).getTime();
  const unlocked = () => withState((s) => markTheoryDone(s, T));
  const answer = (el, n) => {
    for (let i = 0; i < n; i++) {
      cards(el)[0].click();
      click(el, 'check');
      click(el, 'next');
    }
  };

  beforeEach(() => vi.useFakeTimers({ now: NOW }));
  afterEach(() => {
    unmountMock();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('the rules say the try is used at the start and the clock keeps running', async () => {
    const el = await renderMock(ctx(unlocked()));
    expect(el.textContent).toContain(ru['mock.rules']);
  });

  test('a started run survives leaving and a reload, and resumes where it stopped', async () => {
    const c = ctx(unlocked());
    let el = mount(await renderMock(c));
    click(el, 'start');
    answer(el, 3);
    unmountMock();
    const reloaded = createStore(migrate(JSON.parse(JSON.stringify(c.store.getState()))));
    document.body.innerHTML = '';
    el = mount(await renderMock({ ...c, store: reloaded }));
    expect(action(el, 'start')).toBeNull();
    expect(el.querySelector('.task-counter').textContent).toBe('Задача 4 из 10');
    expect(el.querySelector('.mock-clock')).not.toBeNull();
    answer(el, 7);
    expect(el.querySelector('.mock-result').textContent).toContain('10 из 10');
  });

  test('a language switch re-render carries on with the same run', async () => {
    const c = ctx(unlocked());
    let el = mount(await renderMock(c));
    click(el, 'start');
    answer(el, 2);
    unmountMock();
    el = mount(await renderMock({ ...c, i18n: createI18n({ ru, uz }, 'uz') }));
    expect(action(el, 'start')).toBeNull();
    expect(el.querySelector('.task-counter').textContent).toBe(uz['task.counter'].replace('{total}', '10').replace('{index}', '3'));
  });

  test('a run whose clock ran out while away counts as it stands, once', async () => {
    const c = ctx(unlocked());
    let el = mount(await renderMock(c));
    click(el, 'start');
    answer(el, 2);
    unmountMock();
    vi.setSystemTime(NOW + 21 * 60000);
    el = await renderMock(c);
    expect(action(el, 'start')).toBeNull();
    expect(el.textContent).toContain('2 из 10');
    expect(c.store.getState().events.filter((e) => e.type === 'mock')).toHaveLength(1);
    await renderMock(c);
    expect(c.store.getState().events.filter((e) => e.type === 'mock')).toHaveLength(1);
  });

  test('the week is used once the run starts', async () => {
    const c = ctx(unlocked());
    const el = mount(await renderMock(c));
    click(el, 'start');
    unmountMock();
    vi.setSystemTime(NOW + 25 * 60000);
    const again = await renderMock(c);
    expect(action(again, 'start')).toBeNull();
    expect(again.textContent).toContain(ru['mock.nextWeek']);
  });

  test('reloading or closing the tab asks first while the run is on, not after', async () => {
    const el = mount(await renderMock(ctx(unlocked())));
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    click(el, 'start');
    expect(leave()).toBe(true);
    unmountMock();
    expect(leave()).toBe(false);
  });

  test('in-app leaving asks with the warning while the run is on', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(mockBeforeLeave()).toBe(true);
    const el = mount(await renderMock(ctx(unlocked())));
    click(el, 'start');
    expect(mockBeforeLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledWith(ru['mock.leaveWarn']);
    answer(el, 10);
    expect(mockBeforeLeave()).toBe(true);
  });

  test('a resumed run whose page never reached the screen lets go of the clock and the prompts', async () => {
    const c = ctx(unlocked());
    const el = mount(await renderMock(c));
    click(el, 'start');
    answer(el, 1);
    unmountMock();
    document.body.innerHTML = '';
    // Another navigation overtook this render: the page is never attached, never unmounted.
    await renderMock(c);
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    expect(mockBeforeLeave()).toBe(true);
    vi.advanceTimersByTime(6000);
    expect(vi.getTimerCount()).toBe(0);
    // Past the deadline nothing pays out behind the pupil's back; the next visit settles it.
    vi.advanceTimersByTime(25 * 60000);
    expect(c.store.getState().events.filter((e) => e.type === 'mock')).toHaveLength(0);
    expect(c.toast.show).not.toHaveBeenCalled();
  });

  test('a run started late on Sunday carries on after midnight until its own deadline', async () => {
    const sunday = new Date(2026, 10, 8, 23, 50).getTime();
    vi.setSystemTime(sunday);
    const c = ctx(unlocked());
    let el = mount(await renderMock(c));
    click(el, 'start');
    answer(el, 1);
    unmountMock();
    document.body.innerHTML = '';
    vi.setSystemTime(sunday + 11 * 60000); // Monday 00:01, nine minutes left
    el = mount(await renderMock(c));
    expect(action(el, 'start')).toBeNull();
    expect(el.querySelector('.mock-clock').textContent).toBe('9:00');
    expect(c.store.getState().events.filter((e) => e.type === 'mock')).toHaveLength(0);
  });

  test('a locked mock links to a topic to start with', async () => {
    const el = await renderMock(ctx());
    expect(el.querySelector(`a[href="/s/matematika/${T}/theory"]`)).not.toBeNull();
  });
});

describe('topic hub (#22, #23)', () => {
  test('the game step says what it does and passes the topic to the subject’s game', async () => {
    const el = await renderTopic(ctx(withState((s) => markTheoryDone(s, T))));
    const step = el.querySelector('.lesson-tile[data-step="game"]');
    expect(step.getAttribute('href')).toBe(`/play/matematika?topic=${T}`);
    expect(step.textContent).toContain(ru['lesson.game.about']);
  });

  test('the back link names the subject it goes to', async () => {
    const el = await renderTopic(ctx());
    const back = el.querySelector('.back-link');
    expect(back.getAttribute('href')).toBe('/s/matematika');
    expect(back.textContent).toContain('Математика');
    expect(back.textContent).not.toContain(ru['subjects.title']);
  });

  test('without the catalog the back link still says where it goes', async () => {
    const c = ctx();
    delete c.content.loadSubjects;
    const el = await renderTopic(c);
    expect(el.querySelector('.back-link').textContent).toContain(ru['topic.toSubject']);
  });
});

describe('subject trail (#32, #18)', () => {
  test('stage topics link to their topics, with text for soon, empty and lit stages', async () => {
    // Both lessons passed (theory read, homework tried): both open, the stage lit.
    const pass = (s, id) => ({ ...s, progress: { ...s.progress, [id]: { ...markTheoryDone(s, id).progress[id], passed: true } } });
    const el = await renderSubject(ctx(withState((s) => pass(pass(s, T), T2))));
    const maktab = el.querySelector('[data-stage="maktab"]');
    expect(maktab.querySelector(`a[href="/s/matematika/${T}"]`)).not.toBeNull();
    expect(maktab.querySelector(`a[href="/s/matematika/${T2}"]`)).not.toBeNull();
    expect(maktab.querySelector('h3').textContent).toContain(ru['topic.done']);
    const tuman = el.querySelector('[data-stage="tuman"]');
    expect(tuman.querySelector('a')).toBeNull();
    expect(tuman.textContent).toContain(ru['subjects.soon']);
    expect(el.querySelector('[data-stage="viloyat"]').textContent).toContain(ru['subject.map.empty']);
  });

  test('weak topics of this subject show up as a radar with links', async () => {
    let state = withState((s) => markTheoryDone(s, T));
    for (let i = 0; i < 5; i++) state = recordAttempt(state, { topicId: T, section: 'homework', taskId: `x${i}`, correct: false, at: i });
    const el = await renderSubject(ctx(state));
    const radar = el.querySelector('.trail-radar');
    expect(radar.querySelector('h2').textContent).toBe(ru['me.radar']);
    const link = radar.querySelector(`a[href="/s/matematika/${T}"]`);
    expect(link.textContent).toContain('Линейные уравнения');
    expect(radar.textContent).toContain('0');
  });

  test('no weak topics, no radar', async () => {
    const el = await renderSubject(ctx());
    expect(el.querySelector('.trail-radar')).toBeNull();
  });
});

describe('progress road (#33)', () => {
  test('the donkey button is marked disabled at the last stop', () => {
    const road = createProgressRoad({ stops: ['a', 'b'].map((id) => ({ id, label: id })), onJump: vi.fn(), nextLabel: 'next' });
    const marker = road.querySelector('.road-marker');
    expect(marker.getAttribute('aria-disabled')).toBe('false');
    road.setActive(1);
    expect(marker.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('tap targets and non-colour states (#16, #31)', () => {
  const css = readFileSync('src/styles/learning.css', 'utf8');
  const rule = (selector) => {
    const at = css.indexOf(`\n${selector} {`);
    expect(at, selector).toBeGreaterThan(-1);
    return css.slice(at, css.indexOf('}', at));
  };
  const px = (block, prop) => Number(new RegExp(`(?:^|[\\s;{])${prop}:\\s*(\\d+)px`).exec(block)?.[1] ?? 0);

  test.each(['.strip-btn', '.order-btn', '.road-marker'])('%s is at least 44px square', (selector) => {
    const block = rule(selector);
    expect(Math.max(px(block, 'height'), px(block, 'min-height'))).toBeGreaterThanOrEqual(44);
    expect(Math.max(px(block, 'width'), px(block, 'min-width'))).toBeGreaterThanOrEqual(44);
  });

  test.each(['.level-tab', '.back-link'])('%s is at least 44px tall', (selector) => {
    expect(px(rule(selector), 'min-height')).toBeGreaterThanOrEqual(44);
  });

  test('result cards and solved strip buttons carry a mark, not only a colour', () => {
    expect(css).toMatch(/\.fan-card\[data-result='correct'\]::after\s*{[^}]*content:/);
    expect(css).toMatch(/\.fan-card\[data-result='wrong'\]::after\s*{[^}]*content:/);
    expect(css).toMatch(/\.strip-btn\.is-done::after\s*{[^}]*content:/);
  });
});
