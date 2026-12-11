// Minimal reactive store: one state object, shallow-merge or functional updates,
// subscribers notified only when the state reference changes.

export function createStore(initial) {
  let state = initial;
  const subscribers = new Set();

  return {
    getState() {
      return state;
    },
    setState(next) {
      const prev = state;
      const resolved = typeof next === 'function' ? next(prev) : { ...prev, ...next };
      if (resolved === prev) return;
      state = resolved;
      for (const fn of [...subscribers]) fn(state, prev);
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}
