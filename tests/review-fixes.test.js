// Regressions for the whole-branch review findings.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { bootstrap, ensureProfile } from '../src/main.js';
import { parseNumber } from '../src/content/check.js';
import { loadTopic } from '../src/content/load.js';
import { validateTopic } from '../src/content/schema.js';
import { createTaskPlayer } from '../src/ui/task-player.js';
import { createTaskSection } from '../src/views/_task-section.js';
import { render as renderTopic } from '../src/views/topic.js';
import { createRouter, matchRoute } from '../src/router.js';
import { attachPersistence, loadState, importState, STORAGE_KEY } from '../src/store/persist.js';
import { markHinted, topicProgress } from '../src/store/progress.js';
import { createStore } from '../src/store/store.js';
import { initialState } from '../src/store/initial.js';
import { createI18n } from '../src/i18n/i18n.js';
import ru from '../src/i18n/ru.json';
import uz from '../src/i18n/uz.json';

const i18n = createI18n({ ru, uz }, 'ru');
const text = (s) => ({ ru: s, uz: s });
const T = 'mat.alg.lin-eq';
const choice = (id, extra = {}) => ({ id, type: 'choice', q: text(`Вопрос ${id}`), options: ['1', '2'], answer: 0, hint: text('Намёк'), explain: text(`Разбор ${id}`), ...extra });
const topic = { id: T, title: text('Тема'), homework: [choice(`${T}.hw.1`), choice(`${T}.hw.2`)], olympiad: {}, theory: { blocks: [], check: [] } };

function ctx(state = initialState()) {
  return { store: createStore(state), i18n, toast: { show: vi.fn() }, params: { subject: 'matematika', topic: T }, content: { loadTopic: async () => topic } };
}
const section = (c) => {
  const el = createTaskSection({ ctx: c, topic, section: 'homework', tasks: topic.homework, onAllDone: vi.fn() });
  document.body.append(el);
  return el;
};
const solve = (el) => {
  el.querySelector('.fan-card').click();
  el.querySelector('[data-action="check"]').click();
  el.querySelector('[data-action="next"]').click();
};

beforeEach(() => (document.body.innerHTML = ''));

describe('blocked storage', () => {
  let original;
  beforeEach(() => {
    original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    document.body.innerHTML = '<main id="app"></main>';
    window.history.replaceState({}, '', '/');
  });
  afterEach(() => {
    if (original) Object.defineProperty(window, 'localStorage', original);
    else delete window.localStorage;
  });

  test('a throwing localStorage getter still boots the app', async () => {
    const app = await bootstrap();
    expect(app.storageOk).toBe(false);
    expect(document.getElementById('app').children.length).toBeGreaterThan(0);
    app.router.stop();
  });
});

test('ensureProfile gives a pupil without one a profile with the donkey named and no grade', () => {
  const s = initialState();
  const made = ensureProfile(s, 'Ишачок', 5);
  expect(made.profile).toEqual({ donkeyName: 'Ишачок', createdAt: 5 });
  // A profile that exists is left as it is.
  const kept = { ...s, profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 8 } };
  expect(ensureProfile(kept, 'Ишачок')).toBe(kept);
});

describe('negative numbers', () => {
  test.each(['−12', '–12', '—12', '-12'])('%s parses', (input) => expect(parseNumber(input)).toBe(-12));

  test('a sign button toggles the minus for phones without one', () => {
    const el = createTaskPlayer({ task: { id: 't', type: 'numeric', q: text('В'), answer: -12, explain: text('Р') }, i18n, onCheck: () => ({ correct: true }), onNext: () => {}, index: 1, total: 1 });
    const input = el.querySelector('input');
    input.value = '12';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    el.querySelector('[data-action="sign"]').click();
    expect(input.value).toBe('-12');
    el.querySelector('[data-action="sign"]').click();
    expect(input.value).toBe('12');
  });
});

describe('double click on check', () => {
  const player = () => {
    const onNext = vi.fn();
    const onCheck = vi.fn(() => ({ correct: true }));
    const el = createTaskPlayer({ task: { id: 't', type: 'numeric', q: text('В'), answer: 1, explain: text('Р') }, i18n, onCheck, onNext, index: 1, total: 1 });
    document.body.append(el);
    const input = el.querySelector('input');
    input.value = '1';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return { el, input, onNext, onCheck };
  };

  test('the second click of a double click does not press Next', () => {
    const { el, onNext } = player();
    el.querySelector('[data-action="check"]').click();
    el.querySelector('[data-action="next"]').dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
    expect(onNext).not.toHaveBeenCalled();
    el.querySelector('[data-action="next"]').dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  test('a held Enter does not submit by repeat', () => {
    const { input, onCheck } = player();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
    expect(onCheck).not.toHaveBeenCalled();
  });
});

describe('task strip', () => {
  test('a solved task opens read-only with answer and explanation', () => {
    const el = section(ctx());
    solve(el);
    const [first, second] = el.querySelectorAll('.task-strip button');
    expect(second.getAttribute('aria-current')).toBe('step');
    first.click();
    const review = el.querySelector('.task-review');
    expect(review.textContent).toContain(`Разбор ${T}.hw.1`);
    expect(review.textContent).toContain('1');
    expect(el.querySelector('[data-action="check"]')).toBeNull();
  });

  test('an unsolved task can be chosen, so a hard one does not block the rest', () => {
    const el = section(ctx());
    el.querySelectorAll('.task-strip button')[1].click();
    expect(el.dataset.current).toBe(`${T}.hw.2`);
  });

  test('after Next focus lands in the new task', () => {
    const el = section(ctx());
    solve(el);
    expect(el.querySelector('.task').contains(document.activeElement)).toBe(true);
  });
});

describe('teacher review mark', () => {
  test('the lesson menu says, at its foot, that a teacher still reviews the content', async () => {
    const el = await renderTopic({ ...ctx(), query: new URLSearchParams() });
    expect(el.querySelector('.review-note').textContent).toBe(i18n.t('content.unreviewed'));
    expect(el.lastElementChild.classList.contains('review-note')).toBe(true);
  });

  test('the validator requires the flag', () => {
    expect(validateTopic({ id: T, title: text('x'), grade: 7, stage: 'maktab', theory: { blocks: [], check: [] } }).errors.join()).toContain('reviewed');
  });
});

describe('hint survives a re-render', () => {
  test('markHinted flags the task without counting an attempt', () => {
    const s = markHinted(initialState(), { topicId: T, section: 'homework', taskId: 'a' });
    expect(topicProgress(s, T).homework.a).toEqual({ done: false, attempts: 0, firstTry: false, hinted: true });
  });

  test('hint, language switch, right answer pays the hinted rate', () => {
    const c = ctx();
    section(c).querySelector('[data-action="hint"]').click();
    const again = section(c);
    again.querySelector('.fan-card').click();
    again.querySelector('[data-action="check"]').click();
    expect(c.store.getState().wallet.tanga).toBe(10);
  });
});

describe('router failures and refresh', () => {
  const view = (t) => Object.assign(document.createElement('h1'), { textContent: t });
  const make = (routes, extra = {}) => {
    const outlet = document.createElement('main');
    document.body.append(outlet);
    const router = createRouter({ routes, outlet, ctx: {}, notFound: async () => ({ render: () => view('404') }), error: async () => ({ render: () => view('oops') }), win: window, ...extra });
    return { router, outlet };
  };

  test('a malformed percent escape does not throw', () => {
    expect(matchRoute([{ path: '/s/:id' }], '/s/%').params.id).toBe('%');
  });

  test('a failed chunk shows the error view', async () => {
    const { router, outlet } = make([{ path: '/', load: () => Promise.reject(new Error('net')) }]);
    await router.navigate('/');
    expect(outlet.textContent).toBe('oops');
  });

  test('a view that throws while rendering shows the error view', async () => {
    const { router, outlet } = make([{ path: '/', load: async () => ({ render: () => { throw new Error('boom'); } }) }]);
    await router.navigate('/');
    expect(outlet.textContent).toBe('oops');
  });

  test('refresh keeps focus where it was and tells the shell not to scroll', async () => {
    const onNavigate = vi.fn();
    const { router } = make([{ path: '/', load: async () => ({ render: () => view('v') }) }], { onNavigate });
    await router.navigate('/');
    document.activeElement.blur();
    await router.refresh();
    expect(document.activeElement).toBe(document.body);
    expect(onNavigate.mock.lastCall[1]).toMatchObject({ refresh: true });
  });

  test('loadTopic will not return an index file as a topic', async () => {
    await expect(loadTopic('matematika', 'index')).rejects.toThrow('topic not found');
  });
});

describe('storage safety', () => {
  const fake = (seed) => {
    const map = new Map(seed ? [[STORAGE_KEY, seed]] : []);
    return { getItem: (k) => map.get(k) ?? null, setItem: vi.fn((k, v) => map.set(k, v)), removeItem: () => {}, map };
  };

  test.each([
    ['settings', null],
    ['wallet', 'x'],
    ['events', {}],
    ['progress', null],
    ['inventory', 3],
    ['streak', []],
  ])('a wrong-typed %s falls back to its initial value', (key, value) => {
    const s = loadState(fake(JSON.stringify({ version: 1, [key]: value })));
    expect(s[key]).toEqual(initialState()[key]);
  });

  test('a wrong-typed field inside a slice falls back too', () => {
    const s = loadState(fake('{"version":1,"wallet":{"tanga":"a","bilim":5}}'));
    expect(s.wallet).toEqual({ tanga: 0, bilim: 5 });
  });

  test('null-by-default fields keep their real values', () => {
    const s = loadState(fake('{"version":1,"streak":{"days":2,"lastDay":"2026-11-02","best":2},"profile":{"donkeyName":"A","grade":7,"createdAt":1}}'));
    expect(s.streak.lastDay).toBe('2026-11-02');
    expect(s.profile.donkeyName).toBe('A');
  });

  test('a junk import is refused safely', () => {
    expect(importState('{"version":1,"profile":"x"}').profile).toBeNull();
  });

  test('a change from another tab replaces state and is not written back', () => {
    vi.useFakeTimers();
    const st = fake();
    const listeners = {};
    const win = { document: { addEventListener() {}, removeEventListener() {} }, addEventListener: (t, f) => (listeners[t] = f), removeEventListener() {} };
    const store = createStore(initialState());
    attachPersistence(store, st, { throttleMs: 100, win });
    st.map.set(STORAGE_KEY, JSON.stringify({ ...initialState(), wallet: { tanga: 77, bilim: 0 } }));
    listeners.storage({ key: STORAGE_KEY, newValue: 'x' });
    expect(store.getState().wallet.tanga).toBe(77);
    vi.advanceTimersByTime(500);
    expect(st.setItem).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('contrast', () => {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const lightAccent = css.match(/--accent: (#[0-9a-f]{6});/i)?.[1];

  test('the light accent passes AA with white and on bone', () => {
    expect(lightAccent).toBeTruthy();
    expect(ratio(lightAccent, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(lightAccent, '#f4efe6')).toBeGreaterThanOrEqual(4.5);
  });

  test('dark theme puts ink on the accent', () => {
    const dark = css.slice(css.indexOf("[data-theme='dark']"));
    expect(dark).toContain('--accent-fg: var(--ink)');
    expect(ratio('#d9735a', '#1e1b18')).toBeGreaterThanOrEqual(4.5);
  });
});
