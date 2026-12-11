import { test, expect, describe } from 'vitest';
import { collectTexts, applyTranslation, checkTranslation } from '../../src/content/translate.js';
import { loadTopic } from '../../src/content/load.js';

const topic = () => ({
  id: 'mat.alg.lin-eq',
  title: { ru: 'Уравнения', uz: 'Tenglamalar' },
  grade: 7,
  theory: {
    blocks: [
      { type: 'p', ru: 'Текст $x$', uz: 'Matn $x$' },
      { type: 'math', latex: 'x=1' },
      { type: 'svg', markup: '<svg/>', alt: { ru: 'схема', uz: 'chizma' } },
    ],
    check: [],
  },
  homework: [
    { id: 'a', type: 'short', q: { ru: 'Вопрос', uz: 'Savol' }, accept: ['нет корней'], explain: { ru: 'Разбор', uz: 'Tahlil' } },
    { id: 'b', type: 'choice', q: { ru: 'В', uz: 'S' }, options: ['1', { ru: 'два', uz: 'ikki' }], answer: 0, explain: { ru: 'Р', uz: 'T' } },
  ],
  olympiad: {},
  runner: [],
});

test('collectTexts lists every Russian string and accept list by path', () => {
  const texts = collectTexts(topic());
  expect(texts['title']).toBe('Уравнения');
  expect(texts['theory.blocks.0']).toBe('Текст $x$');
  expect(texts['theory.blocks.2.alt']).toBe('схема');
  expect(texts['homework.0.accept']).toEqual(['нет корней']);
  expect(texts['homework.1.options.1']).toBe('два');
  expect(texts['homework.1.options.0']).toBeUndefined();
  expect(Object.keys(texts)).not.toContain('theory.blocks.1');
});

test('applyTranslation adds the language beside ru and extends accept lists', () => {
  const t = topic();
  const out = applyTranslation(t, { title: 'Equations', 'theory.blocks.0': 'Text $x$', 'homework.0.accept': ['no roots'], 'homework.1.options.1': 'two' }, 'en');
  expect(out.title).toEqual({ ru: 'Уравнения', uz: 'Tenglamalar', en: 'Equations' });
  expect(out.theory.blocks[0].en).toBe('Text $x$');
  expect(out.homework[0].accept).toEqual(['нет корней', 'no roots']);
  expect(out.homework[1].options[1].en).toBe('two');
  expect(t.title.en).toBeUndefined();
});

test('an unknown path is ignored', () => {
  expect(() => applyTranslation(topic(), { 'homework.9.q': 'x' }, 'en')).not.toThrow();
});

describe('checkTranslation', () => {
  const texts = collectTexts(topic());
  const good = () => Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, Array.isArray(v) ? ['no roots'] : `x ${v}`]));

  test('a complete translation passes', () => {
    expect(checkTranslation(texts, good())).toEqual([]);
  });

  test('flags missing keys, extra keys, changed formulas and changed numbers', () => {
    const bad = good();
    delete bad.title;
    bad['nope'] = 'x';
    bad['theory.blocks.0'] = 'Text $y$';
    const errors = checkTranslation(texts, bad).join('\n');
    expect(errors).toContain('title: missing');
    expect(errors).toContain('nope: unknown');
    expect(errors).toContain('formula');
    expect(checkTranslation({ a: 'В 1945 году' }, { a: 'In 1946' }).join()).toContain('number');
  });
});

test('loadTopic with a language merges its translation file when one exists', async () => {
  const plain = await loadTopic('matematika', 'mat.alg.lin-eq');
  expect(plain.title.ru).toBe('Линейные уравнения');
  const none = await loadTopic('matematika', 'mat.alg.lin-eq', 'ru');
  expect(none).toBe(plain);
});
