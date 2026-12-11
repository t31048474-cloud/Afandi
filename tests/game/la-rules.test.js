// Rules of the Los Angeles run: which kind of question comes when, the closed test of the
// tsunami, the wave bonus, and the game being open without any theory.
import { test, expect, describe } from 'vitest';
import {
  KINDS,
  kindFor,
  arrangeForKinds,
  prepareClosed,
  WAVE_BONUS,
  createRun,
  resolveRun,
  collectCoin,
  runPayout,
  perksFrom,
  playableGroups,
  COIN_CAP,
  RUN_LENGTH,
} from '../../src/game/logic.js';

const fixedRng = (values) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const task = (id, n = 4, answer = 0) => ({ id, options: [...Array(n)].map((_, i) => String(i)), answer });
const entry = (id, n = 4) => ({ topicId: 't', task: task(id, n) });
const noPerks = perksFrom({});

describe('kinds of question', () => {
  test('a run of 15 has all three kinds, the tsunami every 4th', () => {
    const kinds = [...Array(15)].map((_, i) => kindFor(i));
    expect(kinds.filter((k) => k === KINDS.TSUNAMI).length).toBe(3);
    expect([3, 7, 11].every((i) => kinds[i] === KINDS.TSUNAMI)).toBe(true);
    expect(kinds).toContain(KINDS.CROSSROAD);
    expect(kinds).toContain(KINDS.GATES);
  });

  // Crossroads are every 3rd of the questions that are not the wave, so none follows the wave.
  test('the run opens with arches, then a crossroad, arches and the wave, then arches again', () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => kindFor(i))).toEqual([KINDS.GATES, KINDS.CROSSROAD, KINDS.GATES, KINDS.TSUNAMI, KINDS.GATES, KINDS.CROSSROAD]);
    expect(KINDS).toEqual({ GATES: 'gates', CROSSROAD: 'crossroad', TSUNAMI: 'tsunami' });
  });

  test('the demo order shows all three kinds in the first three questions, then repeats', () => {
    const { GATES, CROSSROAD, TSUNAMI } = KINDS;
    const kinds = [...Array(RUN_LENGTH)].map((_, i) => kindFor(i, { demo: true }));
    expect(kinds.slice(0, 6)).toEqual([GATES, CROSSROAD, TSUNAMI, GATES, CROSSROAD, TSUNAMI]);
    expect(kinds.filter((k) => k === TSUNAMI)).toHaveLength(RUN_LENGTH / 3);
    kinds.forEach((k, i) => expect(k).toBe([GATES, CROSSROAD, TSUNAMI][i % 3]));
  });

  test('without the demo flag the order is the usual one', () => {
    for (let i = 0; i < 2 * RUN_LENGTH; i++) {
      expect(kindFor(i, { demo: false })).toBe(kindFor(i));
      expect(kindFor(i, {})).toBe(kindFor(i));
    }
  });
});

describe('arrangeForKinds', () => {
  const tsunamiSlots = (length) => [...Array(length)].map((_, i) => i).filter((i) => kindFor(i) === KINDS.TSUNAMI);

  test('tsunami slots get four-option tasks when the pool has them, three otherwise', () => {
    const questions = [...Array(RUN_LENGTH)].map((_, i) => entry(`q${i}`, [0, 5, 9].includes(i) ? 4 : 3));
    const out = arrangeForKinds(questions, fixedRng([0.3, 0.7, 0.1]));
    expect(tsunamiSlots(RUN_LENGTH).map((i) => out[i].task.options.length)).toEqual([4, 4, 4]);
    // Nothing is lost or doubled, and only the swapped pairs moved.
    expect(out.map((q) => q.task.id).sort()).toEqual(questions.map((q) => q.task.id).sort());
    expect(out.filter((q, i) => q !== questions[i])).toHaveLength(6);

    const threes = [...Array(RUN_LENGTH)].map((_, i) => entry(`r${i}`, 3));
    expect(arrangeForKinds(threes, Math.random)).toEqual(threes);
  });

  test('a short supply fills the first slots and leaves the rest as they were', () => {
    const questions = [...Array(RUN_LENGTH)].map((_, i) => entry(`q${i}`, i === 12 ? 4 : 3));
    const out = arrangeForKinds(questions, Math.random);
    expect(tsunamiSlots(RUN_LENGTH).map((i) => out[i].task.options.length)).toEqual([4, 3, 3]);
    expect(out[12]).toBe(questions[3]);
  });

  test('a four-option task already on a tsunami slot stays there', () => {
    const questions = [...Array(8)].map((_, i) => entry(`q${i}`, i === 3 || i === 0 ? 4 : 3));
    const out = arrangeForKinds(questions, Math.random);
    expect(out[3]).toBe(questions[3]);
    expect(out[7]).toBe(questions[0]);
    expect(out[0]).toBe(questions[7]);
  });

  test('in the demo order the wave slots (every 3rd) get the four-option tasks', () => {
    const slots = [...Array(RUN_LENGTH)].map((_, i) => i).filter((i) => kindFor(i, { demo: true }) === KINDS.TSUNAMI);
    expect(slots).toEqual([2, 5, 8, 11, 14]);
    const questions = [...Array(RUN_LENGTH)].map((_, i) => entry(`q${i}`, [0, 1, 3, 4, 6].includes(i) ? 4 : 3));
    const out = arrangeForKinds(questions, fixedRng([0.3, 0.7, 0.1]), { demo: true });
    expect(slots.map((i) => out[i].task.options.length)).toEqual([4, 4, 4, 4, 4]);
    expect(out.map((q) => q.task.id).sort()).toEqual(questions.map((q) => q.task.id).sort());
  });

  test('the input list is not changed', () => {
    const questions = [entry('a', 3), entry('b', 3), entry('c', 3), entry('d', 3), entry('e', 4)];
    const copy = [...questions];
    arrangeForKinds(questions, Math.random);
    expect(questions).toEqual(copy);
  });
});

describe('prepareClosed', () => {
  test('prepareClosed keeps the answer and at most four options', () => {
    const places = new Set();
    for (let i = 0; i < 40; i++) {
      const closed = prepareClosed(task('x', 6, 4), Math.random);
      expect(closed.options).toHaveLength(4);
      expect(new Set(closed.options).size).toBe(4);
      expect(closed.options.every((o) => o >= 0 && o < 6)).toBe(true);
      expect(closed.options[closed.correct]).toBe(4);
      places.add(closed.correct);
    }
    // Shuffled: the answer is not always behind the same letter.
    expect(places.size).toBeGreaterThan(1);
  });

  test('a three-option task shows its three options', () => {
    const closed = prepareClosed(task('y', 3, 2), fixedRng([0.9, 0.1, 0.5]));
    expect([...closed.options].sort()).toEqual([0, 1, 2]);
    expect(closed.options[closed.correct]).toBe(2);
  });
});

describe('the wave', () => {
  const questions = (n) => [...Array(n)].map((_, i) => entry(`q${i}`));

  test('a jump over the wave pays the bonus once, a hit costs a life', () => {
    const run = createRun({ questions: questions(4), perks: noPerks });
    expect(WAVE_BONUS).toBe(5);
    const r = resolveRun(run, 'correct', { wave: true });
    expect(r.bonus - run.bonus).toBe(WAVE_BONUS);
    // The answer itself pays as at any arch.
    expect(r.tanga).toBe(resolveRun(run, 'correct').tanga);
    expect(resolveRun(run, 'correct').bonus).toBe(run.bonus);
    const hit = resolveRun(run, 'wrong', { wave: true });
    expect(hit.lives).toBe(run.lives - 1);
    expect(hit.bonus).toBe(run.bonus);
  });

  test('a boost past the wave pays no jump bonus', () => {
    const run = createRun({ questions: questions(4), perks: perksFrom({ back: 'metan' }) });
    expect(resolveRun(run, 'skip', { wave: true }).bonus).toBe(run.bonus);
  });

  test('wave bonuses do not use up the road-coin cap, and the payout counts both', () => {
    let run = createRun({ questions: questions(4), perks: noPerks });
    run = resolveRun(run, 'correct', { wave: true });
    for (let i = 0; i < 40; i++) run = collectCoin(run);
    expect(run.bonus).toBe(WAVE_BONUS + COIN_CAP);
    run = resolveRun(run, 'wrong');
    expect(runPayout(run, noPerks)).toBe(5 + WAVE_BONUS + COIN_CAP);
  });
});

describe('playableGroups', () => {
  const t = (id, available = true) => ({ id, available });
  const groups = [
    { subject: { id: 'mat' }, topics: [t('a'), t('b'), t('x', false)] },
    { subject: { id: 'fiz' }, topics: [t('c')] },
    { subject: { id: 'kim' }, topics: [t('y', false)] },
  ];
  const ids = (list) => list.map((g) => [g.subject.id, g.topics.map((topic) => topic.id)]);

  test('once a topic is opened, only opened topics are playable', () => {
    expect(ids(playableGroups(groups, (id) => id === 'b' || id === 'c'))).toEqual([['mat', ['b']], ['fiz', ['c']]]);
  });

  test('with nothing opened, every available topic is playable', () => {
    expect(ids(playableGroups(groups, () => false))).toEqual([['mat', ['a', 'b']], ['fiz', ['c']]]);
  });

  test('an opened topic that is not available counts as nothing opened', () => {
    expect(ids(playableGroups(groups, (id) => id === 'x'))).toEqual([['mat', ['a', 'b']], ['fiz', ['c']]]);
  });

  test('no available topic at all gives no groups', () => {
    expect(playableGroups([{ subject: { id: 'kim' }, topics: [t('y', false)] }], () => true)).toEqual([]);
  });
});
