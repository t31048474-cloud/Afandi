// Task 9: the garage page talks to the world when there is one (ctx.world, from
// Task 6), and work exactly as before when there is none (no WebGL, tests).
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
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

    el.querySelector('[data-item="afandi"] [data-action="equip"]').click();
    expect(c.store.getState().inventory.equipped.skin).toBe('afandi');
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: null });

    el.querySelector('[data-item="doppi"] [data-action="try-on"]').click(); // not owned: a try-on
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: 'doppi' });

    unmountGarage();
    expect(world.call).toHaveBeenLastCalledWith('setLook', { skin: 'afandi', back: null, head: null });
  });

  test('without the world the page keeps its own stage box', async () => {
    const el = await renderGarage(ctx());
    expect(el.querySelector('.garage-stage')).not.toBeNull();
  });
});
