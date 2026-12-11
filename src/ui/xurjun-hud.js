// Xurjun (saddlebag) HUD: money (stored as tanga, shown as £) and bilim, top-right, animated count-up.
// The counting numbers are not live; a hidden status line says the final balance once.
import { h } from './dom.js';
import { flyCoins } from './coin-flight.js';

const FIELDS = ['tanga', 'bilim'];
const DURATION = 600;
const SILENCE_MS = 3000;

const ICONS = {
  tanga:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#F2B134" stroke="#1E1B18" stroke-width="2"/><circle cx="12" cy="12" r="6" fill="none" stroke="#1E1B18" stroke-width="1.5"/><path d="M12 8.5v7M9.8 10.5h4.4" stroke="#1E1B18" stroke-width="1.6" stroke-linecap="round"/></svg>',
  bilim:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5 14.6 9l6.9.5-5.3 4.4 1.7 6.7L12 16.9 6.1 20.6l1.7-6.7L2.5 9.5 9.4 9z" fill="#2BA3A0" stroke="#1E1B18" stroke-width="1.8" stroke-linejoin="round"/></svg>',
};

export function createXurjunHud({ store, i18n, win = window }) {
  const fields = {};
  const reduceMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  const item = (name) => {
    const iconEl = h('span', { class: 'hud-icon' });
    iconEl.innerHTML = ICONS[name];
    const value = h('b', { class: 'hud-value', dataset: { field: name } });
    // Money reads £1 240: the sign sits right before the number, with no gap between them.
    // It is part of the amount, not a .hud-label, because phones hide the labels.
    if (name === 'tanga') {
      const sign = h('b', { class: 'hud-sign', dataset: { label: name } });
      fields[name] = { value, label: sign, shown: store.getState().wallet[name] };
      return h('span', { class: `hud-item hud-${name}` }, iconEl, h('span', { class: 'hud-amount' }, sign, value));
    }
    const label = h('span', { class: 'hud-label', dataset: { label: name } });
    fields[name] = { value, label, shown: store.getState().wallet[name] };
    return h('span', { class: `hud-item hud-${name}` }, iconEl, value, label);
  };

  const status = h('span', { class: 'visually-hidden', role: 'status' });
  const root = h('aside', { class: 'xurjun' }, ...FIELDS.map(item), status);

  const setText = (name, v) => (fields[name].value.textContent = i18n.fmt(v));
  const relabel = () => {
    root.setAttribute('aria-label', i18n.t('hud.label'));
    for (const name of FIELDS) fields[name].label.textContent = i18n.t(`hud.${name}`);
  };

  let pointer = null;
  win.document?.addEventListener('pointerdown', (event) => {
    pointer = { x: event.clientX, y: event.clientY };
  });

  // After the count-up, so a reader hears one balance instead of every frame, and after
  // the reward toast that usually comes with it.
  // The sentence is cleared again soon after, so it never lingers next to the visible
  // numbers or outlives a language switch; clearing a polite region is not announced.
  let announceTimer = null;
  let silenceTimer = null;
  const announce = () => {
    clearTimeout(announceTimer);
    clearTimeout(silenceTimer);
    announceTimer = setTimeout(() => {
      status.textContent = i18n.t('hud.status', { tanga: i18n.fmt(fields.tanga.shown), bilim: i18n.fmt(fields.bilim.shown) });
      silenceTimer = setTimeout(() => (status.textContent = ''), SILENCE_MS);
    }, DURATION);
  };

  let bumpTimer = null;
  const animateTo = (name, target) => {
    const f = fields[name];
    const from = f.shown;
    f.shown = target;
    if (name === 'tanga' && target > from && !reduceMotion && win.document) {
      const start = pointer ?? { x: win.innerWidth / 2, y: win.innerHeight * 0.7 };
      flyCoins({ from: start, to: f.value.getBoundingClientRect() });
    }
    root.classList.add('is-bump');
    clearTimeout(bumpTimer);
    bumpTimer = setTimeout(() => root.classList.remove('is-bump'), DURATION);
    if (typeof win.requestAnimationFrame !== 'function' || reduceMotion || from === target) {
      setText(name, target);
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / DURATION);
      const eased = 1 - Math.pow(1 - t, 3);
      setText(name, Math.round(from + (target - from) * eased));
      if (t < 1 && f.shown === target) win.requestAnimationFrame(step);
    };
    win.requestAnimationFrame(step);
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.wallet === prev.wallet) return;
    let changed = false;
    for (const name of FIELDS) {
      if (state.wallet[name] === prev.wallet[name]) continue;
      animateTo(name, state.wallet[name]);
      changed = true;
    }
    if (changed) announce();
  });
  const unI18n = i18n.onChange(() => {
    status.textContent = '';
    relabel();
    for (const name of FIELDS) setText(name, fields[name].shown);
  });

  relabel();
  for (const name of FIELDS) setText(name, fields[name].shown);

  root.destroy = () => {
    unsubscribe();
    unI18n();
    clearTimeout(bumpTimer);
    clearTimeout(announceTimer);
    clearTimeout(silenceTimer);
  };
  return root;
}
