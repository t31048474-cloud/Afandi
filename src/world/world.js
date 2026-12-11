// The world: one WebGL stage behind every page. goTo(place) loads the place's scene lazily,
// flies the camera there (a cut under reduced motion) and reports when it has settled, so the
// page can dock on the board, tablet or wall the camera looks at. The last goTo wins.
//
// Scenes are builders (villa.js, room.js, garage.js, wardrobe.js, hall.js):
// build*(opts) → { group, anchors, picks: { object, path }[], update(dt, { reducedMotion }),
// relabel?(i18n), dispose() } plus their own methods, reached through call(method, ...args).
// The villa is kept for the whole visit; any other scene is disposed when it is left.
import * as THREE from 'three';
import { createStage } from '../three/renderer.js';
// probeGpu reads the GPU name from a throwaway context (one per document), before the stage.
import * as webgl from '../ui/webgl.js';
import { panelFor, sceneKey, cellFor } from './places.js';
import { poseFor, createDirector } from './director.js';
import { QUALITY, qualityTier, lowerTier, builderQuality, detectDevice } from './quality.js';

const MAX_DPR = 1.5;

// Only the builders that exist are bundled; a missing one leaves its place without a world.
const MODULES = import.meta.glob('./{villa,room,garage,wardrobe,hall}.js');
const BUILD = { villa: 'buildVilla', room: 'buildRoom', garage: 'buildGarage', wardrobe: 'buildWardrobe', hall: 'buildHall' };
// Methods call() never forwards: the world owns a builder's life cycle.
const RESERVED = new Set(['dispose', 'update', 'relabel', 'group', 'anchors', 'picks']);
const SLOW_DT = 1 / 30;
const SLOW_SECONDS = 3;
// A finger moving up this far on the façade is a swipe (a scroll down, as the wheel does).
const SWIPE_PX = 48;

// The look the donkey wears, as a value: a sync from another tab brings a new object.
const lookKey = (look) => (look ? `${look.skin ?? ''}|${look.back ?? ''}|${look.head ?? ''}` : '');
const progressMoved = (state, prev) => state?.progress !== prev?.progress || state?.profile?.grade !== prev?.profile?.grade;
// What a scene's shelf is drawn from, as a value: persist rebuilds the whole state on every sync
// from another tab, and the same progress again must not repaint the books.
const progressKey = (state) => `${JSON.stringify(state?.progress ?? {})}|${state?.profile?.grade ?? ''}`;

async function loadBuilder(scene) {
  const load = MODULES[`./${scene}.js`];
  if (!load) return null;
  const module = await load();
  return module[BUILD[scene]] ?? null;
}

function toRect(x, y, width, height) {
  if (typeof DOMRect === 'function') return new DOMRect(x, y, width, height);
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height };
}

const openFor = (place) => (place.view === 'facade' ? 0 : 1);

export function createWorld(
  host,
  {
    store,
    i18n,
    content,
    reducedMotion = false,
    onPick,
    onLost,
    builders = null,
    stage: makeStage = createStage,
    tier: forcedTier,
    win = window,
    probeGpu = webgl.probeGpu,
  } = {},
) {
  const doc = host.ownerDocument ?? win.document;
  let disposed = false;
  let seq = 0;
  let target = null; // the latest place asked for
  let settled = null; // the place the camera rests at
  let settledAspect = 0;
  let active = null; // { key, builder | null }
  let lastPlace = null; // the place the active scene was last flown to
  let lastOpen;
  let hovered = null;
  let gestured = null; // the façade visit a scroll or a swipe has already opened
  let swipeFrom = null;
  let slowFor = 0;
  const loads = new Map(); // scene key → Promise<builder | null>
  const alive = new Set(); // builders built and not yet disposed
  const told = new WeakMap(); // builder → the progressKey its shelf shows
  const listeners = new Set();
  const pending = new Map(); // method → args, for the next scene that has the method
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let slowed = false;
  // One slow stretch lowers the tier one step, whichever check notices it first: the
  // renderer's probe and the counter below both fire while shaders compile at start.
  let streakLowered = false;
  const lowerOnce = () => {
    if (streakLowered) return;
    streakLowered = true;
    slowFor = 0;
    lower();
  };
  // The tier comes first: multisampling and the shadow map are fixed when the renderer is made.
  const forced = Object.hasOwn(QUALITY, forcedTier ?? '');
  let gpu = '';
  try {
    gpu = forced ? '' : String(probeGpu?.(doc) ?? '');
  } catch {
    gpu = '';
  }
  let tier = forced ? forcedTier : qualityTier({ ...detectDevice(win, null), gpu });
  const stage = makeStage(host, {
    alpha: true,
    fov: 42,
    antialias: tier !== 'low',
    shadows: QUALITY[tier].shadows > 0,
    // Builders bring their own lights and environment maps.
    environment: false,
    onLost: lose,
    onSlow: () => {
      // The renderer's probe has already switched shadows off and dropped to 1×: keep it so.
      slowed = true;
      if (streakLowered) applyQuality();
      else lowerOnce();
    },
  });
  stage.scene.environment = null;
  const { camera, canvas, renderer } = stage;
  // No name from the probe (none available, or it failed): the renderer's own context tells.
  if (!forced && !gpu) tier = qualityTier(detectDevice(win, renderer?.getContext?.()));
  applyQuality();
  const director = createDirector({ instant: reducedMotion });

  const aspectNow = () => camera.aspect || 16 / 9;
  const view = () => ({ aspect: aspectNow(), fov: camera.fov || 42 });
  const live = (token) => token === seq && !disposed;

  function applyQuality() {
    const q = QUALITY[tier];
    // Never above the renderer's own cap: a laptop wrongly put on high must not draw 2× pixels.
    renderer?.setPixelRatio?.(slowed ? 1 : Math.min(win.devicePixelRatio || 1, q.dpr, MAX_DPR));
    if (renderer?.shadowMap) {
      const on = q.shadows > 0 && !slowed;
      if (renderer.shadowMap.enabled !== on) {
        renderer.shadowMap.enabled = on;
        stage.scene.traverse((obj) => [obj.material].flat().forEach((m) => m && (m.needsUpdate = true)));
      }
    }
  }

  function lower() {
    if (disposed || tier === 'low') return;
    tier = lowerTier(tier);
    applyQuality();
    // Kept scenes were built for the old tier; the next visit builds them lighter.
    for (const key of [...loads.keys()]) if (key !== active?.key) discard(key, { force: true });
  }

  function drop(builder) {
    if (builder && alive.delete(builder)) builder.dispose?.();
  }

  async function subjectList() {
    try {
      const catalog = await content?.loadSubjects?.();
      return Array.isArray(catalog) ? catalog : (catalog?.subjects ?? []);
    } catch {
      return [];
    }
  }

  async function build(place) {
    const fn = builders ? builders[place.scene] : await loadBuilder(place.scene);
    if (typeof fn !== 'function') return null;
    const state = store?.getState?.() ?? {};
    const opts = { i18n, quality: builderQuality(tier), state };
    if (place.scene === 'villa') opts.subjects = await subjectList();
    if (place.scene === 'room') {
      const subjects = await subjectList();
      opts.subject = subjects.find((s) => s.id === place.subject) ?? { id: place.subject };
      opts.index = (await Promise.resolve().then(() => content?.loadSubjectIndex?.(place.subject)).catch(() => null)) ?? { topics: [] };
    }
    if (place.scene === 'garage') opts.look = state.inventory?.equipped;
    if (place.scene === 'wardrobe') opts.inventory = state.inventory;
    const builder = (await fn(opts)) ?? null;
    if (!builder) return null;
    if (disposed) {
      builder.dispose?.();
      return null;
    }
    alive.add(builder);
    told.set(builder, progressKey(state));
    // Built from the state as it was when the build began; catch up with a step taken meanwhile.
    const now = store?.getState?.();
    if (now && progressMoved(now, state)) tell(builder, now);
    return builder;
  }

  function tell(builder, state, key = progressKey(state)) {
    if (told.get(builder) === key) return;
    told.set(builder, key);
    try {
      builder.setProgress?.(state);
    } catch {
      // A scene that cannot redraw its shelf keeps the old one; the store's other listeners run.
    }
  }

  function acquire(place) {
    const key = sceneKey(place);
    if (!loads.has(key)) loads.set(key, build(place).catch(() => null));
    return loads.get(key);
  }

  // A scene loaded for a place that was abandoned on the way.
  function discard(key, { force = false } = {}) {
    if (key === active?.key || (target && sceneKey(target) === key)) return;
    if (key === 'villa' && !force) return;
    const loading = loads.get(key);
    if (!loading) return;
    loads.delete(key);
    loading.then(drop);
  }

  function activate(key, builder) {
    const prev = active;
    if (prev?.builder) {
      prev.builder.highlight?.(null);
      stage.scene.remove(prev.builder.group);
    }
    // The villa is kept; any other scene (or a failed load, to be tried again) is let go.
    if (prev && (prev.key !== 'villa' || !prev.builder)) {
      loads.delete(prev.key);
      drop(prev.builder);
    }
    active = { key, builder };
    hovered = null;
    lastOpen = undefined;
    if (builder?.group) {
      stage.scene.add(builder.group);
      builder.group.updateMatrixWorld(true);
    }
    for (const [method, args] of pending) if (typeof builder?.[method] === 'function') builder[method](...args);
    pending.clear();
  }

  function prepare(place) {
    const builder = active?.builder;
    if (!builder) return;
    if (place.scene === 'room') builder.setTopic?.(place.topic ?? null);
    if (place.scene === 'garage') builder.setLook?.(store?.getState?.().inventory?.equipped);
  }

  function applyCamera() {
    const pose = director.pose;
    if (!pose) return;
    camera.position.set(...pose.position);
    camera.lookAt(...pose.target);
    camera.updateMatrixWorld();
    const open = director.open;
    if (active?.key === 'villa' && open !== lastOpen) {
      lastOpen = open;
      active.builder?.setOpen?.(open);
    }
  }

  // aspect: the one the resting pose was framed for. The screen may have turned during the
  // flight; then the next frame sees the difference and frames the place again.
  function settle(place, aspect = aspectNow()) {
    settled = place;
    settledAspect = aspect;
    applyCamera();
    for (const fn of [...listeners]) fn(place);
  }

  // The surface the page now covers (board, tablet, wall, table), so a scene can hide what the
  // page shows anyway, such as the 3D tablet's own title; null while flying. The page's panel
  // says so (cover), because only it knows whether it sits on the surface or, on a phone or
  // beside a surface too small for it, below or beside the scene.
  function dock(name) {
    try {
      active?.builder?.setDocked?.(name ?? null);
    } catch {
      // A scene that cannot follow keeps showing its surface under the page.
    }
  }

  async function run(token, place) {
    const key = sceneKey(place);
    let entered = false;
    let entry = null;
    if (active?.key !== key) {
      const from = active;
      const fromPlace = lastPlace;
      const loading = acquire(place);
      // Out of the villa through the room's own cell.
      const cell = from?.key === 'villa' ? cellFor(place) : null;
      const door = cell ? poseFor({ view: cell }, from.builder?.anchors, view()) : null;
      if (door) {
        const arrived = await director.fly(door, 1);
        applyCamera();
        if (!arrived || !live(token)) return discard(key);
      }
      const builder = await loading;
      if (!live(token)) return discard(key);
      activate(key, builder);
      entered = true;
      // Back into the villa at the cell just left; into a room from its overview.
      const anchors = builder?.anchors;
      if (key === 'villa' && cellFor(fromPlace)) entry = poseFor({ view: cellFor(fromPlace) }, anchors, view());
      else if (place.scene === 'room' && from) entry = poseFor({ view: 'overview' }, anchors, view());
      if (entry) {
        director.cut(entry, 1);
        applyCamera();
      }
    }
    lastPlace = place;
    prepare(place);
    const framing = view();
    const pose = poseFor(place, active?.builder?.anchors, framing);
    if (pose && entered && !entry) director.cut(pose, openFor(place));
    else if (pose) {
      const arrived = await director.fly(pose, openFor(place));
      if (!arrived || !live(token)) return;
    }
    settle(place, framing.aspect);
  }

  function goTo(place) {
    if (disposed || !place) return;
    const token = ++seq;
    target = place;
    settled = null;
    gestured = null;
    swipeFrom = null;
    dock(null);
    if (place.scene === 'game') return;
    if (hovered) active?.builder?.highlight?.(null);
    hovered = null;
    run(token, place).catch(() => {
      // A scene that throws while being shown leaves its place without a world; the next
      // goTo starts afresh (a kept villa comes back from its cache).
      if (!live(token)) return;
      activate('none', null);
      settle(place);
    });
  }

  // ---------- panels ----------
  function panelAnchor(name) {
    const anchors = active?.builder?.anchors ?? {};
    const anchor = anchors[name];
    if (!anchor) return null;
    if (anchor.userData?.panel) return anchor;
    const other = anchors[anchor.userData?.panelAnchor];
    if (other?.userData?.panel) return other;
    if (panelFor(name) === 'wall' && anchors.wall?.userData?.panel) return anchors.wall;
    return null;
  }

  // The panel's rectangle on screen, from the camera as it stands; null when off screen.
  function anchorRect(name) {
    if (disposed) return null;
    const anchor = panelAnchor(name);
    const panel = anchor?.userData?.panel;
    const box = canvas.getBoundingClientRect();
    if (!panel || !box.width || !box.height) return null;
    anchor.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    const v = new THREE.Vector3();
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        v.set((sx * panel.width) / 2, (sy * panel.height) / 2, 0);
        anchor.localToWorld(v).project(camera);
        if (!(v.z > -1 && v.z < 1)) return null;
        const x = box.left + ((v.x + 1) / 2) * box.width;
        const y = box.top + ((1 - v.y) / 2) * box.height;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    if (x1 <= box.left || y1 <= box.top || x0 >= box.left + box.width || y0 >= box.top + box.height) return null;
    return toRect(x0, y0, x1 - x0, y1 - y0);
  }

  // ---------- pointer ----------
  function pickAt(event) {
    const picks = active?.builder?.picks ?? [];
    const box = canvas.getBoundingClientRect();
    if (!picks.length || !box.width || !box.height || !director.pose) return null;
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(
      picks.map((p) => p.object),
      true,
    );
    for (const hit of hits) {
      for (let o = hit.object; o; o = o.parent) {
        const pick = picks.find((p) => p.object === o);
        if (pick) return pick;
      }
    }
    return null;
  }

  // On /start the sign-up sheet is open over the façade: a tap must not leave the form, not
  // even through a cell of the house behind it.
  const signingUp = () => target?.view === 'facade' && target.sheet === 'open';
  const onFacade = () => target?.view === 'facade' && target.sheet !== 'open';

  function onClick(event) {
    if (disposed || signingUp()) return;
    // The first tap on the façade opens the house.
    if (onFacade()) return onPick?.('/subjects');
    const pick = pickAt(event);
    if (pick?.path) onPick?.(pick.path);
  }

  function onMove(event) {
    if (disposed) return;
    if (signingUp()) {
      canvas.style.cursor = '';
      onLeave();
      return;
    }
    if (onFacade()) {
      canvas.style.cursor = 'pointer';
      return;
    }
    const pick = pickAt(event);
    canvas.style.cursor = pick?.path ? 'pointer' : '';
    const object = pick?.object ?? null;
    if (object === hovered) return;
    hovered = object;
    active?.builder?.highlight?.(object);
  }

  function onLeave() {
    if (hovered) active?.builder?.highlight?.(null);
    hovered = null;
  }

  // Scrolling down on the façade (or swiping up on a touch screen) opens it too, once per visit.
  function openByGesture() {
    if (disposed || !onFacade() || gestured === target) return;
    gestured = target;
    onPick?.('/subjects');
  }

  function onWheel(event) {
    if (event.deltaY > 0) openByGesture();
  }

  const touchY = (event) => (event.touches?.[0] ?? event.changedTouches?.[0])?.clientY;

  function onTouchStart(event) {
    swipeFrom = event.touches?.length === 1 ? touchY(event) : null;
  }

  function onTouchMove(event) {
    const y = touchY(event);
    if (!Number.isFinite(swipeFrom) || !Number.isFinite(y) || swipeFrom - y < SWIPE_PX) return;
    swipeFrom = null;
    openByGesture();
  }

  function onTouchEnd() {
    swipeFrom = null;
  }

  canvas.addEventListener('click', onClick);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: true });
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: true });
  canvas.addEventListener('touchend', onTouchEnd, { passive: true });
  canvas.addEventListener('touchcancel', onTouchEnd, { passive: true });

  const offLang = i18n?.onChange?.(() => {
    for (const builder of alive) builder.relabel?.(i18n);
  });
  const offStore = store?.subscribe?.((state, prev) => {
    const look = state?.inventory?.equipped;
    // By value: the same look again must not wipe a try-on in the wardrobe or a garage preview.
    if (lookKey(look) !== lookKey(prev?.inventory?.equipped)) active?.builder?.setLook?.(look);
    // The room's books, ribbons and "your grade" shelf follow progress and the grade.
    if (progressMoved(state, prev)) {
      const key = progressKey(state);
      for (const builder of alive) tell(builder, state, key);
    }
  });

  // ---------- frames ----------
  function tick(dt) {
    if (disposed) return;
    if (director.step(dt)) applyCamera();
    else if (settled && settled === target && aspectNow() !== settledAspect) {
      // The screen turned or resized: frame the place again and let the panel follow.
      const framing = view();
      const pose = poseFor(settled, active?.builder?.anchors, framing);
      if (pose) director.cut(pose, director.open);
      settle(settled, framing.aspect);
    }
    try {
      active?.builder?.update?.(dt, { reducedMotion });
    } catch {
      // One bad frame of an idle animation must not stop the loop.
    }
    if (dt > SLOW_DT) slowFor += dt;
    else {
      slowFor = 0;
      streakLowered = false;
    }
    if (slowFor >= SLOW_SECONDS - 1e-9) lowerOnce();
  }
  stage.start(tick);

  function dispose() {
    if (disposed) return;
    disposed = true;
    seq += 1;
    director.stop();
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('touchstart', onTouchStart);
    canvas.removeEventListener('touchmove', onTouchMove);
    canvas.removeEventListener('touchend', onTouchEnd);
    canvas.removeEventListener('touchcancel', onTouchEnd);
    offLang?.();
    offStore?.();
    for (const builder of [...alive]) drop(builder);
    loads.clear();
    pending.clear();
    listeners.clear();
    active = null;
    stage.dispose();
  }

  function lose() {
    if (disposed) return;
    dispose();
    const body = doc.body;
    if (!body.classList.replace('has-world', 'no-world')) body.classList.add('no-world');
    onLost?.();
  }

  return {
    goTo,
    anchorRect,
    onSettled(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    // Forwards to the active scene; a scene still on its way gets the call when it arrives.
    call(method, ...args) {
      if (disposed || RESERVED.has(method)) return undefined;
      const builder = active?.builder;
      if (typeof builder?.[method] === 'function') return builder[method](...args);
      pending.delete(method);
      pending.set(method, args);
      return undefined;
    },
    // From the page's panel: the surface it now covers, or null.
    cover(name) {
      if (!disposed) dock(name);
    },
    halt: () => !disposed && stage.halt(),
    resume: () => !disposed && stage.resume(),
    dispose,
    get tier() {
      return tier;
    },
    get place() {
      return settled;
    },
  };
}
