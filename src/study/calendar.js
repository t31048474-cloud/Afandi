// Study calendar: how many tasks and reviews happened on each of the last N days.
import { dayKey } from '../economy/streak.js';

const DAY = 86400000;

export function activityByDay(state, now, days = 84) {
  const counts = new Map();
  const from = now - (days - 1) * DAY;
  const bump = (at) => {
    if (typeof at !== 'number' || at < from || at > now + DAY) return;
    const key = dayKey(at);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  for (const topic of Object.values(state.progress ?? {})) for (const a of topic.attempts ?? []) bump(a.at);
  for (const e of state.events ?? []) if (e.type === 'card' || e.type === 'riddle' || e.type === 'theory') bump(e.at);
  return counts;
}

// The last `days` days, oldest first, ending on `now`; weekday 0 is Monday. Drawn in
// columns of seven, the grid starts with `weekPadding(cells)` blanks so each column is
// one Monday-to-Sunday week. `at` is the day's local noon, for formatting the date.
export function calendarGrid(counts, now, days = 84) {
  const end = new Date(now);
  end.setHours(12, 0, 0, 0);
  const cells = [];
  for (let i = days - 1; i >= 0; i--) {
    const at = end.getTime() - i * DAY;
    const key = dayKey(at);
    cells.push({ key, at, count: counts.get(key) ?? 0, weekday: (new Date(at).getDay() + 6) % 7 });
  }
  return cells;
}

export const weekPadding = (cells) => cells[0]?.weekday ?? 0;
