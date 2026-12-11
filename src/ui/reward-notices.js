// Toasts for rewards that come without a click of their own: streak bonuses, the 7-day
// xurjun chest and a freeze that saved the streak (spec 8.5).
// Only rewards earned in this tab just now speak. Events saved before boot, an imported
// backup and a sync from another tab (which shows its own toasts) stay quiet.
import { STORAGE_KEY } from '../store/persist.js';
import { findItem } from '../economy/catalog.js';

// An event this much older than the clock is a replay, not something that just happened.
const FRESH_MS = 60000;

const NOTICES = {
  streak: (e, i18n) => ({ text: i18n.t('notice.streak', { days: i18n.fmt(e.days), tanga: i18n.fmt(e.tanga) }), kind: 'reward' }),
  chest: (e, i18n) => {
    const item = e.item && findItem(e.item);
    const text = item ? i18n.t('notice.chest', { item: i18n.tx(item.name) }) : i18n.t('notice.chestTanga', { tanga: i18n.fmt(e.tanga) });
    return { text, kind: 'reward', ttl: 5000 };
  },
  'freeze-used': (_e, i18n) => ({ text: i18n.t('notice.freeze'), kind: 'info', ttl: 5000 }),
};

export function createRewardNotices({ store, i18n, toast, win = window, now = () => Date.now() }) {
  const seen = new Set(store.getState().events.map((e) => e.id));
  let pending = [];
  let synced = false;
  let timer = null;

  // Toasts wait one tick so a storage event, whichever listener runs first, can cancel them.
  const flush = () => {
    timer = null;
    const due = synced ? [] : pending;
    pending = [];
    synced = false;
    for (const { text, kind, ttl } of due) toast.show(text, { kind, ttl });
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, 0);
  };

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.events === prev.events) return;
    for (const e of state.events) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const notice = NOTICES[e.type];
      if (notice && Math.abs(now() - e.at) < FRESH_MS) pending.push(notice(e, i18n));
    }
    if (pending.length && !timer) schedule();
  });

  const onStorage = (event) => {
    if (event.key !== STORAGE_KEY) return;
    synced = true;
    schedule();
  };
  win.addEventListener?.('storage', onStorage);

  return () => {
    unsubscribe();
    win.removeEventListener?.('storage', onStorage);
    clearTimeout(timer);
  };
}
