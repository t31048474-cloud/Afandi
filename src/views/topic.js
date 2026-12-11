// Topic hub ("привал"): the fixed path theory → homework → collection → game.
import { h } from '../ui/dom.js';
import { topicProgress, isGameUnlocked, sectionSolved } from '../store/progress.js';
import { withTopic, topicPath, backLink, reviewMark } from './_topic-shell.js';

const LEVELS = ['maktab', 'tuman', 'viloyat', 'respublika'];

// The back link goes to the subject trail, so it carries the subject's name.
async function subjectName(ctx) {
  try {
    const { subjects } = await ctx.content.loadSubjects();
    const subject = subjects.find((s) => s.id === ctx.params.subject);
    if (subject) return ctx.i18n.tx(subject.name);
  } catch {
    // The generic label below still says where the link goes.
  }
  return ctx.i18n.t('topic.toSubject');
}

export function render(ctx) {
  const { store, i18n, params } = ctx;
  return withTopic(ctx, async (topic) => {
    const backLabel = await subjectName(ctx);
    const state = store.getState();
    const progress = topicProgress(state, topic.id);
    const homeworkIds = topic.homework.map((t) => t.id);
    const olympiadIds = LEVELS.flatMap((level) => (topic.olympiad[level] ?? []).map((t) => t.id));
    const count = (section, ids) => ids.filter((id) => progress[section][id]?.done).length;

    const step = (leaf, number, label, meta, done) =>
      h(
        'a',
        { href: topicPath(ctx, leaf), class: `camp-step ${done ? 'is-done' : ''}` },
        h('span', { class: 'camp-num', aria: { hidden: 'true' } }, String(number)),
        h('span', { class: 'camp-label' }, label),
        h('span', { class: 'camp-meta' }, meta),
      );

    const unlocked = isGameUnlocked(state, topic.id);
    return h(
      'section',
      { class: 'view view-topic' },
      backLink(`/s/${params.subject}`, backLabel),
      h('h1', null, i18n.tx(topic.title)),
      reviewMark(topic, i18n),
      h(
        'div',
        { class: 'camp' },
        step('theory', 1, i18n.t('topic.tabs.theory'), progress.theory ? i18n.t('topic.done') : '', progress.theory),
        step(
          'homework',
          2,
          i18n.t('topic.tabs.homework'),
          i18n.t('topic.progress', { done: count('homework', homeworkIds), total: homeworkIds.length }),
          sectionSolved(state, topic.id, 'homework', homeworkIds),
        ),
        step(
          'olympiad',
          3,
          i18n.t('topic.tabs.olympiad'),
          i18n.t('topic.progress', { done: count('olympiad', olympiadIds), total: olympiadIds.length }),
          sectionSolved(state, topic.id, 'olympiad', olympiadIds),
        ),
        // The game is always open; before the theory this topic is just not among its questions yet.
        h(
          'a',
          { class: `camp-step camp-game ${unlocked ? 'is-open' : 'is-waiting'}`, href: unlocked ? `/play?topic=${encodeURIComponent(topic.id)}` : '/play' },
          h('span', { class: 'camp-num', aria: { hidden: 'true' } }, '4'),
          h('span', { class: 'camp-label' }, i18n.t(unlocked ? 'topic.game.play' : 'topic.tabs.game')),
          h('span', { class: 'camp-meta' }, i18n.t(unlocked ? 'topic.game.unlocked' : 'topic.game.locked')),
        ),
      ),
    );
  });
}
