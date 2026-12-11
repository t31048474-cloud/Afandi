import { test, expect, beforeEach } from 'vitest';
import { createSettingsCorner, applyTheme, LANGS } from '../../src/ui/settings-corner.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

beforeEach(() => {
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = 'ru';
  document.body.innerHTML = '';
});

function setup(langs = ['uz', 'ru', 'en', 'de']) {
  const store = createStore(initialState());
  const i18n = createI18n({ ru, uz, en: ru, de: ru }, 'ru');
  const el = createSettingsCorner({ store, i18n, doc: document, langs });
  document.body.append(el);
  return { store, i18n, el };
}

test('the site offers four languages in a fixed order', () => {
  expect(LANGS).toEqual(['uz', 'ru', 'en', 'de']);
});

test('applyTheme sets or removes data-theme', () => {
  applyTheme('dark', document);
  expect(document.documentElement.dataset.theme).toBe('dark');
  applyTheme('auto', document);
  expect(document.documentElement.dataset.theme).toBeUndefined();
});

test('theme button cycles auto → light → dark → auto and persists in settings', () => {
  const { store, el } = setup();
  const btn = el.querySelector('[data-action="theme"]');
  btn.click();
  expect(store.getState().settings.theme).toBe('light');
  btn.click();
  expect(document.documentElement.dataset.theme).toBe('dark');
  btn.click();
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(store.getState().settings.theme).toBe('auto');
});

test('the language button shows the current code and opens a menu of every language', () => {
  const { el } = setup();
  const btn = el.querySelector('[data-action="lang"]');
  expect(btn.textContent).toBe('RU');
  expect(btn.getAttribute('aria-expanded')).toBe('false');
  btn.click();
  expect(btn.getAttribute('aria-expanded')).toBe('true');
  const items = [...el.querySelectorAll('[role="menuitemradio"]')];
  expect(items.map((i) => i.dataset.lang)).toEqual(['uz', 'ru', 'en', 'de']);
  expect(items.map((i) => i.textContent)).toEqual(['Oʻzbekcha', 'Русский', 'English', 'Deutsch']);
  expect(items[1].getAttribute('aria-checked')).toBe('true');
});

test('choosing a language switches store, i18n and <html lang>, then closes', () => {
  const { store, i18n, el } = setup();
  el.querySelector('[data-action="lang"]').click();
  el.querySelector('[data-lang="de"]').click();
  expect(store.getState().settings.lang).toBe('de');
  expect(i18n.lang).toBe('de');
  expect(document.documentElement.lang).toBe('de');
  expect(el.querySelector('[data-action="lang"]').textContent).toBe('DE');
  expect(el.querySelector('[data-action="lang"]').getAttribute('aria-expanded')).toBe('false');
});

test('Escape closes the menu and returns focus', () => {
  const { el } = setup();
  const btn = el.querySelector('[data-action="lang"]');
  btn.click();
  el.querySelector('[role="menu"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(btn.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(btn);
});

test('only languages with a dictionary are offered', () => {
  const { el } = setup(['uz', 'ru']);
  el.querySelector('[data-action="lang"]').click();
  expect(el.querySelectorAll('[role="menuitemradio"]')).toHaveLength(2);
});
