// Garaj: the donkey on a turntable and the only shop for him. Every skin and accessory can be
// tried on (the podium donkey wears it), bought after a short confirmation, then put on or
// taken off. The streak freeze and the donkey's name live here too.
// /garage?item=<id> (old /wardrobe and /shop links land here) opens on that item, tried on.
import { h, clear } from '../ui/dom.js';
import { SKINS, ACCESSORIES, findItem } from '../economy/catalog.js';
import { canBuy, buyItem, equipItem, buyFreeze, renameDonkey, sameName } from '../economy/shop.js';
import { PRICES } from '../economy/rules.js';
import { swatch } from '../three/palettes.js';
import { hasWebGL } from '../ui/webgl.js';

// Drawn again when the 3D world joins or is lost (main.js): with it, no donkey stage of its own.
export const usesWorld = true;

const FREEZE = 'freeze';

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
const FREEZE_ICON = icon('<path d="M12 2v20M4.9 6l14.2 12M19.1 6 4.9 18"/><path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5"/>');

let stage = null;

function fallbackCard(store, i18n) {
  const box = h('div', { class: 'garage-fallback' });
  const draw = (look = store.getState().inventory.equipped) => {
    clear(box);
    box.append(h('p', { class: 'garage-fallback-name' }, i18n.tx(findItem(look.skin)?.name ?? findItem('oddiy').name)));
  };
  draw();
  return { el: box, setLook: draw, dispose: () => {} };
}

// With the world the donkey on the garage podium is the stage: this page docks on the garage
// wall and dresses that donkey; leaving the page takes any try-on off it again.
function worldStage(world, store) {
  return {
    setLook: (look) => world.call('setLook', look),
    dispose: () => world.call('setLook', store.getState().inventory.equipped),
  };
}

export async function render({ store, i18n, toast, world, query, scrollToEl }) {
  const host = world ? null : h('div', { class: 'garage-stage' });
  const shop = h('div', { class: 'garage-shop' });
  const effects = h('ul', { class: 'garage-effects' });
  // The item the podium donkey tries on (null: what is worn), and the purchase waiting for a yes.
  let trying = findItem(query?.get('item') ?? '')?.id ?? null;
  let pending = null;

  const look = () => {
    const { equipped } = store.getState().inventory;
    const item = trying && findItem(trying);
    if (!item) return equipped;
    return item.kind === 'skin' ? { ...equipped, skin: item.id } : { ...equipped, [item.slot]: item.id };
  };

  if (world) stage = worldStage(world, store);
  else if (hasWebGL()) {
    try {
      const { createGarageStage } = await import('../three/garage-stage.js');
      stage = createGarageStage(host, look(), { label: i18n.t('garage.canvasLabel') });
    } catch {
      stage = null;
    }
  }
  if (!stage) {
    stage = fallbackCard(store, i18n);
    host.append(stage.el);
  }

  const owned = (item) => {
    const { skins, accessories } = store.getState().inventory;
    return (item.kind === 'skin' ? skins : accessories).includes(item.id);
  };
  const isWorn = (item) => {
    const { equipped } = store.getState().inventory;
    return item.kind === 'skin' ? equipped.skin === item.id : equipped[item.slot] === item.id;
  };
  const scope = (id) => (id === FREEZE ? '.ware-freeze' : `[data-item="${id}"]`);

  // Every draw replaces the buttons, so focus goes back to the card the pupil was on.
  function draw(focus = null) {
    stage.setLook(look());
    clear(shop);
    fill();
    drawEffects();
    if (!focus) return;
    const box = shop.querySelector(scope(focus.id));
    const target = box?.querySelector(focus.sel ?? 'button:not([disabled])');
    if (target) return target.focus();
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
    if (store.getState() !== before) {
      toast.show(i18n.t('shop.bought', { name }), { kind: 'reward' });
      // A bought skin or accessory goes on at once: that is why it was bought.
      if (id !== FREEZE) {
        store.setState((s) => (isWorn(findItem(id)) ? s : equipItem(s, id)));
        trying = null;
      }
    }
    draw({ id });
  };

  // A quick second step, so a mis-tap never spends a week of pounds.
  function confirmBox(id, name, price, fn) {
    const question = `ware-ask-${id}`;
    const box = h(
      'div',
      { class: 'ware-confirm', role: 'group', aria: { labelledby: question } },
      h('p', { id: question }, i18n.t('shop.confirm', { name, price: i18n.money(price) })),
      h('button', { type: 'button', class: 'btn btn-primary btn-small', dataset: { action: 'buy-yes' }, onclick: () => buy(id, fn, name) }, i18n.t('shop.confirmYes')),
      h('button', { type: 'button', class: 'btn btn-quiet btn-small', dataset: { action: 'buy-no' }, onclick: cancel }, i18n.t('common.cancel')),
    );
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancel();
    });
    return box;
  }

  // Focus starts on Cancel: a held Enter must not open the question and answer it too.
  const ask = (id) => {
    pending = id;
    draw({ id, sel: '[data-action="buy-no"]' });
  };

  const missing = (reason, item) => {
    if (reason === 'level') return i18n.t('shop.needLevel', { level: item.minLevel });
    if (reason === 'funds') return i18n.t('shop.needTanga', { n: i18n.fmt(item.price - store.getState().wallet.tanga) });
    return '';
  };

  function mainButton(item, reason, noteId) {
    const worn = isWorn(item);
    if (reason === 'owned') {
      if (worn && item.kind === 'skin') return h('button', { type: 'button', class: 'btn', disabled: true }, i18n.t('shop.equipped'));
      return h(
        'button',
        {
          type: 'button',
          class: worn ? 'btn' : 'btn btn-primary',
          dataset: { action: 'equip' },
          onclick: () => {
            store.setState((s) => equipItem(s, item.id));
            // Putting something on ends the try-on.
            trying = null;
            draw({ id: item.id, sel: '[data-action="equip"]' });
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
        dataset: { action: 'buy' },
        disabled: Boolean(reason),
        aria: reason ? { describedby: noteId } : null,
        onclick: () => ask(item.id),
      },
      i18n.t('shop.buy', { price: i18n.money(item.price) }),
    );
  }

  // The podium donkey puts the item on; a second press takes it off again.
  function tryOnButton(item) {
    if (isWorn(item)) return null;
    const on = trying === item.id;
    const id = `ware-try-${item.id}`;
    return h(
      'button',
      {
        type: 'button',
        id,
        class: on ? 'btn btn-small is-trying' : 'btn btn-quiet btn-small',
        dataset: { action: 'try-on' },
        aria: { pressed: String(on), labelledby: `${id} ware-name-${item.id}` },
        onclick: () => {
          trying = on ? null : item.id;
          draw({ id: item.id, sel: '[data-action="try-on"]' });
        },
      },
      on ? h('span', { aria: { hidden: 'true' } }, '✓ ') : null,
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
    const status = owned(item)
      ? h('span', { class: `ware-tag ${isWorn(item) ? 'is-worn' : 'is-owned'}` }, i18n.t(isWorn(item) ? 'shop.equipped' : 'garage.owned'))
      : h('span', { class: 'ware-price' }, i18n.money(item.price));
    return h(
      'article',
      { class: `ware ${trying === item.id ? 'is-trying' : ''} ${isWorn(item) ? 'is-worn' : ''}`, dataset: { item: item.id } },
      h('div', { class: 'ware-head' }, swatchEl, status),
      h('h3', { id: `ware-name-${item.id}` }, i18n.tx(item.name)),
      h('p', { class: 'ware-about' }, i18n.tx(item.about)),
      note ? h('p', { class: 'ware-note', id: noteId }, note) : null,
      h('div', { class: 'ware-actions' }, mainButton(item, reason, noteId), tryOnButton(item)),
    );
  };

  function freezeCard() {
    const state = store.getState();
    const haveFreeze = state.inventory.freezes > 0;
    const short = state.wallet.tanga < PRICES.streakFreeze;
    const name = i18n.t('shop.freeze');
    const note = !haveFreeze && short ? i18n.t('shop.needTanga', { n: i18n.fmt(PRICES.streakFreeze - state.wallet.tanga) }) : '';
    const swatchEl = h('span', { class: 'ware-swatch has-icon', aria: { hidden: 'true' } });
    swatchEl.innerHTML = FREEZE_ICON;
    return h(
      'article',
      { class: 'ware ware-freeze' },
      h('div', { class: 'ware-head' }, swatchEl, haveFreeze ? h('span', { class: 'ware-tag is-owned' }, i18n.t('shop.freezeHave')) : h('span', { class: 'ware-price' }, i18n.money(PRICES.streakFreeze))),
      h('h3', null, name),
      h('p', { class: 'ware-about' }, i18n.t('shop.freezeAbout')),
      note ? h('p', { class: 'ware-note', id: 'ware-note-freeze' }, note) : null,
      h(
        'div',
        { class: 'ware-actions' },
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
      ),
    );
  }

  function fill() {
    const wallet = store.getState().wallet.tanga;
    const parts = [
      h('p', { class: 'garage-wallet' }, i18n.t('garage.wallet', { n: i18n.fmt(wallet) })),
      trying
        ? h(
            'p',
            { class: 'garage-preview', role: 'status' },
            i18n.t('garage.preview', { name: i18n.tx(findItem(trying).name) }),
            ' ',
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-quiet btn-small',
                dataset: { action: 'stop-try' },
                onclick: () => {
                  const id = trying;
                  trying = null;
                  draw({ id });
                },
              },
              i18n.t('garage.stopTry'),
            ),
          )
        : null,
      h('h2', null, i18n.t('garage.skins')),
      h('div', { class: 'wares' }, SKINS.map(card)),
      h('h2', null, i18n.t('garage.accessories')),
      h('div', { class: 'wares' }, ACCESSORIES.map(card)),
      h('h2', null, i18n.t('shop.extras')),
      h('div', { class: 'wares' }, freezeCard()),
    ];
    shop.append(...parts.filter(Boolean));
  }

  function drawEffects() {
    clear(effects);
    const { back, head } = store.getState().inventory.equipped;
    const worn = [back, head].filter(Boolean).map(findItem);
    effects.append(...(worn.length ? worn.map((a) => h('li', null, h('b', null, `${i18n.tx(a.name)}: `), i18n.tx(a.about))) : [h('li', { class: 'muted' }, i18n.t('garage.none'))]));
  }

  const nameInput = h('input', { id: 'rename', class: 'task-input', type: 'text', maxlength: '20', value: store.getState().profile?.donkeyName ?? '', aria: { label: i18n.t('garage.rename') } });
  const priceNote = h('p', { class: 'muted' });
  const drawPrice = () => {
    const free = !(store.getState().profile?.renames > 0);
    priceNote.textContent = free ? i18n.t('garage.renameFree') : i18n.t('garage.renamePrice', { price: i18n.money(PRICES.rename) });
  };
  const save = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      dataset: { action: 'rename' },
      onclick: () => {
        const before = store.getState();
        store.setState((s) => renameDonkey(s, nameInput.value, Date.now()));
        if (store.getState() === before) {
          // The player's own name is refused for a reason of its own, so it gets its own words.
          const taken = sameName(nameInput.value, before.profile?.playerName);
          toast.show(i18n.t(taken ? 'garage.sameAsPlayer' : 'garage.renameRefused'), { kind: 'warn' });
        } else draw();
        drawPrice();
      },
    },
    i18n.t('garage.renameSave'),
  );

  draw();
  drawPrice();

  const page = h(
    'section',
    { class: 'view view-garage' },
    h('h1', null, i18n.t('nav.garaj')),
    h('p', { class: 'lead' }, i18n.t('garage.lead')),
    h(
      'div',
      { class: 'garage-layout' },
      host,
      h(
        'div',
        { class: 'garage-side' },
        shop,
        h('h2', null, i18n.t('garage.effects')),
        effects,
        h('h2', null, i18n.t('garage.rename')),
        h('div', { class: 'rename-row' }, nameInput, save),
        priceNote,
      ),
    ),
  );

  // A link to one item brings its card into view once the page is on screen.
  if (trying) {
    const reveal = (tries = 120) => {
      const target = page.isConnected ? shop.querySelector(scope(trying)) : null;
      if (target) {
        if (scrollToEl) scrollToEl(target);
        else target.scrollIntoView?.({ block: 'center' });
      } else if (tries > 0) setTimeout(() => reveal(tries - 1), 30);
    };
    setTimeout(reveal, 400);
  }
  return page;
}

export function unmount() {
  stage?.dispose();
  stage = null;
}
