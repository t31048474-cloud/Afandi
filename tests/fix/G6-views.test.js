// Final-review fix round, group G6: the home game link, the topic hub's game step, reward
// toasts with formatted amounts, the sign-up mark, dictionary clean-up and one German string.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render as renderHome, unmount as unmountHome } from '../../src/views/home.js';
import { render as renderTopic } from '../../src/views/topic.js';
import { render as renderStart } from '../../src/views/start.js';
import { render as renderTheory } from '../../src/views/theory.js';
import { render as renderOlympiad } from '../../src/views/olympiad.js';
import { render as renderMock, unmount as unmountMock } from '../../src/views/mock.js';
import { createTaskSection } from '../../src/views/_task-section.js';
import { attachPanel } from '../../src/world/panel.js';
import { placeFor } from '../../src/world/places.js';
import { DONKEY_PATH } from '../../src/ui/donkey-mark.js';
import { cardLines } from '../../src/ui/share-card.js';
import { REWARDS } from '../../src/economy/rules.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { markTheoryDone } from '../../src/store/progress.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const DICTS = { ru, uz, en, de };
const T = 'mat.alg.lin-eq';
const text = (s) => ({ ru: s, uz: s });
const choice = (id) => ({ id, type: 'choice', q: text(`Вопрос ${id}`), options: ['да', 'нет', 'может'], answer: 0, hint: text('Намёк'), explain: text('Разбор') });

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
    maktab: [1, 2, 3, 4, 5, 6].map((n) => choice(`${T}.ol-m.${n}`)),
    tuman: [1, 2, 3, 4, 5, 6].map((n) => choice(`${T}.ol-t.${n}`)),
    viloyat: [],
    respublika: [],
  },
  runner: [],
};
const index = { subject: 'matematika', topics: [{ id: T, title: topic.title, grade: 7, stage: 'maktab', available: true }] };
const catalog = {
  subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }],
  stages: Object.fromEntries(['maktab', 'tuman', 'viloyat', 'respublika'].map((k) => [k, { title: text(k), when: text('когда') }])),
};
const profile = { playerName: 'Ali', donkeyName: 'B', grade: 7, createdAt: 1 };
const i18n = createI18n(DICTS, 'ru');

function ctx(state = {}, extra = {}) {
  return {
    store: createStore({ ...initialState(), profile, ...state }),
    i18n,
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: { subject: 'matematika', topic: T },
    query: new URLSearchParams(),
    content: { loadTopic: async () => topic, loadSubjectIndex: async () => index, loadSubjects: async () => catalog },
    ...extra,
  };
}
const unlocked = () => markTheoryDone({ ...initialState(), profile }, T);
const mount = (el) => (document.body.append(el), el);
const click = (el, name) => el.querySelector(`[data-action="${name}"]`).click();
const answerCurrent = (el) => {
  el.querySelector('.fan-card').click();
  click(el, 'check');
  el.querySelector('[data-action="next"]')?.click();
};
const toasts = (c) => c.toast.show.mock.calls.map(([message]) => message);

beforeEach(() => (document.body.innerHTML = ''));

describe('home: one tap to the game (spec I1)', () => {
  afterEach(() => unmountHome());
  const playLink = (el) => el.querySelector('a[href="/play?go=1"]');

  test('the hero card has a primary link that starts a run at once', async () => {
    const el = await renderHome(ctx());
    const link = playLink(el);
    expect(link).not.toBeNull();
    expect(link.classList.contains('btn-primary')).toBe(true);
    expect(link.closest('.chapter-hero')).not.toBeNull();
    expect(link.textContent).toBe(ru['home.play']);
  });

  test('the link stays visible in the collapsed villa caption', async () => {
    const outlet = document.createElement('main');
    outlet.append(await renderHome(ctx({}, { world: {} })));
    document.body.append(outlet);
    attachPanel(outlet, { anchorRect: () => null, onSettled: () => () => {} }, placeFor('/'), { i18n });
    expect(outlet.dataset.sheet).toBe('closed');
    expect(playLink(outlet).closest('[data-caption-hide]')).toBeNull();
  });

  test('the label exists in all four languages', () => {
    const labels = Object.values(DICTS).map((d) => d['home.play']);
    expect(labels.every((s) => typeof s === 'string' && s.length > 0)).toBe(true);
    expect(new Set(labels).size).toBe(4);
  });
});

describe('topic hub: the game is always open (spec I5)', () => {
  test('before the theory the game step still links to the game and says when the topic joins', async () => {
    const el = await renderTopic(ctx());
    const step = el.querySelector('.camp-game');
    expect(step.tagName).toBe('A');
    expect(step.getAttribute('href')).toBe('/play');
    expect(step.textContent).toContain(ru['topic.game.locked']);
  });

  test('the reworded text says the game is open, in every language', () => {
    const old = {
      ru: 'Пройди теорию — тема откроется в игре',
      uz: 'Nazariyani oʻt — mavzu oʻyinda ochiladi',
      en: 'Finish the theory and the topic unlocks in the game',
      de: 'Schließe die Theorie ab, dann wird das Thema im Spiel freigeschaltet',
    };
    for (const [lang, dict] of Object.entries(DICTS)) expect(dict['topic.game.locked']).not.toBe(old[lang]);
    expect(en['topic.game.locked']).toMatch(/game is open/i);
  });

  test('after the theory the step passes the topic, as before', async () => {
    const el = await renderTopic(ctx(unlocked()));
    expect(el.querySelector('.camp-game').getAttribute('href')).toBe(`/play?topic=${T}`);
  });
});

describe('reward toasts format their amounts (i18n-a11y M10)', () => {
  const saved = structuredClone(REWARDS);
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) Object.assign(REWARDS[key], value);
    unmountMock();
    vi.useRealTimers();
  });

  test('theory', async () => {
    Object.assign(REWARDS.theory, { tanga: 1200, bilim: 1500 });
    const c = ctx();
    const el = await renderTheory(c);
    el.querySelectorAll('.check-q').forEach((q) => q.querySelector('.fan-card').click());
    el.querySelector('[data-action="check-theory"]').click();
    expect(toasts(c)).toContain(`+£${i18n.fmt(1200)} · +${i18n.fmt(1500)} билим`);
  });

  test('homework and olympiad tasks', () => {
    Object.assign(REWARDS.homework, { tanga: 1000, bilim: 2000 });
    const c = ctx();
    const el = createTaskSection({ ctx: c, topic, section: 'homework', tasks: topic.homework, onAllDone: vi.fn() });
    el.querySelector('.fan-card').click();
    click(el, 'check');
    expect(toasts(c)).toContain(`+£${i18n.fmt(1500)} · +${i18n.fmt(3000)} билим`);
  });

  test('the olympiad set', async () => {
    Object.assign(REWARDS.olympiadSet, { tanga: 1000 });
    const c = ctx();
    const el = mount(await renderOlympiad(c));
    for (const level of ['maktab', 'tuman']) {
      el.querySelector(`[role="tab"][data-stage="${level}"]`).click();
      while (el.querySelector('[data-action="check"]')) answerCurrent(el);
    }
    expect(toasts(c)).toContain(ru['olympiad.setDone'].replace('{tanga}', i18n.fmt(1100)));
  });

  test('the mock olympiad', async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 4, 10, 0).getTime() });
    Object.assign(REWARDS.mock, { tanga: 1000, bilim: 1000 });
    const c = ctx(unlocked());
    const el = mount(await renderMock(c));
    click(el, 'start');
    for (let i = 0; i < 10; i++) answerCurrent(el);
    const paid = c.store.getState().events.find((e) => e.type === 'mock');
    expect(paid.tanga).toBeGreaterThan(999);
    expect(toasts(c)).toContain(`+£${i18n.fmt(paid.tanga)} · +${i18n.fmt(1000)} билим`);
  });
});

describe('sign-up and dictionaries (ledger 6, i18n-a11y M7, M4)', () => {
  test('the sign-up screen shows a villa mark, not the donkey', async () => {
    const el = await renderStart(ctx({ profile: null }));
    const mark = el.querySelector('.start-mark');
    expect(mark.querySelector('svg')).not.toBeNull();
    expect(mark.innerHTML).not.toContain(DONKEY_PATH);
  });

  test('dead keys are gone from all four dictionaries', () => {
    for (const dict of Object.values(DICTS)) {
      for (const key of ['nav.bozor', 'start.name', 'start.namePlaceholder', 'start.nameRequired']) expect(dict).not.toHaveProperty([key]);
    }
  });

  test('the share card does not say the default name twice', () => {
    for (const [lang, dict] of Object.entries({ en, de })) {
      const lines = cardLines({ name: dict['garage.defaultName'], meters: 1200, accuracy: 90 }, createI18n(DICTS, lang));
      expect(lines[0]).not.toMatch(/(?<!\p{L})(\p{L}+) \1(?!\p{L})/iu);
    }
    expect(en['share.title']).toBe('{name} the donkey ran {meters} m');
    expect(de['garage.defaultName']).toBe('Eselchen');
  });
});

describe('content (visual M10)', () => {
  test('the German runner question on imitative words has no untranslated Uzbek', () => {
    const deTopic = JSON.parse(readFileSync('content/tr/ona.morf.soz-turkumlari.de.json', 'utf8'));
    expect(deTopic['runner.18.q']).not.toMatch(/holatga|taqlid/);
  });
});
