import { test, expect } from 'vitest';
import { createI18n } from '../../src/i18n/i18n.js';

const d = {
  ru: { hi: 'Привет, {name}', 'nav.yol': 'Yoʻl', gradeForms: ['класс', 'класса', 'классов'] },
  uz: { hi: 'Salom, {name}', gradeForms: ['sinf'] },
};

test('t substitutes params and falls back to the key', () => {
  const i = createI18n(d, 'uz');
  expect(i.t('hi', { name: 'Ali' })).toBe('Salom, Ali');
  expect(i.t('nope')).toBe('nope');
});

test('t falls back to ru when the uz key is missing', () => {
  expect(createI18n(d, 'uz').t('nav.yol')).toBe('Yoʻl');
});

test('tx picks the current language and falls back to ru', () => {
  const i = createI18n(d, 'uz');
  expect(i.tx({ ru: 'а', uz: 'b' })).toBe('b');
  expect(i.tx({ ru: 'а' })).toBe('а');
  expect(i.tx(undefined)).toBe('');
});

test('tx passes language-neutral strings through', () => {
  const i = createI18n(d, 'uz');
  expect(i.tx('x = 7')).toBe('x = 7');
  expect(i.txMissing('x = 7')).toBe(false);
});

test('txMissing is true only when uz is requested and absent', () => {
  const uz = createI18n(d, 'uz');
  expect(uz.txMissing({ ru: 'а' })).toBe(true);
  expect(uz.txMissing({ ru: 'а', uz: 'b' })).toBe(false);
  expect(createI18n(d, 'ru').txMissing({ ru: 'а' })).toBe(false);
});

test('plural picks ru forms by number and the single uz form', () => {
  const f = { ru: ['класс', 'класса', 'классов'], uz: ['sinf'] };
  const ru = createI18n(d, 'ru');
  expect([1, 2, 5, 11, 21, 22, 112].map((n) => ru.plural(n, f))).toEqual([
    'класс', 'класса', 'классов', 'классов', 'класс', 'класса', 'классов',
  ]);
  expect(createI18n(d, 'uz').plural(5, f)).toBe('sinf');
});

test('plural accepts a dictionary key holding the forms', () => {
  expect(createI18n(d, 'ru').plural(3, 'gradeForms')).toBe('класса');
  expect(createI18n(d, 'uz').plural(3, 'gradeForms')).toBe('sinf');
});

test('fmt groups thousands with a narrow no-break space', () => {
  const i = createI18n(d, 'ru');
  expect(i.fmt(1240)).toBe('1 240');
  expect(i.fmt(999)).toBe('999');
  expect(i.fmt(1234567)).toBe('1 234 567');
});

test('setLang updates lang and notifies subscribers', () => {
  const i = createI18n(d, 'ru');
  let got;
  const off = i.onChange((l) => (got = l));
  i.setLang('uz');
  expect(got).toBe('uz');
  expect(i.lang).toBe('uz');
  off();
  i.setLang('ru');
  expect(got).toBe('uz');
});
