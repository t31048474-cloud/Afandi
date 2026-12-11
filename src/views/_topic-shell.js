// Shared bits of the topic screens: safe topic loading and the back link.
import { h } from '../ui/dom.js';
import { render as renderNotFound } from './not-found.js';

export async function withTopic(ctx, build) {
  let topic;
  try {
    topic = await ctx.content.loadTopic(ctx.params.subject, ctx.params.topic);
  } catch (error) {
    if (error.message === 'topic not found') return renderNotFound(ctx);
    throw error;
  }
  return build(topic);
}

export const topicPath = (ctx, leaf = '') =>
  `/s/${ctx.params.subject}/${ctx.params.topic}${leaf ? `/${leaf}` : ''}`;

export function reviewMark(topic, i18n) {
  return topic.reviewed ? null : h('p', { class: 'badge review-mark' }, i18n.t('content.unreviewed'));
}

export function backLink(href, label) {
  return h('a', { href, class: 'back-link' }, h('span', { aria: { hidden: 'true' } }, '← '), label);
}
