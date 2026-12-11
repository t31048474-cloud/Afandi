import { test, expect, vi, afterEach } from 'vitest';
import {
  STORAGE_KEY,
  SCHEMA_VERSION,
  loadState,
  saveState,
  attachPersistence,
  exportState,
  importState,
} from '../../src/store/persist.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';

function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: vi.fn((k, v) => map.set(k, String(v))),
    removeItem: (k) => map.delete(k),
    map,
  };
}

function throwingStorage() {
  const boom = () => {
    throw new Error('denied');
  };
  return { getItem: boom, setItem: boom, removeItem: boom };
}

function fakeWindow({ hidden = false } = {}) {
  const listeners = {};
  return {
    document: {
      hidden,
      addEventListener: (type, fn) => (listeners[type] = fn),
      removeEventListener: (type) => delete listeners[type],
    },
    listeners,
  };
}

afterEach(() => vi.useRealTimers());

test('constants', () => {
  expect(STORAGE_KEY).toBe('afandi.v1');
  expect(SCHEMA_VERSION).toBe(1);
});

test('loadState on an empty storage returns the initial state', () => {
  expect(loadState(fakeStorage())).toEqual(initialState());
});

test('saveState then loadState round-trips', () => {
  const st = fakeStorage();
  expect(saveState({ ...initialState(), wallet: { tanga: 15, bilim: 3 } }, st)).toBe(true);
  expect(loadState(st).wallet).toEqual({ tanga: 15, bilim: 3 });
});

test('corrupt JSON in storage yields the initial state', () => {
  expect(loadState(fakeStorage({ [STORAGE_KEY]: '{not json' }))).toEqual(initialState());
});

test('a newer schema version in storage yields the initial state', () => {
  expect(loadState(fakeStorage({ [STORAGE_KEY]: '{"version":99}' }))).toEqual(initialState());
});

test('partial stored state is filled from the initial state', () => {
  const st = fakeStorage({ [STORAGE_KEY]: '{"version":1,"wallet":{"tanga":5}}' });
  const s = loadState(st);
  expect(s.wallet).toEqual({ tanga: 5, bilim: 0 });
  expect(s.settings).toEqual(initialState().settings);
  expect(s.events).toEqual([]);
});

test('a storage that throws is tolerated', () => {
  expect(loadState(throwingStorage())).toEqual(initialState());
  expect(saveState(initialState(), throwingStorage())).toBe(false);
});

test('attachPersistence throttles writes to one per window', () => {
  vi.useFakeTimers();
  const st = fakeStorage();
  const store = createStore(initialState());
  const win = fakeWindow();
  attachPersistence(store, st, { throttleMs: 500, win });
  store.setState({ wallet: { tanga: 1, bilim: 0 } });
  store.setState({ wallet: { tanga: 2, bilim: 0 } });
  expect(st.setItem).toHaveBeenCalledTimes(0);
  vi.advanceTimersByTime(500);
  expect(st.setItem).toHaveBeenCalledTimes(1);
  expect(JSON.parse(st.map.get(STORAGE_KEY)).wallet.tanga).toBe(2);
});

test('attachPersistence writes immediately when the page becomes hidden', () => {
  vi.useFakeTimers();
  const st = fakeStorage();
  const store = createStore(initialState());
  const win = fakeWindow();
  attachPersistence(store, st, { throttleMs: 500, win });
  store.setState({ wallet: { tanga: 7, bilim: 0 } });
  win.document.hidden = true;
  win.listeners.visibilitychange();
  expect(st.setItem).toHaveBeenCalledTimes(1);
  expect(JSON.parse(st.map.get(STORAGE_KEY)).wallet.tanga).toBe(7);
});

test('detaching stops further writes', () => {
  vi.useFakeTimers();
  const st = fakeStorage();
  const store = createStore(initialState());
  const detach = attachPersistence(store, st, { throttleMs: 500, win: fakeWindow() });
  detach();
  store.setState({ wallet: { tanga: 9, bilim: 0 } });
  vi.advanceTimersByTime(1000);
  expect(st.setItem).toHaveBeenCalledTimes(0);
});

test('exportState / importState round-trip and reject unknown versions', () => {
  const s = { ...initialState(), wallet: { tanga: 42, bilim: 1 } };
  expect(importState(exportState(s))).toEqual(s);
  expect(importState('{"version":99}')).toBeNull();
  expect(importState('garbage')).toBeNull();
});
