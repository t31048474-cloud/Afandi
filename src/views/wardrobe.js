// Gardirob (wardrobe): skins, accessories and the streak freeze. Prices live in the catalog.
// It replaced the bazaar; /shop still redirects here (see legacyRedirect in main.js).
import { h, clear } from '../ui/dom.js';
import { SKINS, ACCESSORIES, findItem } from '../economy/catalog.js';
import { canBuy, buyItem, equipItem, buyFreeze } from '../economy/shop.js';
import { PRICES } from '../economy/rules.js';
import { swatch } from '../three/palettes.js';

// Drawn again when the 3D world joins or is lost (main.js): the try-on lives in the world.
export const usesWorld = true;

const icon = (body) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

// Accessories have no coat colour, so each one gets a small drawing of itself.
const ACCESSORY_ICONS = {
  metan: icon('<rect x="4" y="7" width="10" height="13" rx="3"/><path d="M7 7V4h4v3M14 13h2"/><path d="M17 10c3 1.5 3 4.5 0 6 1-2 1-4 0-6z"/>'),
  raketa: icon('<path d="M12 2c3 2.5 4 6 4 10v4H8v-4c0-4 1-7.5 4-10z"/><circle cx="12" cy="10" r="1.5"/><path d="M8 13l-3 3v3l3-1M16 13l3 3v3l-3-1M10 19l2 3 2-3"/>'),
  arava: icon('<path d="M2 9h15l-2 5H4zM17 9l5-2"/><circle cx="9.5" cy="17" r="4"/><path d="M9.5 13v8M5.5 17h8"/>'),
  propeller: icon('<circle cx="12" cy="12" r="2"/><path d="M12 10c-1.2-3.6-1.2-6 0-8 1.2 2 1.2 4.4 0 8zM13.7 13c3.7.8 5.8 2 6.9 4-2.3.1-4.4-1.1-6.9-4zM10.3 13c-2.5 2.9-4.6 4.1-6.9 4 1.1-2 3.2-3.2 6.9-4z"/>'),
  doppi: icon('<path d="M4 17l1.5-8L12 6l6.5 3L20 17zM4 17h16M12 6v11"/><path d="M7.5 12.5c1.2-1.2 3-1.2 4.5 0 1.5-1.2 3.3-1.2 4.5 0"/>'),
  kozoynak: icon('<circle cx="6.5" cy="14" r="3.5"/><circle cx="17.5" cy="14" r="3.5"/><path d="M10 14c1.2-1 2.8-1 4 0M3 14l1-6h2M21 14l-1-6h-2"/>'),
  soyabon: icon('<path d="M3 12a9 9 0 0 1 18 0zM12 3v1M12 12v7a2 2 0 0 1-4 0M7.5 12 12 4l4.5 8"/>'),
};

const FREEZE = 'freeze';

const nextFrame = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));

// Runs fn once el is in the document: the router puts the page in after render returns (and
// moves the camera to the place after that), so the scroll and the try-on wait for it.
function whenShown(el, fn, tries = 120) {
  const step = () => {
    if (el.isConnected) fn();
    else if (tries-- > 0) nextFrame(step);
  };
  nextFrame(step);
}

// Stops waiting for the camera when the page is left first.
let offSettled = null;

export function unmount() {
  offSettled?.();
  offSettled = null;
}

export function render({ store, i18n, toast, query, world, scrollToEl }) {
  unmount();
  const grid = h('div', { class: 'bazaar' });
  // The one purchase waiting for a yes: an item id, FREEZE or null.
  let pending = null;
  // A hanger tapped in the 3D wardrobe opens /wardrobe?item=<id>: its card comes into view and
  // the donkey before the mirror tries it on. Any other visit shows what is worn.
  const picked = findItem(query?.get('item') ?? '')?.id ?? null;
  // What the mirror donkey has on for a try (null: what is worn); each card can change it.
  let trying = picked;

  const scope = (id) => (id === FREEZE ? '.ware-freeze' : `[data-item="${id}"]`);

  // Every draw replaces the buttons, so focus goes back to the card the pupil was on.
  function draw(focus = null) {
    clear(grid);
    fill();
    if (!focus) return;
    const box = grid.querySelector(scope(focus.id));
    const target = box?.querySelector(focus.sel ?? 'button:not([disabled])');
    if (target) return target.focus();
    // A worn skin's button is disabled, so its name holds the place instead.
    const title = box?.querySelector('h3');
    title?.setAttribute('tabindex', '-1');
    title?.focus();
  }

  const cancel = () => {
    const id = pending;
    pending = null;
    draw({ id });
  };

  const buy = (id, fn, name) => {
    pending = null;
    const before = store.getState();
    store.setState(fn);
    if (store.getState() !== before) toast.show(i18n.t('shop.bought', { name }), { kind: 'reward' });
    draw({ id });
  };

  // A quick second step, so a mis-tap never spends a week of pounds.
  function confirmBox(id, name, price, fn) {
    const question = `ware-ask-${id}`;
    const box = h(
      'div',
      { class: 'ware-confirm', role: 'group', aria: { labelledby: question } },
      h('p', { id: question }, i18n.t('shop.confirm', { name, price: i18n.money(price) })),
      h(
        'button',
        { type: 'button', class: 'btn btn-primary btn-small', dataset: { action: 'buy-yes' }, onclick: () => buy(id, fn, name) },
        i18n.t('shop.confirmYes'),
      ),
      h('button', { type: 'button', class: 'btn btn-quiet btn-small', dataset: { action: 'buy-no' }, onclick: cancel }, i18n.t('common.cancel')),
    );
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel();
    });
    return box;
  }

  const ask = (id) => {
    pending = id;
    // Focus starts on Cancel: a held Enter must not open the question and answer it too.
    draw({ id, sel: '[data-action="buy-no"]' });
  };

  const missing = (reason, item) => {
    if (reason === 'level') return i18n.t('shop.needLevel', { level: item.minLevel });
    if (reason === 'funds') return i18n.t('shop.needTanga', { n: i18n.fmt(item.price - store.getState().wallet.tanga) });
    return '';
  };

  function button(item, reason, noteId) {
    const { equipped } = store.getState().inventory;
    const worn = item.kind === 'skin' ? equipped.skin === item.id : equipped[item.slot] === item.id;

    if (reason === 'owned') {
      if (worn && item.kind === 'skin') return h('button', { type: 'button', class: 'btn', disabled: true }, i18n.t('shop.equipped'));
      return h(
        'button',
        {
          type: 'button',
          class: 'btn',
          onclick: () => {
            store.setState((s) => equipItem(s, item.id));
            // Putting something on ends the try-on (the scene's setLook does the same).
            trying = null;
            world?.call('setLook', store.getState().inventory.equipped);
            draw({ id: item.id });
          },
        },
        i18n.t(worn ? 'shop.unequip' : 'shop.equip'),
      );
    }
    if (pending === item.id && !reason) return confirmBox(item.id, i18n.tx(item.name), item.price, (s) => buyItem(s, item.id, Date.now()));
    return h(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        disabled: Boolean(reason),
        aria: reason ? { describedby: noteId } : null,
        onclick: () => ask(item.id),
      },
      i18n.t('shop.buy', { price: i18n.money(item.price) }),
    );
  }

  // The keyboard's way to what a tap on a hanger does: the mirror donkey puts the item on, and
  // a second press takes it off again. Only with a world: without one there is no donkey.
  function tryOnButton(item) {
    const { equipped } = store.getState().inventory;
    const worn = item.kind === 'skin' ? equipped.skin === item.id : equipped[item.slot] === item.id;
    if (!world || worn) return null;
    const on = trying === item.id;
    const id = `ware-try-${item.id}`;
    return h(
      'button',
      {
        type: 'button',
        id,
        // Pressed, it takes the full ink outline and a tick, so the state is seen as well as heard.
        class: on ? 'btn btn-small' : 'btn btn-quiet btn-small',
        // Only the card's own action takes the free space above it.
        style: { marginTop: '0' },
        dataset: { action: 'try-on' },
        // "Try on" and the item's name: one button per card, each heard as its own.
        aria: { pressed: String(on), labelledby: `${id} ware-name-${item.id}` },
        onclick: () => {
          trying = on ? null : item.id;
          world.call('tryOn', trying);
          draw({ id: item.id, sel: '[data-action="try-on"]' });
        },
      },
      on ? h('span', { aria: { hidden: 'true' } }, '✓') : null,
      i18n.t('shop.tryOn'),
    );
  }

  const card = (item) => {
    const reason = canBuy(store.getState(), item);
    const note = missing(reason, item);
    const noteId = `ware-note-${item.id}`;
    const swatchEl = h('span', { class: `ware-swatch ${item.kind === 'skin' ? '' : 'has-icon'}`, aria: { hidden: 'true' } });
    if (item.kind === 'skin') swatchEl.style.background = swatch(item.id);
    else swatchEl.innerHTML = ACCESSORY_ICONS[item.id] ?? '';
    return h(
      'article',
      { class: 'ware', dataset: { item: item.id } },
      swatchEl,
      h('h3', { id: `ware-name-${item.id}` }, i18n.tx(item.name)),
      h('p', { class: 'ware-about' }, i18n.tx(item.about)),
      note ? h('p', { class: 'ware-note', id: noteId }, note) : null,
      button(item, reason, noteId),
      tryOnButton(item),
    );
  };

  function freezeCard() {
    const state = store.getState();
    const haveFreeze = state.inventory.freezes > 0;
    const short = state.wallet.tanga < PRICES.streakFreeze;
    const name = i18n.t('shop.freeze');
    const note = !haveFreeze && short ? i18n.t('shop.needTanga', { n: i18n.fmt(PRICES.streakFreeze - state.wallet.tanga) }) : '';
    return h(
      'article',
      { class: 'ware ware-wide ware-freeze' },
      h('h3', null, name),
      h('p', { class: 'ware-about' }, i18n.t('shop.freezeAbout')),
      note ? h('p', { class: 'ware-note', id: 'ware-note-freeze' }, note) : null,
      pending === FREEZE && !haveFreeze && !short
        ? confirmBox(FREEZE, name, PRICES.streakFreeze, (s) => buyFreeze(s, Date.now()))
        : h(
            'button',
            {
              type: 'button',
              class: 'btn btn-primary',
              dataset: { action: 'freeze' },
              disabled: haveFreeze || short,
              aria: note ? { describedby: 'ware-note-freeze' } : null,
              onclick: () => ask(FREEZE),
            },
            haveFreeze ? i18n.t('shop.freezeHave') : i18n.t('shop.buy', { price: i18n.money(PRICES.streakFreeze) }),
          ),
    );
  }

  function fill() {
    grid.append(
      h('h2', null, i18n.t('shop.skins')),
      h('div', { class: 'wares' }, SKINS.map(card)),
      h('h2', null, i18n.t('shop.accessories')),
      h('div', { class: 'wares' }, ACCESSORIES.map(card)),
      h('h2', null, i18n.t('shop.extras')),
      freezeCard(),
    );
  }

  draw();
  const page = h(
    'section',
    { class: 'view view-wardrobe' },
    h('h1', null, i18n.t('nav.gardirob')),
    h('p', { class: 'lead' }, i18n.t('shop.lead')),
    grid,
  );

  // The world hands the call to the wardrobe scene, now or when it arrives.
  world?.call('tryOn', picked);
  const reveal = () => {
    const target = picked && page.isConnected ? grid.querySelector(scope(picked)) : null;
    if (!target) return;
    // ctx.scrollToEl scrolls the window, or inside the panel when the page is docked on a surface.
    if (scrollToEl) scrollToEl(target);
    else target.scrollIntoView?.({ block: 'center' });
  };
  if (picked && typeof world?.onSettled === 'function') {
    // A docked page takes its size when the camera has arrived (the panel listens for that
    // too), so the scroll waits for the first arrival with the page shown, then one frame.
    offSettled = world.onSettled(() => {
      if (!page.isConnected) return;
      unmount();
      nextFrame(reveal);
    });
  } else if (picked) whenShown(page, reveal);
  return page;
}
