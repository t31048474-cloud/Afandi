// Task 9: the garage and wardrobe pages talk to the world when there is one (ctx.world, from
// Task 6), and work exactly as before when there is none (no WebGL, tests).
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderWardrobe, unmount as unmountWardrobe } from '../../src/views/wardrobe.js';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const PROFILE = { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 };

function ctx({ state = {}, query = '', world } = {}) {
  return {
    store: createStore({ ...initialState(), profile: PROFILE, ...state }),
    i18n: createI18n(dicts, 'ru'),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(query),
    ...(world ? { world } : {}),
  };
}

// The world's call() and onSettled(); settle() stands for a camera flight that has arrived.
function fakeWorld() {
  const listeners = new Set();
  return {
    call: vi.fn(),
    onSettled: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    settle: () => [...listeners].forEach((fn) => fn({ scene: 'wardrobe', view: 'closet' })),
    listeners,
  };
}
const frames = (n = 3) => new Promise((resolve) => {
  const step = () => (n-- > 0 ? setTimeout(step, 20) : resolve());
  step();
});

let scrolled;
beforeEach(() => {
  document.body.innerHTML = '';
  scrolled = [];
  Element.prototype.scrollIntoView = vi.fn(function () {
    scrolled.push(this);
  });
});
afterEach(() => {
  unmountGarage();
  unmountWardrobe();
  delete Element.prototype.scrollIntoView;
});

describe('the garage page with the world', () => {
  test('makes no canvas of its own and shows the worn look on the world donkey', async () => {
    const world = fakeWorld();
    const c = ctx({ world });
    const el = await renderGarage(c);
    expect(el.querySelector('.garage-stage')).toBeNull();
    expect(el.querySelector('canvas')).toBeNull();
    expect(world.call).toHaveBeenCalledWith('setLook', { skin: 'oddiy', back: null, head: null });
  });

  test('equipping and trying on dress the world donkey; leaving takes the preview off', async () => {
    const world = fakeWorld();
    const c = ctx({ world, state: { inventory: { ...initialState().inventory, skins: ['oddiy', 'afandi'] } } });
    const el = await renderGarage(c);
    document.body.append(el);

    el.querySelector('[data-item="afandi"]').click();
    expect(c.store.getState().inventory.equipped.skin).toBe('afandi');
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: null });

    el.querySelector('[data-item="doppi"]').click(); // not owned: a preview
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: 'doppi' });

    unmountGarage();
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: null });
  });

  test('without the world the page keeps its own stage box', async () => {
    const el = await renderGarage(ctx());
    expect(el.querySelector('.garage-stage')).not.toBeNull();
  });
});

describe('the wardrobe page and the 3D wardrobe', () => {
  test('?item= tries it on the mirror donkey and, once the camera has arrived, scrolls to its card', async () => {
    const world = fakeWorld();
    const el = renderWardrobe(ctx({ world, query: 'item=shrek' }));
    document.body.append(el);
    await frames();
    expect(world.call).toHaveBeenCalledWith('tryOn', 'shrek');
    expect(world.call).not.toHaveBeenCalledWith('tryOn', null);
    // The docked page takes its size when the flight settles; scrolling earlier would miss.
    expect(scrolled).toEqual([]);
    world.settle();
    await frames();
    expect(scrolled).toEqual([el.querySelector('[data-item="shrek"]')]);
    world.settle();
    await frames();
    expect(scrolled).toHaveLength(1); // only the first arrival scrolls
  });

  test('a world without onSettled gets the scroll once the page is shown', async () => {
    const world = { call: vi.fn() };
    const el = renderWardrobe(ctx({ world, query: 'item=shrek' }));
    document.body.append(el);
    await frames();
    expect(scrolled).toEqual([el.querySelector('[data-item="shrek"]')]);
  });

  test('leaving the page stops waiting for the camera', async () => {
    const world = fakeWorld();
    const el = renderWardrobe(ctx({ world, query: 'item=shrek' }));
    document.body.append(el);
    expect(world.listeners.size).toBe(1);
    unmountWardrobe();
    expect(world.listeners.size).toBe(0);
  });

  test('an accessory works the same way', async () => {
    const world = fakeWorld();
    const el = renderWardrobe(ctx({ world, query: 'item=raketa' }));
    document.body.append(el);
    await frames();
    world.settle();
    await frames();
    expect(scrolled[0]?.dataset.item).toBe('raketa');
    expect(world.call).toHaveBeenCalledWith('tryOn', 'raketa');
  });

  test('without an item, or with an unknown one, the mirror shows what is worn', async () => {
    for (const query of ['', 'item=no-such-thing']) {
      const world = fakeWorld();
      const el = renderWardrobe(ctx({ world, query }));
      document.body.append(el);
      await frames();
      world.settle();
      await frames();
      expect(world.call.mock.calls.filter(([method]) => method === 'tryOn')).not.toHaveLength(0);
      expect(world.call.mock.calls.filter(([method]) => method === 'tryOn').every(([, id]) => id === null)).toBe(true);
      expect(scrolled).toEqual([]);
      el.remove();
    }
  });

  test('the card is scrolled to by the app scroller when there is one, with or without the world', async () => {
    for (const world of [undefined, fakeWorld()]) {
      const c = ctx({ query: 'item=ia', world });
      c.scrollToEl = vi.fn();
      const el = renderWardrobe(c);
      document.body.append(el);
      await frames();
      world?.settle();
      await frames();
      expect(c.scrollToEl).toHaveBeenCalledWith(el.querySelector('[data-item="ia"]'));
      el.remove();
    }
    expect(scrolled).toEqual([]);

    const plain = renderWardrobe(ctx({ query: 'item=ia' }));
    document.body.append(plain);
    await frames();
    expect(scrolled).toEqual([plain.querySelector('[data-item="ia"]')]);
  });

  test('putting something on dresses the mirror donkey', async () => {
    const world = fakeWorld();
    const inventory = { ...initialState().inventory, skins: ['oddiy', 'afandi'] };
    const c = ctx({ world, state: { inventory } });
    const el = renderWardrobe(c);
    document.body.append(el);
    el.querySelector('[data-item="afandi"] button').click();
    expect(c.store.getState().inventory.equipped.skin).toBe('afandi');
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: null });
  });
});
