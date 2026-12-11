import { test, expect, describe } from 'vitest';
import {
  validateTopic,
  validateSubjectIndex,
  validateCatalog,
  validateContent,
} from '../../src/content/schema.js';

const T = 'mat.alg.lin-eq';
const text = (s = 'текст') => ({ ru: s, uz: s + ' uz' });
const choice = (id) => ({
  id,
  type: 'choice',
  q: text('вопрос'),
  options: [text('а'), text('б')],
  answer: 0,
  hint: text('подсказка'),
  explain: text('разбор'),
});
const range = (n, prefix) => Array.from({ length: n }, (_, i) => choice(`${T}.${prefix}.${i + 1}`));

function validTopic() {
  return {
    id: T,
    title: text('Линейные уравнения'),
    grade: 7,
    stage: 'maktab',
    reviewed: false,
    theory: {
      blocks: [
        { type: 'h2', ...text('Заголовок') },
        { type: 'p', ...text('Абзац') },
        { type: 'math', latex: 'ax + b = 0' },
        { type: 'example', ...text('Пример') },
        { type: 'note', ...text('Заметка') },
        { type: 'svg', markup: '<svg></svg>', alt: text('схема') },
      ],
      check: range(3, 'check'),
    },
    homework: range(5, 'hw'),
    olympiad: { maktab: range(4, 'ol-m'), tuman: range(3, 'ol-t'), viloyat: range(2, 'ol-v'), respublika: range(1, 'ol-r') },
    runner: range(30, 'run'),
  };
}

const errorsAfter = (mutate, opts) => {
  const t = validTopic();
  mutate(t);
  return validateTopic(t, opts).errors;
};

describe('validateTopic', () => {
  test('a valid topic has no errors or warnings', () => {
    expect(validateTopic(validTopic())).toEqual({ errors: [], warnings: [] });
  });

  test.each([
    ['bad id', (t) => (t.id = 'Bad Id'), 'id'],
    ['missing title', (t) => delete t.title.ru, 'title'],
    ['grade out of range', (t) => (t.grade = 4), 'grade'],
    ['unknown stage', (t) => (t.stage = 'dunyo'), 'stage'],
    ['empty blocks', (t) => (t.theory.blocks = []), 'blocks'],
    ['unknown block type', (t) => (t.theory.blocks[0].type = 'video'), 'block'],
    ['math without latex', (t) => delete t.theory.blocks[2].latex, 'latex'],
    ['svg without alt', (t) => delete t.theory.blocks[5].alt, 'alt'],
    ['check not three', (t) => t.theory.check.pop(), 'check'],
    ['check not choice', (t) => (t.theory.check[0].type = 'short'), 'check'],
    ['too few homework', (t) => t.homework.pop(), 'homework'],
    ['too few olympiad', (t) => t.olympiad.maktab.pop(), 'olympiad'],
    ['too few runner', (t) => t.runner.pop(), 'runner'],
    ['runner not choice', (t) => (t.runner[0] = { ...t.runner[0], type: 'numeric', answer: 1 }), 'runner'],
    ['duplicate task id', (t) => (t.homework[1].id = t.homework[0].id), 'duplicate'],
    ['task id without topic prefix', (t) => (t.homework[0].id = 'x.y.z'), 'prefix'],
    ['unknown task type', (t) => (t.homework[0].type = 'essay'), 'type'],
    ['missing question', (t) => delete t.homework[0].q.ru, 'q'],
    ['missing explain', (t) => delete t.homework[0].explain, 'explain'],
    ['choice answer out of range', (t) => (t.homework[0].answer = 9), 'answer'],
    ['choice too many options', (t) => (t.homework[0].options = Array(6).fill(text())), 'options'],
  ])('%s is an error', (_name, mutate, needle) => {
    const errors = errorsAfter(mutate);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join('\n').toLowerCase()).toContain(needle);
  });

  test('every task type is checked', () => {
    const multi = (t) => (t.homework[0] = { ...t.homework[0], type: 'multi', answer: [] });
    const numeric = (t) => (t.homework[0] = { ...t.homework[0], type: 'numeric', answer: 'x' });
    const tol = (t) => (t.homework[0] = { ...t.homework[0], type: 'numeric', answer: 1, tolerance: -1 });
    const short = (t) => (t.homework[0] = { ...t.homework[0], type: 'short', accept: [] });
    const order = (t) => (t.homework[0] = { ...t.homework[0], type: 'order', items: [text(), text(), text()], answer: [0, 0, 1] });
    for (const m of [multi, numeric, tol, short, order]) expect(errorsAfter(m).length).toBe(1);
  });

  test('an order task whose answer equals the shown order is an error', () => {
    const errors = errorsAfter(
      (t) => (t.homework[0] = { ...t.homework[0], type: 'order', items: [text(), text(), text()], answer: [0, 1, 2] }),
    );
    expect(errors.join()).toContain('already');
  });

  test('valid non-choice tasks pass', () => {
    const t = validTopic();
    t.homework[0] = { ...t.homework[0], type: 'multi', answer: [0, 1] };
    t.homework[1] = { ...t.homework[1], type: 'numeric', answer: 7.5, tolerance: 0.1 };
    t.homework[2] = { ...t.homework[2], type: 'short', accept: ['нет корней'] };
    t.homework[3] = { ...t.homework[3], type: 'order', items: [text(), text(), text()], answer: [2, 0, 1] };
    expect(validateTopic(t).errors).toEqual([]);
  });

  test('core topics need 12 olympiad tasks', () => {
    expect(validateTopic(validTopic(), { core: true }).errors.join()).toContain('olympiad');
    const t = validTopic();
    t.olympiad.respublika.push(choice(`${T}.ol-r.2`), choice(`${T}.ol-r.3`));
    expect(validateTopic(t, { core: true }).errors).toEqual([]);
  });

  test('missing uz text and missing hint are warnings, not errors', () => {
    const t = validTopic();
    delete t.title.uz;
    delete t.homework[0].q.uz;
    delete t.homework[1].hint;
    const { errors, warnings } = validateTopic(t);
    expect(errors).toEqual([]);
    expect(warnings).toHaveLength(3);
  });
});

const subjects = Array.from({ length: 14 }, (_, i) => ({
  id: `s${i}`,
  name: { ru: `Предмет ${i}`, uz: `Fan ${i}` },
  prefix: 'abc',
  color: '#000000',
  order: i,
}));
const stages = Object.fromEntries(
  ['maktab', 'tuman', 'viloyat', 'respublika'].map((k) => [k, { title: text(), when: text() }]),
);

test('validateCatalog requires exactly 14 subjects and 4 stages', () => {
  expect(validateCatalog({ subjects, stages }).errors).toEqual([]);
  expect(validateCatalog({ subjects: subjects.slice(1), stages }).errors).toHaveLength(1);
  expect(validateCatalog({ subjects, stages: { maktab: stages.maktab } }).errors.length).toBeGreaterThan(0);
});

test('validateSubjectIndex flags an available topic with no file and duplicate ids', () => {
  const entry = { id: T, title: text(), grade: 7, stage: 'maktab', available: true };
  const index = { subject: 'matematika', topics: [entry] };
  expect(validateSubjectIndex(index, { [T]: {} }).errors).toEqual([]);
  expect(validateSubjectIndex(index, {}).errors.join()).toContain(T);
  expect(validateSubjectIndex({ ...index, topics: [entry, entry] }, { [T]: {} }).errors.join()).toContain('duplicate');
});

test('validateContent aggregates catalog, indexes and topics', () => {
  const topic = validTopic();
  const indexes = Object.fromEntries(subjects.map((s) => [s.id, { subject: s.id, topics: [] }]));
  indexes.s0.topics.push({ id: T, title: text(), grade: 7, stage: 'maktab', available: true });
  expect(validateContent({ catalog: { subjects, stages }, indexes, topics: { [T]: topic } }).errors).toEqual([]);
  expect(validateContent({ catalog: { subjects, stages }, indexes: { ...indexes, s0: { subject: 'other', topics: [] } }, topics: {} }).errors.length).toBeGreaterThan(0);
  delete indexes.s5;
  expect(validateContent({ catalog: { subjects, stages }, indexes, topics: { [T]: topic } }).errors.join()).toContain('s5');
});
