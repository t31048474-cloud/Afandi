// The bazaar is gone: skins and accessories are bought in the wardrobe at /wardrobe,
// and the old /shop address still leads there.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderWardrobe } from '../../src/views/wardrobe.js';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { bootstrap, legacyRedirect, NAV_ITEMS, ROUTES } from '../../src/main.js';
import { createCompassNav } from '../../src/ui/compass-nav.js';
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

function ctx(state = {}, lang = 'ru') {
  return {
    store: createStore({ ...initialState(), profile: PROFILE, ...state }),
    i18n: createI18n(dicts, lang),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(),
  };
}

beforeEach(() => (document.body.innerHTML = ''));

describe('the address', () => {
  test('the old shop address leads to the wardrobe, other addresses stay', () => {
    expect(legacyRedirect('/shop')).toBe('/wardrobe');
    expect(legacyRedirect('/shop/')).toBe('/wardrobe');
    expect(legacyRedirect('/me')).toBeNull();
    expect(legacyRedirect('/wardrobe')).toBeNull();
    expect(legacyRedirect('/')).toBeNull();
  });

  test('the compass and the routes know the wardrobe and no shop', () => {
    expect(NAV_ITEMS).toContainEqual({ id: 'gardirob', path: '/wardrobe', labelKey: 'nav.gardirob' });
    expect(NAV_ITEMS.some((item) => item.path === '/shop' || item.id === 'bozor')).toBe(false);
    expect(ROUTES.map((r) => r.path)).toContain('/wardrobe');
    expect(ROUTES.map((r) => r.path)).not.toContain('/shop');
  });

  test('the wardrobe route loads the wardrobe view', async () => {
    const module = await ROUTES.find((r) => r.path === '/wardrobe').load();
    expect(module.render).toBe(renderWardrobe);
  });

  test('the compass draws a hanger of its own for the wardrobe', () => {
    const nav = createCompassNav({ items: NAV_ITEMS, i18n: createI18n(dicts, 'ru'), navigate: vi.fn() });
    const svg = (id) => nav.querySelector(`[data-id="${id}"] svg`).innerHTML;
    expect(nav.querySelector('[data-id="gardirob"]').textContent).toBe('Гардероб');
    expect(svg('gardirob')).not.toBe(svg('yol'));
  });
});

describe('the words', () => {
  test('the wardrobe is named in every language', () => {
    expect([ru, uz, en, de].map((d) => d['nav.gardirob'])).toEqual(['Гардероб', 'Garderob', 'Wardrobe', 'Garderobe']);
  });

  test('no shown text says bazaar', () => {
    for (const [lang, dict] of Object.entries(dicts)) {
      const said = Object.entries(dict).filter(([, v]) => /базар|bozor|bazaar|basar/i.test([v].flat().join(' ')));
      expect([lang, said]).toEqual([lang, []]);
    }
  });
});

describe('the wardrobe page', () => {
  afterEach(() => unmountGarage());
  const card = (el, id) => el.querySelector(`[data-item="${id}"]`);

  test('lists the items with prices in pounds and asks before buying', async () => {
    const c = ctx({ wallet: { tanga: 600, bilim: 0 } });
    const el = await renderWardrobe(c);
    document.body.append(el);
    expect(el.className).toBe('view view-wardrobe');
    expect(el.querySelector('h1').textContent).toBe(ru['nav.gardirob']);
    expect(el.querySelectorAll('.ware[data-item]')).toHaveLength(26);
    expect(card(el, 'afandi').querySelector('button').textContent).toBe(ru['shop.buy'].replace('{price}', '£500'));
    card(el, 'afandi').querySelector('button').click();
    const box = card(el, 'afandi').querySelector('.ware-confirm');
    expect(box.textContent).toContain(ru['shop.confirm'].replace('{name}', 'Классический Афанди').replace('{price}', '£500'));
    expect(document.activeElement.dataset.action).toBe('buy-no');
    box.querySelector('[data-action="buy-yes"]').click();
    expect(c.store.getState().wallet.tanga).toBe(100);
    expect(c.store.getState().inventory.skins).toContain('afandi');
  });

  test('the garage sends a pupil trying something on to the wardrobe', async () => {
    const el = await renderGarage(ctx());
    el.querySelector('[data-item="kiber"]').click();
    const link = el.querySelector('.garage-preview a');
    expect(link.getAttribute('href')).toBe('/wardrobe');
    expect(link.textContent).toBe(ru['garage.toShop']);
  });
});

describe('through the app', () => {
  let app;
  const start = async (state) => {
    localStorage.clear();
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState({}, '', '/shop');
    app = await bootstrap();
  };
  afterEach(() => app?.router.stop());

  test('/shop opens the wardrobe', async () => {
    await start({ ...initialState(), profile: PROFILE });
    expect(window.location.pathname).toBe('/wardrobe');
    expect(document.querySelector('#outlet .view-wardrobe')).not.toBeNull();
    expect(document.querySelector('.compass-item[data-id="gardirob"]').getAttribute('aria-current')).toBe('page');
  });

  test('/shop without a profile asks for the name first and then goes on to the wardrobe', async () => {
    await start(null);
    expect(window.location.pathname).toBe('/start');
    expect(window.location.search).toBe('?next=%2Fwardrobe');
  });
});
