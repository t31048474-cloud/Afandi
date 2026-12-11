// Subject trail: topics as stops on a winding path, grouped by grade, plus the olympiad map
// and, once there are any, the subject's weak topics (spec 4.6).
import { h } from '../ui/dom.js';
import { topicProgress, nextTopic, topicLocks, isPassed, hasGrade } from '../store/progress.js';
import { weakTopics, topicAccuracy } from '../economy/radar.js';
import { DONKEY_MARK } from '../ui/donkey-mark.js';
import { render as renderNotFound } from './not-found.js';
import { lockIcon } from './_topic-shell.js';

const STAGES = ['maktab', 'tuman', 'viloyat', 'respublika'];

function stageLit(state, topics) {
  const open = topics.filter((t) => t.available);
  return open.length > 0 && open.every((t) => isPassed(state, t.id));
}

export async function render(ctx) {
  const { store, i18n, content, params } = ctx;
  const { subjects, stages } = await content.loadSubjects();
  const subject = subjects.find((s) => s.id === params.subject);
  if (!subject) return renderNotFound(ctx);
  const index = await content.loadSubjectIndex(subject.id);
  const state = store.getState();

  const nextUp = nextTopic(state, index.topics);
  const locks = topicLocks(state, index.topics);
  const graded = hasGrade(state);
  const topicHref = (entry) => `/s/${subject.id}/${entry.id}`;
  const weak = new Set(weakTopics(state, index.topics.filter((t) => t.available).map((t) => t.id)));
  const accuracy = (entry) => i18n.t('me.radarAccuracy', { n: Math.round(topicAccuracy(state, entry.id) * 100) });

  const stop = (entry) => {
    const title = h('span', { class: 'stop-title' }, i18n.tx(entry.title));
    if (!entry.available) {
      return h('li', { class: 'stop is-soon' }, title, h('span', { class: 'badge' }, i18n.t('subjects.soon')));
    }
    // A shut lesson is not a link: it says what opens it.
    const lock = locks.get(entry.id);
    if (lock?.locked) {
      const why = lock.reason === 'grade' ? i18n.t('lock.short') : i18n.t('lock.after', { topic: i18n.tx(lock.after.title) });
      return h('li', { class: 'stop is-locked' }, lockIcon(), title, h('span', { class: 'badge' }, why));
    }
    const passed = isPassed(state, entry.id);
    const started = topicProgress(state, entry.id).theory;
    const here = entry === nextUp;
    const mark = here ? h('span', { class: 'stop-donkey', aria: { hidden: 'true' } }) : null;
    if (mark) mark.innerHTML = DONKEY_MARK;
    return h(
      'li',
      { class: `stop ${passed ? 'is-done' : ''} ${here ? 'is-here' : ''}` },
      h(
        'a',
        { href: topicHref(entry), class: 'stop-link' },
        mark,
        title,
        passed ? h('span', { class: 'badge badge-ok' }, i18n.t('topic.done')) : null,
        weak.has(entry.id) ? h('span', { class: 'badge badge-weak' }, accuracy(entry)) : null,
        here ? h('span', { class: 'btn btn-primary btn-small' }, i18n.t(started ? 'subject.continue' : 'subject.toLesson')) : null,
      ),
    );
  };

  // The pupil's own grade is marked; earlier grades stay open, olympiads build on them.
  const mine = state.profile?.grade;
  const grades = [...new Set(index.topics.map((t) => t.grade))].sort((a, b) => a - b);
  let mySection = null;
  const trail = grades.map((grade) => {
    // The hidden comma makes speech pause between the grade and the badge.
    const badge = grade === mine ? [h('span', { class: 'visually-hidden' }, ','), ' ', h('span', { class: 'badge badge-mine' }, i18n.t('subject.yourGrade'))] : null;
    const heading = h('h2', null, i18n.t('subject.grade', { n: grade }), badge);
    const section = h(
      'section',
      { class: `trail-grade ${grade === mine ? 'is-mine' : ''}` },
      heading,
      h('ol', { class: 'trail-stops' }, ...index.topics.filter((t) => t.grade === grade).map(stop)),
    );
    if (grade === mine) {
      heading.setAttribute('tabindex', '-1');
      mySection = section;
    }
    return section;
  });
  const toMine =
    mySection && mySection !== trail[0]
      ? h('button', {
          type: 'button',
          class: 'btn btn-quiet btn-small',
          dataset: { action: 'to-my-grade' },
          onclick: () => {
            if (ctx.scrollToEl) ctx.scrollToEl(mySection);
            else mySection.scrollIntoView?.({ block: 'start' });
            mySection.querySelector('h2').focus({ preventScroll: true });
          },
        }, i18n.t('subject.toYourGrade'))
      : null;
  const noTopics = Number.isInteger(mine) && !mySection ? h('p', { class: 'muted trail-note' }, i18n.t('subject.noGradeTopics', { n: mine })) : null;
  // Until the grade is chosen every class on the trail is shut; the profile is one tap away.
  const gradeGate = graded
    ? null
    : h(
        'div',
        { class: 'grade-gate', role: 'note' },
        lockIcon(),
        h('div', null, h('p', { class: 'grade-gate-title' }, i18n.t('lock.gateTitle')), h('p', null, i18n.t('lock.needGrade'))),
        h('a', { href: '/me', class: 'btn btn-primary' }, i18n.t('lock.toProfile')),
      );

  const radar = weak.size
    ? h(
        'section',
        { class: 'trail-radar' },
        h('h2', null, i18n.t('me.radar')),
        h(
          'ul',
          null,
          index.topics
            .filter((t) => weak.has(t.id))
            .map((t) => h('li', null, h('a', { href: topicHref(t) }, i18n.tx(t.title)), h('span', { class: 'badge badge-weak' }, accuracy(t)))),
        ),
      )
    : null;

  // Each stage lists the topics it needs; open ones are a tap away.
  const stageTopic = (t) =>
    h(
      'li',
      null,
      !t.available
        ? [i18n.tx(t.title), ' ', h('span', { class: 'badge' }, i18n.t('subjects.soon'))]
        : locks.get(t.id)?.locked
          ? [i18n.tx(t.title), ' ', lockIcon()]
          : h('a', { href: topicHref(t) }, i18n.tx(t.title)),
    );

  const map = STAGES.map((stage) => {
    const topics = index.topics.filter((t) => t.stage === stage);
    const lit = stageLit(state, topics);
    return h(
      'li',
      { class: `stage ${lit ? 'is-lit' : ''}`, dataset: { stage } },
      h('h3', null, i18n.tx(stages[stage].title), lit ? [' ', h('span', { class: 'badge badge-ok' }, i18n.t('topic.done'))] : null),
      h('p', { class: 'stage-when' }, i18n.tx(stages[stage].when)),
      topics.length
        ? h('ul', { class: 'stage-topics', aria: { label: i18n.t('subject.map.topics') } }, ...topics.map(stageTopic))
        : h('p', { class: 'stage-empty' }, i18n.t('subject.map.empty')),
    );
  });

  const root = h(
    'section',
    { class: 'view view-subject' },
    h('a', { href: '/subjects', class: 'back-link' }, h('span', { aria: { hidden: 'true' } }, '← '), i18n.t('subjects.title')),
    h('h1', null, i18n.tx(subject.name)),
    gradeGate,
    toMine,
    noTopics,
    radar,
    h('div', { class: 'subject-layout' }, h('div', { class: 'trail' }, ...trail), h(
      'aside',
      { class: 'stage-map' },
      h('h2', null, i18n.t('subject.map.title')),
      h('p', { class: 'stage-lead' }, i18n.t('subject.map.lead')),
      h('ol', { class: 'stage-list' }, ...map),
      h(
        'p',
        { class: 'mock-link' },
        h('a', { href: `/s/${subject.id}/mock`, class: 'btn btn-primary' }, i18n.t('subject.mock')),
        ' ',
        h('a', { href: `/s/${subject.id}/sheet`, class: 'btn' }, i18n.t('sheet.title')),
        ' ',
        h('a', { href: `/play/${subject.id}`, class: 'btn' }, i18n.t('subject.game')),
      ),
    )),
  );
  root.style.setProperty('--subject', subject.color);
  return root;
}
