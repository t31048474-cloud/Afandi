// Regressions for the i18n and UX audit findings.
import { test, expect, describe } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { createI18n } from '../src/i18n/i18n.js';
import { answerText } from '../src/content/answer-text.js';
import { renameDonkey } from '../src/economy/shop.js';
import { streakNow, touchStreak } from '../src/economy/streak.js';
import { collectTexts, checkTranslation } from '../src/content/translate.js';
import { loadAllContent } from '../src/content/load.js';
import { validateTopic } from '../src/content/schema.js';
import { initialState } from '../src/store/initial.js';
import ru from '../src/i18n/ru.json';
import uz from '../src/i18n/uz.json';
import en from '../src/i18n/en.json';
import de from '../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const day = (d) => new Date(2026, 10, d, 12).getTime();

describe('i18n', () => {
  test('thousands separators follow the language', () => {
    expect(createI18n(dicts, 'ru').fmt(1240)).toBe('1 240');
    expect(createI18n(dicts, 'uz').fmt(1240)).toBe('1 240');
    expect(createI18n(dicts, 'en').fmt(1240)).toBe('1,240');
    expect(createI18n(dicts, 'de').fmt(1234567)).toBe('1.234.567');
  });

  test('German falls back to English before Russian for keys and content', () => {
    const i = createI18n({ ru: { a: 'ру', b: 'ру' }, en: { a: 'en' }, de: {} }, 'de');
    expect(i.t('a')).toBe('en');
    expect(i.t('b')).toBe('ру');
    expect(i.tx({ ru: 'ру', en: 'en' })).toBe('en');
    expect(createI18n(dicts, 'uz').tx({ ru: 'ру', en: 'en' })).toBe('ру');
  });

  test.each(['event.card', 'cards.counter', 'play.loading', 'play.loadFailed'])(
    '%s exists in every dictionary',
    (key) => {
      for (const [lang, dict] of Object.entries(dicts)) expect([lang, typeof dict[key]]).toEqual([lang, 'string']);
    },
  );

  test('no interface string names only two languages', () => {
    for (const [lang, dict] of Object.entries(dicts)) expect([lang, /Russian and Uzbek|русском и узбекском|Russisch und Usbekisch|rus va oʻzbek/i.test(dict['home.problem.body'])]).toEqual([lang, false]);
  });

  test('the shop link in the garage uses the translated bazaar name', () => {
    expect(en['garage.toShop']).not.toContain('Bozor');
    expect(de['garage.toShop']).not.toContain('Bozor');
    expect(ru['garage.toShop']).not.toContain('Bozor');
  });
});

test('numeric answers use a decimal comma outside English', () => {
  const task = { type: 'numeric', answer: -27.78, unit: { ru: 'м/с', uz: 'm/s', en: 'm/s', de: 'm/s' } };
  expect(answerText(task, createI18n(dicts, 'de'))).toBe('−27,78 m/s');
  expect(answerText(task, createI18n(dicts, 'en'))).toBe('−27.78 m/s');
});

test('renaming to the same name costs nothing and changes nothing', () => {
  const s = { ...initialState(), wallet: { tanga: 150, bilim: 0 }, profile: { donkeyName: 'A', grade: 7, createdAt: 1, renames: 3 } };
  expect(renameDonkey(s, ' A ', 1)).toBe(s);
});

test('the shown streak drops to zero once days were missed', () => {
  let s = touchStreak(touchStreak(initialState(), day(1)), day(2));
  expect(streakNow(s, day(3))).toBe(2);
  expect(streakNow(s, day(4))).toBe(0);
  s = { ...s, inventory: { ...s.inventory, freezes: 1 } };
  expect(streakNow(s, day(4))).toBe(2);
  expect(streakNow(s, day(5))).toBe(0);
});

test('svg blocks may carry markup per language', () => {
  const base = JSON.parse(readFileSync('content/subjects/matematika/mat.alg.lin-eq.json', 'utf8'));
  const svg = base.theory.blocks.find((b) => b.type === 'svg');
  const topic = structuredClone(base);
  topic.theory.blocks[topic.theory.blocks.indexOf(topic.theory.blocks.find((b) => b.type === 'svg'))] = { ...svg, markup: { ru: svg.markup, en: svg.markup, de: svg.markup } };
  expect(validateTopic(topic, { core: true }).errors).toEqual([]);
  topic.theory.blocks.push({ type: 'svg', markup: { en: '<svg/>' }, alt: { ru: 'x', uz: 'x' } });
  expect(validateTopic(topic).errors.join()).toContain('markup');
});

test('every available topic has complete English and German translations', async () => {
  const { topics } = await loadAllContent();
  for (const topic of Object.values(topics)) {
    const source = collectTexts(topic);
    for (const lang of ['en', 'de']) {
      const path = `content/tr/${topic.id}.${lang}.json`;
      expect([topic.id, lang, existsSync(path)]).toEqual([topic.id, lang, true]);
      const errors = checkTranslation(source, JSON.parse(readFileSync(path, 'utf8')));
      expect([topic.id, lang, errors.slice(0, 3)]).toEqual([topic.id, lang, []]);
    }
  }
});

test('a first visit picks the first browser language the site speaks', async () => {
  const { browserLang } = await import('../src/main.js');
  const langs = ['uz', 'ru', 'en', 'de'];
  expect(browserLang({ navigator: { languages: ['fr-FR', 'de-AT', 'en'] } }, langs)).toBe('de');
  expect(browserLang({ navigator: { languages: ['uz-Latn-UZ'] } }, langs)).toBe('uz');
  expect(browserLang({ navigator: { language: 'ja' } }, langs)).toBe('ru');
});
