import { test, expect, describe } from 'vitest';
import { cardsFromTopic, dueCards, reviewCard, cardStats, INTERVALS } from '../../src/study/flashcards.js';
import { initialState } from '../../src/store/initial.js';

const T = 'mat.alg.lin-eq';
const text = (s) => ({ ru: s, uz: s });
const choice = (id, answer = 1) => ({ id, type: 'choice', q: text(`Q ${id}`), options: ['a', 'b', 'c', 'd'], answer, explain: text(`E ${id}`) });
const topic = {
  id: T,
  title: text('Тема'),
  theory: { blocks: [], check: [choice(`${T}.check.1`)] },
  homework: [{ id: `${T}.hw.1`, type: 'numeric', q: text('N'), answer: 7, explain: text('E') }],
  olympiad: {},
  runner: [choice(`${T}.run.1`, 0), choice(`${T}.run.2`, 3)],
};
const day = (d) => new Date(2026, 10, d, 12).getTime();

test('cards come from check and runner questions only, with the answer text', () => {
  const cards = cardsFromTopic(topic);
  expect(cards.map((c) => c.id)).toEqual([`${T}.check.1`, `${T}.run.1`, `${T}.run.2`]);
  expect(cards[0]).toMatchObject({ topicId: T, answer: 'b', q: text(`Q ${T}.check.1`), explain: text(`E ${T}.check.1`) });
});

describe('scheduling', () => {
  const cards = cardsFromTopic(topic);

  test('new cards are due now, in deck order', () => {
    expect(dueCards(initialState(), cards, day(1)).map((c) => c.id)).toEqual(cards.map((c) => c.id));
  });

  test('good moves a card out for the first interval, again keeps it for today', () => {
    let s = reviewCard(initialState(), cards[0].id, 'good', day(1));
    expect(dueCards(s, cards, day(1)).map((c) => c.id)).toEqual([cards[1].id, cards[2].id]);
    expect(dueCards(s, cards, day(1 + INTERVALS[0])).map((c) => c.id)).toContain(cards[0].id);
    s = reviewCard(s, cards[1].id, 'again', day(1));
    expect(dueCards(s, cards, day(1)).map((c) => c.id)).toEqual([cards[1].id, cards[2].id]);
  });

  test('intervals grow with each good answer and reset on again', () => {
    let s = initialState();
    let at = day(1);
    for (const expected of INTERVALS) {
      s = reviewCard(s, 'x', 'good', at);
      expect(s.study.cards.x.interval).toBe(expected);
      at += expected * 86400000;
    }
    s = reviewCard(s, 'x', 'good', at);
    expect(s.study.cards.x.interval).toBe(INTERVALS.at(-1));
    s = reviewCard(s, 'x', 'again', at);
    expect(s.study.cards.x.interval).toBe(0);
  });

  test('easy jumps two steps', () => {
    const s = reviewCard(initialState(), 'x', 'easy', day(1));
    expect(s.study.cards.x.interval).toBe(INTERVALS[1]);
  });

  test('bilim is paid for the first good answer on a card only', () => {
    let s = reviewCard(initialState(), 'x', 'good', day(1));
    expect(s.wallet.bilim).toBe(2);
    s = reviewCard(s, 'x', 'good', day(5));
    expect(s.wallet.bilim).toBe(2);
    expect(reviewCard(initialState(), 'y', 'again', day(1)).wallet.bilim).toBe(0);
  });

  test('stats count learned and due cards', () => {
    let s = reviewCard(initialState(), cards[0].id, 'good', day(1));
    s = reviewCard(s, cards[1].id, 'good', day(1));
    s = reviewCard(s, cards[1].id, 'good', day(1 + INTERVALS[0]));
    const stats = cardStats(s, cards, day(1 + INTERVALS[0]));
    expect(stats).toEqual({ total: 3, due: 2, learned: 1 });
  });
});
