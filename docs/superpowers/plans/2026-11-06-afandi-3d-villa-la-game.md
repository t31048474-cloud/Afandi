# Afandi 3D: Villa and LA Armageddon — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Afandi into one 3D world — a villa whose rooms are the subjects — and replace the runner with "Los Angeles: Armageddon" (turns at crossroads, tsunami closed tests), with pounds, a wardrobe and player names, in time for demo day on 2026-11-09.

**Architecture:** Part A (day 1) changes the game and the small product rules without touching the shell: pure logic in `src/game/logic.js` and `src/game/route.js`, a new city and wave in `src/game/la-world.js` and `src/game/tsunami.js` behind the existing scene-driver interface, and dictionary/view changes for £, names and the wardrobe. Part B (day 2) adds `src/world/`: one persistent Three.js world that maps router paths to places, flies the camera, and docks the existing DOM views as panels on a board, a tablet or a wall. Without WebGL the site stays exactly as it is now.

**Tech Stack:** Vite 8, vanilla ES modules, Three.js r187 (WebGL 2, `three/addons` for `mergeGeometries` and bloom), Vitest 5 + jsdom, Lenis, KaTeX.

**Spec:** `docs/superpowers/specs/2026-11-06-afandi-3d-villa-la-game-design.md`

## Global Constraints

- Four interface languages (uz, ru, en, de); every new key exists in all four with the same `{placeholders}`; uz is Latin with ʻ (U+02BB) and ʼ (U+02BC); ru uses ты, uz sen, de du.
- Dictionary files `src/i18n/*.json` are shared: change them only with `node scripts/i18n-set.mjs <file.json>` (Task 0), never by hand while others work.
- Money: the stored field stays `tanga`; every shown amount is `£` + the language's number format (`+£20`, `£1 240` in ru, `£1,240` in en, `£1.240` in de). No dictionary value may contain «танга», "tanga" or "Tanga".
- No bazaar anywhere in the UI: the place is the wardrobe (`/wardrobe`; `/shop` redirects).
- The sign-up screen never mentions the donkey. Player name and donkey name are separate; the donkey's name may not equal the player's name (trimmed, case-insensitive).
- The game is always playable: no theory or homework required. The daily earning cap (300) stays.
- Performance: villa cutaway ≤ 150 draw calls and ≤ 300k triangles on `high` (≤ 120k on `low`); city ≤ 200 draw calls; ≥ 30 fps on an Intel HD 4000-class laptop and a mid Android at the auto-picked tier.
- No WebGL or a lost context → no world, `body.no-world`, the current pages work. `prefers-reduced-motion` → world shown, camera cuts instead of flights, no idle animation.
- The hill sign reads AFANDI; no copy of the real Hollywood sign, no real brand names.
- All existing tests stay green; run `npx vitest run` and `npm run build` before every commit that ends a task.

## Review Focus

1. An existing pupil whose profile has `donkeyName` but no `playerName` opens any page — they are asked their name once, keep all progress, and their old name stays the donkey's name. (Task 2)
2. A pupil with no opened topic opens `/play` — the game starts with questions from every available topic, not a "do the theory first" screen. (Task 4)
3. A tsunami slot comes up but the run's pool has no task with 4 or more options — the closed test shows the 3 options it has (A–C) and still works. (Task 4)
4. The pupil taps three rooms quickly, or presses Back during a camera flight — the last place wins and the panel shows that place's content, never a stale one. (Task 6)
5. WebGL is lost while inside the villa (GPU reset, too many contexts on a phone) — the world is removed and the current page keeps working, no blank screen. (Task 6)

---

## Execution groups

Tasks inside a group touch disjoint files and can run in parallel. Task 0 runs first, alone.

| Group | Day | Tasks | Owns |
|---|---|---|---|
| 0 | 1 | 0 | `scripts/i18n-set.mjs` |
| A1 | 1 | 1, 2, 3 | i18n values, `xurjun-hud.js`, `start.js`, `garage.js`, `economy/shop.js`, `economy/catalog.js`, `me.js`, `home.js`, `main.js`, `compass-nav.js`, `views/shop.js`→`views/wardrobe.js`, `store/persist.js` |
| A2 | 1 | 4 | `game/logic.js`, `game/route.js`, `views/play.js`, `styles/game.css` |
| A3 | 1 | 5 | `game/la-world.js`, `game/tsunami.js`, `game/scene.js`, `game/gates.js` |
| B | 2 | 6, 7, 8, 9 | `src/world/*`, `styles/world.css`, `main.js` (Task 6 only) |
| C | 3 | 10 | polish, phone check, deploy, `docs/demo-script.md` |

---

### Task 0: Shared dictionary tool

**Files:**
- Create: `scripts/i18n-set.mjs`
- Test: `tests/scripts/i18n-set.test.js`

**Interfaces:**
- Produces: CLI `node scripts/i18n-set.mjs <file.json>` where the file is `{ "key": { "ru": "…", "uz": "…", "en": "…", "de": "…" } }`; adds or replaces those keys in all four `src/i18n/*.json`, keeps key order, writes `JSON.stringify(dict, null, 2) + '\n'`, holds a lock directory `os.tmpdir()/afandi-i18n.lock` (mkdir, retry 50 ms, give up after 20 s). Also exports `setKeys(dicts, input) → dicts` (pure) for the test.

- [ ] **Step 1: Write the failing test** — `setKeys` adds a new key to all four, replaces an existing value, and throws `"<key>: de is missing"` when a language is absent and `"<key>: en placeholders differ from ru"` when `{n}` sets differ.
- [ ] **Step 2: Run** `npx vitest run tests/scripts/i18n-set.test.js` — expect FAIL (module not found).
- [ ] **Step 3: Implement** `setKeys` and the CLI wrapper with the lock.
- [ ] **Step 4: Run** the test — expect PASS. Run the CLI once on a temp file with an existing key and value to confirm `git diff src/i18n` is empty.
- [ ] **Step 5: Commit** `feat: i18n-set script for safe parallel dictionary edits`.

---

### Task 1: Pounds everywhere

**Files:**
- Modify: `src/i18n/*.json` (via Task 0 tool), `src/ui/xurjun-hud.js`, `src/economy/catalog.js` (the arava description `×1,5 танга` etc.)
- Test: `tests/ux/pounds.test.js`

**Interfaces:**
- Produces: `i18n.money(n: number) → string` in `src/i18n/i18n.js`, returning `'£' + fmt(n)` (negative: `'−£' + fmt(|n|)`). Dictionary templates keep the placeholder name `{tanga}` but read `£{tanga}`.

- [ ] **Step 1: Write the failing tests**

```js
test('no shown text says tanga', () => {
  for (const [lang, dict] of Object.entries({ ru, uz, en, de }))
    expect([lang, Object.values(dict).filter((v) => /танга|tanga/i.test(v))]).toEqual([lang, []]);
  for (const item of [...SKINS, ...ACCESSORIES])
    for (const text of [...Object.values(item.name), ...Object.values(item.about)]) expect(text).not.toMatch(/танга|tanga/i);
});
test('money puts the pound sign before the language number', () => {
  expect(createI18n(dicts, 'en').money(1240)).toBe('£1,240');
  expect(createI18n(dicts, 'de').money(1240)).toBe('£1.240');
  expect(createI18n(dicts, 'ru').money(-800)).toBe('−£800');
});
test('the reward toast and the HUD read in pounds', () => {
  expect(ru['toast.reward'].replace('{tanga}', '20').replace('{bilim}', '10')).toBe('+£20 · +10 билим');
  // HUD: the tanga field's label is '£'
});
```

- [ ] **Step 2: Run** `npx vitest run tests/ux/pounds.test.js` — expect FAIL.
- [ ] **Step 3: Implement** `money`; rewrite every dictionary value that names tanga to use `£` (≈ 23 keys per language: `hud.tanga` → `£`, `toast.reward` → `+£{tanga} · +{bilim} …`, `olympiad.setDone`, `notice.*`, `me.import*`, `riddle.reward`, `home.tanga.*` — retell "Учёба приносит фунты" etc.); update catalog `about` texts; in shop/garage prices, history amounts and the HUD use `i18n.money`.
- [ ] **Step 4: Run** the new test and `npx vitest run` — update only expectations that quote the old word.
- [ ] **Step 5: Commit** `feat: money is shown in pounds`.

---

### Task 2: Player name at sign-up, donkey name in the garage

**Files:**
- Modify: `src/views/start.js`, `src/views/garage.js`, `src/economy/shop.js` (`renameDonkey`), `src/main.js` (`requireProfile`), `src/views/me.js`, `src/views/home.js`, `src/i18n/*.json`
- Test: `tests/ux/names.test.js`

**Interfaces:**
- Produces: profile shape `{ playerName: string, donkeyName: string, grade: number, createdAt: number, renames?: number }`; `sameName(a, b) → boolean` (trimmed, case-insensitive) exported from `src/economy/shop.js`; `requireProfile(state, pathname)` also sends a profile without `playerName` to `/start?next=…`.
- New keys: `start.playerName` (ru «Как тебя зовут?»), `start.playerPlaceholder`, `start.playerRequired`, `start.title` and `start.lead` rewritten without the donkey, `garage.defaultName` (ru «Ишачок», uz «Eshakvoy», en «Donkey», de «Esel»), `garage.sameAsPlayer` (ru «Имя ишака должно отличаться от твоего»).

- [ ] **Step 1: Write the failing tests** — (a) sign-up in each of the four languages renders no text matching `/ишак|eshak|donkey|esel/i` and saves `{ playerName: 'Ali', donkeyName: i18n.t('garage.defaultName'), grade }`; (b) a stored profile `{ donkeyName: 'Boy', grade: 7, createdAt: 1 }` sends `/subjects` to `/start?next=%2Fsubjects`, the start page shows only the name field, and saving keeps `donkeyName: 'Boy'`, wallet and progress; (c) `renameDonkey` with the player's name (any case, extra spaces) returns the same state and the garage shows `garage.sameAsPlayer`; (d) `/me` heading and the rating row show `playerName`; the home greeting uses `playerName`; the share card still uses `donkeyName`.
- [ ] **Step 2: Run** `npx vitest run tests/ux/names.test.js` — expect FAIL.
- [ ] **Step 3: Implement** the start page (one form; name-only mode when a profile exists without `playerName`), `sameName`, the rename refusal, the guard and the name sources.
- [ ] **Step 4: Run** the new test and `npx vitest run`; fix onboarding tests that typed into `#donkey-name` (now `#player-name`).
- [ ] **Step 5: Commit** `feat: sign-up asks the player's name; the donkey is named in the garage`.

---

### Task 3: Wardrobe instead of bazaar

**Files:**
- Rename: `src/views/shop.js` → `src/views/wardrobe.js` (`git mv`)
- Modify: `src/main.js` (`NAV_ITEMS`, `ROUTES`, guard), `src/ui/compass-nav.js` (icon), `src/i18n/*.json`, tests that import the shop view or visit `/shop`
- Test: `tests/ux/wardrobe.test.js`

**Interfaces:**
- Produces: route `/wardrobe` → `views/wardrobe.js` (same `render(ctx)` as the shop had; root class `view view-wardrobe`); `legacyRedirect(pathname) → string|null` exported from `src/main.js` (`'/shop'` → `'/wardrobe'`), applied in the router guard before `requireProfile`; nav item `{ id: 'gardirob', path: '/wardrobe', labelKey: 'nav.gardirob' }` replacing `bozor`; compass icon `gardirob` (a hanger).
- Keys: `nav.gardirob` (ru «Гардероб», uz «Garderob», en «Wardrobe», de «Garderobe»); every value that said Базар/Bozor/Bazaar/Basar is reworded for the wardrobe.

- [ ] **Step 1: Write the failing tests** — `legacyRedirect('/shop') === '/wardrobe'`, `legacyRedirect('/me') === null`; `NAV_ITEMS` has `/wardrobe` and no `/shop`; no dictionary value matches `/базар|bozor|bazaar|basar/i`; rendering `/wardrobe` shows the items with £ prices and the buy confirm from the old shop.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the new test and `npx vitest run`.
- [ ] **Step 5: Commit** `feat: the bazaar becomes the wardrobe`.

---

### Task 4: Game rules and the play view — always open, crossroads, tsunami closed tests

**Files:**
- Modify: `src/game/logic.js`, `src/views/play.js`, `src/styles/game.css`, `src/i18n/*.json`
- Create: `src/game/route.js`
- Test: `tests/game/la-rules.test.js`, `tests/ux/la-play.test.js`

**Interfaces:**
- Consumes (from Task 5, implemented in parallel): scene driver methods below. The quiz driver in `play.js` implements the same methods so jsdom tests run without WebGL.
- Produces in `src/game/logic.js`:
  - `KINDS = { GATES: 'gates', CROSSROAD: 'crossroad', TSUNAMI: 'tsunami' }`
  - `kindFor(index: number) → kind` — `TSUNAMI` when `(index + 1) % 4 === 0`, else `CROSSROAD` when `index % 3 === 1`, else `GATES`.
  - `arrangeForKinds(questions, rng) → questions` — moves tasks with ≥ 4 options into tsunami slots when the pool has them; keeps everything else in place.
  - `prepareClosed(task, rng) → { options: number[], correct: number }` — up to 4 option indexes (answer included, shuffled), letters A–D.
  - `WAVE_BONUS = 5`; `resolveRun(run, outcome, { wave = false } = {})` adds `WAVE_BONUS` to `run.bonus` when `wave && outcome === 'correct'`.
  - `playableGroups(groups: {subject, topics}[], isOpen: (topicId) => boolean) → groups` — open topics; if none is open anywhere, every available topic.
- Produces in `src/game/route.js` (used by Task 5 too): `EXITS = ['left', 'straight', 'right']`; `turnFor(exit: 0|1|2) → -1|0|1`; `segmentFor(kind) → 'street'|'crossroad'|'beach'`.
- Driver interface (both drivers): existing `startGate(labels, seconds, onArrive(lane))`, `move`, `steerAt`, `choose`, `skip`, `pause`, `resume`, `dispose`, `mode`; new `startCrossroad(labels, seconds, onArrive(exit))` (labels for left/straight/right; `move(±1)` and `choose(exit)` pick the exit), `startTsunami(seconds, onArrive())` (the wave reaches the donkey at `seconds`), `effect('jump' | 'wave' | 'correct' | 'wrong' | 'boost')`.
- New keys: `play.tsunami` (ru «Цунами! Закрытый тест»), `play.crossroad` (ru «Перекрёсток: выбери улицу»), `play.exitLeft`, `play.exitStraight`, `play.exitRight`, `play.waveJump` (ru «Ишак перепрыгнул волну! +£5»), `play.waveHit`, `play.cityTitle` (ru «Лос-Анджелес: Армагеддон»).

- [ ] **Step 1: Write the failing rule tests** (`tests/game/la-rules.test.js`)

```js
test('a run of 15 has all three kinds, the tsunami every 4th', () => {
  const kinds = [...Array(15)].map((_, i) => kindFor(i));
  expect(kinds.filter((k) => k === KINDS.TSUNAMI).length).toBe(3);
  expect([3, 7, 11].every((i) => kinds[i] === KINDS.TSUNAMI)).toBe(true);
  expect(kinds).toContain(KINDS.CROSSROAD);
});
test('tsunami slots get four-option tasks when the pool has them, three otherwise', () => { /* … */ });
test('prepareClosed keeps the answer and at most four options', () => { /* … */ });
test('a jump over the wave pays the bonus once, a hit costs a life', () => {
  const r = resolveRun(run, 'correct', { wave: true });
  expect(r.bonus - run.bonus).toBe(WAVE_BONUS);
  expect(resolveRun(run, 'wrong', { wave: true }).lives).toBe(run.lives - 1);
});
test('with nothing opened, every available topic is playable', () => { /* playableGroups */ });
test('turnFor maps exits to turns', () => expect(EXITS.map((_, i) => turnFor(i))).toEqual([-1, 0, 1]));
```

- [ ] **Step 2: Run** `npx vitest run tests/game/la-rules.test.js` — expect FAIL.
- [ ] **Step 3: Implement** the logic and `route.js`.
- [ ] **Step 4: Write the failing view tests** (`tests/ux/la-play.test.js`, quiz driver in jsdom, fake timers) — a pupil with no opened topic gets a Start button; question 2 shows `.run-crossroad` with three exit buttons labelled with arrows and answers; question 4 shows `.run-tsunami` with A–D buttons and keys `1`–`4`; a right tsunami answer adds £5 to the HUD, a wrong one removes a heart; pause (Esc) freezes the wave timer too.
- [ ] **Step 5: Implement** the play view: `playableGroups` in place of the unlock filter, per-kind question UI, `driver.startCrossroad` / `startTsunami`, effects, quiz-driver counterparts; title `play.cityTitle`.
- [ ] **Step 6: Run** both test files and `npx vitest run`.
- [ ] **Step 7: Commit** `feat: LA game rules — always open, crossroads and tsunami closed tests`.

---

### Task 5: The burning city, the crossroads and the wave (3D)

**Files:**
- Create: `src/game/la-world.js`, `src/game/tsunami.js`
- Modify: `src/game/scene.js` (use `la-world` instead of `road-world`; new driver methods), `src/game/gates.js` (arch labels reused at crossroads)
- Test: `tests/game/la-scene.test.js` (mocked stage, as in `tests/ux/game-entry.test.js`)

**Interfaces:**
- Consumes: `turnFor`, `segmentFor`, `EXITS` from `src/game/route.js` (Task 4); `createStage` with `halt()`/`resume()` from `src/three/renderer.js`; `createDonkey`, `dress` as today.
- Produces:
  - `createLAWorld(scene, { quality: 'high'|'mid'|'low' }) → { update(distance, dt), showCrossroad(z), showBeach(on: boolean), turn(dir: -1|0|1, seconds), dispose() }` — street tiles recycle as today; buildings, palms, fires and debris via `InstancedMesh`; meteors (≤ 6 live on high, 2 on low) with trails and impact flashes; orange smoke sky; hill sign AFANDI; a beach-and-ocean tile for tsunami segments.
  - `createTsunami(scene, { quality }) → { start(seconds), update(dt), jumpOver(), crash(), reset(), dispose() }` — a curling wave mesh with a vertex-shader crest and foam, spray sprites on `crash()`.
  - Scene driver gains `startCrossroad`, `startTsunami`, effects `jump` (slow motion ≈ 0.6 s, the donkey arcs over the crest) and `wave` (screen shake, spray), all frozen by `pause()`.
- A turn: after `onArrive(exit)` the driver calls `world.turn(turnFor(exit), 0.6)`; the camera and donkey yaw by 90° and the street ahead is rebuilt so the frame resets while the crossroad is behind the camera.

- [ ] **Step 1: Write the failing tests** — with the mocked stage: `startCrossroad(labels, 1, arrive)` + `move(-1)` → `arrive(0)` after ~1 s and `world.turn` called with `-1`; `startTsunami(2, arrive)` does not arrive before 2 s, does arrive after, and is frozen by `pause()`; `effect('jump')` hides the wave within 1 s; `dispose()` disposes the world and the wave; the `low` tier creates no more than 2 meteors.
- [ ] **Step 2: Run** `npx vitest run tests/game/la-scene.test.js` — expect FAIL.
- [ ] **Step 3: Implement** `la-world.js`, `tsunami.js`, the driver methods.
- [ ] **Step 4: Run** the tests and `npx vitest run`; then a browser check at 1280×720 and 375×812: a full run with a turn and a tsunami, ≥ 30 fps on the auto tier (`renderer.info.render.calls` ≤ 200).
- [ ] **Step 5: Commit** `feat: Los Angeles armageddon city, crossroad turns and the tsunami`.

---

### Task 6: World core — places, camera, quality, panels

**Files:**
- Create: `src/world/places.js`, `src/world/director.js`, `src/world/quality.js`, `src/world/world.js`, `src/world/panel.js`, `src/styles/world.css`
- Modify: `src/main.js` (create the world, route hooks, `body.has-world` / `body.no-world`, `ctx.world`), `src/views/theory.js` (wrap each `h2` and the blocks after it in `<section class="theory-section">` so the board scrolls section by section)
- Test: `tests/world/core.test.js`

**Interfaces:**
- Produces:
  - `placeFor(pathname: string) → { scene: 'villa'|'room'|'garage'|'wardrobe'|'hall'|'game', view: string, subject?: string, topic?: string }` with views: villa `facade` (`/`), `cutaway` (`/subjects`); room `overview` (`/s/:s`), `shelf` (`/s/:s/:t`), `board` (`…/theory`), `tablet` (`…/homework`, `…/olympiad`, `/s/:s/mock`, `/s/:s/sheet`); garage `podium`; wardrobe `closet`; hall `wall` (`/me`), `table` (`/cards`); game (`/play`). Unknown paths → `{ scene: 'villa', view: 'cutaway' }`.
  - `poseFor(place, anchors) → { position: [x,y,z], target: [x,y,z] }`; `lerpPose(a, b, t) → pose`; `ease(t) → number` (ease-in-out cubic).
  - `qualityTier({ memory, cores, gpu, fps, override }) → 'high'|'mid'|'low'` and `QUALITY[tier] = { dpr, shadows, bloom, density }` (high `{ dpr: 2, shadows: 2048, bloom: true, density: 1 }`, mid `{ 1.5, 1024, false, 0.7 }`, low `{ 1, 0, false, 0.4 }`); a software GPU string (`SwiftShader`, `llvmpipe`) → `low`; `override` comes from `?q=low|mid|high` and wins.
  - `panelFor(view) → 'caption'|'wall'|'board'|'tablet'|'table'` — `facade`, `cutaway` → `caption`; `overview`, `shelf`, `podium`, `closet`, `wall` → `wall`; `board` → `board`; `tablet` → `tablet`; `table` → `table`.
  - `createWorld(host, { store, i18n, content, reducedMotion, onPick: (path) => void }) → { goTo(place), anchorRect(name) → DOMRect|null, onSettled(fn), call(method, ...args), halt(), resume(), dispose() }` — builds scenes lazily through the builders of Tasks 7–9 (each `build*(opts) → { group, anchors, picks: {object, path}[], update(dt), relabel?(i18n), dispose() }`); `call` forwards to the active builder's method when it has one (e.g. `call('tryOn', id)`); the last `goTo` wins; a flight lasts 0.9 s (instant under reduced motion); raycast picks call `onPick(path)`; frames under 30 fps for 3 s lower the tier one step; context loss → `dispose()` and `document.body.classList.replace('has-world', 'no-world')`.
  - `attachPanel(outlet, world, place)` — sets `outlet.dataset.panel = panelFor(place.view)` and CSS variables `--panel-x/-y/-w/-h` from `world.anchorRect(place.view)` after each settled flight and on resize. `caption`: a side sheet (360 px on desktop, a 40 vh bottom sheet on phones) showing the view's heading and lead, collapsed by default, with a toggle (`world.showList`) that opens the full page — so the home story and the subject list stay reachable for keyboards and screen readers.
- `main.js`: create the world only if `hasWebGL()`; put it on `ctx.world`; `onNavigate` → `world.goTo(placeFor(path))` + `attachPanel`; `/play` → `world.halt()`, leaving it → `world.resume()`; picks → `router.navigate(path)`.

- [ ] **Step 1: Write the failing tests** — `placeFor` for every route in `ROUTES` (table above) and `panelFor` for every view; `lerpPose(a, b, 0)` equals `a` and `(…, 1)` equals `b`; `qualityTier` cases (8 GB / 8 cores / discrete → high; 4 GB / 4 cores → mid; 2 GB or SwiftShader or fps < 30 → low; `override: 'high'` beats a weak device); a theory with two `h2` renders two `.theory-section`s; the Review Focus case: `goTo(A)`, `goTo(B)`, `goTo(C)` within one flight settles on C and `onSettled` fires once with C; context loss swaps `has-world` for `no-world`; bootstrap in jsdom (no WebGL) leaves `body.no-world` and renders pages as before.
- [ ] **Step 2: Run** `npx vitest run tests/world/core.test.js` — expect FAIL.
- [ ] **Step 3: Implement** the pure modules, then `world.js` and `panel.js` (with stub builders until Tasks 7–9 land: a box per place), then the `main.js` wiring and `world.css` (board: dark slate, chalk-white text, scrollable; tablet: rounded device frame; wall: paper; all with the existing `.view` content inside).
- [ ] **Step 4: Run** the tests and `npx vitest run`; browser: `/` → `/subjects` → `/s/fizika/fiz.mech.uniform-motion/theory` flies and docks the theory on the stub board.
- [ ] **Step 5: Commit** `feat: world core — places, camera flights, quality tiers, panels`.

---

### Task 7: The villa — façade and dollhouse cutaway

**Files:**
- Create: `src/world/villa.js`
- Test: `tests/world/villa.test.js`

**Interfaces:**
- Consumes: catalog `subjects` (with `order`, `color`, `name`), `QUALITY[tier]`, `i18n`.
- Produces:
  - `villaLayout(subjects) → cells: { id: string, floor: 0|1|2, col: 0..6, span: 1|2, path: string }[]` — floor 0: `garage` (cols 0–1, span 2, `/garage`), `wardrobe` (`/wardrobe`), `entrance` (`/subjects`), `hall` (`/me`), `cards` (`/cards`), `garden` (no path); floors 1–2: subjects by `order`, 7 per floor, `path: /s/<id>`.
  - `buildVilla({ subjects, i18n, quality }) → { group, anchors: { facade, cutaway, [cellId]: Object3D }, picks, setOpen(t: 0..1), update(dt), relabel(i18n), dispose() }` — three storeys with columns, balconies, big lit windows, a pool and palms, a sunset sky; `setOpen` slides the front wall away; each cell has the subject colour on its back wall, a canvas emblem (a simple subject symbol drawn in 2D: Σ, a magnet, `</>`, a flask…) with the name in the UI language, and a desk-and-board silhouette. (Task 8's full decor is not used here, so the two tasks stay independent.)

- [ ] **Step 1: Write the failing tests** — `villaLayout` gives 14 subject cells, 7 on floor 1 and 7 on floor 2 in `order`, garage span 2 at cols 0–1, every routed cell has a path; `buildVilla` (real Three.js, no renderer) returns a pick for each routed cell, `anchors.cutaway` exists, total triangles ≤ 300k at density 1 and ≤ 120k at 0.4 (count via geometry index/position counts); `relabel` redraws labels for a new language.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement** with merged static geometry per material and `InstancedMesh` for windows, columns, palms.
- [ ] **Step 4: Run** the tests and `npx vitest run`; browser: cutaway shows all 18 rooms, hover highlights a room, a tap flies in.
- [ ] **Step 5: Commit** `feat: the villa with a dollhouse cutaway of all rooms`.

---

### Task 8: The subject room — board, tablet, shelf, decor

**Files:**
- Create: `src/world/room.js`, `src/world/props-library.js`
- Test: `tests/world/room.test.js`

**Interfaces:**
- Consumes: subject index (`topics` with `grade`, `available`), `state` (progress, `profile.grade`), `topicProgress` from `src/store/progress.js`.
- Produces:
  - `shelfLayout(index, state) → books: { id, grade, available, done, mine }[]` — ordered by grade then index order; `mine` when `grade === state.profile.grade`.
  - `propsFor(subjectId, { mini = false } = {}) → THREE.Group` for all 14 ids (spec §6 list); an unknown id → a stack of books.
  - `buildRoom({ subject, index, state, i18n, quality }) → { group, anchors: { overview, shelf, board, tablet, wall }, picks, setTopic(topic|null), update(dt), relabel(i18n), dispose() }` — picks: each available book → `/s/<subject>/<topic>`, the board → `/s/<subject>/<topic>/theory` of the current topic, the tablet → `…/homework`, the door → `/subjects`; the board shows the topic title (canvas texture) and a chalk underline; books of the pupil's grade stand on a lit shelf; done books carry a ribbon.

- [ ] **Step 1: Write the failing tests** — `shelfLayout` order and flags; `propsFor` returns a non-empty group for each of the 14 catalog ids; `buildRoom` picks include every available topic and none of the "soon" ones; `setTopic` repoints the board and tablet picks.
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and `npx vitest run`; browser: every subject room opens, the board shows the topic, the tablet opens homework.
- [ ] **Step 5: Commit** `feat: subject rooms with board, tablet, topic shelf and decor`.

---

### Task 9: Garage, wardrobe and hall in the world

**Files:**
- Create: `src/world/garage.js`, `src/world/wardrobe.js`, `src/world/hall.js`
- Modify: `src/views/wardrobe.js` (the `?item=` query and try-on)
- Test: `tests/world/places-scenes.test.js`

**Interfaces:**
- Consumes: `createDonkey(look)`, `dress(rig, look)` from `src/three/`, `skinFor`, catalog `SKINS`/`ACCESSORIES`, `state.inventory`.
- Produces:
  - `buildGarage({ look, quality }) → { group, anchors: { podium, wall }, picks: [], setLook(look), update(dt), dispose() }` — the donkey on a turntable (no turning under reduced motion), showroom lights.
  - `buildWardrobe({ inventory, quality }) → { group, anchors: { closet }, picks: { object, path: '/wardrobe?item=<id>' }[], tryOn(id|null), update(dt), dispose() }` — a wardrobe with a hanger per skin (palette colours), accessories on shelves, a mirror with the donkey; `tryOn` dresses the mirror donkey.
  - `buildHall({ quality }) → { group, anchors: { wall, table }, picks: [{ object: door, path: '/subjects' }], update(dt), dispose() }`.
  - `views/wardrobe.js` reads `ctx.query.get('item')`, scrolls that card into view, and calls `ctx.world?.call('tryOn', id)` when present (Task 6's `call`).

- [ ] **Step 1: Write the failing tests** — `buildWardrobe` makes one pick per skin and accessory with the right path; `tryOn('shrek')` changes the mirror donkey's look; `buildGarage().setLook` dresses the podium donkey; each builder disposes all geometries (count via a spy on `BufferGeometry.prototype.dispose`).
- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the tests and `npx vitest run`; browser: garage podium, wardrobe hanger tap → mirror try-on, `/me` on the hall wall.
- [ ] **Step 5: Commit** `feat: garage, wardrobe and hall as places in the villa`.

---

### Task 10: Polish, phone, release, demo script

**Files:**
- Create: `docs/demo-script.md`
- Modify: whatever the checks below turn up.

- [ ] **Step 1:** Browser pass in all four languages at 1280×720 and 375×812: facade → cutaway → room → board → tablet → back; garage; wardrobe try-on and purchase; game run with a crossroad turn and a tsunami jump; profile. Fix what breaks.
- [ ] **Step 2:** Force each quality tier (`?q=low|mid|high` read by `quality.js`) and record `renderer.info.render.calls`/triangles and fps for the cutaway and the city; reduce density where a budget is exceeded.
- [ ] **Step 3:** `npx vitest run` and `npm run build`; then `npm run deploy` and probe `/`, `/subjects`, `/s/fizika`, `/wardrobe`, `/play` on https://afandi-mocha.vercel.app.
- [ ] **Step 4:** Write `docs/demo-script.md`: the 5 steps of spec §15 with exact taps, a fallback path if Wi-Fi is slow (pre-open the site, `?q=mid`), and what to say at each step.
- [ ] **Step 5: Commit** `chore: demo polish and script`.
