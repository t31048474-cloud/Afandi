// Top-left corner: theme cycle (auto → light → dark) and a language menu.
import { h, clear } from './dom.js';

const THEMES = ['auto', 'light', 'dark'];
export const LANGS = ['uz', 'ru', 'en', 'de'];

const ICONS = {
  auto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/></svg>',
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
};

export function applyTheme(theme, doc = document) {
  const root = doc.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
}

export function applyLang(lang, doc = document) {
  doc.documentElement.lang = lang;
}

export function setLanguage({ store, i18n, doc = document }, lang) {
  applyLang(lang, doc);
  store.setState((s) => ({ ...s, settings: { ...s.settings, lang } }));
  i18n.setLang(lang);
}

export function createSettingsCorner({ store, i18n, doc = document, langs = LANGS }) {
  const themeBtn = h('button', { type: 'button', class: 'corner-btn', dataset: { action: 'theme' } });
  const langBtn = h('button', { type: 'button', class: 'corner-btn corner-lang', dataset: { action: 'lang' }, aria: { haspopup: 'menu', expanded: 'false' } });
  const menu = h('div', { class: 'lang-menu', role: 'menu', hidden: true });
  const root = h('div', { class: 'settings-corner' }, themeBtn, h('div', { class: 'lang-wrap' }, langBtn, menu));
  let open = false;

  const patchSettings = (patch) => store.setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  function close({ focus = true } = {}) {
    open = false;
    menu.hidden = true;
    langBtn.setAttribute('aria-expanded', 'false');
    if (focus) langBtn.focus();
  }

  function drawMenu() {
    clear(menu);
    for (const lang of langs) {
      const item = h(
        'button',
        {
          type: 'button',
          role: 'menuitemradio',
          class: 'lang-item',
          lang,
          dataset: { lang },
          aria: { checked: String(i18n.lang === lang) },
          onclick: () => {
            close();
            if (i18n.lang !== lang) setLanguage({ store, i18n, doc }, lang);
          },
        },
        i18n.t(`lang.${lang}`),
      );
      menu.append(item);
    }
  }

  langBtn.addEventListener('click', () => {
    if (open) return close();
    open = true;
    drawMenu();
    menu.hidden = false;
    langBtn.setAttribute('aria-expanded', 'true');
    menu.querySelector('[aria-checked="true"]')?.focus();
  });

  menu.addEventListener('keydown', (event) => {
    const items = [...menu.querySelectorAll('[role="menuitemradio"]')];
    const i = items.indexOf(doc.activeElement);
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowDown') items[(i + 1) % items.length]?.focus();
    else if (event.key === 'ArrowUp') items[(i - 1 + items.length) % items.length]?.focus();
    else return;
    event.preventDefault();
  });

  doc.addEventListener('click', (event) => {
    if (open && !root.contains(event.target)) close({ focus: false });
  });

  const sync = () => {
    const { theme } = store.getState().settings;
    themeBtn.innerHTML = ICONS[theme] ?? ICONS.auto;
    themeBtn.setAttribute('aria-label', i18n.t(`theme.${theme}`));
    themeBtn.title = i18n.t(`theme.${theme}`);
    langBtn.textContent = i18n.lang.toUpperCase();
    langBtn.setAttribute('aria-label', `${i18n.t('lang.label')}: ${i18n.t(`lang.${i18n.lang}`)}`);
  };

  themeBtn.addEventListener('click', () => {
    const current = store.getState().settings.theme;
    const next = THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
    applyTheme(next, doc);
    patchSettings({ theme: next });
  });

  store.subscribe(sync);
  i18n.onChange(sync);
  sync();
  return root;
}
