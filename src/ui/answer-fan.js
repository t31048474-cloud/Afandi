// Answer options laid out like a hand of cards. Radio or checkbox semantics, arrow keys.
import { h } from './dom.js';
import { renderInline } from './math.js';

const LETTERS = 'ABCDEFGH';

export function createAnswerFan({ options, multi = false, onChange }) {
  const selected = new Set();
  const n = options.length;

  const buttons = options.map((option, i) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'fan-card',
        role: multi ? 'checkbox' : 'radio',
        aria: { checked: 'false' },
        tabindex: i === 0 || multi ? '0' : '-1',
      },
      h('span', { class: 'fan-key', aria: { hidden: 'true' } }, LETTERS[i]),
      h('span', { class: 'fan-text' }, renderInline(option)),
    );
    btn.style.setProperty('--i', String(i));
    btn.style.setProperty('--off', String(i - (n - 1) / 2));
    btn.addEventListener('click', () => toggle(i));
    return btn;
  });

  const root = h('div', { class: 'answer-fan', role: multi ? 'group' : 'radiogroup' }, ...buttons);

  function sync() {
    buttons.forEach((b, i) => {
      b.setAttribute('aria-checked', String(selected.has(i)));
      delete b.dataset.result;
    });
  }

  function toggle(i) {
    if (multi) {
      if (selected.has(i)) selected.delete(i);
      else selected.add(i);
    } else {
      selected.clear();
      selected.add(i);
      buttons.forEach((b, j) => b.setAttribute('tabindex', j === i ? '0' : '-1'));
    }
    sync();
    onChange?.([...selected].sort((a, b) => a - b));
  }

  root.addEventListener('keydown', (event) => {
    const i = buttons.indexOf(event.target.closest('button'));
    if (i < 0) return;
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    buttons[(i + delta + n) % n].focus();
  });

  root.getValue = () => [...selected].sort((a, b) => a - b);
  root.setDisabled = (value) => buttons.forEach((b) => (b.disabled = value));
  root.markResult = ({ correct, chosen }) => {
    buttons.forEach((b, i) => {
      if (correct.includes(i)) b.dataset.result = 'correct';
      else if (chosen.includes(i)) b.dataset.result = 'wrong';
    });
  };
  return root;
}
