import { test, expect, describe } from 'vitest';
import { checkAnswer, parseNumber, normalizeShort } from '../../src/content/check.js';

describe('choice, multi, order', () => {
  test('choice compares the index', () => {
    expect(checkAnswer({ type: 'choice', answer: 2 }, 2).correct).toBe(true);
    expect(checkAnswer({ type: 'choice', answer: 2 }, 1).correct).toBe(false);
  });

  test('multi ignores order but needs the exact set', () => {
    const t = { type: 'multi', answer: [0, 2] };
    expect(checkAnswer(t, [2, 0]).correct).toBe(true);
    expect(checkAnswer(t, [0]).correct).toBe(false);
    expect(checkAnswer(t, [0, 1, 2]).correct).toBe(false);
  });

  test('order compares the sequence', () => {
    const t = { type: 'order', answer: [1, 0, 2] };
    expect(checkAnswer(t, [1, 0, 2]).correct).toBe(true);
    expect(checkAnswer(t, [0, 1, 2]).correct).toBe(false);
  });
});

describe('numeric', () => {
  const t = { type: 'numeric', answer: 7.5 };

  test.each(['7,5', ' 7.5 ', '+7.5', '7,50', 7.5])('accepts %j as 7.5', (input) => {
    expect(checkAnswer(t, input).correct).toBe(true);
  });

  test.each(['7 см', '', 'abc', '7,5,1', null, undefined])('rejects %j without throwing', (input) => {
    expect(checkAnswer(t, input).correct).toBe(false);
  });

  test('tolerance widens the match', () => {
    const tol = { type: 'numeric', answer: 7.5, tolerance: 0.01 };
    expect(checkAnswer(tol, '7.505').correct).toBe(true);
    expect(checkAnswer(tol, '7.52').correct).toBe(false);
  });

  test('parseNumber handles signs, grouping spaces and garbage', () => {
    expect(parseNumber('-3,5')).toBe(-3.5);
    expect(parseNumber('1 240')).toBe(1240);
    expect(parseNumber('1 240')).toBe(1240);
    expect(parseNumber('--1')).toBeNull();
    expect(parseNumber('')).toBeNull();
  });
});

describe('short', () => {
  test.each(["Oʻzbek  tili", 'o’zbek tili.', 'O`ZBEK TILI', "o'zbek tili", 'oʼzbek tili'])('%j matches the Uzbek answer', (input) => {
    expect(checkAnswer({ type: 'short', accept: ["o'zbek tili"] }, input).correct).toBe(true);
  });

  test('ё and е are the same and case is ignored', () => {
    expect(checkAnswer({ type: 'short', accept: ['Семён'] }, 'семен').correct).toBe(true);
    expect(checkAnswer({ type: 'short', accept: ['узбекский язык'] }, 'УЗБЕКСКИЙ ЯЗЫК').correct).toBe(true);
  });

  test('a wrong answer fails and normalizeShort is exported', () => {
    expect(checkAnswer({ type: 'short', accept: ['нет'] }, 'да').correct).toBe(false);
    expect(normalizeShort('  Ёж  и   Заяц. ')).toBe('еж и заяц');
  });
});

test('an unknown task type is simply incorrect', () => {
  expect(checkAnswer({ type: 'essay' }, 'x').correct).toBe(false);
});
