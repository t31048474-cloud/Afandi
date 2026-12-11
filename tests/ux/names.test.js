// The player and the donkey have separate names: sign-up asks only the player's, the
// donkey starts with a default name and is renamed in the garage, never to the player's.
import { test, expect, vi, describe, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { render as renderStart } from '../../src/views/start.js';
import { render as renderGarage, unmount as unmountGarage } from '../../src/views/garage.js';
import { render as renderMe } from '../../src/views/me.js';
import { render as renderHome, unmount as unmountHome } from '../../src/views/home.js';
import { renameDonkey, sameName } from '../../src/economy/shop.js';
import { bootstrap, requireProfile } from '../../src/main.js';
import { migrate, STORAGE_KEY } from '../../src/store/persist.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const dicts = { ru, uz, en, de };
const LANGS = ['uz', 'ru', 'en', 'de'];
const DONKEY = /ишак|eshak|donkey|esel/i;
const OLD = { donkeyName: 'Boy', grade: 7, createdAt: 1 };
const catalog = { subjects: [], stages: {} };

function ctx(state = {}, { lang = 'ru', search = '' } = {}) {
  return {
    store: createStore({ ...initialState(), ...state }),
    i18n: createI18n(dicts, lang),
    toast: { show: vi.fn() },
    navigate: vi.fn(),
    params: {},
    query: new URLSearchParams(search),
    langs: LANGS,
    content: { loadSubjects: async () => catalog, loadSubjectIndex: async () => ({ topics: [] }), loadTopic: async () => ({}) },
  };
}

// Everything a pupil can read or hear on the page, attributes included.
const readable = (el) =>
  [el.textContent, ...[...el.querySelectorAll('*')].flatMap((n) => ['placeholder', 'aria-label', 'title', 'alt'].map((a) => n.getAttribute(a) ?? ''))].join(' ');

const submit = (el, name, grade) => {
  el.querySelector('#player-name').value = name;
  if (grade !== undefined) el.querySelector('#grade').value = String(grade);
  el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};

beforeEach(() => (document.body.innerHTML = ''));

describe('sign-up', () => {
  test.each(LANGS)('in %s it never mentions the donkey and saves the player with a default donkey', async (lang) => {
    const c = ctx({}, { lang });
    const el = await renderStart(c);
    expect(readable(el)).not.toMatch(DONKEY);
    expect(el.querySelector('label[for="player-name"]').textContent).toBe(dicts[lang]['start.playerName']);
    expect(el.querySelector('#donkey-name')).toBeNull();
    submit(el, ' Ali ', 8);
    expect(c.store.getState().profile).toMatchObject({ playerName: 'Ali', donkeyName: dicts[lang]['garage.defaultName'], grade: 8 });
    expect(typeof c.store.getState().profile.createdAt).toBe('number');
  });

  test('an empty name is refused with a message about the player', async () => {
    const c = ctx();
    const el = await renderStart(c);
    submit(el, '   ', 7);
    expect(c.store.getState().profile).toBeNull();
    const input = el.querySelector('#player-name');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const error = el.querySelector(`#${input.getAttribute('aria-describedby')}`);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe(ru['start.playerRequired']);
  });

  test('a player called like the default donkey still gets a donkey with another name', async () => {
    const c = ctx({}, { lang: 'en' });
    submit(await renderStart(c), 'donkey ', 7);
    const { playerName, donkeyName } = c.store.getState().profile;
    expect(playerName).toBe('donkey');
    expect(sameName(playerName, donkeyName)).toBe(false);
  });

  test('every new key exists in all four languages', () => {
    for (const key of ['start.playerName', 'start.playerPlaceholder', 'start.playerRequired', 'start.title', 'start.lead', 'garage.defaultName', 'garage.sameAsPlayer']) {
      for (const [lang, dict] of Object.entries(dicts)) expect([lang, key, typeof dict[key]]).toEqual([lang, key, 'string']);
    }
    expect([ru, uz, en, de].map((d) => d['garage.defaultName'])).toEqual(['Ишачок', 'Eshakvoy', 'Donkey', 'Eselchen']);
    expect(ru['start.playerName']).toBe('Как тебя зовут?');
    expect(ru['garage.sameAsPlayer']).toBe('Имя ишака должно отличаться от твоего');
  });
});

describe('an old profile without the player name', () => {
  test('is sent to the start page from any guarded page, but not from home or start', () => {
    const s = { ...initialState(), profile: OLD };
    expect(requireProfile(s, '/subjects')).toBe('/start?next=%2Fsubjects');
    expect(requireProfile(s, '/garage')).toBe('/start?next=%2Fgarage');
    expect(requireProfile(s, '/')).toBeNull();
    expect(requireProfile(s, '/start')).toBeNull();
    expect(requireProfile({ ...s, profile: { ...OLD, playerName: '  ' } }, '/me')).toBe('/start?next=%2Fme');
    expect(requireProfile({ ...s, profile: { ...OLD, playerName: 'Ali' } }, '/me')).toBeNull();
  });

  test('the start page asks only the name, and saving keeps the donkey, the wallet and the progress', async () => {
    const progress = { 'mat.alg.lin-eq': { theory: true, check: {}, homework: {}, olympiad: {}, attempts: [] } };
    const c = ctx({ profile: OLD, wallet: { tanga: 640, bilim: 90 }, progress }, { search: 'next=%2Fsubjects' });
    const el = await renderStart(c);
    expect(el.querySelector('#player-name')).not.toBeNull();
    expect(el.querySelector('#grade')).toBeNull();
    expect(el.querySelector('input[name="lang"]')).toBeNull();
    expect(c.navigate).not.toHaveBeenCalled();
    expect(readable(el)).not.toMatch(DONKEY);
    submit(el, 'Ali');
    const s = c.store.getState();
    expect(s.profile).toEqual({ ...OLD, playerName: 'Ali' });
    expect(s.wallet).toEqual({ tanga: 640, bilim: 90 });
    expect(s.progress).toBe(progress);
    expect(c.navigate).toHaveBeenCalledWith('/subjects', { replace: true });
  });

  test('an old donkey named like the player gets the default name, and the free rename stays free', async () => {
    const c = ctx({ profile: { donkeyName: 'Ali', grade: 7, createdAt: 1 } });
    submit(await renderStart(c), ' ali ');
    expect(c.store.getState().profile).toMatchObject({ playerName: 'ali', donkeyName: ru['garage.defaultName'] });
    expect(c.store.getState().profile.renames ?? 0).toBe(0);
  });

  test('a stored profile still loads; a broken player name is dropped so the pupil is asked again', () => {
    expect(migrate({ version: 1, profile: OLD }).profile).toEqual(OLD);
    expect(migrate({ version: 1, profile: { ...OLD, playerName: 'Ali' } }).profile.playerName).toBe('Ali');
    for (const bad of [5, null, '', { a: 1 }]) expect('playerName' in migrate({ version: 1, profile: { ...OLD, playerName: bad } }).profile).toBe(false);
  });

  describe('through the app', () => {
    let app;
    beforeEach(() => {
      localStorage.clear();
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...initialState(), profile: OLD, wallet: { tanga: 640, bilim: 90 } }));
      document.body.innerHTML = '<div id="app"></div>';
      window.history.replaceState({}, '', '/subjects');
    });
    afterEach(() => app?.router.stop());

    test('/subjects opens the name question first and then the subjects', async () => {
      app = await bootstrap();
      expect(window.location.pathname).toBe('/start');
      expect(window.location.search).toBe('?next=%2Fsubjects');
      const outlet = document.getElementById('outlet');
      expect(outlet.querySelector('#grade')).toBeNull();
      submit(outlet, 'Ali');
      await vi.waitFor(() => expect(window.location.pathname).toBe('/subjects'));
      expect(app.store.getState().profile).toMatchObject({ playerName: 'Ali', donkeyName: 'Boy' });
      expect(app.store.getState().wallet.tanga).toBe(640);
    });
  });
});

describe('the donkey is named in the garage', () => {
  afterEach(() => unmountGarage());
  const named = { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 };

  test('sameName ignores case and the spaces around', () => {
    expect(sameName(' Ali ', 'ali')).toBe(true);
    expect(sameName('Ali', 'Alim')).toBe(false);
    expect(sameName('Ali', undefined)).toBe(false);
    expect(sameName('Ишачок', 'ишачок ')).toBe(true);
  });

  test.each(['Ali', ' ali ', 'ALI'])('renaming the donkey to the player name (%j) changes nothing', (name) => {
    const s = { ...initialState(), wallet: { tanga: 500, bilim: 0 }, profile: named };
    expect(renameDonkey(s, name, 1)).toBe(s);
  });

  test('the garage says why the player name is refused', async () => {
    const c = ctx({ profile: named });
    const el = await renderGarage(c);
    el.querySelector('#rename').value = ' ALI ';
    el.querySelector('[data-action="rename"]').click();
    expect(c.store.getState().profile.donkeyName).toBe('Boy');
    expect(c.toast.show).toHaveBeenCalledWith(ru['garage.sameAsPlayer'], { kind: 'warn' });
    el.querySelector('#rename').value = 'Yulduz';
    el.querySelector('[data-action="rename"]').click();
    expect(c.store.getState().profile).toMatchObject({ playerName: 'Ali', donkeyName: 'Yulduz' });
  });
});

describe('where each name is shown', () => {
  afterEach(() => unmountHome());
  const named = { playerName: 'Ali', donkeyName: 'Boy', grade: 7, createdAt: 1 };

  test('the profile heading and the rating row show the player', async () => {
    const el = await renderMe(ctx({ profile: named }));
    expect(el.querySelector('h1').textContent).toBe('Ali');
    expect(el.querySelector('.board li.is-me .board-name').textContent).toBe('Ali');
  });

  test('the home greeting names the player', async () => {
    const el = await renderHome(ctx({ profile: named }));
    expect(el.querySelector('.eyebrow').textContent).toBe(ru['home.hello'].replace('{name}', 'Ali'));
    expect(el.querySelector('.eyebrow').textContent).not.toContain('Boy');
  });

  test('the share card of a run still names the donkey', () => {
    expect(ru['share.title']).toMatch(/Ишак \{name\}/);
    expect(readFileSync('src/views/play.js', 'utf8')).toMatch(/shareCard\([^;]*donkeyName/s);
  });
});
