// Rewards as pure state transitions. Every balance change is an event in state.events;
// one-off rewards are idempotent by (type, source).
import { REWARDS } from './rules.js';
import { dayKey } from './streak.js';
import { dailyFor } from './cap.js';

export const eventId = (type, source) => `${type}:${source}`;

export function hasEvent(state, type, source) {
  const id = eventId(type, source);
  return state.events.some((e) => e.id === id);
}

export function applyEvent(state, { type, source, tanga = 0, bilim = 0, at }) {
  if (hasEvent(state, type, source)) return state;
  const event = { id: eventId(type, source), type, source, tanga, bilim, at };
  return {
    ...state,
    events: [...state.events, event],
    wallet: { tanga: state.wallet.tanga + tanga, bilim: state.wallet.bilim + bilim },
  };
}

export function rewardRiddle(state, at) {
  const day = dayKey(at);
  if (hasEvent(state, 'riddle', day)) return state;
  const next = applyEvent(state, { type: 'riddle', source: day, ...REWARDS.riddle, at });
  return { ...next, daily: { ...dailyFor(next, day), riddleDone: true } };
}

export function rewardMock(state, subjectId, week, place, at) {
  const { tanga, bilim, placeBonus } = REWARDS.mock;
  return applyEvent(state, {
    type: 'mock',
    source: `${subjectId}:${week}`,
    tanga: tanga + (placeBonus[place - 1] ?? 0),
    bilim,
    at,
  });
}

export function rewardTheory(state, topicId, at) {
  return applyEvent(state, { type: 'theory', source: topicId, ...REWARDS.theory, at });
}

export function rewardHomework(state, taskId, { firstTry, hinted }, at) {
  const { tanga, bilim, firstTryMul, hintMul } = REWARDS.homework;
  const mul = hinted ? hintMul : firstTry ? firstTryMul : 1;
  return applyEvent(state, {
    type: 'homework',
    source: taskId,
    tanga: Math.round(tanga * mul),
    bilim: Math.round(bilim * mul),
    at,
  });
}

export function rewardOlympiadTask(state, taskId, at) {
  return applyEvent(state, { type: 'olympiad-task', source: taskId, ...REWARDS.olympiadTask, at });
}

export function rewardOlympiadSet(state, topicId, { perfect }, at) {
  const { tanga, bilim, perfectBonusTanga } = REWARDS.olympiadSet;
  return applyEvent(state, {
    type: 'olympiad-set',
    source: topicId,
    tanga: tanga + (perfect ? perfectBonusTanga : 0),
    bilim,
    at,
  });
}
