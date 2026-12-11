// Radial "compass" navigation anchored to the bottom-right corner (thumb zone).
// Items fan out in a bow above the trigger; roving tabindex inside role="menu".
import { h } from './dom.js';

const BOW = 44;
const STEP = 56;
const MIN_STEP = 44;
const GAP = 12;
// Room kept for the trigger, the xurjun bar and a margin on short screens.
const RESERVED = 130;

const ICONS = {
  yol: '<path d="M4 20 10 4h4l6 16M8 13h8M6.5 17.5h11"/>',
  fanlar: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  oyin: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7 10.5v3M5.5 12h3"/><circle cx="16" cy="11" r="1"/><circle cx="18.5" cy="13.5" r="1"/>',
  kartalar: '<rect x="3" y="4" width="14" height="12" rx="2"/><path d="M7 20h12a2 2 0 0 0 2-2V8"/><path d="M7 10h6"/>',
  garaj: '<path d="M14.5 6.5a4 4 0 0 0 5 5L10 21l-3-3 9.5-9.5a4 4 0 0 0-2-2z"/>',
  // A coat hanger: the hook, then the shoulders and the bar.
  gardirob: '<path d="M10 6a2 2 0 1 1 2 2v1.5"/><path d="M12 9.5 3.4 16.2a1 1 0 0 0 .6 1.8h16a1 1 0 0 0 .6-1.8z"/>',
  men: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};

function icon(id) {
  const span = h('span', { class: 'compass-icon', aria: { hidden: 'true' } });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[id] ?? ICONS.yol}</svg>`;
  return span;
}

export function createCompassNav({ items, i18n, navigate, win = globalThis.window }) {
  let open = false;
  const n = items.length;

  const labels = [];
  const buttons = items.map((item, i) => {
    const label = h('span', { class: 'compass-label' }, i18n.t(item.labelKey));
    labels.push(label);
    const btn = h(
      'button',
      { type: 'button', role: 'menuitem', tabindex: i === 0 ? '0' : '-1', class: 'compass-item', dataset: { id: item.id } },
      icon(item.id),
      label,
    );
    btn.style.setProperty('--i', String(i));
    btn.addEventListener('click', () => activate(i));
    return btn;
  });

  const list = h('ul', { role: 'menu', class: 'compass-list', hidden: true }, ...buttons.map((b) => h('li', { role: 'none' }, b)));
  const trigger = h('button', { type: 'button', class: 'compass-trigger', aria: { expanded: 'false', haspopup: 'true' } });
  trigger.innerHTML =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 14.2 9.8 22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/></svg>';
  const nav = h('nav', { class: 'compass' }, list, trigger);

  // A gentle bow above the trigger: wide enough to read, every label always on screen.
  // Short viewports pack the items closer instead of pushing the top ones off the page.
  function layout() {
    const room = (win?.innerHeight ?? Infinity) - RESERVED;
    const step = Math.max(MIN_STEP, Math.min(STEP, Math.floor(room / n)));
    nav.classList.toggle('is-tight', step < STEP);
    buttons.forEach((btn, i) => {
      btn.style.setProperty('--x', `${-Math.round(Math.sin((i / (n - 1)) * Math.PI) * BOW)}px`);
      btn.style.setProperty('--y', `${-(step * (n - i) + GAP)}px`);
    });
  }

  function setFocus(i) {
    const idx = (i + n) % n;
    buttons.forEach((b, j) => b.setAttribute('tabindex', j === idx ? '0' : '-1'));
    buttons[idx].focus();
  }

  function openMenu() {
    layout();
    open = true;
    list.hidden = false;
    nav.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-label', i18n.t('nav.close'));
    setFocus(0);
  }

  function close({ focusTrigger = true } = {}) {
    open = false;
    list.hidden = true;
    nav.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-label', i18n.t('nav.open'));
    if (focusTrigger) trigger.focus();
  }

  function activate(i) {
    close({ focusTrigger: false });
    navigate(items[i].path);
  }

  trigger.addEventListener('click', () => (open ? close() : openMenu()));
  win?.addEventListener?.('resize', () => open && layout());

  list.addEventListener('keydown', (event) => {
    const idx = buttons.indexOf(event.target);
    if (idx < 0) return;
    const keys = {
      ArrowRight: () => setFocus(idx + 1),
      ArrowDown: () => setFocus(idx + 1),
      ArrowLeft: () => setFocus(idx - 1),
      ArrowUp: () => setFocus(idx - 1),
      Home: () => setFocus(0),
      End: () => setFocus(n - 1),
      Escape: () => close(),
      Enter: () => activate(idx),
      ' ': () => activate(idx),
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  });

  document.addEventListener('click', (event) => {
    if (open && !nav.contains(event.target)) close({ focusTrigger: false });
  });

  const relabel = () => {
    nav.setAttribute('aria-label', i18n.t('nav.label'));
    trigger.setAttribute('aria-label', i18n.t(open ? 'nav.close' : 'nav.open'));
    labels.forEach((label, i) => (label.textContent = i18n.t(items[i].labelKey)));
  };
  i18n.onChange(relabel);
  relabel();
  layout();

  nav.setActive = (path) => {
    let best = -1;
    let bestLen = -1;
    items.forEach((item, i) => {
      const prefixes = [item.path, ...(item.match ?? [])];
      for (const p of prefixes) {
        const hit = p === '/' ? path === '/' : path === p || path.startsWith(p + '/');
        if (hit && p.length > bestLen) {
          best = i;
          bestLen = p.length;
        }
      }
    });
    buttons.forEach((b, i) => (i === best ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  };

  return nav;
}
