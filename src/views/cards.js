// Kartochkalar: spaced-repetition flashcards from every topic the pupil has opened.
import { h, clear } from '../ui/dom.js';
import { renderInline } from '../ui/math.js';
import { isGameUnlocked } from '../store/progress.js';
import { cardsFromTopic, dueCards, reviewCard, cardStats } from '../study/flashcards.js';

let onKey = null;

export function unmount() {
  if (onKey) document.removeEventListener('keydown', onKey);
  onKey = null;
}

async function openDecks(ctx) {
  const { store, content } = ctx;
  const { subjects } = await content.loadSubjects();
  const indexes = await Promise.all(subjects.map((subject) => content.loadSubjectIndex(subject.id)));
  const open = subjects.flatMap((subject, i) =>
    indexes[i].topics.filter((entry) => entry.available && isGameUnlocked(store.getState(), entry.id)).map((entry) => ({ subject, entry })),
  );
  const topics = await Promise.all(open.map(({ subject, entry }) => content.loadTopic(subject.id, entry.id)));
  return open.map((deck, i) => ({ ...deck, cards: cardsFromTopic(topics[i]) }));
}

export async function render(ctx) {
  const { store, i18n } = ctx;
  const root = h('section', { class: 'view view-cards' });
  const decks = await openDecks(ctx);
  const all = decks.flatMap((d) => d.cards);

  function hub() {
    clear(root);
    unmount();
    const now = Date.now();
    const stats = cardStats(store.getState(), all, now);
    root.append(h('h1', null, i18n.t('cards.title')), h('p', { class: 'lead' }, i18n.t('cards.lead')));
    if (!decks.length) {
      root.append(h('p', { class: 'muted' }, i18n.t('cards.locked')), h('a', { href: '/subjects', class: 'btn btn-primary' }, i18n.t('subjects.title')));
      return;
    }
    root.append(
      h(
        'div',
        { class: 'me-stats' },
        h('div', { class: 'stat' }, h('b', { dataset: { stat: 'due' } }, String(stats.due)), h('span', null, i18n.t('cards.dueLabel'))),
        h('div', { class: 'stat' }, h('b', { dataset: { stat: 'learned' } }, String(stats.learned)), h('span', null, i18n.t('cards.learnedLabel', { total: stats.total }))),
      ),
      stats.due
        ? h('button', { type: 'button', class: 'btn btn-primary btn-big', dataset: { action: 'start' }, onclick: () => review(dueCards(store.getState(), all, now)) }, i18n.t('cards.start'))
        : h('p', { class: 'done-box' }, i18n.t('cards.empty')),
      h(
        'ul',
        { class: 'deck-list' },
        decks.map((d) => {
          const s = cardStats(store.getState(), d.cards, now);
          return h(
            'li',
            { class: 'deck' },
            h('span', { class: 'deck-subject' }, i18n.tx(d.subject.name)),
            h('b', null, i18n.tx(d.entry.title)),
            h('span', { class: 'muted' }, i18n.t('cards.deckStats', { due: s.due, learned: s.learned, total: s.total })),
          );
        }),
      ),
    );
  }

  function review(cards) {
    clear(root);
    // A card marked "again" comes back at the end of this session until it is recalled.
    const queue = [...cards];
    let index = 0;
    let flipped = false;
    const card = h('article', { class: 'flashcard' });
    const counter = h('p', { class: 'section-progress' });
    root.append(h('h1', null, i18n.t('cards.title')), counter, card);

    const grade = (value) => {
      store.setState((s) => reviewCard(s, queue[index].id, value, Date.now()));
      if (value === 'again') queue.push(queue[index]);
      index += 1;
      flipped = false;
      draw();
    };

    function draw() {
      clear(card);
      if (index >= queue.length) {
        unmount();
        card.append(h('p', { class: 'done-box' }, i18n.t('cards.done', { n: cards.length })), h('button', { type: 'button', class: 'btn btn-primary', onclick: hub }, i18n.t('cards.back')));
        counter.textContent = '';
        return;
      }
      const item = queue[index];
      counter.textContent = i18n.t('cards.counter', { index: index + 1, total: queue.length });
      card.dataset.side = flipped ? 'back' : 'front';
      card.append(h('p', { class: 'flashcard-q' }, renderInline(i18n.tx(item.q))));
      if (!flipped) {
        const flip = h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'flip' }, onclick: () => ((flipped = true), draw()) }, i18n.t('cards.flip'));
        card.append(flip);
        flip.focus();
        return;
      }
      card.append(
        h('p', { class: 'flashcard-a' }, h('b', null, `${i18n.t('task.answer')}: `), renderInline(i18n.tx(item.answer))),
        h('p', { class: 'task-explain' }, renderInline(i18n.tx(item.explain))),
        h(
          'div',
          { class: 'task-actions' },
          h('button', { type: 'button', class: 'btn btn-quiet', dataset: { grade: 'again' }, onclick: () => grade('again') }, i18n.t('cards.again')),
          h('button', { type: 'button', class: 'btn btn-primary', dataset: { grade: 'good' }, onclick: () => grade('good') }, i18n.t('cards.good')),
          h('button', { type: 'button', class: 'btn', dataset: { grade: 'easy' }, onclick: () => grade('easy') }, i18n.t('cards.easy')),
        ),
      );
      card.querySelector('[data-grade="good"]').focus();
    }

    unmount();
    onKey = (event) => {
      if (event.target.tagName === 'INPUT') return;
      if (event.key === ' ' && !flipped) {
        event.preventDefault();
        flipped = true;
        draw();
      } else if (flipped && ['1', '2', '3'].includes(event.key)) grade(['again', 'good', 'easy'][Number(event.key) - 1]);
    };
    document.addEventListener('keydown', onKey);
    draw();
  }

  hub();
  return root;
}
