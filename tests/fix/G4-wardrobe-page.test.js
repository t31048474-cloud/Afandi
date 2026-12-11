// Fix round G4: the wardrobe page. i18n-a11y M11 — every skin and accessory can be tried on the
// mirror donkey from its card with the keyboard, not only by tapping a hanger in 3D, and each
// Try on button is named after its item. The prices test guards behaviour that was already right
// (visual M10's price part needed no change): i18n.money everywhere, the buy button too.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render as renderWardrobe, unmount as unmountWardrobe } from '../../src/views/wardrobe.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import { SKINS, ACCESSORIES } from '../../src/economy/catalog.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const PROFILE = { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 };

function ctx({ state = {}, query = '', world, lang = 'ru' } = {}) {
  return {
    store: createStore({ ...initialState(), profile: PROFILE, ...state }),
    i18n: createI18n(dicts, lang),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(query),
    ...(world ? { world } : {}),
  };
}
const fakeWorld = () => ({ call: vi.fn(), onSettled: () => () => {} });
const card = (el, id) => el.querySelector(`[data-item="${id}"]`);
const tryButton = (el, id) => card(el, id)?.querySelector('[data-action="try-on"]') ?? null;
const tries = (world) => world.call.mock.calls.filter(([method]) => method === 'tryOn').map(([, id]) => id);

beforeEach(() => {
  document.body.innerHTML = '';
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  unmountWardrobe();
  delete Element.prototype.scrollIntoView;
});

describe('try on from the card', () => {
  test('every skin and accessory not worn has a Try on button, after its main button', () => {
    const el = renderWardrobe(ctx({ world: fakeWorld() }));
    document.body.append(el);
    for (const item of [...SKINS, ...ACCESSORIES]) {
      const button = tryButton(el, item.id);
      const all = card(el, item.id).querySelectorAll('[data-action="try-on"]');
      if (item.id === 'oddiy') {
        expect(all, 'the worn skin').toHaveLength(0);
        continue;
      }
      expect(all, item.id).toHaveLength(1);
      expect(button.tagName).toBe('BUTTON');
      expect(button.type).toBe('button');
      expect(button.disabled).toBe(false);
      expect(button.textContent).toBe(ru['shop.tryOn']);
      expect(button.getAttribute('aria-pressed')).toBe('false');
      // The card's own action (buy, equip) stays its first button.
      expect(card(el, item.id).querySelector('button')).not.toBe(button);
    }
  });

  test('a worn accessory has no Try on button; the other one for that slot keeps its own', () => {
    const inventory = { ...initialState().inventory, accessories: ['doppi'], equipped: { skin: 'oddiy', back: null, head: 'doppi' } };
    const el = renderWardrobe(ctx({ world: fakeWorld(), state: { inventory } }));
    document.body.append(el);
    expect(card(el, 'doppi').querySelectorAll('[data-action="try-on"]')).toHaveLength(0);
    expect(card(el, 'kozoynak').querySelectorAll('[data-action="try-on"]')).toHaveLength(1);
  });

  // The name a screen reader reads: the text of each element aria-labelledby points to, without
  // what is aria-hidden (the tick).
  const nameOf = (button) =>
    button
      .getAttribute('aria-labelledby')
      .split(' ')
      .map((id) => {
        const node = document.getElementById(id).cloneNode(true);
        node.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
        return node.textContent.trim();
      })
      .join(' ');
  test('each Try on button is named after its item, pressed or not', () => {
    const el = renderWardrobe(ctx({ world: fakeWorld(), query: 'item=shrek' }));
    document.body.append(el);
    const buttons = [...el.querySelectorAll('[data-action="try-on"]')];
    expect(new Set(buttons.map(nameOf)).size).toBe(buttons.length);
    expect(new Set(buttons.map((b) => b.id)).size).toBe(buttons.length);
    for (const item of [SKINS.find((s) => s.id === 'shrek'), ACCESSORIES.find((a) => a.id === 'doppi')]) {
      const button = tryButton(el, item.id);
      expect(button.getAttribute('aria-labelledby').split(' ')).toEqual([button.id, `ware-name-${item.id}`]);
      expect(nameOf(button)).toBe(`${ru['shop.tryOn']} ${item.name.ru}`);
    }
    expect(tryButton(el, 'shrek').getAttribute('aria-pressed')).toBe('true');
  });

  test('pressing it dresses the mirror donkey, keeps the focus there, and a second press takes it off', () => {
    const world = fakeWorld();
    const el = renderWardrobe(ctx({ world }));
    document.body.append(el);
    world.call.mockClear();

    tryButton(el, 'shrek').click();
    expect(tries(world)).toEqual(['shrek']);
    expect(tryButton(el, 'shrek').getAttribute('aria-pressed')).toBe('true');
    expect(document.activeElement).toBe(tryButton(el, 'shrek'));
    // Seen too, not only announced: the full outline and a tick kept out of the name.
    expect(tryButton(el, 'shrek').classList.contains('btn-quiet')).toBe(false);
    expect(tryButton(el, 'shrek').querySelector('[aria-hidden="true"]').textContent).toBe('✓');
    expect(tryButton(el, 'doppi').classList.contains('btn-quiet')).toBe(true);

    tryButton(el, 'doppi').click();
    expect(tries(world)).toEqual(['shrek', 'doppi']);
    expect(tryButton(el, 'shrek').getAttribute('aria-pressed')).toBe('false');
    expect(tryButton(el, 'doppi').getAttribute('aria-pressed')).toBe('true');

    tryButton(el, 'doppi').click();
    expect(tries(world)).toEqual(['shrek', 'doppi', null]);
    expect(tryButton(el, 'doppi').getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(tryButton(el, 'doppi'));
  });

  test('an item asked for with ?item= shows as being tried on', () => {
    const el = renderWardrobe(ctx({ world: fakeWorld(), query: 'item=kiber' }));
    document.body.append(el);
    expect(tryButton(el, 'kiber').getAttribute('aria-pressed')).toBe('true');
    expect(tryButton(el, 'shrek').getAttribute('aria-pressed')).toBe('false');
  });

  test('putting something on ends the try-on', () => {
    const world = fakeWorld();
    const inventory = { ...initialState().inventory, skins: ['oddiy', 'afandi'] };
    const el = renderWardrobe(ctx({ world, state: { inventory } }));
    document.body.append(el);
    tryButton(el, 'shrek').click();
    card(el, 'afandi').querySelector('button').click(); // equip
    expect(tryButton(el, 'afandi')).toBeNull(); // worn now
    expect(tryButton(el, 'shrek').getAttribute('aria-pressed')).toBe('false');
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: null });
  });

  test('without the world there is no donkey to try on, so no button', () => {
    const el = renderWardrobe(ctx());
    expect(el.querySelector('[data-action="try-on"]')).toBeNull();
  });

  test('the label is in all four languages', () => {
    expect([ru, uz, en, de].map((d) => d['shop.tryOn'])).toEqual(['Примерить', 'Kiyib koʻrish', 'Try on', 'Anprobieren']);
    for (const lang of Object.keys(dicts)) {
      const el = renderWardrobe(ctx({ world: fakeWorld(), lang }));
      expect(tryButton(el, 'shrek').textContent, lang).toBe(dicts[lang]['shop.tryOn']);
    }
  });
});

describe('prices', () => {
  test.each(['ru', 'uz', 'en', 'de'])('%s: the buy button and the confirmation use i18n.money', (lang) => {
    const c = ctx({ lang, state: { wallet: { tanga: 5000, bilim: 0 } } });
    const el = renderWardrobe(c);
    document.body.append(el);
    const money = c.i18n.money(1200);
    expect(money).toMatch(/^£1\D200$/);
    const buy = card(el, 'ia').querySelector('button');
    expect(buy.textContent).toBe(dicts[lang]['shop.buy'].replace('{price}', money));
    buy.click();
    expect(card(el, 'ia').querySelector('.ware-confirm p').textContent).toContain(money);
  });
});
