import { test, expect } from 'vitest';
import {
  topicProgress,
  recordAttempt,
  markTheoryDone,
  isGameUnlocked,
  sectionDone,
  sectionPerfect,
  sectionSolved,
  subjectCompletion,
} from '../../src/store/progress.js';
import { initialState } from '../../src/store/initial.js';

const T = 'mat.alg.lin-eq';
const attempt = (taskId, correct, hinted = false, section = 'homework') => ({ topicId: T, section, taskId, correct, hinted, at: 1 });

test('topicProgress has a default for an untouched topic', () => {
  expect(topicProgress(initialState(), T)).toEqual({ theory: false, check: {}, homework: {}, olympiad: {}, attempts: [] });
});

test('a correct first attempt is done and firstTry', () => {
  const s = recordAttempt(initialState(), attempt('a', true));
  expect(topicProgress(s, T).homework.a).toEqual({ done: true, attempts: 1, firstTry: true, hinted: false });
});

test('wrong then right is done but not firstTry', () => {
  let s = recordAttempt(initialState(), attempt('a', false));
  s = recordAttempt(s, attempt('a', true));
  expect(topicProgress(s, T).homework.a).toEqual({ done: true, attempts: 2, firstTry: false, hinted: false });
});

test('done and hinted are sticky', () => {
  let s = recordAttempt(initialState(), attempt('a', true, true));
  s = recordAttempt(s, attempt('a', false));
  const p = topicProgress(s, T).homework.a;
  expect(p.done).toBe(true);
  expect(p.hinted).toBe(true);
});

test('attempt log keeps the last 200 entries and does not mutate input', () => {
  const base = initialState();
  let s = base;
  for (let i = 0; i < 201; i++) s = recordAttempt(s, attempt('a', i % 2 === 0));
  expect(topicProgress(s, T).attempts).toHaveLength(200);
  expect(base.progress).toEqual({});
});

test('markTheoryDone unlocks the game', () => {
  expect(isGameUnlocked(initialState(), T)).toBe(false);
  expect(isGameUnlocked(markTheoryDone(initialState(), T), T)).toBe(true);
});

test('sectionDone needs an attempt on every task; sectionPerfect needs clean first tries', () => {
  const ids = ['a', 'b', 'c'];
  let s = recordAttempt(initialState(), attempt('a', true));
  s = recordAttempt(s, attempt('b', true));
  expect(sectionDone(s, T, 'homework', ids)).toBe(false);
  s = recordAttempt(s, attempt('c', true));
  expect(sectionDone(s, T, 'homework', ids)).toBe(true);
  expect(sectionPerfect(s, T, 'homework', ids)).toBe(true);
  const hinted = recordAttempt(s, attempt('b', true, true));
  expect(sectionPerfect(hinted, T, 'homework', ids)).toBe(false);
});

test('sectionSolved needs every task actually solved, not just attempted', () => {
  const ids = ['a', 'b'];
  let s = recordAttempt(initialState(), attempt('a', true));
  s = recordAttempt(s, attempt('b', false));
  expect(sectionDone(s, T, 'homework', ids)).toBe(true);
  expect(sectionSolved(s, T, 'homework', ids)).toBe(false);
  s = recordAttempt(s, attempt('b', true));
  expect(sectionSolved(s, T, 'homework', ids)).toBe(true);
});

test('subjectCompletion counts passed lessons among available topics', () => {
  const index = {
    topics: [
      { id: T, available: true },
      { id: 'mat.geo.triangles', available: true },
      { id: 'mat.alg.fsu', available: false },
    ],
  };
  const read = markTheoryDone(initialState(), T);
  const s = { ...read, progress: { ...read.progress, [T]: { ...read.progress[T], passed: true } } };
  expect(subjectCompletion(s, index)).toEqual({ done: 1, total: 2 });
});
