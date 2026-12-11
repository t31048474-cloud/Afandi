// Runs a list of tasks: a numbered strip, the current task, attempts and rewards.
// Solved tasks reopen read-only; any unsolved task can be taken out of order.
import { h, clear } from '../ui/dom.js';
import { createTaskPlayer } from '../ui/task-player.js';
import { renderInline } from '../ui/math.js';
import { checkAnswer } from '../content/check.js';
import { answerText } from '../content/answer-text.js';
import { recordAttempt, markHinted, topicProgress } from '../store/progress.js';
import { rewardHomework, rewardOlympiadTask } from '../economy/earn.js';
import { touchStreak } from '../economy/streak.js';

export function createTaskSection({ ctx, topic, section, tasks, onAllDone, onAttempt }) {
  const { store, i18n, toast } = ctx;
  const counter = h('p', { class: 'section-progress' });
  const strip = h('ol', { class: 'task-strip' });
  const slot = h('div', { class: 'task-slot' });
  const root = h('section', { class: 'task-section' }, counter, strip, slot);
  // Half-typed answers survive a look at another task.
  const drafts = new Map();
  let picked = null;
  let finished = false;

  const statusOf = (task) => topicProgress(store.getState(), topic.id)[section][task.id];
  const solved = () => tasks.filter((t) => statusOf(t)?.done).length;
  // The next unsolved task after this one, wrapping round; never the task itself.
  const nextAfter = (task) => {
    const i = tasks.indexOf(task);
    return [...tasks.slice(i + 1), ...tasks.slice(0, i)].find((t) => !statusOf(t)?.done) ?? null;
  };

  function check(task, answer, { hinted }) {
    const before = statusOf(task);
    const { correct } = checkAnswer(task, answer);
    const at = Date.now();
    drafts.delete(task.id);
    store.setState((s) => {
      let next = touchStreak(recordAttempt(s, { topicId: topic.id, section, taskId: task.id, correct, hinted, at }), at);
      if (!correct || before?.done) return next;
      const flags = topicProgress(next, topic.id)[section][task.id];
      next =
        section === 'homework'
          ? rewardHomework(next, task.id, flags, at)
          : rewardOlympiadTask(next, task.id, at);
      return next;
    });
    if (correct && !before?.done) {
      const { tanga, bilim } = store.getState().events.at(-1);
      toast.show(i18n.t('toast.reward', { tanga: i18n.fmt(tanga), bilim: i18n.fmt(bilim) }), { kind: 'reward' });
    }
    onAttempt?.();
    drawCounter();
    drawStrip(task.id);
    return { correct };
  }

  function drawCounter() {
    counter.textContent = i18n.t('task.solvedCount', { done: solved(), total: tasks.length });
  }

  function drawStrip(currentId) {
    clear(strip);
    tasks.forEach((task, i) => {
      const done = statusOf(task)?.done;
      strip.append(
        h(
          'li',
          null,
          h(
            'button',
            {
              type: 'button',
              class: `strip-btn ${done ? 'is-done' : ''}`,
              aria: { label: i18n.t(done ? 'task.stripSolved' : 'task.stripOpen', { n: i + 1 }), ...(task.id === currentId ? { current: 'step' } : {}) },
              onclick: () => {
                picked = task;
                // The strip is redrawn, so focus goes to the task it opened.
                draw({ focusHeading: true });
              },
            },
            String(i + 1),
          ),
        ),
      );
    });
  }

  function reviewCard(task, index) {
    const onward = h('button', { type: 'button', class: 'btn', dataset: { action: 'review-next' }, onclick: () => draw({ focus: true }) }, i18n.t('task.next'));
    return h(
      'article',
      { class: 'task task-review' },
      h('p', { class: 'task-counter', tabindex: '-1' }, i18n.t('task.counter', { index, total: tasks.length })),
      h('p', { class: 'task-q' }, renderInline(i18n.tx(task.q))),
      h('p', { class: 'task-answer' }, `${i18n.t('task.answer')}: `, renderInline(answerText(task, i18n))),
      h('h3', null, i18n.t('task.explain')),
      h('p', { class: 'task-explain' }, renderInline(i18n.tx(task.explain))),
      onward,
    );
  }

  function draw({ focus = false, focusHeading = false } = {}) {
    clear(slot);
    drawCounter();
    const task = picked ?? tasks.find((t) => !statusOf(t)?.done);
    picked = null;
    if (!task) {
      delete root.dataset.current;
      drawStrip(null);
      if (!finished) {
        finished = true;
        onAllDone();
      }
      return;
    }
    root.dataset.current = task.id;
    drawStrip(task.id);
    const index = tasks.indexOf(task) + 1;
    if (statusOf(task)?.done) {
      slot.append(reviewCard(task, index));
      if (focusHeading) slot.querySelector('.task-counter').focus();
      return;
    }
    const player = createTaskPlayer({
      task,
      i18n,
      onCheck: (answer, flags) => check(task, answer, flags),
      onHint: () => store.setState((s) => markHinted(s, { topicId: topic.id, section, taskId: task.id })),
      onNext: () => {
        picked = nextAfter(task);
        draw({ focus: true });
      },
      onRetry: () => {
        picked = task;
        draw({ focus: true });
      },
      hasNext: () => nextAfter(task) !== null,
      draft: drafts.get(task.id),
      onDraft: (value) => drafts.set(task.id, value),
      index,
      total: tasks.length,
    });
    slot.append(player);
    if (focusHeading) player.querySelector('.task-counter').focus();
    else if (focus) player.focusFirst();
  }

  draw();
  return root;
}
