import { test, expect, describe } from 'vitest';
import {
  perksFrom,
  timePerQuestion,
  pickQuestions,
  prepareGates,
  createRun,
  resolveRun,
  runPayout,
  collectCoin,
  COIN_CAP,
} from '../../src/game/logic.js';

const fixedRng = (values) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const task = (id, answer = 0) => ({ id, type: 'choice', q: { ru: id }, options: ['a', 'b', 'c', 'd'], answer });
const questions = (n) => Array.from({ length: n }, (_, i) => ({ topicId: 't', task: task(`q${i}`) }));

describe('perks', () => {
  test('nothing equipped is the baseline', () => {
    expect(perksFrom({ skin: 'oddiy', back: null, head: null })).toEqual({
      extraLives: 0, extraTime: 0, comboStart: 1, tangaMul: 1, speedMul: 1, boosts: 0,
    });
  });

  test.each([
    [{ head: 'doppi' }, { extraLives: 1 }],
    [{ head: 'kozoynak' }, { extraTime: 2 }],
    [{ back: 'metan' }, { boosts: 1 }],
    [{ back: 'raketa' }, { comboStart: 2 }],
    [{ back: 'arava' }, { tangaMul: 1.5, speedMul: 0.85 }],
  ])('%j', (equipped, expected) => expect(perksFrom({ back: null, head: null, ...equipped })).toMatchObject(expected));
});

test.each([
  [1, 8],
  [5, 8],
  [6, 7],
  [10, 7],
  [11, 6],
  [15, 6],
  [16, 5],
  [40, 5],
])('level %i gives %i seconds', (level, seconds) => {
  expect(timePerQuestion(level, perksFrom({}))).toBe(seconds);
});

test('glasses add two seconds', () => {
  expect(timePerQuestion(1, perksFrom({ head: 'kozoynak' }))).toBe(10);
});

describe('pickQuestions', () => {
  const pool = [...Array(20)].map((_, i) => ({ topicId: i < 10 ? 'weak' : 'ok', task: task(`${i < 10 ? 'w' : 'o'}${i}`) }));

  test('returns the requested number without repeats', () => {
    const picked = pickQuestions(pool, { count: 15, rng: Math.random });
    expect(picked).toHaveLength(15);
    expect(new Set(picked.map((p) => p.task.id)).size).toBe(15);
  });

  test('weak topics are favoured', () => {
    let weak = 0;
    for (let i = 0; i < 300; i++) {
      const [first] = pickQuestions(pool, { count: 1, weak: ['weak'], rng: Math.random });
      if (first.topicId === 'weak') weak++;
    }
    expect(weak / 300).toBeGreaterThan(0.6);
  });

  test('recent questions are skipped while the pool allows', () => {
    const recent = new Set(pool.slice(0, 15).map((p) => p.task.id));
    const picked = pickQuestions(pool, { count: 5, recent, rng: Math.random });
    expect(picked.every((p) => !recent.has(p.task.id))).toBe(true);
  });

  test('a small pool still fills what it can', () => {
    expect(pickQuestions(pool.slice(0, 3), { count: 15, rng: Math.random })).toHaveLength(3);
  });
});

describe('prepareGates', () => {
  test('three lanes, one correct, chosen from the options', () => {
    const t = task('x', 2);
    for (let i = 0; i < 30; i++) {
      const gates = prepareGates(t, Math.random);
      expect(gates.options).toHaveLength(3);
      expect(new Set(gates.options).size).toBe(3);
      expect(gates.options[gates.correctLane]).toBe(2);
    }
  });

  test('a two-option task gets two lanes', () => {
    const gates = prepareGates({ ...task('x', 1), options: ['a', 'b'] }, fixedRng([0.1]));
    expect(gates.options).toHaveLength(2);
    expect(gates.options[gates.correctLane]).toBe(1);
  });
});

describe('run', () => {
  const noPerks = perksFrom({});

  test('a clean run climbs the combo and pays 260', () => {
    let run = createRun({ questions: questions(15), perks: noPerks });
    for (let i = 0; i < 15; i++) run = resolveRun(run, 'correct');
    expect(run.over).toBe(true);
    expect(run.tanga).toBe(5 + 10 + 15 * 13);
    expect(run.correct).toBe(15);
    expect(runPayout(run, noPerks)).toBe(260);
  });

  test('a mistake costs a life, resets the combo and is remembered', () => {
    let run = createRun({ questions: questions(5), perks: noPerks });
    run = resolveRun(run, 'correct');
    run = resolveRun(run, 'correct');
    run = resolveRun(run, 'wrong');
    expect(run.lives).toBe(2);
    expect(run.combo).toBe(1);
    expect(run.mistakes.map((m) => m.task.id)).toEqual(['q2']);
  });

  test('three mistakes end the run early', () => {
    let run = createRun({ questions: questions(15), perks: noPerks });
    for (let i = 0; i < 3; i++) run = resolveRun(run, 'wrong');
    expect(run.over).toBe(true);
    expect(run.index).toBe(3);
  });

  test('a doppi survives the third mistake', () => {
    const perks = perksFrom({ head: 'doppi' });
    let run = createRun({ questions: questions(15), perks });
    for (let i = 0; i < 3; i++) run = resolveRun(run, 'wrong');
    expect(run.over).toBe(false);
    expect(run.lives).toBe(1);
  });

  test('the boost skips a question once, without a penalty', () => {
    const perks = perksFrom({ back: 'metan' });
    let run = createRun({ questions: questions(3), perks });
    run = resolveRun(run, 'correct');
    run = resolveRun(run, 'skip');
    expect(run).toMatchObject({ index: 2, lives: 3, boosts: 0, combo: 2, correct: 1 });
    expect(resolveRun(run, 'skip')).toBe(run);
  });

  test('a rocket starts the combo at two and a mistake drops back to two', () => {
    const perks = perksFrom({ back: 'raketa' });
    let run = createRun({ questions: questions(3), perks });
    run = resolveRun(run, 'correct');
    expect(run.tanga).toBe(10);
    run = resolveRun(run, 'wrong');
    expect(run.combo).toBe(2);
  });

  test('the cart multiplies the payout and an imperfect run gets no bonus', () => {
    const perks = perksFrom({ back: 'arava' });
    let run = createRun({ questions: questions(2), perks });
    run = resolveRun(run, 'correct');
    run = resolveRun(run, 'wrong');
    expect(runPayout(run, perks)).toBe(8);
  });

  test('a skipped question blocks the perfect bonus', () => {
    const perks = perksFrom({ back: 'metan' });
    let run = createRun({ questions: questions(2), perks });
    run = resolveRun(run, 'skip');
    run = resolveRun(run, 'correct');
    expect(runPayout(run, perks)).toBe(5);
  });

  test('a finished run ignores further results', () => {
    let run = createRun({ questions: questions(1), perks: noPerks });
    run = resolveRun(run, 'correct');
    expect(resolveRun(run, 'correct')).toBe(run);
  });
});

describe('road coins', () => {
  const noPerks = perksFrom({});

  test('a collected coin adds one bonus tanga up to the per-run cap', () => {
    let run = createRun({ questions: questions(3), perks: noPerks });
    expect(run.bonus).toBe(0);
    for (let i = 0; i < 40; i++) run = collectCoin(run);
    expect(run.bonus).toBe(COIN_CAP);
    expect(runPayout(run, noPerks)).toBe(COIN_CAP);
  });

  test('coins count after the run is over are ignored', () => {
    let run = createRun({ questions: questions(1), perks: noPerks });
    run = resolveRun(run, 'correct');
    expect(collectCoin(run)).toBe(run);
  });

  test('the cart multiplier applies to coins too', () => {
    const perks = perksFrom({ back: 'arava' });
    let run = createRun({ questions: questions(2), perks });
    run = collectCoin(collectCoin(run));
    run = resolveRun(run, 'wrong');
    run = resolveRun(run, 'wrong');
    expect(runPayout(run, perks)).toBe(3);
  });
});
