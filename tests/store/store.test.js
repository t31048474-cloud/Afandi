import { test, expect } from 'vitest';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';

test('setState with an object shallow-merges top-level keys', () => {
  const store = createStore({ profile: { donkeyName: 'Boy' }, wallet: { tanga: 1, bilim: 2 } });
  store.setState({ wallet: { tanga: 5 } });
  expect(store.getState()).toEqual({ profile: { donkeyName: 'Boy' }, wallet: { tanga: 5 } });
});

test('setState with a function replaces the state with its result', () => {
  const store = createStore({ a: 1, b: 2 });
  store.setState((s) => ({ ...s, a: 10 }));
  expect(store.getState()).toEqual({ a: 10, b: 2 });
});

test('subscribers receive (state, prev) and can unsubscribe', () => {
  const store = createStore({ a: 1 });
  const calls = [];
  const off = store.subscribe((state, prev) => calls.push([state.a, prev.a]));
  store.setState({ a: 2 });
  off();
  store.setState({ a: 3 });
  expect(calls).toEqual([[2, 1]]);
});

test('returning the same state reference does not notify', () => {
  const store = createStore({ a: 1 });
  let hits = 0;
  store.subscribe(() => hits++);
  store.setState((s) => s);
  expect(hits).toBe(0);
});

test('initialState matches the spec shape and is a fresh object each call', () => {
  const expected = {
    version: 1,
    profile: null,
    wallet: { tanga: 0, bilim: 0 },
    events: [],
    progress: {},
    inventory: {
      skins: ['oddiy'],
      accessories: [],
      equipped: { skin: 'oddiy', back: null, head: null },
      freezes: 0,
    },
    streak: { days: 0, lastDay: null, best: 0 },
    daily: { date: null, gameTanga: 0, riddleDone: false },
    settings: { theme: 'auto', sound: false, lang: 'ru' },
    study: { cards: {} },
  };
  expect(initialState()).toEqual(expected);
  expect(initialState()).not.toBe(initialState());
  expect(initialState().wallet).not.toBe(initialState().wallet);
});
