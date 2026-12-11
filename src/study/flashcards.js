// Flashcards with spaced repetition. A card is a quick question from a topic's check or
// runner pool; the pupil grades their own recall. State lives in state.study.cards.
import { applyEvent } from '../economy/earn.js';

export const INTERVALS = [1, 3, 7, 16, 35];
const DAY = 86400000;
const LEARNED_FROM = 3;
const BILIM_FIRST_GOOD = 2;

export function cardsFromTopic(topic) {
  const pool = [...(topic.theory?.check ?? []), ...(topic.runner ?? [])];
  return pool
    .filter((task) => task.type === 'choice')
    .map((task) => ({
      id: task.id,
      topicId: topic.id,
      q: task.q,
      answer: task.options[task.answer],
      explain: task.explain,
    }));
}

const entry = (state, id) => state.study?.cards?.[id] ?? { due: 0, interval: 0, step: -1, good: 0 };

export function dueCards(state, cards, at) {
  return cards.filter((card) => entry(state, card.id).due <= at);
}

export function reviewCard(state, id, grade, at) {
  const prev = entry(state, id);
  const step = grade === 'again' ? -1 : Math.min(INTERVALS.length - 1, prev.step + (grade === 'easy' ? 2 : 1));
  const interval = step < 0 ? 0 : INTERVALS[step];
  const next = { due: step < 0 ? at : at + interval * DAY, interval, step, good: prev.good + (grade === 'again' ? 0 : 1) };
  let out = { ...state, study: { ...state.study, cards: { ...state.study?.cards, [id]: next } } };
  if (grade !== 'again' && prev.good === 0) out = applyEvent(out, { type: 'card', source: id, bilim: BILIM_FIRST_GOOD, at });
  return out;
}

export function cardStats(state, cards, at) {
  let due = 0;
  let learned = 0;
  for (const card of cards) {
    const e = entry(state, card.id);
    if (e.due <= at) due += 1;
    if (e.interval >= LEARNED_FROM) learned += 1;
  }
  return { total: cards.length, due, learned };
}
