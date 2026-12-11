// Garaj: the donkey on a turntable, trying on anything, wearing what is owned.
import { h, clear } from '../ui/dom.js';
import { SKINS, ACCESSORIES, findItem } from '../economy/catalog.js';
import { equipItem, renameDonkey, sameName } from '../economy/shop.js';
import { PRICES } from '../economy/rules.js';
import { hasWebGL } from '../ui/webgl.js';

// Drawn again when the 3D world joins or is lost (main.js): with it, no donkey stage of its own.
export const usesWorld = true;

let stage = null;

function fallbackCard(store, i18n) {
  const box = h('div', { class: 'garage-fallback' });
  const draw = () => {
    clear(box);
    const { skin } = store.getState().inventory.equipped;
    box.append(h('p', { class: 'garage-fallback-name' }, i18n.tx(findItem(skin).name)));
  };
  draw();
  return { el: box, setLook: draw, dispose: () => {} };
}

// With the world (Task 6) the donkey on the garage podium is the stage: this page docks on the
// garage wall and dresses that donkey; leaving the page takes any preview off it again.
function worldStage(world, store) {
  return {
    setLook: (look) => world.call('setLook', look),
    dispose: () => world.call('setLook', store.getState().inventory.equipped),
  };
}

export async function render({ store, i18n, toast, world }) {
  const host = world ? null : h('div', { class: 'garage-stage' });
  const list = h('div', { class: 'garage-list' });
  const effects = h('ul', { class: 'garage-effects' });
  let preview = null;

  const look = () => {
    const { equipped } = store.getState().inventory;
    if (!preview) return equipped;
    return preview.kind === 'skin' ? { ...equipped, skin: preview.id } : { ...equipped, [preview.slot]: preview.id };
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

  function chip(item) {
    const { equipped } = store.getState().inventory;
    const has = owned(item);
    const worn = item.kind === 'skin' ? equipped.skin === item.id : equipped[item.slot] === item.id;
    return h(
      'button',
      {
        type: 'button',
        class: `chip ${worn ? 'is-worn' : ''} ${has ? '' : 'is-locked'} ${preview?.id === item.id ? 'is-preview' : ''}`,
        dataset: { item: item.id },
        aria: { pressed: String(worn) },
        onclick: () => {
          if (has) {
            preview = null;
            store.setState((s) => equipItem(s, item.id));
          } else {
            preview = preview?.id === item.id ? null : item;
          }
          draw();
          // The chips are drawn anew, so keyboard focus returns to the same one.
          list.querySelector(`[data-item="${item.id}"]`)?.focus();
        },
      },
      i18n.tx(item.name),
      has ? null : h('span', { class: 'chip-price' }, i18n.money(item.price)),
    );
  }

  function draw() {
    stage.setLook(look());
    clear(list);
    list.append(
      h('h2', null, i18n.t('garage.skins')),
      h('div', { class: 'chips' }, SKINS.map(chip)),
      h('h2', null, i18n.t('garage.accessories')),
      h('div', { class: 'chips' }, ACCESSORIES.map(chip)),
    );
    if (preview) {
      list.append(
        h(
          'p',
          { class: 'garage-preview' },
          i18n.t('garage.preview', { name: i18n.tx(preview.name) }),
          ' ',
          h('a', { href: '/wardrobe' }, i18n.t('garage.toShop')),
        ),
      );
    }
    clear(effects);
    const { back, head } = store.getState().inventory.equipped;
    const worn = [back, head].filter(Boolean).map(findItem);
    effects.append(...(worn.length ? worn.map((a) => h('li', null, i18n.tx(a.about))) : [h('li', { class: 'muted' }, i18n.t('garage.none'))]));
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
        }
        drawPrice();
      },
    },
    i18n.t('garage.renameSave'),
  );

  draw();
  drawPrice();

  return h(
    'section',
    { class: 'view view-garage' },
    h('h1', null, i18n.t('nav.garaj')),
    h(
      'div',
      { class: 'garage-layout' },
      host,
      h(
        'div',
        { class: 'garage-side' },
        list,
        h('h2', null, i18n.t('garage.effects')),
        effects,
        h('h2', null, i18n.t('garage.rename')),
        h('div', { class: 'rename-row' }, nameInput, save),
        priceNote,
      ),
    ),
  );
}

export function unmount() {
  stage?.dispose();
  stage = null;
}
