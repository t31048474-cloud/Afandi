// localStorage persistence: versioned snapshot under one key, tolerant of missing,
// corrupt or future-version data and of storages that throw (private mode, quota).
import { initialState, GRADES } from './initial.js';

export const STORAGE_KEY = 'afandi.v1';
export const SCHEMA_VERSION = 1;

// version → function(state) => state of version + 1. Empty until the schema changes.
const MIGRATIONS = {};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function fits(base, value) {
  if (Array.isArray(base)) return Array.isArray(value);
  if (isPlainObject(base)) return isPlainObject(value);
  if (base === null) return value === null || typeof value === 'string';
  return typeof value === typeof base;
}

// Keeps what has the expected shape; anything else falls back to the initial value.
function mergeSlice(base, value) {
  if (!fits(base, value)) return base;
  if (!isPlainObject(base)) return value;
  const out = { ...base };
  for (const key of Object.keys(value)) {
    out[key] = key in base ? mergeSlice(base[key], value[key]) : value[key];
  }
  return out;
}

export function migrate(raw) {
  if (!isPlainObject(raw) || typeof raw.version !== 'number') return null;
  if (raw.version > SCHEMA_VERSION) return null;
  let state = raw;
  for (let v = state.version; v < SCHEMA_VERSION; v++) {
    const step = MIGRATIONS[v];
    if (!step) return null;
    state = step(state);
  }
  const base = initialState();
  const out = { ...base };
  for (const key of Object.keys(base)) {
    if (key === 'profile') continue;
    if (state[key] !== undefined) out[key] = mergeSlice(base[key], state[key]);
  }
  out.profile = isPlainObject(state.profile) && typeof state.profile.donkeyName === 'string' ? state.profile : null;
  // A grade from an old or hand-edited file is kept only if it is one of ours ("8" becomes 8).
  if (out.profile) {
    const { grade, ...rest } = out.profile;
    out.profile = GRADES.includes(Number(grade)) ? { ...rest, grade: Number(grade) } : rest;
  }
  // Profiles from before the player was asked have no playerName and are kept; the router
  // then asks for it. A name that is not real text is dropped, so the pupil is asked again.
  if (out.profile && 'playerName' in out.profile) {
    const { playerName, ...rest } = out.profile;
    if (!(typeof playerName === 'string' && playerName.trim())) out.profile = rest;
  }
  out.version = SCHEMA_VERSION;
  return out;
}

export function loadState(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return initialState();
    return migrate(JSON.parse(raw)) ?? initialState();
  } catch {
    return initialState();
  }
}

export function saveState(state, storage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function attachPersistence(store, storage, { throttleMs = 500, win = globalThis } = {}) {
  let timer = null;
  let dirty = false;

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!dirty) return;
    dirty = false;
    saveState(store.getState(), storage);
  };

  let external = false;
  const unsubscribe = store.subscribe(() => {
    if (external) return;
    dirty = true;
    if (!timer) timer = setTimeout(flush, throttleMs);
  });

  const onVisibility = () => {
    if (win.document?.hidden) flush();
  };
  win.document?.addEventListener?.('visibilitychange', onVisibility);

  // Another tab saved: adopt its state so a stale snapshot here cannot overwrite it.
  const onStorage = (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    external = true;
    store.setState(() => loadState(storage));
    external = false;
  };
  win.addEventListener?.('storage', onStorage);

  return () => {
    unsubscribe();
    win.document?.removeEventListener?.('visibilitychange', onVisibility);
    win.removeEventListener?.('storage', onStorage);
    if (timer) clearTimeout(timer);
    timer = null;
    dirty = false;
  };
}

export function exportState(state) {
  return JSON.stringify(state, null, 2);
}

export function importState(json) {
  try {
    return migrate(JSON.parse(json));
  } catch {
    return null;
  }
}
