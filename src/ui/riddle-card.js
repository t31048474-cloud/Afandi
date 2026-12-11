// Afandi's riddle of the day: 20 tanga once a day, as many tries as needed.
import { h, clear } from './dom.js';
import { createAnswerFan } from './answer-fan.js';
import { renderInline } from './math.js';
import { hasEvent, rewardRiddle } from '../economy/earn.js';
import { dayKey } from '../economy/streak.js';
import { REWARDS } from '../economy/rules.js';

export function createRiddleCard({ ctx, riddle, now = Date.now }) {
  const { store, i18n, toast } = ctx;
  const body = h('div', { class: 'riddle-body' });
  const root = h('aside', { class: 'riddle' }, h('h2', null, i18n.t('riddle.title')), h('p', { class: 'task-q' }, i18n.tx(riddle.q)), body);

  const solved = ({ focus = false } = {}) => {
    clear(body);
    const done = h('p', { class: 'riddle-done', tabindex: '-1' }, i18n.t('riddle.done'));
    body.append(done, h('p', null, renderInline(i18n.tx(riddle.explain))));
    // The Check button is gone, so keyboard focus lands on the answer instead of the page top.
    if (focus) done.focus();
  };

  if (hasEvent(store.getState(), 'riddle', dayKey(now()))) {
    solved();
    return root;
  }

  // Picking only selects, so a mis-tap is not an answer; Check submits.
  const check = h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'check' }, disabled: true }, i18n.t('task.check'));
  const fan = createAnswerFan({
    options: riddle.options.map((o) => i18n.tx(o)),
    onChange: (chosen) => (check.disabled = chosen.length === 0),
  });
  check.addEventListener('click', () => {
    const [chosen] = fan.getValue();
    if (chosen === undefined) return;
    if (chosen !== riddle.answer) {
      fan.markResult({ correct: [], chosen: [chosen] });
      // Stays off until another option is picked, so the same miss is not sent twice.
      check.disabled = true;
      toast.show(i18n.t('riddle.tryAgain'));
      return;
    }
    store.setState((s) => rewardRiddle(s, now()));
    toast.show(i18n.t('riddle.reward', { tanga: i18n.fmt(REWARDS.riddle.tanga) }), { kind: 'reward' });
    solved({ focus: true });
  });
  body.append(fan, h('div', { class: 'riddle-actions' }, check));
  return root;
}
