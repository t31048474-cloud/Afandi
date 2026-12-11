// Money is shown in pounds: £ before the number, grouped the way the language groups it.
// The stored field is still called tanga; only what the pupil reads changes.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { render as renderShop } from '../../src/views/wardrobe.js';
import { render as renderMe } from '../../src/views/me.js';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { createXurjunHud } from '../../src/ui/xurjun-hud.js';
import { SKINS, ACCESSORIES } from '../../src/economy/catalog.js';
import { PRICES } from '../../src/economy/rules.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const TANGA = /танга|tanga/i;
const index = { subject: 'matematika', topics: [] };
const catalog = { subjects: [], stages: {} };

function ctx(state = {}, lang = 'ru') {
  const store = createStore({ ...initialState(), profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 }, ...state });
  return {
    store,
    i18n: createI18n(dicts, lang),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(),
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => ({}) },
  };
}

beforeEach(() => (document.body.innerHTML = ''));

test('no shown text says tanga', () => {
  for (const [lang, dict] of Object.entries(dicts)) {
    const said = Object.values(dict).flat().filter((v) => TANGA.test(v.replace(/\{\w+\}/g, '')));
    expect([lang, said]).toEqual([lang, []]);
  }
  const items = [...SKINS, ...ACCESSORIES].filter((item) => [...Object.values(item.name), ...Object.values(item.about)].some((text) => TANGA.test(text)));
  expect(items.map((item) => item.id)).toEqual([]);
});

test('money puts the pound sign before the language number', () => {
  expect(createI18n(dicts, 'en').money(1240)).toBe('£1,240');
  expect(createI18n(dicts, 'de').money(1240)).toBe('£1.240');
  expect(createI18n(dicts, 'ru').money(1240)).toBe('£1 240');
  expect(createI18n(dicts, 'uz').money(20)).toBe('£20');
  expect(createI18n(dicts, 'ru').money(-800)).toBe('−£800');
  expect(createI18n(dicts, 'en').money(0)).toBe('£0');
});

test('every amount placeholder is written after a pound sign, and a price arrives as money', () => {
  for (const [lang, dict] of Object.entries(dicts)) {
    for (const [key, value] of Object.entries(dict)) {
      if (typeof value !== 'string') continue;
      if (value.includes('{tanga}')) expect([lang, key, value.includes('£{tanga}')]).toEqual([lang, key, true]);
      // {price} is filled with i18n.money, so its template must not add a second £.
      if (value.includes('{price}')) expect([lang, key, value.includes('£')]).toEqual([lang, key, false]);
    }
  }
});

test('the reward toast, the game result and the arava read in pounds', () => {
  expect(ru['toast.reward'].replace('{tanga}', '20').replace('{bilim}', '10')).toBe('+£20 · +10 билим');
  expect(en['toast.reward'].replace('{tanga}', '20').replace('{bilim}', '10')).toBe('+£20 · +10 bilim');
  for (const dict of Object.values(dicts)) expect(dict['play.earned'].replace('{n}', '20')).toBe('+£20');
  expect(ru['play.capped']).toContain('£300');
  expect(ACCESSORIES.find((a) => a.id === 'arava').about.en).toContain('×1.5 pounds');
});

describe('HUD', () => {
  const noRaf = { requestAnimationFrame: undefined, matchMedia: undefined };
  const setup = (lang) => {
    const store = createStore({ ...initialState(), wallet: { tanga: 1240, bilim: 300 } });
    const i18n = createI18n(dicts, lang);
    return { store, i18n, hud: createXurjunHud({ store, i18n, win: noRaf }) };
  };
  afterEach(() => vi.useRealTimers());

  test('the tanga field is labelled £, and the sign comes before the number', () => {
    const { hud } = setup('en');
    const label = hud.querySelector('[data-label="tanga"]');
    const value = hud.querySelector('[data-field="tanga"]');
    expect(label.textContent).toBe('£');
    expect(value.textContent).toBe('1,240');
    expect(label.compareDocumentPosition(value) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hud.querySelector('.hud-tanga').textContent).toContain('£1,240');
    expect(hud.querySelector('[data-label="bilim"]').textContent).toBe('bilim');
  });

  // Phones are a main target, and narrow-screen rules hide the small HUD labels there.
  // The £ is part of the amount, so no narrow-screen rule may hide it or a box around it.
  test('no narrow-screen rule hides the pound sign', () => {
    const hidden = [];
    for (const file of readdirSync('src/styles').filter((name) => name.endsWith('.css'))) {
      const css = readFileSync(`src/styles/${file}`, 'utf8');
      const media = /@media[^{]*max-width[^{]*\{/g;
      for (let m; (m = media.exec(css)); ) {
        let depth = 1;
        let i = media.lastIndex;
        for (; depth && i < css.length; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
        for (const [, selectors, body] of css.slice(media.lastIndex, i - 1).matchAll(/([^{}]+)\{([^}]*)\}/g)) {
          if (/display:\s*none/.test(body)) hidden.push(...selectors.split(',').map((s) => s.trim()));
        }
      }
    }
    const hides = (el) => hidden.filter((selector) => {
      try {
        return Boolean(el.closest(selector));
      } catch {
        return false; // a pseudo-element selector cannot match an element
      }
    });
    const { hud, i18n } = setup('ru');
    // The parser works: the bilim word is one of the labels phones drop.
    expect(hides(hud.querySelector('[data-label="bilim"]'))).not.toEqual([]);
    expect(hides(hud.querySelector('[data-label="tanga"]'))).toEqual([]);
    expect(hides(hud.querySelector('[data-field="tanga"]'))).toEqual([]);
    expect(hud.querySelector('.hud-tanga').textContent).toBe(i18n.money(1240));
  });

  test('the spoken balance names pounds', () => {
    vi.useFakeTimers();
    const { store, hud } = setup('de');
    store.setState({ wallet: { tanga: 1300, bilim: 300 } });
    vi.advanceTimersByTime(700);
    expect(hud.querySelector('[role="status"]').textContent).toBe('Im Xurjun: £1.300, 300 Bilim');
    hud.destroy();
  });
});

describe('prices and amounts', () => {
  afterEach(() => unmountGarage());
  const money = (tanga) => ({ wallet: { tanga, bilim: 0 } });

  test('shop prices, the buy question and the shortfall are in pounds', async () => {
    const c = ctx(money(1300), 'en');
    const el = await renderShop(c);
    document.body.append(el);
    const card = (id) => el.querySelector(`[data-item="${id}"]`);
    expect(card('ia').querySelector('button').textContent).toBe('Buy for £1,200');
    expect(card('kiber').querySelector('.ware-note').textContent).toBe('You need £1,700 more');
    expect(el.querySelector('[data-action="freeze"]').textContent).toBe(`Buy for £${PRICES.streakFreeze}`);
    card('ia').querySelector('button').click();
    expect(card('ia').querySelector('.ware-confirm').textContent).toContain('Buy Eeyore for £1,200?');
  });

  test('garage chips and the rename price are in pounds', async () => {
    const c = ctx({ profile: { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1, renames: 1 } }, 'ru');
    const el = await renderGarage(c);
    expect(el.querySelector('[data-item="ia"] .chip-price').textContent).toBe('£1 200');
    expect(el.textContent).toContain(ru['garage.renamePrice'].replace('{price}', `£${PRICES.rename}`));
  });

  test('the profile history says +£ and −£', async () => {
    const events = [
      { id: 'theory:a', type: 'theory', source: 'a', tanga: 10, bilim: 10, at: 1 },
      { id: 'buy:x', type: 'buy', source: 'ia', tanga: -1200, bilim: 0, at: 2 },
    ];
    const el = await renderMe(ctx({ events }, 'en'));
    const [spent, earned] = el.querySelectorAll('.history li b');
    expect(spent.textContent).toBe('−£1,200');
    expect(earned.textContent).toBe('+£10');
  });

  test('the backup question names the balance in pounds', async () => {
    const c = ctx(money(1240), 'de');
    const el = await renderMe(c);
    document.body.append(el);
    const input = el.querySelector('#restore');
    const file = JSON.stringify({ ...initialState(), profile: { playerName: 'Zara', donkeyName: 'Esel', grade: 8, createdAt: 2 }, wallet: { tanga: 50, bilim: 0 } });
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => file }] });
    input.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 0));
    const what = el.querySelector('#import-what').textContent;
    expect(what).toContain('£1.240');
    expect(what).toContain('£50');
  });
});
