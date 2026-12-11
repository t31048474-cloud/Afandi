import { test, expect } from 'vitest';
import { createXurjunHud } from '../../src/ui/xurjun-hud.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const noRaf = { requestAnimationFrame: undefined, matchMedia: undefined };

function setup() {
  const store = createStore({ ...initialState(), wallet: { tanga: 1240, bilim: 300 } });
  const i18n = createI18n({ ru, uz }, 'ru');
  const hud = createXurjunHud({ store, i18n, win: noRaf });
  const field = (name) => hud.querySelector(`[data-field="${name}"]`).textContent;
  const label = (name) => hud.querySelector(`[data-label="${name}"]`).textContent;
  return { store, i18n, hud, field, label };
}

test('shows formatted balances with a status line for screen readers', () => {
  const { hud, field } = setup();
  expect(hud.hasAttribute('aria-live')).toBe(false);
  expect(hud.querySelector('[role="status"]')).not.toBeNull();
  expect(field('tanga')).toBe('1 240');
  expect(field('bilim')).toBe('300');
});

test('updates when the wallet changes (instantly without rAF)', () => {
  const { store, field } = setup();
  store.setState({ wallet: { tanga: 1270, bilim: 300 } });
  expect(field('tanga')).toBe('1 270');
});

test('relabels on language change', () => {
  const { i18n, label } = setup();
  expect(label('tanga')).toBe('£');
  expect(label('bilim')).toBe('билим');
  i18n.setLang('uz');
  expect(label('tanga')).toBe('£');
  expect(label('bilim')).toBe('bilim');
});

test('destroy unsubscribes from the store', () => {
  const { store, hud, field } = setup();
  hud.destroy();
  store.setState({ wallet: { tanga: 5, bilim: 0 } });
  expect(field('tanga')).toBe('1 240');
});
