import { test, expect, describe } from 'vitest';
import { REWARDS, LEVEL_THRESHOLDS, PRICES } from '../../src/economy/rules.js';
import {
  eventId,
  hasEvent,
  applyEvent,
  rewardTheory,
  rewardHomework,
  rewardOlympiadTask,
  rewardOlympiadSet,
} from '../../src/economy/earn.js';
import { initialState } from '../../src/store/initial.js';

const AT = 1000;
const T = 'mat.alg.lin-eq';

test('rules carry the spec values', () => {
  expect(REWARDS.theory).toEqual({ tanga: 10, bilim: 10 });
  expect(REWARDS.homework).toMatchObject({ tanga: 20, bilim: 20, firstTryMul: 1.5, hintMul: 0.5 });
  expect(REWARDS.olympiadTask).toEqual({ tanga: 10, bilim: 15 });
  expect(REWARDS.olympiadSet).toEqual({ tanga: 50, bilim: 50, perfectBonusTanga: 100 });
  expect(REWARDS.mock).toMatchObject({ tanga: 300, bilim: 150, placeBonus: [50, 30, 10] });
  expect(REWARDS.streak).toEqual({ 3: 30, 7: 150, 30: 1000 });
  expect(REWARDS.riddle).toEqual({ tanga: 20 });
  expect(REWARDS.game).toEqual({ perCorrect: 5, maxCombo: 3, dailyCap: 300, perfectBonus: 50 });
  expect(LEVEL_THRESHOLDS.slice(0, 4)).toEqual([0, 100, 250, 500]);
  expect(PRICES).toEqual({ rename: 100, streakFreeze: 200 });
});

describe('rewards', () => {
  test('theory gives 10/10 and logs the event', () => {
    const s = rewardTheory(initialState(), T, AT);
    expect(s.wallet).toEqual({ tanga: 10, bilim: 10 });
    expect(s.events).toEqual([{ id: `theory:${T}`, type: 'theory', source: T, tanga: 10, bilim: 10, at: AT }]);
    expect(hasEvent(s, 'theory', T)).toBe(true);
    expect(hasEvent(s, 'theory', 'other')).toBe(false);
  });

  test.each([
    [{ firstTry: true, hinted: false }, 30],
    [{ firstTry: true, hinted: true }, 10],
    [{ firstTry: false, hinted: true }, 10],
    [{ firstTry: false, hinted: false }, 20],
  ])('homework %j pays %i', (flags, amount) => {
    const s = rewardHomework(initialState(), `${T}.hw.1`, flags, AT);
    expect(s.wallet).toEqual({ tanga: amount, bilim: amount });
  });

  test('olympiad task pays 10/15', () => {
    expect(rewardOlympiadTask(initialState(), `${T}.ol-m.1`, AT).wallet).toEqual({ tanga: 10, bilim: 15 });
  });

  test('olympiad set pays 50/50 and 150/50 when perfect', () => {
    expect(rewardOlympiadSet(initialState(), T, { perfect: false }, AT).wallet).toEqual({ tanga: 50, bilim: 50 });
    expect(rewardOlympiadSet(initialState(), T, { perfect: true }, AT).wallet).toEqual({ tanga: 150, bilim: 50 });
  });
});

describe('idempotency', () => {
  test('a repeated homework reward adds nothing', () => {
    const id = `${T}.hw.1`;
    const once = rewardHomework(initialState(), id, { firstTry: true, hinted: false }, AT);
    const twice = rewardHomework(once, id, { firstTry: true, hinted: false }, AT + 1);
    expect(twice.events).toHaveLength(1);
    expect(twice.wallet.tanga).toBe(30);
  });

  test('applyEvent returns the same reference on a repeat', () => {
    const e = { type: 'theory', source: T, tanga: 1, bilim: 1, at: AT };
    const once = applyEvent(initialState(), e);
    expect(applyEvent(once, e)).toBe(once);
    expect(eventId('theory', T)).toBe(`theory:${T}`);
  });
});
