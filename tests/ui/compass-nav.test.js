import { test, expect, vi, beforeEach } from 'vitest';
import { createCompassNav } from '../../src/ui/compass-nav.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const items = [
  { id: 'yol', path: '/', labelKey: 'nav.yol' },
  { id: 'fanlar', path: '/subjects', labelKey: 'nav.fanlar', match: ['/s'] },
  { id: 'oyin', path: '/play', labelKey: 'nav.oyin' },
  { id: 'garaj', path: '/garage', labelKey: 'nav.garaj' },
  { id: 'gardirob', path: '/wardrobe', labelKey: 'nav.gardirob' },
  { id: 'men', path: '/me', labelKey: 'nav.men' },
];

const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

function setup() {
  document.body.innerHTML = '';
  const navigate = vi.fn();
  const nav = createCompassNav({ items, i18n: createI18n({ ru, uz }, 'ru'), navigate });
  document.body.append(nav);
  const trigger = nav.querySelector('button[aria-expanded]');
  const menuitems = () => [...nav.querySelectorAll('[role="menuitem"]')];
  return { nav, navigate, trigger, menuitems };
}

beforeEach(() => (document.body.innerHTML = ''));

test('trigger opens the fan with six items and focuses the first', () => {
  const { trigger, menuitems } = setup();
  trigger.click();
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(menuitems()).toHaveLength(6);
  expect(document.activeElement).toBe(menuitems()[0]);
});

test('arrow keys move a roving tabindex; Home/End jump', () => {
  const { trigger, menuitems } = setup();
  trigger.click();
  key(document.activeElement, 'ArrowRight');
  key(document.activeElement, 'ArrowRight');
  expect(document.activeElement).toBe(menuitems()[2]);
  expect(menuitems().map((m) => m.getAttribute('tabindex'))).toEqual(['-1', '-1', '0', '-1', '-1', '-1']);
  key(document.activeElement, 'End');
  expect(document.activeElement).toBe(menuitems()[5]);
  key(document.activeElement, 'ArrowLeft');
  expect(document.activeElement).toBe(menuitems()[4]);
  key(document.activeElement, 'Home');
  expect(document.activeElement).toBe(menuitems()[0]);
});

test('Enter on an item navigates and closes', () => {
  const { trigger, menuitems, navigate } = setup();
  trigger.click();
  menuitems()[4].focus();
  key(menuitems()[4], 'Enter');
  expect(navigate).toHaveBeenCalledWith('/wardrobe');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});

test('click on an item navigates too', () => {
  const { trigger, menuitems, navigate } = setup();
  trigger.click();
  menuitems()[1].click();
  expect(navigate).toHaveBeenCalledWith('/subjects');
});

test('Escape closes and returns focus to the trigger', () => {
  const { trigger, menuitems } = setup();
  trigger.click();
  key(menuitems()[0], 'Escape');
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger);
});

test('setActive marks the current page', () => {
  const { nav, menuitems } = setup();
  nav.setActive('/subjects');
  expect(menuitems()[1].getAttribute('aria-current')).toBe('page');
  expect(menuitems().filter((m) => m.hasAttribute('aria-current'))).toHaveLength(1);
  nav.setActive('/s/matematika');
  expect(menuitems()[1].getAttribute('aria-current')).toBe('page');
});
