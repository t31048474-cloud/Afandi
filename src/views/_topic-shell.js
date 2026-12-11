// Shared bits of the topic screens: safe topic loading, the lock check and the back button.
import { h } from '../ui/dom.js';
import { render as renderNotFound } from './not-found.js';
import { topicLocks } from '../store/progress.js';

const LOCK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';

export function lockIcon() {
  const span = h('span', { class: 'lock-icon', aria: { hidden: 'true' } });
  span.innerHTML = LOCK_ICON;
  return span;
}

// The subject's index (trail order), or null when it cannot be read: then nothing is locked,
// so a network hiccup never shuts a lesson the pupil already had open.
async function subjectIndex(ctx) {
  try {
    return (await ctx.content.loadSubjectIndex?.(ctx.params.subject)) ?? null;
  } catch {
    return null;
  }
}

// A shut lesson says why and where to go instead: the profile to choose a grade, or the
// lesson to pass first.
export function lockedView(ctx, lock, { title } = {}) {
  const { i18n, params } = ctx;
  const byGrade = lock.reason === 'grade';
  return h(
    'section',
    { class: 'view view-locked' },
    backLink(`/s/${params.subject}`, i18n.t('topic.toSubject')),
    h('div', { class: 'locked-card' }, lockIcon(), h('h1', null, title ?? i18n.t('lock.title'))),
    h('p', { class: 'lead' }, byGrade ? i18n.t('lock.needGrade') : i18n.t('lock.needPrevious', { topic: i18n.tx(lock.after.title) })),
    byGrade
      ? h('a', { href: '/me', class: 'btn btn-primary' }, i18n.t('lock.toProfile'))
      : h('a', { href: `/s/${params.subject}/${lock.after.id}`, class: 'btn btn-primary' }, i18n.t('lock.toPrevious')),
  );
}

export async function withTopic(ctx, build) {
  let topic;
  try {
    topic = await ctx.content.loadTopic(ctx.params.subject, ctx.params.topic);
  } catch (error) {
    if (error.message === 'topic not found') return renderNotFound(ctx);
    throw error;
  }
  const index = await subjectIndex(ctx);
  if (index) {
    const lock = topicLocks(ctx.store.getState(), index.topics).get(topic.id);
    if (lock?.locked) return lockedView(ctx, lock, { title: ctx.i18n.tx(topic.title) });
  }
  return build(topic, index);
}

export const topicPath = (ctx, leaf = '') =>
  `/s/${ctx.params.subject}/${ctx.params.topic}${leaf ? `/${leaf}` : ''}`;

// Teaching texts still wait for a subject teacher's review: said once, quietly, at the foot of
// the lesson menu rather than as a badge over every screen.
export function reviewMark(topic, i18n) {
  return topic.reviewed ? null : h('p', { class: 'review-note' }, i18n.t('content.unreviewed'));
}

// A real button back, on the lesson menu and on its theory, homework and collection screens.
// The panel puts it first in the bar, before "To the villa".
export function backLink(href, label) {
  return h('a', { href, class: 'back-link' }, h('span', { class: 'back-arrow', aria: { hidden: 'true' } }, '←'), h('span', null, label));
}
