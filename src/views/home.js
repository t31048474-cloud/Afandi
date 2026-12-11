// Yoʻl: the story of the product told while the donkey walks the road behind it.
import { h } from '../ui/dom.js';
import { hasWebGL } from '../ui/webgl.js';
import { nextTopic } from '../store/progress.js';

const STORY = ['problem', 'path', 'tanga', 'game'];
// Drawn again when the 3D world joins or is lost (main.js): with it, no hero scene of its own.
export const usesWorld = true;

let scene = null;
let visit = 0;

function pageProgress() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return max > 0 ? window.scrollY / max : 0;
}

async function mountScene(host, look, token) {
  try {
    const { createHeroScene } = await import('../three/hero-scene.js');
    if (token !== visit) return;
    scene = createHeroScene(host, { look, getProgress: pageProgress, onLost: () => host.classList.add('is-lost') });
    host.classList.add('has-scene');
  } catch {
    scene = null;
  }
}

// The stop the trail marks "Continue" (first open topic without theory) in the subject the
// pupil touched last, then in the ones before it. Null when every touched subject is done.
async function nextStop(state, content) {
  const lastAt = (topic) => Math.max(0, ...(topic.attempts ?? []).map((a) => a.at ?? 0));
  const touched = Object.entries(state.progress)
    .sort(([, a], [, b]) => lastAt(b) - lastAt(a))
    .map(([id]) => id);
  if (!touched.length || !content) return null;
  const { subjects } = await content.loadSubjects();
  const seen = new Set();
  for (const id of touched) {
    const subject = subjects.find((s) => id.startsWith(`${s.prefix}.`));
    if (!subject || seen.has(subject.id)) continue;
    seen.add(subject.id);
    const index = await content.loadSubjectIndex(subject.id);
    const topic = nextTopic(state, index.topics);
    if (topic) return { href: `/s/${subject.id}/${topic.id}`, topic };
  }
  return null;
}

// What the big button says must match where it goes.
async function callToAction(state, content, i18n) {
  if (!state.profile || !Object.keys(state.progress).length) return { href: '/subjects', label: i18n.t('home.cta'), stop: null };
  const stop = await nextStop(state, content).catch(() => null);
  return stop ? { href: stop.href, label: i18n.t('home.continue'), stop: stop.topic } : { href: '/subjects', label: i18n.t('play.toSubjects'), stop: null };
}

export async function render({ store, i18n, content, world }) {
  const state = store.getState();
  const name = state.profile?.playerName;
  const token = ++visit;
  // The page draws at once; the button learns its destination when the content has loaded.
  const studied = Boolean(state.profile && Object.keys(state.progress).length);
  const fallback = { href: '/subjects', label: i18n.t(studied ? 'play.toSubjects' : 'home.cta') };
  const buttons = [];
  const nextLine = h('p', { class: 'lead', hidden: true });

  const backdrop = h('div', { class: 'home-backdrop', aria: { hidden: 'true' } });
  const toTopics = () => {
    const a = h('a', { href: fallback.href, class: 'btn btn-primary btn-big' }, fallback.label);
    buttons.push(a);
    return a;
  };
  // First in the card, so the collapsed villa caption keeps it: one tap from home to a run
  // (go=1 starts it without the topic screen).
  const toGame = h('a', { href: '/play?go=1', class: 'btn btn-primary btn-big' }, i18n.t('home.play'));

  const chapters = [
    h(
      'section',
      { class: 'chapter chapter-hero' },
      h(
        'div',
        { class: 'chapter-card' },
        h('p', { class: 'eyebrow' }, name ? i18n.t('home.hello', { name }) : 'Afandi'),
        h('h1', null, i18n.t('home.title')),
        h('p', { class: 'lead' }, i18n.t('home.lead')),
        nextLine,
        h('div', { class: 'home-actions' }, toGame, toTopics()),
      ),
    ),
    ...STORY.map((id) =>
      h(
        'section',
        { class: 'chapter' },
        h('div', { class: 'chapter-card' }, h('h2', null, i18n.t(`home.${id}.title`)), h('p', null, i18n.t(`home.${id}.body`))),
      ),
    ),
    h(
      'section',
      { class: 'chapter chapter-end' },
      h('div', { class: 'chapter-card' }, h('h2', null, i18n.t('home.end.title')), h('p', null, i18n.t('home.end.body')), toTopics()),
    ),
  ];
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  // With the world the villa's façade is the backdrop; a second WebGL scene is not needed.
  if (!world && hasWebGL() && !reduced) mountScene(backdrop, state.inventory.equipped, token);

  const view = h('div', { class: 'view view-home' }, backdrop, ...chapters);
  view.ready = studied
    ? callToAction(state, content, i18n).then((cta) => {
        if (token !== visit) return;
        for (const a of buttons) {
          a.setAttribute('href', cta.href);
          a.textContent = cta.label;
        }
        if (cta.stop) {
          nextLine.textContent = i18n.t('home.nextStop', { topic: i18n.tx(cta.stop.title) });
          nextLine.hidden = false;
        }
      })
    : Promise.resolve();
  return view;
}

export function unmount() {
  visit += 1;
  scene?.dispose();
  scene = null;
}
