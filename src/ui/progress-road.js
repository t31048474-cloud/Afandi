// Vertical road down the side of a lesson. The donkey walks to the active stop;
// pressing it is the "next" action.
import { h } from './dom.js';
import { DONKEY_MARK } from './donkey-mark.js';

export function createProgressRoad({ stops, onJump, nextLabel, label }) {
  let active = 0;
  const last = stops.length - 1;

  const items = stops.map((stop, i) => {
    const btn = h('button', { type: 'button', class: 'road-stop' }, h('span', { class: 'road-stop-label' }, stop.label));
    btn.addEventListener('click', () => onJump(i));
    return h('li', null, btn);
  });

  const marker = h('button', { type: 'button', class: 'road-marker', aria: { label: nextLabel } });
  marker.innerHTML = DONKEY_MARK;
  marker.addEventListener('click', () => {
    if (active < last) onJump(active + 1);
  });

  const root = h(
    'nav',
    { class: 'road', aria: { label: label ?? nextLabel } },
    h('ol', { class: 'road-stops' }, ...items),
    marker,
  );

  root.setActive = (index) => {
    active = Math.max(0, Math.min(last, index));
    root.dataset.active = String(active);
    root.style.setProperty('--progress', last > 0 ? String(active / last) : '0');
    items.forEach((li, i) => {
      li.classList.toggle('is-active', i === active);
      li.classList.toggle('is-past', i < active);
    });
    // aria-disabled, not disabled: the button keeps its focus at the last stop.
    marker.setAttribute('aria-disabled', String(active >= last));
  };
  root.setActive(0);
  return root;
}
