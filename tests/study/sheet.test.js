import { test, expect } from 'vitest';
import { formulaSheet } from '../../src/study/sheet.js';

const text = (s) => ({ ru: s, uz: s });
const topics = [
  {
    id: 'mat.alg.lin-eq',
    title: text('Линейные уравнения'),
    theory: {
      blocks: [
        { type: 'h2', ...text('Что такое уравнение') },
        { type: 'p', ...text('Запись $ax + b = 0$ называют линейным уравнением.') },
        { type: 'math', latex: 'ax + b = 0' },
        { type: 'h2', ...text('Решение') },
        { type: 'math', latex: 'x = -\\frac{b}{a}' },
        { type: 'note', ...text('При $a = 0$ корней нет или бесконечно много.') },
      ],
      check: [],
    },
  },
  { id: 'mat.geo.triangles', title: text('Треугольники'), theory: { blocks: [{ type: 'p', ...text('Без формул.') }], check: [] } },
];

test('collects display formulas under their topic and heading, with the sentence before each', () => {
  const sheet = formulaSheet(topics, 'ru');
  expect(sheet).toHaveLength(1);
  expect(sheet[0].topicId).toBe('mat.alg.lin-eq');
  expect(sheet[0].items.map((i) => i.latex)).toEqual(['ax + b = 0', 'x = -\\frac{b}{a}']);
  expect(sheet[0].items[0].heading).toBe('Что такое уравнение');
  expect(sheet[0].items[0].note).toBe('Запись $ax + b = 0$ называют линейным уравнением.');
  expect(sheet[0].items[1].heading).toBe('Решение');
  expect(sheet[0].items[1].note).toBe('');
});

test('inline formulas from notes are listed too, without duplicates', () => {
  const sheet = formulaSheet(topics, 'ru', { inline: true });
  expect(sheet[0].items.map((i) => i.latex)).toEqual(['ax + b = 0', 'x = -\\frac{b}{a}', 'a = 0']);
});
