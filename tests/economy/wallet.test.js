import { test, expect, describe } from 'vitest';
import { levelInfo } from '../../src/economy/level.js';
import { dayKey, weekKey, touchStreak } from '../../src/economy/streak.js';
import { applyRunReward, gameRoom } from '../../src/economy/cap.js';
import { weakTopics, topicAccuracy } from '../../src/economy/radar.js';
import { SKINS, ACCESSORIES, findItem } from '../../src/economy/catalog.js';
import { canBuy, buyItem, equipItem, renameDonkey, buyFreeze } from '../../src/economy/shop.js';
import { rewardRiddle, rewardMock } from '../../src/economy/earn.js';
import { initialState } from '../../src/store/initial.js';
import { recordRunnerAttempt } from '../../src/store/progress.js';

const day = (d) => new Date(2026, 10, d, 12).getTime();
const rich = (tanga, bilim = 0) => ({ ...initialState(), wallet: { tanga, bilim } });

describe('levels', () => {
  test.each([
    [0, 1],
    [99, 1],
    [100, 2],
    [500, 4],
    [5000, 10],
    [6399, 10],
    [6400, 11],
    [14000, 15],
  ])('%i bilim is level %i', (bilim, level) => expect(levelInfo(bilim).level).toBe(level));

  test('progress runs from the floor to the next threshold', () => {
    expect(levelInfo(175)).toEqual({ level: 2, floor: 100, next: 250, progress: 0.5 });
  });
});

describe('streak', () => {
  test('first study day starts the streak', () => {
    const s = touchStreak(initialState(), day(2));
    expect(s.streak).toEqual({ days: 1, lastDay: dayKey(day(2)), best: 1 });
  });

  test('a second touch on the same day changes nothing', () => {
    const s = touchStreak(initialState(), day(2));
    expect(touchStreak(s, day(2) + 1000)).toBe(s);
  });

  test('day three pays 30 and day seven pays 150 plus a chest', () => {
    let s = initialState();
    for (let d = 1; d <= 3; d++) s = touchStreak(s, day(d));
    expect(s.wallet.tanga).toBe(30);
    for (let d = 4; d <= 7; d++) s = touchStreak(s, day(d));
    expect(s.events.find((e) => e.type === 'streak' && e.tanga === 150)).toBeTruthy();
    const chest = s.events.find((e) => e.type === 'chest');
    expect(chest).toBeTruthy();
    expect(s.wallet.tanga === 30 + 150 + 100 || s.inventory.accessories.length === 1).toBe(true);
  });

  test('one missed day uses a freeze and keeps the streak', () => {
    let s = touchStreak({ ...initialState(), inventory: { ...initialState().inventory, freezes: 1 } }, day(1));
    s = touchStreak(s, day(3));
    expect(s.streak.days).toBe(2);
    expect(s.inventory.freezes).toBe(0);
  });

  test('a gap without a freeze restarts but keeps the best', () => {
    let s = touchStreak(touchStreak(initialState(), day(1)), day(2));
    s = touchStreak(s, day(5));
    expect(s.streak.days).toBe(1);
    expect(s.streak.best).toBe(2);
  });

  test('crossing a month boundary is the next day', () => {
    const a = new Date(2026, 10, 30, 23).getTime();
    const b = new Date(2026, 11, 1, 8).getTime();
    expect(touchStreak(touchStreak(initialState(), a), b).streak.days).toBe(2);
  });

  test('weekKey is the same Monday through Sunday', () => {
    expect(weekKey(new Date(2026, 10, 2, 9).getTime())).toBe(weekKey(new Date(2026, 10, 8, 20).getTime()));
    expect(weekKey(new Date(2026, 10, 8, 20).getTime())).not.toBe(weekKey(new Date(2026, 10, 9, 1).getTime()));
  });
});

describe('daily game cap', () => {
  test('pays in full under the cap and logs it', () => {
    const { state, paid } = applyRunReward(initialState(), { runId: 'r1', tanga: 120, at: day(2) });
    expect(paid).toBe(120);
    expect(state.wallet.tanga).toBe(120);
    expect(state.daily.gameTanga).toBe(120);
    expect(gameRoom(state, day(2))).toBe(180);
  });

  test('a second run pays only what is left', () => {
    const one = applyRunReward(initialState(), { runId: 'r1', tanga: 260, at: day(2) }).state;
    const two = applyRunReward(one, { runId: 'r2', tanga: 260, at: day(2) });
    expect(two.paid).toBe(40);
    expect(two.state.wallet.tanga).toBe(300);
    expect(applyRunReward(two.state, { runId: 'r3', tanga: 50, at: day(2) }).paid).toBe(0);
  });

  test('the cap and riddle flag reset the next day', () => {
    let s = applyRunReward(initialState(), { runId: 'r1', tanga: 300, at: day(2) }).state;
    s = rewardRiddle(s, day(2));
    expect(s.daily.riddleDone).toBe(true);
    expect(gameRoom(s, day(3))).toBe(300);
    const next = applyRunReward(s, { runId: 'r2', tanga: 100, at: day(3) });
    expect(next.paid).toBe(100);
    expect(next.state.daily).toMatchObject({ date: dayKey(day(3)), gameTanga: 100, riddleDone: false });
  });
});

test('riddle pays 20 once a day', () => {
  const once = rewardRiddle(initialState(), day(2));
  expect(rewardRiddle(once, day(2))).toBe(once);
  expect(once.wallet.tanga).toBe(20);
  expect(rewardRiddle(once, day(3)).wallet.tanga).toBe(40);
});

test('mock olympiad pays by place and once a week per subject', () => {
  const first = rewardMock(initialState(), 'matematika', '2026-11-02', 1, day(2));
  expect(first.wallet).toEqual({ tanga: 350, bilim: 150 });
  expect(rewardMock(first, 'matematika', '2026-11-02', 1, day(3))).toBe(first);
  expect(rewardMock(initialState(), 'fizika', 'w', 3, day(2)).wallet.tanga).toBe(310);
  expect(rewardMock(initialState(), 'fizika', 'w', 9, day(2)).wallet.tanga).toBe(300);
});

describe('radar', () => {
  const T = 'mat.alg.lin-eq';
  const runs = (s, marks) => marks.reduce((acc, ok) => recordRunnerAttempt(acc, { topicId: T, taskId: 'x', correct: ok, at: 1 }), s);

  test('needs five attempts before calling a topic weak', () => {
    expect(weakTopics(runs(initialState(), [false, false, false, false]))).toEqual([]);
  });

  test('under 60 percent over the last 20 is weak', () => {
    const s = runs(initialState(), [true, false, false, false, false]);
    expect(topicAccuracy(s, T)).toBe(0.2);
    expect(weakTopics(s)).toEqual([T]);
  });

  test('old mistakes age out of the window', () => {
    const s = runs(initialState(), [...Array(10).fill(false), ...Array(20).fill(true)]);
    expect(weakTopics(s)).toEqual([]);
  });

  test('runner attempts do not touch task status', () => {
    const s = runs(initialState(), [true]);
    expect(s.progress[T].homework).toEqual({});
  });
});

describe('catalog', () => {
  test('holds the spec prices', () => {
    expect(SKINS).toHaveLength(19);
    expect(ACCESSORIES).toHaveLength(7);
    expect(findItem('oltin')).toMatchObject({ price: 5000, minLevel: 15 });
    expect(findItem('metan')).toMatchObject({ price: 2000, slot: 'back' });
    expect(findItem('doppi')).toMatchObject({ price: 800, slot: 'head' });
    expect(findItem('nope')).toBeUndefined();
  });
});

describe('shop', () => {
  test('buying spends tanga and logs a negative event', () => {
    const s = buyItem(rich(600), 'afandi', 1);
    expect(s.wallet.tanga).toBe(100);
    expect(s.inventory.skins).toContain('afandi');
    expect(s.events.at(-1)).toMatchObject({ type: 'buy', source: 'afandi', tanga: -500 });
  });

  test('accessories land in their own list', () => {
    expect(buyItem(rich(400), 'soyabon', 1).inventory.accessories).toEqual(['soyabon']);
  });

  test('no funds, a level gate and an owned item all refuse', () => {
    expect(canBuy(rich(10), findItem('afandi'))).toBe('funds');
    expect(canBuy(rich(9000, 0), findItem('oltin'))).toBe('level');
    expect(canBuy(rich(9000, 14000), findItem('oltin'))).toBeNull();
    expect(canBuy(rich(0), findItem('oddiy'))).toBe('owned');
  });

  test('a refused or repeated purchase leaves the state untouched', () => {
    const poor = rich(10);
    expect(buyItem(poor, 'afandi', 1)).toBe(poor);
    const once = buyItem(rich(2000), 'afandi', 1);
    expect(buyItem(once, 'afandi', 2)).toBe(once);
    expect(once.wallet.tanga).toBe(1500);
  });

  test('equip sets the skin and toggles a slot; unowned items are ignored', () => {
    let s = buyItem(buyItem(rich(5000), 'afandi', 1), 'doppi', 1);
    s = equipItem(s, 'afandi');
    expect(s.inventory.equipped.skin).toBe('afandi');
    s = equipItem(s, 'doppi');
    expect(s.inventory.equipped.head).toBe('doppi');
    s = equipItem(s, 'doppi');
    expect(s.inventory.equipped.head).toBeNull();
    expect(equipItem(s, 'kiber')).toBe(s);
  });

  test('the first rename is free, later ones cost 100', () => {
    const base = { ...rich(150), profile: { donkeyName: 'A', grade: 7, createdAt: 1 } };
    const one = renameDonkey(base, 'B', 1);
    expect(one.profile.donkeyName).toBe('B');
    expect(one.wallet.tanga).toBe(150);
    const two = renameDonkey(one, 'C', 2);
    expect(two.wallet.tanga).toBe(50);
    expect(renameDonkey(two, 'D', 3)).toBe(two);
    expect(renameDonkey(one, '  ', 3)).toBe(one);
  });

  test('only one streak freeze can be held', () => {
    const s = buyFreeze(rich(500), 1);
    expect(s.inventory.freezes).toBe(1);
    expect(s.wallet.tanga).toBe(300);
    expect(buyFreeze(s, 2)).toBe(s);
  });
});
