// Profile and wardrobe UX: backup import, weak-topic links, history amounts, the study
// calendar, purchase confirmation, accessory icons, Russian item names, the riddle check
// and file downloads.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { render as renderMe } from '../../src/views/me.js';
import { render as renderShop } from '../../src/views/wardrobe.js';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { createRiddleCard } from '../../src/ui/riddle-card.js';
import { downloadBlob, shareCard } from '../../src/ui/share-card.js';
import { SKINS, ACCESSORIES } from '../../src/economy/catalog.js';
import { calendarGrid } from '../../src/study/calendar.js';
import { exportState } from '../../src/store/persist.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const T = 'mat.alg.lin-eq';
const text = (s) => ({ ru: s, uz: s });
const index = { subject: 'matematika', topics: [{ id: T, title: text('Линейные уравнения'), grade: 7, stage: 'maktab', available: true }] };
const catalog = { subjects: [{ id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 }], stages: {} };
const flush = () => new Promise((r) => setTimeout(r, 0));

function ctx(state = {}, { lang = 'ru', ...extra } = {}) {
  const store = createStore({ ...initialState(), profile: { donkeyName: 'Boy', grade: 7, createdAt: 1 }, ...state });
  return {
    store,
    i18n: createI18n(dicts, lang),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(),
    langs: ['uz', 'ru', 'en', 'de'],
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => index, loadTopic: async () => ({}) },
    ...extra,
  };
}
const shown = (c) => c.toast.show.mock.calls.map(([message]) => message);

beforeEach(() => {
  document.body.innerHTML = '';
  delete document.documentElement.dataset.theme;
});

describe('backup import', () => {
  const backup = exportState({
    ...initialState(),
    profile: { playerName: 'Ali', donkeyName: 'Sher', grade: 8, createdAt: 2 },
    wallet: { tanga: 999, bilim: 300 },
    settings: { theme: 'dark', sound: false, lang: 'ru' },
  });
  const pick = async (json) => {
    const input = document.querySelector('#restore');
    Object.defineProperty(input, 'files', { configurable: true, value: [{ text: async () => json }] });
    input.dispatchEvent(new Event('change'));
    await flush();
  };
  const mount = async (c) => {
    document.body.append(await renderMe(c));
  };

  test('asks first and names both the current progress and the file', async () => {
    const c = ctx({ wallet: { tanga: 70, bilim: 175 } });
    await mount(c);
    await pick(backup);
    expect(c.store.getState().profile.donkeyName).toBe('Boy');
    const box = document.querySelector('.import-confirm');
    expect(box).not.toBeNull();
    expect(box.textContent).toContain('Boy');
    expect(box.textContent).toContain('70');
    expect(box.textContent).toContain('Ali');
    expect(box.textContent).toContain('999');
    expect(box.contains(document.activeElement)).toBe(true);
  });

  test('replacing restores the file, applies its theme and reopens the profile through the router', async () => {
    const c = ctx();
    await mount(c);
    await pick(backup);
    document.querySelector('[data-action="import-replace"]').click();
    await flush();
    expect(c.store.getState().profile).toMatchObject({ playerName: 'Ali', donkeyName: 'Sher' });
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(shown(c)).toContain(ru['me.importDone']);
    expect(c.navigate).toHaveBeenCalledWith('/me', { replace: true });
    // What the router then draws is the restored profile.
    const fresh = await renderMe(c);
    expect(fresh.querySelector('h1').textContent).toBe('Ali');
  });

  test('the file language becomes the interface language', async () => {
    const c = ctx();
    await mount(c);
    await pick(exportState({ ...initialState(), profile: { donkeyName: 'Ali', grade: 8, createdAt: 2 }, settings: { theme: 'auto', sound: false, lang: 'en' } }));
    document.querySelector('[data-action="import-replace"]').click();
    await flush();
    expect(c.i18n.lang).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  test('cancel keeps everything, and the same file can be picked again', async () => {
    const c = ctx();
    await mount(c);
    await pick(backup);
    const before = c.store.getState();
    document.querySelector('[data-action="import-cancel"]').click();
    expect(c.store.getState()).toBe(before);
    expect(document.querySelector('.import-confirm')).toBeNull();
    await pick(backup);
    expect(document.querySelector('.import-confirm')).not.toBeNull();
  });

  test('Escape cancels too', async () => {
    const c = ctx();
    await mount(c);
    await pick(backup);
    document.querySelector('.import-confirm').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.import-confirm')).toBeNull();
    expect(c.store.getState().profile.donkeyName).toBe('Boy');
  });

  test('a broken file is refused without asking', async () => {
    const c = ctx();
    await mount(c);
    await pick('{nope');
    expect(document.querySelector('.import-confirm')).toBeNull();
    expect(shown(c)).toContain(ru['me.importBad']);
  });
});

describe('profile', () => {
  test('a weak topic links to its page', async () => {
    const attempts = [...Array(5)].map(() => ({ taskId: 'x', section: 'runner', correct: false, at: 1 }));
    const progress = { [T]: { theory: true, check: {}, homework: {}, olympiad: {}, attempts } };
    const el = await renderMe(ctx({ progress }));
    const link = el.querySelector('.radar a');
    expect(link.getAttribute('href')).toBe(`/s/matematika/${T}`);
    expect(link.textContent).toContain('Линейные уравнения');
  });

  test('history shows bilim for events that pay no tanga', async () => {
    const events = [{ id: 'card:a', type: 'card', source: 'a', tanga: 0, bilim: 2, at: 1 }];
    const el = await renderMe(ctx({ events }));
    const row = el.querySelector('.history li');
    expect(row.textContent).toContain(ru['event.card']);
    expect(row.textContent).toContain('+2');
    expect(row.textContent).toContain('билим');
    expect(row.textContent).not.toContain('+0');
  });

  test('subject indexes load side by side', async () => {
    const subjects = ['a', 'b', 'c'].map((id, i) => ({ id, prefix: id, name: text(id), order: i }));
    const pending = [];
    const c = ctx();
    c.content = {
      loadSubjects: async () => ({ subjects, stages: {} }),
      loadSubjectIndex: (id) => new Promise((resolve) => pending.push(() => resolve({ subject: id, topics: [] }))),
    };
    const view = renderMe(c);
    await flush();
    expect(pending).toHaveLength(3);
    pending.forEach((go) => go());
    expect((await view).classList.contains('view-me')).toBe(true);
  });

  test('backup export starts a download and says so', async () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const c = ctx();
    const el = await renderMe(c);
    [...el.querySelectorAll('button')].find((b) => b.textContent === ru['me.export']).click();
    expect(click).toHaveBeenCalled();
    expect(shown(c).join()).toContain('afandi-progress.json');
    click.mockRestore();
    vi.useRealTimers();
  });

  test('a failed export says so', async () => {
    URL.createObjectURL = vi.fn(() => {
      throw new Error('no blobs');
    });
    const c = ctx();
    const el = await renderMe(c);
    [...el.querySelectorAll('button')].find((b) => b.textContent === ru['me.export']).click();
    expect(shown(c)).toContain(ru['me.exportFailed']);
  });
});

describe('study calendar', () => {
  const calendarOf = async (lang) => (await renderMe(ctx({}, { lang }))).querySelector('.calendar');

  test('columns are weeks: blanks push the first day onto its weekday', async () => {
    const cal = await calendarOf('ru');
    const first = calendarGrid(new Map(), Date.now())[0];
    const kids = [...cal.children];
    const pads = kids.filter((k) => k.classList.contains('calendar-pad'));
    expect(pads).toHaveLength(first.weekday);
    expect(kids.slice(0, first.weekday).every((k) => k.classList.contains('calendar-pad'))).toBe(true);
    expect(cal.querySelectorAll('.calendar-day')).toHaveLength(84);
  });

  test.each(['en', 'de', 'ru', 'uz'])('tooltips show a %s date, not the ISO key', async (lang) => {
    const cal = await calendarOf(lang);
    const days = cal.querySelectorAll('.calendar-day');
    const title = days[days.length - 1].title;
    expect(title).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    if (lang === 'en' || lang === 'de') {
      const noon = new Date();
      noon.setHours(12, 0, 0, 0);
      expect(title).toContain(new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(noon));
    }
  });
});

describe('wardrobe', () => {
  const money = (tanga, bilim = 0) => ({ wallet: { tanga, bilim } });
  const card = (el, id) => el.querySelector(`[data-item="${id}"]`);
  const mount = async (c) => {
    const el = await renderShop(c);
    document.body.append(el);
    return el;
  };

  test('buy asks first with the name and price, then spends', async () => {
    const c = ctx(money(600));
    const el = await mount(c);
    card(el, 'afandi').querySelector('button').click();
    expect(c.store.getState().wallet.tanga).toBe(600);
    const box = card(el, 'afandi').querySelector('.ware-confirm');
    expect(box.textContent).toContain('Классический Афанди');
    expect(box.textContent).toContain('500');
    expect(box.contains(document.activeElement)).toBe(true);
    // A held Enter lands on Cancel, never on Yes.
    expect(document.activeElement.dataset.action).toBe('buy-no');
    box.querySelector('[data-action="buy-yes"]').click();
    expect(c.store.getState().wallet.tanga).toBe(100);
    expect(c.store.getState().inventory.skins).toContain('afandi');
    expect(card(el, 'afandi').querySelector('button').textContent).toBe(ru['shop.equip']);
    expect(document.activeElement).toBe(card(el, 'afandi').querySelector('button'));
  });

  test('cancel and Escape back out without spending', async () => {
    const c = ctx(money(600));
    const el = await mount(c);
    card(el, 'afandi').querySelector('button').click();
    card(el, 'afandi').querySelector('[data-action="buy-no"]').click();
    expect(card(el, 'afandi').querySelector('.ware-confirm')).toBeNull();
    expect(document.activeElement).toBe(card(el, 'afandi').querySelector('button'));
    card(el, 'afandi').querySelector('button').click();
    card(el, 'afandi').querySelector('.ware-confirm').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(card(el, 'afandi').querySelector('.ware-confirm')).toBeNull();
    expect(c.store.getState().wallet.tanga).toBe(600);
  });

  test('the freeze asks too', async () => {
    const c = ctx(money(500));
    const el = await mount(c);
    el.querySelector('[data-action="freeze"]').click();
    expect(c.store.getState().inventory.freezes).toBe(0);
    el.querySelector('[data-action="buy-yes"]').click();
    expect(c.store.getState().inventory.freezes).toBe(1);
  });

  test('a disabled buy says what is missing', async () => {
    const el = await mount(ctx(money(600)));
    expect(card(el, 'kiber').querySelector('button').disabled).toBe(true);
    const fmt = createI18n(dicts, 'ru').fmt;
    expect(card(el, 'kiber').querySelector('.ware-note').textContent).toBe(ru['shop.needTanga'].replace('{n}', fmt(2400)));
    expect(card(el, 'oltin').querySelector('.ware-note').textContent).toContain('15');
    expect(card(el, 'afandi').querySelector('.ware-note')).toBeNull();
    const poor = await mount(ctx(money(50)));
    expect(poor.querySelector('[data-action="freeze"]').closest('.ware').querySelector('.ware-note').textContent).toBe(
      ru['shop.needTanga'].replace('{n}', '150'),
    );
  });

  test('every accessory has its own picture, skins keep their colour', async () => {
    const el = await mount(ctx());
    const pictures = ACCESSORIES.map((a) => card(el, a.id).querySelector('.ware-swatch svg'));
    expect(pictures.every(Boolean)).toBe(true);
    expect(new Set(pictures.map((svg) => svg.innerHTML)).size).toBe(ACCESSORIES.length);
    const skin = card(el, 'afandi').querySelector('.ware-swatch');
    expect(skin.querySelector('svg')).toBeNull();
    expect(skin.style.background).not.toBe('');
  });
});

test('garage chips keep keyboard focus after a tap', async () => {
  const c = ctx({ inventory: { ...initialState().inventory, accessories: ['doppi'] } });
  const el = await renderGarage(c);
  document.body.append(el);
  el.querySelector('[data-item="doppi"]').click();
  expect(document.activeElement).toBe(el.querySelector('[data-item="doppi"]'));
  el.querySelector('[data-item="kiber"]').click();
  expect(document.activeElement).toBe(el.querySelector('[data-item="kiber"]'));
  unmountGarage();
});

test('Russian item names are written in Cyrillic', () => {
  const latin = [...SKINS, ...ACCESSORIES].filter((item) => /[A-Za-zʻʼ]/.test(item.name.ru)).map((item) => item.id);
  expect(latin).toEqual([]);
});

describe('riddle', () => {
  const riddle = { q: text('Загадка'), options: [text('да'), text('нет')], answer: 1, explain: text('Потому что') };
  const make = (c) => createRiddleCard({ ctx: c, riddle, now: () => new Date(2026, 10, 2, 12).getTime() });

  test('choosing an option only selects it; Check submits', () => {
    const c = ctx();
    const el = make(c);
    const check = el.querySelector('[data-action="check"]');
    expect(check.disabled).toBe(true);
    el.querySelectorAll('.fan-card')[1].click();
    expect(c.store.getState().wallet.tanga).toBe(0);
    expect(check.disabled).toBe(false);
    check.click();
    expect(c.store.getState().wallet.tanga).toBe(20);
    expect(el.textContent).toContain('Потому что');
  });

  test('the reward toast speaks of tanga only', () => {
    const c = ctx();
    const el = make(c);
    el.querySelectorAll('.fan-card')[1].click();
    el.querySelector('[data-action="check"]').click();
    const message = shown(c).at(-1);
    expect(message).toContain('20');
    expect(message).not.toContain('билим');
    expect(message).not.toContain('+0');
  });

  test('a wrong check pays nothing and waits for another choice', () => {
    const c = ctx();
    const el = make(c);
    el.querySelectorAll('.fan-card')[0].click();
    const check = el.querySelector('[data-action="check"]');
    check.click();
    expect(c.store.getState().wallet.tanga).toBe(0);
    expect(shown(c)).toContain(ru['riddle.tryAgain']);
    expect(check.disabled).toBe(true);
    el.querySelectorAll('.fan-card')[1].click();
    expect(check.disabled).toBe(false);
  });
});

describe('downloads', () => {
  afterEach(() => vi.useRealTimers());

  test('the link is in the page when clicked and the URL lives a little longer', () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:y');
    URL.revokeObjectURL = vi.fn();
    let connected = null;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      connected = this.isConnected;
    });
    expect(downloadBlob(new Blob(['x']), 'a.json')).toBe(true);
    expect(connected).toBe(true);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:y');
    expect(document.querySelector('a[download]')).toBeNull();
    click.mockRestore();
  });

  test('a picture that cannot be drawn reports failure instead of throwing', async () => {
    const noCanvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    await expect(shareCard(['a', 'b'])).resolves.toBe('failed');
    noCanvas.mockRestore();
  });
});

describe('badges and chest prizes', () => {
  test('badges say in words whether they are earned, and locked ones say how', async () => {
    const c = ctx({ events: [{ id: 'theory:a', type: 'theory', source: 'a', tanga: 10, bilim: 10, at: 1 }] });
    const el = await renderMe(c);
    const [first, set] = el.querySelectorAll('.badges li');
    expect(first.classList.contains('is-earned')).toBe(true);
    expect(first.textContent).toContain(ru['me.badgeEarned']);
    expect(first.querySelector('.badge-how')).toBeNull();
    expect(set.textContent).toContain(ru['me.badgeLocked']);
    expect(set.querySelector('.badge-how').textContent).toBe(ru['badge.set.how']);
  });

  test('a chest with an accessory names the prize in the history; a used freeze shows no amount', async () => {
    const c = ctx({
      events: [
        { id: 'chest:d', type: 'chest', source: 'd', tanga: 0, bilim: 0, at: 1, item: 'doppi' },
        { id: 'freeze-used:e', type: 'freeze-used', source: 'e', tanga: 0, bilim: 0, at: 2 },
      ],
    });
    const el = await renderMe(c);
    const [freeze, chest] = el.querySelectorAll('.history li');
    expect(chest.textContent).toContain('Дуппи');
    expect(chest.textContent).not.toContain('+0');
    expect(freeze.querySelector('b')).toBeNull();
  });
});
