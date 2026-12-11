// One task on screen: question, type-specific input, hint, check, verdict, explanation.
import { h, clear } from './dom.js';
import { renderInline } from './math.js';
import { createAnswerFan } from './answer-fan.js';

function fanInput(task, i18n, changed) {
  const multi = task.type === 'multi';
  const fan = createAnswerFan({ options: task.options.map((o) => i18n.tx(o)), multi, onChange: changed });
  return {
    el: fan,
    ready: () => fan.getValue().length > 0,
    value: () => (multi ? fan.getValue() : fan.getValue()[0]),
    lock: () => fan.setDisabled(true),
    reveal: () => {
      const correct = multi ? task.answer : [task.answer];
      fan.markResult({ correct, chosen: fan.getValue() });
    },
  };
}

// A draft keeps a half-typed answer while the pupil looks at another task.
function textInput(task, i18n, changed, submit, { draft = '', onDraft } = {}) {
  const numeric = task.type === 'numeric';
  const input = h('input', {
    type: 'text',
    class: 'task-input',
    autocomplete: 'off',
    spellcheck: 'false',
    inputmode: numeric ? 'decimal' : null,
    placeholder: numeric ? i18n.t('task.numericPlaceholder') : i18n.t('task.yourAnswer'),
    aria: { label: i18n.t('task.yourAnswer') },
  });
  input.value = draft;
  const edited = () => {
    onDraft?.(input.value);
    changed();
  };
  input.addEventListener('input', edited);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) submit();
  });
  // Phone number pads often have no minus key.
  const sign = numeric
    ? h('button', { type: 'button', class: 'task-sign', dataset: { action: 'sign' }, aria: { label: i18n.t('task.sign') } }, '±')
    : null;
  sign?.addEventListener('click', () => {
    input.value = input.value.startsWith('-') ? input.value.slice(1) : `-${input.value}`;
    edited();
  });
  const unit = numeric && task.unit ? h('span', { class: 'task-unit' }, i18n.tx(task.unit)) : null;
  return {
    el: h('div', { class: 'task-input-row' }, sign, input, unit),
    ready: () => input.value.replace('-', '').trim() !== '',
    value: () => input.value,
    lock: () => {
      input.disabled = true;
      if (sign) sign.disabled = true;
    },
    reveal: () => {},
  };
}

function orderInput(task, i18n) {
  const order = task.items.map((_, i) => i);
  let locked = false;
  const list = h('ol', { class: 'order-list' });

  const move = (position, delta, dir) => {
    const target = position + delta;
    [order[position], order[target]] = [order[target], order[position]];
    draw();
    list.children[target]?.querySelector(`[data-move="${dir}"]:not([disabled])`)?.focus();
  };

  function draw() {
    clear(list);
    const n = order.length;
    order.forEach((item, position) => {
      const up = h('button', { type: 'button', class: 'order-btn', dataset: { move: 'up' }, disabled: position === 0 || locked, aria: { label: i18n.t('task.orderUp') } }, '↑');
      const down = h('button', { type: 'button', class: 'order-btn', dataset: { move: 'down' }, disabled: position === n - 1 || locked, aria: { label: i18n.t('task.orderDown') } }, '↓');
      up.addEventListener('click', () => move(position, -1, 'up'));
      down.addEventListener('click', () => move(position, 1, 'down'));
      list.append(h('li', { class: 'order-item' }, h('span', { class: 'order-text' }, renderInline(i18n.tx(task.items[item]))), h('span', { class: 'order-controls' }, up, down)));
    });
  }
  draw();

  return {
    el: list,
    ready: () => true,
    value: () => [...order],
    lock: () => {
      locked = true;
      draw();
    },
    reveal: () => {},
  };
}

// onRetry: a wrong answer offers "Try again" (lesson sections) instead of moving on (mock);
// hasNext then says whether "Next problem" leads anywhere.
export function createTaskPlayer({ task, i18n, onCheck, onNext, onRetry, hasNext = () => true, onHint, index, total, draft, onDraft }) {
  let hinted = false;
  let answered = false;

  const checkBtn = h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'check' }, disabled: true }, i18n.t('task.check'));
  const refresh = () => (checkBtn.disabled = !input.ready());
  const submit = () => {
    if (answered || !input.ready()) return;
    answered = true;
    const { correct } = onCheck(input.value(), { hinted });
    input.lock();
    input.reveal();
    showResult(correct);
  };

  const input =
    task.type === 'choice' || task.type === 'multi'
      ? fanInput(task, i18n, refresh)
      : task.type === 'order'
        ? orderInput(task, i18n)
        : textInput(task, i18n, refresh, submit, { draft, onDraft });

  const hintBox = h('p', { class: 'task-hint', hidden: true, tabindex: '-1' });
  const actions = h('div', { class: 'task-actions' });
  // The live region is on the page before it is filled, so screen readers announce the verdict.
  const verdict = h('p', { class: 'task-verdict', role: 'status' });
  const result = h('div', { class: 'task-result', hidden: true });
  const root = h(
    'article',
    { class: 'task', dataset: { type: task.type } },
    h('p', { class: 'task-counter', tabindex: '-1' }, i18n.t('task.counter', { index, total })),
    h('p', { class: 'task-q' }, renderInline(i18n.tx(task.q))),
    input.el,
    hintBox,
    actions,
    verdict,
    result,
  );

  checkBtn.addEventListener('click', submit);
  actions.append(checkBtn);
  refresh();

  if (task.hint) {
    const hintBtn = h('button', { type: 'button', class: 'btn btn-quiet', dataset: { action: 'hint' } }, i18n.t('task.hint'));
    hintBtn.addEventListener('click', () => {
      hinted = true;
      onHint?.();
      hintBox.hidden = false;
      hintBox.append(renderInline(i18n.tx(task.hint)));
      // The button goes away, so its focus moves to the hint it opened.
      hintBtn.remove();
      hintBox.focus();
    });
    actions.append(hintBtn);
  }

  function showResult(correct) {
    clear(actions);
    root.dataset.verdict = correct ? 'correct' : 'wrong';
    verdict.textContent = i18n.t(correct ? 'task.correct' : 'task.wrong');
    result.hidden = false;
    result.append(h('h3', null, i18n.t('task.explain')), h('p', { class: 'task-explain' }, renderInline(i18n.tx(task.explain))));
    const button = (action, key, run, primary) => {
      const btn = h('button', { type: 'button', class: primary ? 'btn btn-primary' : 'btn', dataset: { action } }, i18n.t(key));
      // The first button appears under the cursor: the second click of a double click must not press it.
      btn.addEventListener('click', (event) => {
        if (event.detail <= 1) run();
      });
      return btn;
    };
    if (!correct && onRetry) {
      actions.append(button('retry', 'task.retry', onRetry, true));
      if (hasNext()) actions.append(button('next', 'task.nextTask', onNext, false));
    } else {
      actions.append(button('next', 'task.next', onNext, true));
    }
    actions.firstChild.focus?.();
  }

  root.focusFirst = () => {
    const target = root.querySelector('input:not([disabled]), .fan-card, .order-btn:not([disabled])');
    target?.focus();
  };

  return root;
}
