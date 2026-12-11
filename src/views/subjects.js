// Catalog: fourteen peaks on one ridge. A subject with content is coloured, the rest wait.
import { h } from '../ui/dom.js';
import { subjectCompletion } from '../store/progress.js';
import { createRiddleCard } from '../ui/riddle-card.js';
import { dayKey } from '../economy/streak.js';

function riddleOfTheDay(riddles, at) {
  const [y, m, d] = dayKey(at).split('-').map(Number);
  return riddles[Math.round(Date.UTC(y, m - 1, d) / 86400000) % riddles.length];
}

export async function render(ctx) {
  const { store, i18n, content } = ctx;
  // Asked for together: on a slow phone three round trips in a row kept the page blank.
  const [{ subjects }, riddles, loadedPhotos] = await Promise.all([
    content.loadSubjects(),
    content.loadRiddles?.(),
    content.loadPhotos?.(),
  ]);
  const photos = loadedPhotos ?? {};
  const state = store.getState();

  const cards = await Promise.all(
    subjects.map(async (subject, i) => {
      const index = await content.loadSubjectIndex(subject.id);
      const { done, total } = subjectCompletion(state, index);
      const open = total > 0;
      const photo = photos[subject.id];
      const card = h(
        'a',
        { href: `/s/${subject.id}`, class: `peak ${open ? 'is-open' : 'is-soon'} ${photo ? 'has-photo' : ''}` },
        photo ? h('img', { class: 'peak-photo', src: `/photos/${photo.file}`, alt: '', loading: 'lazy', decoding: 'async' }) : null,
        h('span', { class: 'peak-num', aria: { hidden: 'true' } }, String(i + 1).padStart(2, '0')),
        h('span', { class: 'peak-name' }, i18n.tx(subject.name)),
        h('span', { class: 'peak-meta' }, open ? i18n.t('subjects.progress', { done, total }) : i18n.t('subjects.soon')),
      );
      card.style.setProperty('--subject', subject.color);
      if (photo) card.style.setProperty('--photo', `url("/photos/${photo.file}")`);
      card.style.setProperty('--h', String(((i * 37) % 5) * 14));
      return card;
    }),
  );

  return h(
    'section',
    { class: 'view view-subjects' },
    h('h1', null, i18n.t('subjects.title')),
    h('p', { class: 'lead' }, i18n.t('subjects.lead')),
    riddles?.length ? createRiddleCard({ ctx, riddle: riddleOfTheDay(riddles, Date.now()) }) : null,
    h('div', { class: 'ridge' }, ...cards),
    credits(subjects, photos, i18n),
  );
}

function credits(subjects, photos, i18n) {
  const used = subjects.filter((s) => photos[s.id]);
  if (!used.length) return null;
  return h(
    'details',
    { class: 'photo-credits' },
    h('summary', null, i18n.t('subjects.photoCredits')),
    h(
      'ul',
      null,
      used.map((s) => {
        const p = photos[s.id];
        return h('li', null, `${i18n.tx(s.name)}: `, h('a', { href: p.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, p.title), ` — ${p.author}, ${p.license}`);
      }),
    ),
  );
}
