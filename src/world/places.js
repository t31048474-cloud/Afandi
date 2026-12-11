// Route → place in the world: which scene, which camera view, and which DOM surface the page
// docks on. Pure; no Three.js.

// The surface each view hosts the page on.
// The topic hub (the shelf view) is the lesson menu: a card centred over the room, as large as
// a phone, a laptop or a TV allows, instead of a page squeezed onto the cork board.
const PANELS = {
  facade: 'caption',
  cutaway: 'caption',
  overview: 'wall',
  shelf: 'lesson',
  podium: 'wall',
  wall: 'wall',
  board: 'board',
  tablet: 'tablet',
  table: 'table',
};

const TABLET = new Set(['homework', 'olympiad']);
const SUBJECT_TABLET = new Set(['mock', 'sheet']);

const STATIC = {
  '/': { scene: 'villa', view: 'facade' },
  '/subjects': { scene: 'villa', view: 'cutaway' },
  '/play': { scene: 'game', view: 'play' },
  '/garage': { scene: 'garage', view: 'podium' },
  '/me': { scene: 'hall', view: 'wall' },
  '/cards': { scene: 'hall', view: 'table' },
};

const decode = (part) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

export function placeFor(pathname) {
  const path = String(pathname ?? '/').split(/[?#]/)[0];
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path || '/';
  if (Object.hasOwn(STATIC, clean)) return { ...STATIC[clean] };
  const parts = clean.split('/').slice(1).map(decode);
  // /play/<subject>: the subject's own game page.
  if (parts[0] === 'play' && parts.length === 2) return { scene: 'game', view: 'play', subject: parts[1] };
  if (parts[0] === 's' && parts[1]) {
    const [, subject, second, third] = parts;
    if (parts.length === 2) return { scene: 'room', view: 'overview', subject };
    if (parts.length === 3) return SUBJECT_TABLET.has(second) ? { scene: 'room', view: 'tablet', subject } : { scene: 'room', view: 'shelf', subject, topic: second };
    if (parts.length === 4 && third === 'theory') return { scene: 'room', view: 'board', subject, topic: second };
    if (parts.length === 4 && TABLET.has(third)) return { scene: 'room', view: 'tablet', subject, topic: second };
  }
  return { scene: 'villa', view: 'cutaway' };
}

// 'none' is the game: the page is a plain page over a halted world.
export function panelFor(view) {
  return PANELS[view] ?? 'none';
}

export const samePlace = (a, b) => Boolean(a && b) && a.scene === b.scene && a.view === b.view && a.subject === b.subject && a.topic === b.topic;

// The scene a place lives in: one villa, one room per subject, one of each other place.
export const sceneKey = (place) => (place.scene === 'room' ? `room:${place.subject}` : place.scene);

// The villa cell a place is entered through.
export function cellFor(place) {
  if (!place) return null;
  if (place.scene === 'room') return place.subject;
  if (place.scene === 'hall') return place.view === 'table' ? 'cards' : 'hall';
  if (place.scene === 'garage') return place.scene;
  return null;
}
