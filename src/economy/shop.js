// Spending. Every refused action returns the same state reference.
import { findItem } from './catalog.js';
import { PRICES } from './rules.js';
import { applyEvent } from './earn.js';
import { levelInfo } from './level.js';

const owns = (state, item) =>
  (item.kind === 'skin' ? state.inventory.skins : state.inventory.accessories).includes(item.id);

export function canBuy(state, item) {
  if (owns(state, item)) return 'owned';
  if (item.minLevel && levelInfo(state.wallet.bilim).level < item.minLevel) return 'level';
  if (state.wallet.tanga < item.price) return 'funds';
  return null;
}

export function buyItem(state, id, at) {
  const item = findItem(id);
  if (!item || canBuy(state, item)) return state;
  const paid = applyEvent(state, { type: 'buy', source: id, tanga: -item.price, at });
  const key = item.kind === 'skin' ? 'skins' : 'accessories';
  return { ...paid, inventory: { ...paid.inventory, [key]: [...paid.inventory[key], id] } };
}

export function equipItem(state, id) {
  const item = findItem(id);
  if (!item || !owns(state, item)) return state;
  const { equipped } = state.inventory;
  const next =
    item.kind === 'skin'
      ? { ...equipped, skin: id }
      : { ...equipped, [item.slot]: equipped[item.slot] === id ? null : id };
  return { ...state, inventory: { ...state.inventory, equipped: next } };
}

// Names are compared the way a pupil reads them: " Ali " and "ali" are the same name.
export function sameName(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Profiles from before the player was asked for a name carry only the donkey's.
export const hasPlayerName = (profile) => typeof profile?.playerName === 'string' && profile.playerName.trim() !== '';

// The donkey never takes the player's name, so the two are never confused.
export function renameDonkey(state, name, at) {
  const donkeyName = name.trim();
  if (!donkeyName || !state.profile || donkeyName === state.profile.donkeyName) return state;
  if (sameName(donkeyName, state.profile.playerName)) return state;
  const count = state.profile.renames ?? 0;
  const price = count === 0 ? 0 : PRICES.rename;
  if (state.wallet.tanga < price) return state;
  const paid = price ? applyEvent(state, { type: 'rename', source: String(count), tanga: -price, at }) : state;
  return { ...paid, profile: { ...paid.profile, donkeyName, renames: count + 1 } };
}

export function buyFreeze(state, at) {
  if (state.inventory.freezes > 0 || state.wallet.tanga < PRICES.streakFreeze) return state;
  const paid = applyEvent(state, { type: 'freeze', source: String(at), tanga: -PRICES.streakFreeze, at });
  return { ...paid, inventory: { ...paid.inventory, freezes: 1 } };
}
