// The lesson menu: one card over the room with the four ways into a topic — theory, homework,
// the olympiad collection and the game — in the order they are best taken. The next step is
// marked, finished ones are ticked, and a passed lesson hands on to the next one.
import { h } from '../ui/dom.js';
import { topicProgress, sectionSolved, isPassed, markPassedIfDone, nextOpenAfter } from '../store/progress.js';
import { withTopic, topicPath, backLink, reviewMark } from './_topic-shell.js';

const LEVELS = ['maktab', 'tuman', 'viloyat', 'respublika'];

const svg = (body) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = {
  theory: svg('<path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H11v17H5.5A2.5 2.5 0 0 0 3 22.5z"/><path d="M21 5.5A2.5 2.5 0 0 0 18.5 3H13v17h5.5a2.5 2.5 0 0 1 2.5 2.5z"/>'),
  homework: svg('<path d="M14.5 3.5 20.5 9.5 9 21H3v-6z"/><path d="M12.5 5.5l6 6"/>'),
  olympiad: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>'),
  game: svg('<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7 10.5v3M5.5 12h3"/><circle cx="16" cy="11" r="1"/><circle cx="18.5" cy="13.5" r="1"/>'),
};
const CHECK = svg('<path d="M5 12.5 10 17.5 19 7"/>');

async function subjectOf(ctx) {
  try {
    const { subjects } = await ctx.content.loadSubjects();
    return subjects.find((s) => s.id === ctx.params.subject) ?? null;
  } catch {
    return null;
  }
}

export function render(ctx) {
  const { store, i18n, params } = ctx;
  return withTopic(ctx, async (topic, index) => {
    const subject = await subjectOf(ctx);
    const subjectName = subject ? i18n.tx(subject.name) : i18n.t('topic.toSubject');
    const homeworkIds = topic.homework.map((t) => t.id);
    // A pupil who did the work before lessons were passed gets the flag on the first visit.
    store.setState((s) => markPassedIfDone(s, topic.id, homeworkIds));
    const state = store.getState();
    const progress = topicProgress(state, topic.id);
    const olympiadIds = LEVELS.flatMap((level) => (topic.olympiad[level] ?? []).map((t) => t.id));
    const count = (section, ids) => ids.filter((id) => progress[section][id]?.done).length;
    const tried = (section, ids) => ids.filter((id) => (progress[section][id]?.attempts ?? 0) > 0).length;
    const played = progress.attempts.some((a) => a.section === 'runner');

    const steps = [
      {
        id: 'theory',
        href: topicPath(ctx, 'theory'),
        title: i18n.t('topic.tabs.theory'),
        about: i18n.t('lesson.theory.about'),
        meta: progress.theory ? i18n.t('topic.done') : i18n.t('lesson.theory.meta'),
        done: progress.theory,
      },
      {
        id: 'homework',
        href: topicPath(ctx, 'homework'),
        title: i18n.t('topic.tabs.homework'),
        about: i18n.t('lesson.homework.about'),
        meta: i18n.t('topic.progress', { done: count('homework', homeworkIds), total: homeworkIds.length }),
        done: tried('homework', homeworkIds) === homeworkIds.length && homeworkIds.length > 0,
        progress: homeworkIds.length ? count('homework', homeworkIds) / homeworkIds.length : 0,
      },
      {
        id: 'olympiad',
        href: topicPath(ctx, 'olympiad'),
        title: i18n.t('lesson.olympiad.title'),
        about: i18n.t('lesson.olympiad.about'),
        meta: i18n.t('topic.progress', { done: count('olympiad', olympiadIds), total: olympiadIds.length }),
        done: olympiadIds.length > 0 && sectionSolved(state, topic.id, 'olympiad', olympiadIds),
        progress: olympiadIds.length ? count('olympiad', olympiadIds) / olympiadIds.length : 0,
      },
      {
        id: 'game',
        href: `/play/${params.subject}?topic=${encodeURIComponent(topic.id)}`,
        title: i18n.t('topic.tabs.game'),
        about: i18n.t('lesson.game.about'),
        meta: i18n.t('lesson.game.meta'),
        done: played,
      },
    ];
    // The step to take next: the first one not finished, theory and homework first.
    const nextStep = steps.find((s) => !s.done)?.id ?? null;
    const doneCount = steps.filter((s) => s.done).length;

    const tile = (step, i) => {
      const iconEl = h('span', { class: 'lesson-icon', aria: { hidden: 'true' } });
      iconEl.innerHTML = step.done ? CHECK : ICONS[step.id];
      const here = step.id === nextStep;
      const bar = typeof step.progress === 'number' ? h('span', { class: 'lesson-bar', aria: { hidden: 'true' } }, h('span', { style: { width: `${Math.round(step.progress * 100)}%` } })) : null;
      return h(
        'a',
        { href: step.href, class: `lesson-tile ${step.done ? 'is-done' : ''} ${here ? 'is-next' : ''}`, dataset: { step: step.id } },
        h('span', { class: 'lesson-num', aria: { hidden: 'true' } }, String(i + 1)),
        iconEl,
        h(
          'span',
          { class: 'lesson-text' },
          h('span', { class: 'lesson-title' }, step.title),
          h('span', { class: 'lesson-about' }, step.about),
          h('span', { class: 'lesson-meta' }, step.done ? [h('span', { class: 'visually-hidden' }, ', '), i18n.t('topic.done')] : step.meta),
          bar,
        ),
        here ? h('span', { class: 'lesson-badge' }, i18n.t(doneCount ? 'lesson.next' : 'lesson.start')) : null,
      );
    };

    // A passed lesson hands on to the next one; until then the menu says what passes it.
    const passed = isPassed(state, topic.id);
    const next = passed && index ? nextOpenAfter(state, index.topics, topic.id) : null;
    const footer = passed
      ? next
        ? h('div', { class: 'lesson-next' }, h('p', null, i18n.t('lesson.passed')), h('a', { href: `/s/${params.subject}/${next.id}`, class: 'btn btn-primary' }, i18n.t('lesson.toNext', { topic: i18n.tx(next.title) })))
        : h('div', { class: 'lesson-next' }, h('p', null, i18n.t('lesson.passedLast')))
      : h('p', { class: 'lesson-hint' }, i18n.t('lesson.howToPass'));

    const fill = h('span', { class: 'lesson-progress-fill' });
    fill.style.width = `${Math.round((doneCount / steps.length) * 100)}%`;

    const root = h(
      'section',
      { class: 'view view-topic view-lesson' },
      backLink(`/s/${params.subject}`, subjectName),
      h(
        'header',
        { class: 'lesson-head' },
        h('p', { class: 'eyebrow' }, [subjectName, ' · ', i18n.t('subject.grade', { n: topic.grade ?? index?.topics.find((t) => t.id === topic.id)?.grade ?? '' })]),
        h('h1', null, i18n.tx(topic.title)),
        h(
          'div',
          { class: 'lesson-progress', role: 'img', aria: { label: i18n.t('lesson.progress', { done: doneCount, total: steps.length }) } },
          h('span', { class: 'lesson-progress-track' }, fill),
          h('span', { class: 'lesson-progress-text', aria: { hidden: 'true' } }, i18n.t('lesson.progress', { done: doneCount, total: steps.length })),
        ),
      ),
      h('nav', { class: 'lesson-grid', aria: { label: i18n.t('lesson.menu') } }, steps.map(tile)),
      footer,
      reviewMark(topic, i18n),
    );
    if (subject?.color) root.style.setProperty('--subject', subject.color);
    return root;
  });
}
