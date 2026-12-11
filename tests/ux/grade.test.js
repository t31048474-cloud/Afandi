// The pupil's grade: chosen on the profile, it opens the subject trails (until then every
// lesson is shut), is marked on every trail and decides where "Continue" starts. From the
// pupil's grade up the lessons open one after another.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderSubject } from '../../src/views/subject.js';
import { render as renderMe, unmount as unmountMe } from '../../src/views/me.js';
import { createScrollToEl } from '../../src/main.js';
import { createStore } from '../../src/store/store.js';
import { initialState, GRADES } from '../../src/store/initial.js';
import { migrate } from '../../src/store/persist.js';
import { nextTopic, markTheoryDone, topicLocks } from '../../src/store/progress.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const text = (s) => ({ ru: s, uz: s });
const entry = (id, grade, available = true) => ({ id, title: text(`Тема ${id}`), grade, stage: 'maktab', available });
const index = { subject: 'matematika', topics: [entry('mat.a.one', 7), entry('mat.a.two', 7), entry('mat.b.one', 8), entry('mat.c.one', 9, false)] };
const stage = { title: text('Этап'), when: text('Когда') };
const catalog = {
  subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }],
  stages: { maktab: stage, tuman: stage, viloyat: stage, respublika: stage },
};

const withGrade = (grade) => ({ ...initialState(), profile: grade === undefined ? { donkeyName: 'B', createdAt: 1 } : { donkeyName: 'B', grade, createdAt: 1 } });

function ctx(grade, extra = {}) {
  return {
    store: createStore(withGrade(grade)),
    i18n: createI18n({ ru, uz }, 'ru'),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: { subject: 'matematika' },
    query: new URLSearchParams(),
    scrollToEl: vi.fn(),
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => ({}) },
    ...extra,
  };
}

beforeEach(() => (document.body.innerHTML = ''));

describe('the subject trail', () => {
  test("marks the pupil's grade in words and offers a jump to it", async () => {
    const c = ctx(8);
    const el = await renderSubject(c);
    document.body.append(el);
    const mine = el.querySelectorAll('.trail-grade.is-mine');
    expect(mine).toHaveLength(1);
    const heading = mine[0].querySelector('h2');
    // Read as "8 класс, Твой класс": a pause between the grade and the badge.
    expect(heading.textContent).toBe(`8 класс, ${ru['subject.yourGrade']}`);
    const jump = el.querySelector('[data-action="to-my-grade"]');
    expect(jump.textContent).toBe(ru['subject.toYourGrade']);
    const focus = vi.spyOn(heading, 'focus');
    jump.click();
    expect(c.scrollToEl).toHaveBeenCalledWith(mine[0]);
    // The scroll is the helper's job; focusing must not jump the page a second time.
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(heading);
  });

  test('needs no jump when the pupil’s grade comes first', async () => {
    const el = await renderSubject(ctx(7));
    expect(el.querySelector('.trail-grade').classList.contains('is-mine')).toBe(true);
    expect(el.querySelector('[data-action="to-my-grade"]')).toBeNull();
  });

  test('says so when the subject has no topics for that grade yet', async () => {
    const el = await renderSubject(ctx(5));
    expect(el.querySelector('.trail-grade.is-mine')).toBeNull();
    expect(el.querySelector('.trail-note').textContent).toBe(ru['subject.noGradeTopics'].replace('{n}', '5'));
  });

  test('without a grade every lesson is shut and the trail sends the pupil to the profile', async () => {
    const el = await renderSubject(ctx(undefined));
    expect(el.querySelector('.trail-grade.is-mine')).toBeNull();
    expect(el.querySelector('[data-action="to-my-grade"]')).toBeNull();
    expect(el.querySelector('.grade-gate a[href="/me"]').textContent).toBe(ru['lock.toProfile']);
    expect(el.querySelectorAll('.stop.is-locked')).toHaveLength(3);
    expect(el.querySelector('.trail a.stop-link')).toBeNull();
  });

  test('from the pupil’s grade up, a lesson opens once the one before it is passed', async () => {
    const el = await renderSubject(ctx(7));
    expect(el.querySelector('a[href="/s/matematika/mat.a.one"]')).not.toBeNull();
    const shut = [...el.querySelectorAll('.stop.is-locked')].map((li) => li.textContent);
    expect(shut).toHaveLength(2);
    expect(shut[0]).toContain(ru['lock.after'].replace('{topic}', 'Тема mat.a.one'));
  });

  test('"Continue" starts at the pupil’s own grade, earlier grades stay open', async () => {
    const el = await renderSubject(ctx(8));
    const here = el.querySelector('.stop.is-here a');
    expect(here.getAttribute('href')).toBe('/s/matematika/mat.b.one');
    expect(el.querySelectorAll('.trail-grade')[0].querySelector('a[href="/s/matematika/mat.a.one"]')).not.toBeNull();
  });
});

describe('the next topic rule', () => {
  const pass = (state, id) => {
    const s = markTheoryDone(state, id);
    return { ...s, progress: { ...s.progress, [id]: { ...s.progress[id], passed: true } } };
  };

  test('own grade and up first, then the first open one, else nothing; nothing without a grade', () => {
    expect(nextTopic(withGrade(8), index.topics).id).toBe('mat.b.one');
    expect(nextTopic(withGrade(7), index.topics).id).toBe('mat.a.one');
    // Nothing open at or above the grade: carry on with what is open.
    expect(nextTopic(withGrade(10), index.topics).id).toBe('mat.a.one');
    expect(nextTopic(withGrade(undefined), index.topics)).toBeNull();
    let state = withGrade(8);
    state = pass(state, 'mat.b.one');
    expect(nextTopic(state, index.topics).id).toBe('mat.a.one');
    for (const t of ['mat.a.one', 'mat.a.two']) state = pass(state, t);
    expect(nextTopic(state, index.topics)).toBeNull();
  });

  test('the locks: the grade first, then one lesson after another from the pupil’s grade up', () => {
    const shut = (state) => [...topicLocks(state, index.topics)].filter(([, l]) => l.locked).map(([id, l]) => `${id}:${l.reason}`);
    expect(shut(withGrade(undefined))).toEqual(['mat.a.one:grade', 'mat.a.two:grade', 'mat.b.one:grade']);
    expect(shut(withGrade(7))).toEqual(['mat.a.two:order', 'mat.b.one:order']);
    // Theory alone does not pass a lesson; theory and the homework tried do.
    expect(shut(markTheoryDone(withGrade(7), 'mat.a.one'))).toEqual(['mat.a.two:order', 'mat.b.one:order']);
    expect(shut(pass(withGrade(7), 'mat.a.one'))).toEqual(['mat.b.one:order']);
    // Lower grades stay open for revision.
    expect(shut(withGrade(8))).toEqual([]);
  });
});

describe('the profile', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    unmountMe();
    vi.useRealTimers();
  });

  const pick = (select, value) => {
    select.value = String(value);
    select.dispatchEvent(new Event('change'));
  };

  test('shows the current grade and saves a new one at once', async () => {
    const c = ctx(7);
    const el = await renderMe(c);
    document.body.append(el);
    const select = el.querySelector('#me-grade');
    expect(el.querySelector('label[for="me-grade"]').textContent).toBe(ru['start.grade']);
    expect([...select.options].map((o) => Number(o.value))).toEqual(GRADES);
    expect(select.value).toBe('7');
    expect(select.getAttribute('aria-describedby')).toBe('me-grade-hint');
    pick(select, 9);
    expect(c.store.getState().profile.grade).toBe(9);
    expect(c.store.getState().profile.donkeyName).toBe('B');
    vi.advanceTimersByTime(800);
    expect(c.toast.show).toHaveBeenCalledWith(ru['me.gradeSaved'].replace('{n}', '9'));
    // The trail follows the new grade.
    const trail = await renderSubject(c);
    expect(trail.querySelector('.trail-grade.is-mine h2').textContent).toContain('9');
  });

  test('stepping through grades with the arrow keys saves each step and says it once', async () => {
    const c = ctx(7);
    const select = (await renderMe(c)).querySelector('#me-grade');
    for (const n of [8, 9, 10]) pick(select, n);
    expect(c.store.getState().profile.grade).toBe(10);
    vi.advanceTimersByTime(800);
    expect(c.toast.show).toHaveBeenCalledTimes(1);
    expect(c.toast.show).toHaveBeenCalledWith(ru['me.gradeSaved'].replace('{n}', '10'));
  });

  test('without a known grade nothing is shown as chosen, the profile asks for it, and grade 5 can be picked', async () => {
    const c = ctx(undefined);
    const el = await renderMe(c);
    const select = el.querySelector('#me-grade');
    expect(select.value).toBe('');
    expect(el.querySelector('.me-grade').classList.contains('is-missing')).toBe(true);
    expect(el.querySelector('.me-grade-ask').hidden).toBe(false);
    pick(select, 5);
    expect(c.store.getState().profile.grade).toBe(5);
    expect(el.querySelector('.me-grade').classList.contains('is-missing')).toBe(false);
  });

  test('the pupil’s own name is set on the profile, never the donkey’s', async () => {
    const c = ctx(7);
    const el = await renderMe(c);
    const input = el.querySelector('#me-name');
    input.value = 'Malika';
    input.dispatchEvent(new Event('change'));
    expect(c.store.getState().profile.playerName).toBe('Malika');
    expect(el.querySelector('h1').textContent).toBe('Malika');
    input.value = 'b';
    input.dispatchEvent(new Event('change'));
    expect(c.store.getState().profile.playerName).toBe('Malika');
  });

  test('follows a grade changed in another tab, until the page is left', async () => {
    const c = ctx(7);
    const select = (await renderMe(c)).querySelector('#me-grade');
    c.store.setState(withGrade(9));
    expect(select.value).toBe('9');
    unmountMe();
    c.store.setState(withGrade(6));
    expect(select.value).toBe('9');
  });

});

test('a stored grade is kept only if it is one of ours', () => {
  const load = (grade) => migrate({ version: 1, profile: { donkeyName: 'B', createdAt: 1, grade } }).profile;
  expect(load(8).grade).toBe(8);
  expect(load('8').grade).toBe(8);
  for (const bad of [12, 4, null, 'x', { n: 8 }, 7.5]) expect('grade' in load(bad)).toBe(false);
  expect(load(8).donkeyName).toBe('B');
});

test('the jump clears the fixed corners, with smooth scrolling and with reduced motion', () => {
  const el = { getBoundingClientRect: () => ({ top: 500 }) };
  const desktop = { matchMedia: () => ({ matches: false }), scrollY: 100, scrollTo: vi.fn() };
  createScrollToEl(desktop, null)(el);
  expect(desktop.scrollTo).toHaveBeenCalledWith({ top: 500 + 100 - 88 });
  const phone = { ...desktop, matchMedia: () => ({ matches: true }), scrollTo: vi.fn() };
  createScrollToEl(phone, null)(el);
  expect(phone.scrollTo).toHaveBeenCalledWith({ top: 500 + 100 - 112 });
  const lenis = { scrollTo: vi.fn() };
  createScrollToEl(desktop, lenis)(el);
  expect(lenis.scrollTo).toHaveBeenCalledWith(el, { offset: -88 });
});

test('every grade string exists in all four languages with the same placeholders', () => {
  for (const key of ['subject.yourGrade', 'subject.toYourGrade', 'subject.noGradeTopics', 'me.gradeHint', 'me.gradeSaved']) {
    for (const dict of [ru, uz, en, de]) expect(typeof dict[key]).toBe('string');
    expect(en[key].match(/\{n\}/g)).toEqual(ru[key].match(/\{n\}/g));
    expect(de[key].match(/\{n\}/g)).toEqual(ru[key].match(/\{n\}/g));
  }
});
