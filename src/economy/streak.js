// Study streak by local calendar day, with freezes and the 7-day xurjun chest.
import { REWARDS } from './rules.js';
import { applyEvent } from './earn.js';
import { ACCESSORIES } from './catalog.js';

const DAY_MS = 86400000;

export function dayKey(at) {
  const d = new Date(at);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function weekKey(at) {
  const d = new Date(at);
  const sinceMonday = (d.getDay() + 6) % 7;
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday).getTime());
}

// Whole days between two keys, safe across daylight-saving shifts.
function daysBetween(a, b) {
  const toUtc = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

function hash(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

// applyEvent keeps the ledger fields only; streak events also say what they were for,
// so the notice and the history can name the day count or the prize.
function record(state, event, detail) {
  const next = applyEvent(state, event);
  if (next === state) return state;
  return { ...next, events: [...next.events.slice(0, -1), { ...next.events.at(-1), ...detail }] };
}

function openChest(state, day, at) {
  const missing = ACCESSORIES.filter((a) => !state.inventory.accessories.includes(a.id));
  const pick = missing.length ? hash(day) % (missing.length + 1) : 0;
  const prize = missing[pick];
  if (!prize) return applyEvent(state, { type: 'chest', source: day, tanga: 100, at });
  const next = record(state, { type: 'chest', source: day, at }, { item: prize.id });
  if (next === state) return state;
  return { ...next, inventory: { ...next.inventory, accessories: [...next.inventory.accessories, prize.id] } };
}

export function touchStreak(state, at) {
  const day = dayKey(at);
  const { days, lastDay, best } = state.streak;
  if (lastDay === day) return state;

  const gap = lastDay ? daysBetween(lastDay, day) : null;
  let next = state;
  let count = 1;
  if (gap === 1) count = days + 1;
  else if (gap === 2 && state.inventory.freezes > 0) {
    count = days + 1;
    // Written down so the pupil hears that the freeze was spent rather than finding it gone.
    next = applyEvent(next, { type: 'freeze-used', source: day, at });
    next = { ...next, inventory: { ...next.inventory, freezes: next.inventory.freezes - 1 } };
  }

  next = { ...next, streak: { days: count, lastDay: day, best: Math.max(best, count) } };
  const prize = REWARDS.streak[count];
  if (prize) next = record(next, { type: 'streak', source: day, tanga: prize, at }, { days: count });
  if (count % 7 === 0) next = openChest(next, day, at);
  return next;
}

// The streak as it stands today: a missed day that no freeze covers shows as zero
// even before the next study session writes it down.
export function streakNow(state, at) {
  const { days, lastDay } = state.streak;
  if (!lastDay) return 0;
  const gap = daysBetween(lastDay, dayKey(at));
  if (gap <= 1) return days;
  if (gap === 2 && state.inventory.freezes > 0) return days;
  return 0;
}
