// Daily limit on tanga from the game.
import { REWARDS } from './rules.js';
import { applyEvent } from './earn.js';
import { dayKey } from './streak.js';

export function dailyFor(state, day) {
  return state.daily.date === day ? state.daily : { date: day, gameTanga: 0, riddleDone: false };
}

export function gameRoom(state, at) {
  return Math.max(0, REWARDS.game.dailyCap - dailyFor(state, dayKey(at)).gameTanga);
}

export function applyRunReward(state, { runId, tanga, at }) {
  const paid = Math.min(tanga, gameRoom(state, at));
  const day = dayKey(at);
  const daily = dailyFor(state, day);
  const next = applyEvent(state, { type: 'game', source: runId, tanga: paid, at });
  return { state: { ...next, daily: { ...daily, gameTanga: daily.gameTanga + paid } }, paid };
}
