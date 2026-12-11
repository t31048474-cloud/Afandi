// Olympiad collection: one tab per level, the set reward once every task is solved.
// A finished level hands on to the next unsolved one; a finished set to the mock and the game.
import { h, clear } from '../ui/dom.js';
import { withTopic, topicPath, backLink } from './_topic-shell.js';
import { createTaskSection } from './_task-section.js';
import { sectionSolved, sectionPerfect, topicProgress, isGameUnlocked } from '../store/progress.js';
import { hasEvent, rewardOlympiadSet } from '../economy/earn.js';

const LEVELS = ['maktab', 'tuman', 'viloyat', 'respublika'];
const PANEL_ID = 'level-panel';
const tabId = (level) => `level-tab-${level}`;

export function render(ctx) {
  const { store, i18n, toast, params } = ctx;
  return withTopic(ctx, (topic) => {
    const view = (...children) =>
      h(
        'section',
        { class: 'view view-tasks' },
        backLink(topicPath(ctx), i18n.t('topic.backToTopic')),
        h('p', { class: 'eyebrow' }, i18n.tx(topic.title)),
        h('h1', null, i18n.t('olympiad.title')),
        ...children,
      );

    const levels = LEVELS.filter((level) => topic.olympiad[level]?.length);
    if (!levels.length) return view(h('p', { class: 'lead' }, i18n.t('olympiad.empty')));

    const allIds = levels.flatMap((level) => topic.olympiad[level].map((t) => t.id));
    const panel = h('div', { class: 'level-panel', role: 'tabpanel', id: PANEL_ID });
    const unsolved = (level) => {
      const progress = topicProgress(store.getState(), topic.id).olympiad;
      return topic.olympiad[level].some((t) => !progress[t.id]?.done);
    };

    function paySet() {
      const s = store.getState();
      if (hasEvent(s, 'olympiad-set', topic.id)) return;
      if (!sectionSolved(s, topic.id, 'olympiad', allIds)) return;
      const perfect = sectionPerfect(s, topic.id, 'olympiad', allIds);
      store.setState((state) => rewardOlympiadSet(state, topic.id, { perfect }, Date.now()));
      const { tanga } = store.getState().events.at(-1);
      toast.show(i18n.t('olympiad.setDone', { tanga: i18n.fmt(tanga) }), { kind: 'reward', ttl: 5000 });
      if (perfect) toast.show(i18n.t('olympiad.perfect'), { kind: 'reward', ttl: 5000 });
    }

    // Where to go once a level is solved: the next unsolved level (wrapping round), and
    // after the last level, or with nothing left, the mock olympiad and the game.
    function doneBox(level) {
      const i = levels.indexOf(level);
      const later = levels.slice(i + 1);
      const nextLevel = [...later, ...levels.slice(0, i)].find(unsolved);
      const actions = h('div', { class: 'task-actions' });
      if (nextLevel) {
        actions.append(
          h(
            'button',
            { type: 'button', class: 'btn btn-primary', dataset: { action: 'next-level' }, onclick: () => open(nextLevel, { focusTab: true }) },
            i18n.t('olympiad.toLevel', { level: i18n.t(`stage.${nextLevel}`) }),
          ),
        );
      }
      if (!later.length || !nextLevel) {
        actions.append(h('a', { href: `/s/${params.subject}/mock`, class: nextLevel ? 'btn' : 'btn btn-primary' }, i18n.t('subject.mock')));
        if (isGameUnlocked(store.getState(), topic.id)) {
          actions.append(h('a', { href: `/play/${params.subject}?topic=${encodeURIComponent(topic.id)}`, class: 'btn' }, i18n.t('topic.game.play')));
        }
      }
      return h('div', { class: 'done-box' }, h('p', null, i18n.t(nextLevel ? 'olympiad.levelDone' : 'olympiad.allDone')), actions);
    }

    function open(level, { focusTab = false } = {}) {
      tabs.forEach((tab) => {
        const selected = tab.dataset.stage === level;
        tab.setAttribute('aria-selected', String(selected));
        tab.setAttribute('tabindex', selected ? '0' : '-1');
      });
      panel.setAttribute('aria-labelledby', tabId(level));
      clear(panel);
      const done = h('div', { class: 'level-done' });
      // A level that is already solved shows its box at once, without taking the focus.
      let live = false;
      const section = createTaskSection({
        ctx,
        topic,
        section: 'olympiad',
        tasks: topic.olympiad[level],
        onAttempt: paySet,
        onAllDone: () => {
          done.replaceChildren(doneBox(level));
          // The Next button that had the focus is gone; the first way on takes it.
          if (live) done.querySelector('button, a')?.focus();
        },
      });
      live = true;
      panel.append(section, done);
      if (focusTab) tabs.find((tab) => tab.dataset.stage === level).focus();
    }

    const tabs = levels.map((level) => {
      const tab = h(
        'button',
        { type: 'button', role: 'tab', class: 'level-tab', id: tabId(level), dataset: { stage: level }, aria: { selected: 'false', controls: PANEL_ID } },
        i18n.t(`stage.${level}`),
      );
      tab.addEventListener('click', () => open(level));
      return tab;
    });

    const tablist = h('div', { class: 'level-tabs', role: 'tablist' }, ...tabs);
    tablist.addEventListener('keydown', (event) => {
      const delta = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!delta) return;
      const i = tabs.indexOf(event.target);
      const next = tabs[(i + delta + tabs.length) % tabs.length];
      next.focus();
      next.click();
    });

    open(levels.find(unsolved) ?? levels[0]);
    return view(tablist, panel);
  });
}
