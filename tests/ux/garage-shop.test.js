// The garage is the only shop: no wardrobe, no bazaar. Old /shop and /wardrobe links land in
// the garage (on the item they named), the compass has no wardrobe or subjects item, the way
// back to the façade is called "Exit", and no sign-up stands in front of any page.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { bootstrap, legacyRedirect, NAV_ITEMS, ROUTES } from '../../src/main.js';
import { STORAGE_KEY } from '../../src/store/persist.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const PROFILE = { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 };

function ctx(state = {}, query = '') {
  return {
    store: createStore({ ...initialState(), profile: PROFILE, ...state }),
    i18n: createI18n(dicts, 'ru'),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(query),
  };
}

beforeEach(() => (document.body.innerHTML = ''));

describe('the address', () => {
  test('old shop and wardrobe addresses lead to the garage with their query; the sign-up to the profile', () => {
    expect(legacyRedirect('/shop')).toBe('/garage');
    expect(legacyRedirect('/wardrobe')).toBe('/garage');
    expect(legacyRedirect('/wardrobe/?item=kiber')).toBe('/garage?item=kiber');
    expect(legacyRedirect('/start?next=%2Fsubjects')).toBe('/me');
    expect(legacyRedirect('/me')).toBeNull();
    expect(legacyRedirect('/garage')).toBeNull();
  });

  test('the compass: exit, game, cards, garage, profile — no wardrobe, no subjects', () => {
    expect(NAV_ITEMS.map((item) => item.id)).toEqual(['yol', 'oyin', 'kartalar', 'garaj', 'men']);
    expect(NAV_ITEMS.find((item) => item.id === 'yol').path).toBe('/');
    expect([ru, uz, en, de].map((d) => d['nav.yol'])).toEqual(['Выход', 'Chiqish', 'Exit', 'Ausgang']);
  });

  test('the routes: no wardrobe and no sign-up, a game page per subject', () => {
    const paths = ROUTES.map((r) => r.path);
    expect(paths).not.toContain('/wardrobe');
    expect(paths).not.toContain('/start');
    expect(paths).toContain('/play/:subject');
  });

  test('no shown text says bazaar', () => {
    for (const [lang, dict] of Object.entries(dicts)) {
      const said = Object.entries(dict).filter(([, v]) => /базар|bozor|bazaar|basar/i.test([v].flat().join(' ')));
      expect([lang, said]).toEqual([lang, []]);
    }
  });
});

describe('the garage shop', () => {
  afterEach(() => unmountGarage());
  const card = (el, id) => el.querySelector(`[data-item="${id}"]`);

  test('lists every item with its price in pounds and asks before buying; a bought skin goes on', async () => {
    const c = ctx({ wallet: { tanga: 600, bilim: 0 } });
    const el = await renderGarage(c);
    document.body.append(el);
    expect(el.querySelector('h1').textContent).toBe(ru['nav.garaj']);
    expect(el.querySelectorAll('.ware[data-item]')).toHaveLength(26);
    const buy = card(el, 'afandi').querySelector('[data-action="buy"]');
    expect(buy.textContent).toBe(ru['shop.buy'].replace('{price}', '£500'));
    buy.click();
    const box = card(el, 'afandi').querySelector('.ware-confirm');
    expect(box.textContent).toContain(ru['shop.confirm'].replace('{name}', 'Классический Афанди').replace('{price}', '£500'));
    expect(document.activeElement.dataset.action).toBe('buy-no');
    box.querySelector('[data-action="buy-yes"]').click();
    const state = c.store.getState();
    expect(state.wallet.tanga).toBe(100);
    expect(state.inventory.skins).toContain('afandi');
    expect(state.inventory.equipped.skin).toBe('afandi');
  });

  test('an item not bought can be tried on, and the try-on taken off again', async () => {
    const looks = [];
    const c = ctx();
    c.world = { call: (method, look) => method === 'setLook' && looks.push(look) };
    const el = await renderGarage(c);
    card(el, 'kiber').querySelector('[data-action="try-on"]').click();
    expect(looks.at(-1).skin).toBe('kiber');
    expect(el.querySelector('.garage-preview').textContent).toContain('Кибер');
    el.querySelector('[data-action="stop-try"]').click();
    expect(looks.at(-1).skin).toBe('oddiy');
    expect(el.querySelector('.garage-preview')).toBeNull();
  });

  test('too few pounds: the buy button is off and says how many are missing', async () => {
    const c = ctx({ wallet: { tanga: 100, bilim: 0 } });
    const el = await renderGarage(c);
    const box = card(el, 'kiber');
    expect(box.querySelector('[data-action="buy"]').disabled).toBe(true);
    expect(box.querySelector('.ware-note').textContent).toBe(ru['shop.needTanga'].replace('{n}', c.i18n.fmt(2900)));
  });

  test('the streak freeze is sold here too', async () => {
    const c = ctx({ wallet: { tanga: 500, bilim: 0 } });
    const el = await renderGarage(c);
    document.body.append(el);
    el.querySelector('[data-action="freeze"]').click();
    el.querySelector('.ware-freeze [data-action="buy-yes"]').click();
    expect(c.store.getState().inventory.freezes).toBe(1);
  });

  test('?item= opens on that item, tried on', async () => {
    const looks = [];
    const c = ctx({}, 'item=stich');
    c.world = { call: (method, look) => method === 'setLook' && looks.push(look) };
    const el = await renderGarage(c);
    expect(looks.at(-1).skin).toBe('stich');
    expect(card(el, 'stich').classList.contains('is-trying')).toBe(true);
  });

  test('nothing on the page mentions a wardrobe', async () => {
    const el = await renderGarage(ctx());
    expect(el.textContent).not.toMatch(/гардероб/i);
    expect(el.querySelector('a[href="/wardrobe"]')).toBeNull();
  });
});

describe('through the app', () => {
  let app;
  const start = async (path, state) => {
    localStorage.clear();
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState({}, '', path);
    app = await bootstrap();
  };
  afterEach(() => app?.router.stop());

  test('/shop opens the garage', async () => {
    await start('/shop', { ...initialState(), profile: PROFILE });
    expect(window.location.pathname).toBe('/garage');
    expect(document.querySelector('#outlet .view-garage')).not.toBeNull();
    expect(document.querySelector('.compass-item[data-id="garaj"]').getAttribute('aria-current')).toBe('page');
  });

  test('a first visit goes straight to the subjects: a profile is made, with no grade yet', async () => {
    await start('/subjects', null);
    expect(window.location.pathname).toBe('/subjects');
    const { profile } = app.store.getState();
    // Named in the language the site opened in (the browser's).
    expect(profile.donkeyName).toBe(app.i18n.t('garage.defaultName'));
    expect(profile.grade).toBeUndefined();
  });
});
