// Transient messages, announced politely to screen readers.
import { h } from './dom.js';

const EXIT_MS = 220;

export function createToaster({ root = document.body } = {}) {
  const box = h('div', { class: 'toasts', role: 'status', aria: { live: 'polite' } });
  root.append(box);

  return {
    show(message, { kind = 'info', ttl = 3500 } = {}) {
      const el = h('div', { class: `toast toast-${kind}` }, message);
      box.append(el);
      setTimeout(() => {
        el.classList.add('is-leaving');
        setTimeout(() => el.remove(), EXIT_MS);
      }, ttl);
      return el;
    },
  };
}
