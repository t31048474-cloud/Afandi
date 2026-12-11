import 'katex/dist/katex.min.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/learning.css';
import './styles/game.css';
import './styles/home.css';
import './styles/study.css';
import './styles/world.css';
import Lenis from 'lenis';
import { createI18n } from './i18n/i18n.js';
import { createStore } from './store/store.js';
import { loadState, attachPersistence, STORAGE_KEY } from './store/persist.js';
import { createRouter } from './router.js';
import { loadSubjects, loadSubjectIndex, loadTopic, loadRiddles, loadPhotos } from './content/load.js';
import { h } from './ui/dom.js';
import { createSettingsCorner, applyTheme, applyLang, LANGS } from './ui/settings-corner.js';
import { createCompassNav } from './ui/compass-nav.js';
import { createXurjunHud } from './ui/xurjun-hud.js';
import { createToaster } from './ui/toast.js';
import { createRewardNotices } from './ui/reward-notices.js';
import { hasWebGL } from './ui/webgl.js';
import { placeFor } from './world/places.js';
import { attachPanel, detachPanel } from './world/panel.js';

// Every dictionary in src/i18n is picked up, so a language appears once its file exists.
const DICTS = Object.fromEntries(
  Object.entries(import.meta.glob('./i18n/*.json', { eager: true, import: 'default' })).map(([path, dict]) => [
    path.split('/').pop().replace('.json', ''),
    dict,
  ]),
);
import * as errorView from './views/error.js';

// The compass: the way out to the façade, the game (a random map; a topic is still chosen),
// the cards, the garage (the only place to dress and buy for the donkey) and the profile.
// The subjects are the villa itself, so they need no item of their own.
export const NAV_ITEMS = [
  { id: 'yol', path: '/', labelKey: 'nav.yol' },
  { id: 'oyin', path: '/play', labelKey: 'nav.oyin' },
  { id: 'kartalar', path: '/cards', labelKey: 'nav.kartalar' },
  { id: 'garaj', path: '/garage', labelKey: 'nav.garaj' },
  { id: 'men', path: '/me', labelKey: 'nav.men' },
];

export const ROUTES = [
  { path: '/', load: () => import('./views/home.js') },
  { path: '/subjects', load: () => import('./views/subjects.js') },
  { path: '/s/:subject', load: () => import('./views/subject.js') },
  { path: '/s/:subject/mock', load: () => import('./views/mock.js') },
  { path: '/s/:subject/sheet', load: () => import('./views/sheet.js') },
  { path: '/cards', load: () => import('./views/cards.js') },
  { path: '/s/:subject/:topic', load: () => import('./views/topic.js') },
  { path: '/s/:subject/:topic/theory', load: () => import('./views/theory.js') },
  { path: '/s/:subject/:topic/homework', load: () => import('./views/homework.js') },
  { path: '/s/:subject/:topic/olympiad', load: () => import('./views/olympiad.js') },
  { path: '/play', load: () => import('./views/play.js') },
  // One game page per subject: its topics only, and a run asks only the chosen topic.
  { path: '/play/:subject', load: () => import('./views/play.js') },
  { path: '/garage', load: () => import('./views/garage.js') },
  { path: '/me', load: () => import('./views/me.js') },
];
const notFound = () => import('./views/not-found.js');

// Old addresses that bookmarks and shared links may still carry. The wardrobe and the bazaar
// before it are the garage now; the sign-up form is gone (the name and grade live in the profile).
const LEGACY = { '/shop': '/garage', '/wardrobe': '/garage', '/start': '/me' };

// '/garage?item=x' → ['/garage', '?item=x']
const splitQuery = (path) => {
  const at = path.indexOf('?');
  return at < 0 ? [path, ''] : [path.slice(0, at), path.slice(at)];
};

// The query comes along: /wardrobe?item=x opens the garage on that item. /start?next=… drops
// its query: the profile page has no use for it.
export function legacyRedirect(path) {
  const [pathname, query] = splitQuery(path);
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (!Object.hasOwn(LEGACY, clean)) return null;
  return LEGACY[clean] + (clean === '/start' ? '' : query);
}

// Every page is open at once: no sign-up stands between the villa and a subject. A pupil
// without a profile gets one with the donkey's default name and no grade; the grade is
// chosen in the profile, and the subject trails stay locked until it is.
export function ensureProfile(state, donkeyName, at = Date.now()) {
  if (state.profile) return state;
  return { ...state, profile: { donkeyName, createdAt: at } };
}

function probeStorage(storage) {
  try {
    storage.setItem('afandi.probe', '1');
    storage.removeItem('afandi.probe');
    return true;
  } catch {
    return false;
  }
}

// Reading localStorage itself throws when site data is blocked.
function getStorage(win) {
  try {
    return win.localStorage;
  } catch {
    return null;
  }
}

function createLenis(win) {
  const reduceMotion = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  if (reduceMotion || typeof win.requestAnimationFrame !== 'function') return null;
  try {
    return new Lenis({ autoRaf: true });
  } catch {
    return null;
  }
}

function safeGet(storage, key) {
  try {
    return storage?.getItem(key);
  } catch {
    return null;
  }
}

// Tab titles, history entries and screen-reader page announcements name the page.
export function pageTitle(heading) {
  const text = heading?.textContent.replace(/\s+/g, ' ').trim();
  return text && text !== 'Afandi' ? `${text} · Afandi` : 'Afandi';
}

// Search results and link previews describe the site in the pupil's language.
function applyMeta(i18n, doc) {
  const description = i18n.t('meta.description');
  for (const meta of doc.querySelectorAll('meta[name="description"], meta[property="og:description"]')) {
    meta.setAttribute('content', description);
  }
}

// The first tab stop jumps to the compass, the only navigation.
function createSkipLink({ i18n, compass }) {
  const link = h(
    'a',
    {
      class: 'skip-link',
      href: '#compass',
      onclick: (event) => {
        // Handled here, or the router would take the hash link for a page change.
        event.preventDefault();
        compass.querySelector('.compass-trigger')?.focus();
      },
    },
    i18n.t('nav.skip'),
  );
  i18n.onChange(() => (link.textContent = i18n.t('nav.skip')));
  return link;
}

// A first-time visitor sees the site in the first browser language we speak.
export function browserLang(win, langs) {
  const wanted = win?.navigator?.languages ?? [win?.navigator?.language];
  for (const tag of wanted) {
    const base = String(tag ?? '').toLowerCase().split('-')[0];
    if (langs.includes(base)) return base;
  }
  return 'ru';
}

// Clear of the fixed corners; on phones the sticky header and the road bar are taller.
// Reduced motion has no Lenis, so the plain jump needs the same offset.
export function createScrollToEl(win, lenis) {
  return (el) => {
    const offset = win.matchMedia?.('(max-width: 860px)')?.matches ? 112 : 88;
    if (lenis) lenis.scrollTo(el, { offset: -offset });
    else win.scrollTo({ top: el.getBoundingClientRect().top + win.scrollY - offset });
  };
}

// The camera sets off as soon as the router knows the address, before the page has loaded;
// leaving /play wakes the world first. The game itself is no flight: the old page keeps its
// scene while the game loads, and syncWorld halts the world once the game page is shown.
export function flyWorld({ world, path, doc = document }) {
  const place = placeFor(path);
  if (place.scene === 'game') return place;
  const body = doc.body;
  if (body.classList.contains('world-off')) {
    body.classList.remove('world-off');
    world.resume();
  }
  world.goTo(place);
  return place;
}

// The page docks on its place once it is shown; /play halts the world (the game has its own
// canvas). fly sends the camera too (a world that joins late); for a page change the router's
// onStart has already done that. refresh: the same page drawn again, so an open caption sheet
// stays open. initial and open: see attachPanel.
export function syncWorld({ world, outlet, path, doc = document, i18n, win = window, fly = true, refresh = false, initial, open = false }) {
  const place = placeFor(path);
  // The panel listens first, so a place that settles at once is not missed.
  attachPanel(outlet, world, place, { i18n, win, refresh, initial, open });
  if (place.scene === 'game') {
    world.halt();
    doc.body.classList.add('world-off');
  } else if (fly) flyWorld({ world, path, doc });
  return place;
}

// Three.js and the scenes load only where WebGL works. The router does not wait for them: the
// page shows at once, and the world joins it when its chunk arrives, however late. makeWorld
// (tests) is the factory itself, or a promise of it.
function worldChunk(doc, makeWorld) {
  if (makeWorld) return makeWorld;
  if (!hasWebGL(doc)) return null;
  return import('./world/world.js').then(
    (m) => m.createWorld,
    () => null,
  );
}

// The pupil has begun to fill in a form on the page: drawing it again would wipe that.
function filling(outlet) {
  const focused = outlet.ownerDocument.activeElement;
  if (focused && outlet.contains(focused) && focused.matches('input, textarea, select, [contenteditable]')) return true;
  return [...outlet.querySelectorAll('input, textarea')].some((el) =>
    el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked : el.value !== el.defaultValue,
  );
}

// Like the router's own, so a world that is quick to arrive does not flash the bar.
const BAR_DELAY_MS = 150;
// The page works long before a slow world arrives: past this the bar stops waiting for it,
// and the world still joins whenever it comes.
const WORLD_BAR_MS = 8000;

// Once the browser has had a chance to paint: a frame, then a task. A page in the background
// draws no frames, so a timer stands in.
function afterPaint(win) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 100);
    win.requestAnimationFrame?.(() =>
      setTimeout(() => {
        clearTimeout(timer);
        resolve();
      }, 0),
    );
  });
}

export async function bootstrap({ win = window, storage = getStorage(win), makeWorld } = {}) {
  const doc = win.document;
  const chunk = worldChunk(doc, makeWorld);
  const storageOk = probeStorage(storage);
  const firstVisit = !safeGet(storage, STORAGE_KEY);
  const store = createStore(loadState(storage));
  attachPersistence(store, storage, { win });

  const langs = LANGS.filter((lang) => DICTS[lang]);
  const saved = firstVisit ? browserLang(win, langs) : store.getState().settings.lang;
  const i18n = createI18n(DICTS, langs.includes(saved) ? saved : 'ru');
  if (firstVisit && saved !== store.getState().settings.lang) store.setState((st) => ({ ...st, settings: { ...st.settings, lang: i18n.lang } }));
  if (!store.getState().profile) store.setState((st) => ensureProfile(st, i18n.t('garage.defaultName')));
  applyTheme(store.getState().settings.theme, doc);
  applyLang(i18n.lang, doc);
  applyMeta(i18n, doc);

  const lenis = createLenis(win);

  const outlet = h('main', { id: 'outlet', class: 'outlet' });
  const progress = h('div', { class: 'route-progress', hidden: true, aria: { hidden: 'true' } });
  const corner = createSettingsCorner({ store, i18n, doc, langs });
  const hud = createXurjunHud({ store, i18n, win });
  const content = {
    loadSubjects,
    loadSubjectIndex,
    loadRiddles,
    loadPhotos,
    loadTopic: (subject, topic) => loadTopic(subject, topic, i18n.lang),
  };
  const toast = createToaster({ root: doc.body });
  const pageScroll = createScrollToEl(win, lenis);
  // A page docked on a surface scrolls inside it, not the window.
  const scrollToEl = (el) => {
    if (!ctx.world || !outlet.dataset.panel || outlet.dataset.panel === 'none') return pageScroll(el);
    const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    el.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  };
  const ctx = { store, i18n, storageOk, content, toast, scrollToEl, langs };

  // The bar shows while a page or the world is on its way.
  let routeBusy = false;
  let worldBusy = false;
  const showProgress = () => (progress.hidden = !(routeBusy || worldBusy));

  // The page on screen and the world it was drawn with. Only the views that draw differently
  // with or without the world (they export usesWorld: home's hero scene, the garage's donkey
  // stage) are drawn again when the world joins or is lost; every other
  // page keeps what the pupil is doing, and only its panel follows. A redraw puts the focus back
  // on the same control and keeps the reading position. A form the pupil has begun holds it
  // back (owed) until the focus leaves the field with nothing half-filled.
  let shown = null;
  let owed = false;
  // The next redraw keeps the caption open: the pupil was using the page.
  let reopen = false;
  const stale = () => Boolean(shown) && shown.world !== (ctx.world ?? null);
  // What the pupil is reading, once the window has been scrolled: the first visible text block
  // at or below its top.
  const readingAt = () => {
    if (!(win.scrollY > 0)) return null;
    return (
      [...outlet.querySelectorAll('h1, h2, h3, h4, p, li, a, button, img')].find((el) => {
        if (el.closest('.world-bar')) return false;
        const box = el.getBoundingClientRect();
        return box.height > 0 && box.top >= 0;
      }) ?? null
    );
  };
  // The same element in the page drawn again: itself if still there, else by id or data key,
  // else by tag, class and text.
  const twin = (el) => {
    if (!el || outlet.contains(el)) return el;
    if (el.id) return doc.getElementById(el.id);
    const key = el.dataset?.item ?? el.dataset?.action;
    return (
      [...outlet.querySelectorAll(el.tagName)].find((n) =>
        key ? (n.dataset.item ?? n.dataset.action) === key : n.className === el.className && n.textContent === el.textContent,
      ) ?? null
    );
  };
  const redraw = ({ open = false } = {}) => {
    if (router.pending || !stale() || !shown.usesWorld) return false;
    if (filling(outlet)) {
      owed = true;
      return false;
    }
    owed = false;
    const focused = outlet.contains(doc.activeElement) ? doc.activeElement : null;
    const reading = readingAt();
    reopen = open;
    router.refresh().then(() => {
      twin(reading)?.scrollIntoView?.({ block: 'start' });
      twin(focused)?.focus?.({ preventScroll: true });
    });
    return true;
  };
  outlet.addEventListener('focusout', () => {
    if (owed) setTimeout(() => owed && redraw(), 0);
  });
  // The world joins once some page is on screen, not when the first one asked for has loaded:
  // the pupil may have left that one long before it arrives.
  let firstShown;
  const pageShown = new Promise((resolve) => (firstShown = resolve));

  let compass;
  const router = createRouter({
    routes: ROUTES,
    outlet,
    ctx,
    // Only old addresses are moved; nothing asks for a sign-up first.
    guard: (path) => legacyRedirect(path),
    notFound,
    error: async () => errorView,
    win,
    onBusy: (busy) => {
      routeBusy = busy;
      showProgress();
    },
    // The flight does not wait for the page's content; the page docks when it arrives.
    onStart: (path, { refresh }) => {
      if (ctx.world && !refresh) flyWorld({ world: ctx.world, path, doc });
    },
    onNavigate: (current, { refresh, scrollY, view, module }) => {
      shown = { path: current.path, world: view?.world ?? null, usesWorld: Boolean(module?.usesWorld) };
      firstShown();
      const open = refresh && reopen;
      reopen = false;
      if (!refresh) owed = false;
      compass.setActive(current.path);
      // The outlet is the scroll box of every docked panel: a new page starts at its top.
      if (!refresh) outlet.scrollTop = 0;
      doc.title = pageTitle(outlet.querySelector('h1'));
      // A page drawn again that was visible stays visible until it can dock.
      const initial = refresh && outlet.dataset.dock !== 'flying' ? 'free' : 'flying';
      if (ctx.world) syncWorld({ world: ctx.world, outlet, path: current.path, doc, i18n, win, fly: false, refresh, initial, open });
      if (lenis) lenis.scrollTo(scrollY, { immediate: true, force: true });
      else win.scrollTo?.(0, scrollY);
      // The world joined, or was lost, while this page was being drawn.
      redraw();
    },
  });
  compass = createCompassNav({ items: NAV_ITEMS, i18n, navigate: router.navigate });
  compass.id = 'compass';
  // The refresh re-renders the page, and onNavigate then retitles it.
  i18n.onChange(() => {
    applyMeta(i18n, doc);
    router.refresh();
  });
  createRewardNotices({ store, i18n, toast, win });

  // Fixed corners keep their places on screen; the DOM order is the tab order:
  // skip link, settings, compass, then the page as the main landmark.
  const skip = createSkipLink({ i18n, compass });
  const app = doc.getElementById('app');
  app.replaceChildren(progress, skip, corner, hud, compass, outlet);

  // The 3D world behind every page (first in the DOM, so it takes no tab stop). Without
  // WebGL, or once its context is lost, body.no-world and the pages work as before.
  const host = h('div', { class: 'world-host', aria: { hidden: 'true' } });
  const dropWorld = () => {
    delete ctx.world;
    host.remove();
    detachPanel(outlet);
    doc.body.classList.remove('has-world', 'world-off');
    doc.body.classList.add('no-world');
  };
  const attachWorld = (createWorld) => {
    if (createWorld) {
      app.prepend(host);
      try {
        ctx.world = createWorld(host, {
          store,
          i18n,
          content,
          reducedMotion: Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
          onPick: (path) => router.navigate(path),
          // The pages that used the world draw their own fallback.
          onLost: () => {
            dropWorld();
            redraw();
          },
          win,
        });
      } catch {
        ctx.world = null;
      }
      if (!ctx.world) dropWorld();
    }
    doc.body.classList.toggle('has-world', Boolean(ctx.world));
    doc.body.classList.toggle('no-world', !ctx.world);
  };
  // A world that arrives after the router has started: the camera goes where the router is (its
  // address is already in the bar) and the page on screen docks, or is drawn again with it. A
  // page still on its way docks itself when it is shown.
  const join = (createWorld) => {
    attachWorld(createWorld);
    if (!ctx.world) return;
    flyWorld({ world: ctx.world, path: win.location.pathname, doc });
    if (!shown || router.pending) return;
    // A pupil who has scrolled the page or has the focus on a control is using it: a caption
    // stays open (nothing they use folds away) and the reading position is kept.
    const focused = doc.activeElement;
    const engaged = win.scrollY > 0 || (outlet.contains(focused) && focused !== outlet.querySelector('h1'));
    if (redraw({ open: engaged })) return;
    const reading = readingAt();
    // The page is already on screen: it stays visible beside the scene until it can dock.
    syncWorld({ world: ctx.world, outlet, path: shown.path, doc, i18n, win, fly: false, initial: 'free', open: engaged });
    reading?.scrollIntoView?.({ block: 'start' });
  };
  if (typeof chunk === 'function') attachWorld(chunk);
  else if (!chunk) attachWorld(null);
  const started = router.start();
  if (chunk && typeof chunk !== 'function') {
    const stopBar = () => {
      clearTimeout(bar);
      clearTimeout(cap);
      worldBusy = false;
      showProgress();
    };
    const bar = setTimeout(() => {
      worldBusy = true;
      showProgress();
    }, BAR_DELAY_MS);
    const cap = setTimeout(stopBar, WORLD_BAR_MS);
    // Even a chunk that is already here waits until a page is on screen and painted: making the
    // world and building its first scene hold the main thread (and the GPU, which compiles its
    // shaders) for a while, and the page must not wait behind that.
    Promise.all([Promise.resolve(chunk).catch(() => null), pageShown])
      .then(([createWorld]) => afterPaint(win).then(() => createWorld))
      .then((createWorld) => {
        stopBar();
        join(createWorld);
      });
  }

  await started;
  if (!storageOk) toast.show(i18n.t('storage.unavailable'), { kind: 'warn', ttl: 8000 });
  return {
    store,
    i18n,
    router,
    lenis,
    storageOk,
    get world() {
      return ctx.world ?? null;
    },
  };
}

if (import.meta.env.MODE !== 'test') {
  bootstrap().catch(() => {
    document.getElementById('app').textContent = 'Afandi: sahifani yangilang · обновите страницу · reload the page · Seite neu laden';
  });
}
