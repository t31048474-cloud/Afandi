// Oʻyin: choose a topic, run, collect. /play/<subject> is one subject's game page (its topics
// only); /play, from the compass, lets the pupil pick the subject too. A run asks questions of
// the chosen topic only, on a map drawn at random (Los Angeles or the Great Wall; the pupil may
// swap it). The run itself is game/logic.js; this file wires it to a driver: the 3D scene when
// WebGL works, a timed quiz when it does not. In Los Angeles a run mixes arches, crossroads and
// the tsunami's closed test (kindFor); on the wall every question is an archway, and stones
// from the siege have to be dodged.
import { h, clear } from '../ui/dom.js';
import { renderInline } from '../ui/math.js';
import { hasWebGL } from '../ui/webgl.js';
import { recordRunnerAttempt, nextTopic } from '../store/progress.js';
import { levelInfo } from '../economy/level.js';
import { weakTopics } from '../economy/radar.js';
import { applyRunReward, gameRoom } from '../economy/cap.js';
import {
  perksFrom,
  timePerQuestion,
  pickQuestions,
  arrangeForKinds,
  playableGroups,
  kindFor,
  KINDS,
  prepareGates,
  prepareClosed,
  createRun,
  resolveRun,
  runPayout,
  collectCoin,
  projectileHit,
  randomMap,
  MAPS,
  RUN_LENGTH,
} from '../game/logic.js';
import { render as renderNotFound } from './not-found.js';
import { createAudio } from '../game/audio.js';
import { attachRunInput } from '../game/input.js';
import { cardFacts, cardLines, shareCard, CARD_FILE } from '../ui/share-card.js';

const LETTERS = 'ABCD';
// A crossroad's exits in lane order: left, straight, right.
const EXIT_SIGNS = [
  { arrow: '←', name: 'play.exitLeft' },
  { arrow: '↑', name: 'play.exitStraight' },
  { arrow: '→', name: 'play.exitRight' },
];
const BETWEEN_MS = 350;
// The slow-motion jump (or the crash) and its note play out before the next question.
const AFTER_WAVE_MS = 900;
const NOTES = { [KINDS.CROSSROAD]: 'play.crossroad', [KINDS.TSUNAMI]: 'play.tsunami' };

// A crossroad has three streets; a task with fewer options runs through arches instead.
// `demo` (?demo=1) puts the wave third, so a presenter shows all three kinds at once.
function kindAt(index, task, demo = false, map = 'la') {
  const kind = kindFor(index, { demo, map });
  return kind === KINDS.CROSSROAD && task.options.length < EXIT_SIGNS.length ? KINDS.GATES : kind;
}


let session = null;
// Set while a run is on: leaving by Back or a link asks first (the router calls beforeLeave).
let leaveWarning = null;
// Bumped on unmount, so a run still loading when the pupil leaves never starts.
let generation = 0;
const recent = new Set();

function endSession() {
  session?.dispose();
  session = null;
  leaveWarning = null;
  document.body.classList.remove('is-running');
}

// The run pauses while the question is open, so the clock does not run behind the dialog.
export function beforeLeave() {
  if (!session || leaveWarning === null) return true;
  session.pause();
  return window.confirm(leaveWarning);
}

export function unmount() {
  generation += 1;
  endSession();
}

// Same surface as the scene driver, with a countdown instead of a road. Running out of time
// arrives with no lane, which is a miss at an arch, a crossroad and the wave alike.
function createQuizDriver() {
  let timer = 0;
  let arrive = null;
  let left = 0;
  let since = 0;
  let held = false;
  const land = (lane) => {
    clearTimeout(timer);
    const cb = arrive;
    arrive = null;
    cb?.(lane);
  };
  // One clock at a time: a question asked again must not leave the old one running.
  const arm = (ms) => {
    clearTimeout(timer);
    left = ms;
    since = performance.now();
    timer = setTimeout(() => land(null), ms);
  };
  const start = (seconds, onArrive) => {
    arrive = onArrive;
    arm(seconds * 1000);
  };
  const stop = () => {
    clearTimeout(timer);
    arrive = null;
  };
  return {
    mode: 'quiz',
    startGate: (_labels, seconds, onArrive) => start(seconds, onArrive),
    startCrossroad: (_labels, seconds, onArrive) => start(seconds, onArrive),
    // The wave reaching the donkey brings no answer of its own.
    startTsunami: (seconds, onArrive) => start(seconds, () => onArrive()),
    move() {},
    steerAt() {},
    choose: land,
    skip: stop,
    // The closed test is answered on the card: a jump or a hit ends the wave.
    effect(kind) {
      if (kind === 'jump' || kind === 'wave') stop();
    },
    // A paused gate keeps the time it had left, so a phone call costs nothing.
    pause() {
      if (held) return;
      held = true;
      clearTimeout(timer);
      left -= performance.now() - since;
    },
    resume() {
      if (!held) return;
      held = false;
      if (arrive) arm(Math.max(0, left));
    },
    dispose: stop,
  };
}

async function createDriver(host, options) {
  if (!hasWebGL()) return createQuizDriver();
  try {
    const { createSceneDriver } = await import('../game/scene.js');
    return createSceneDriver(host, options);
  } catch {
    return createQuizDriver();
  }
}

// Formulas cannot be drawn on a gate; those gates show just the letter.
const gateText = (text) => (/[\\$^_{}]/.test(text) ? text.replace(/\$/g, '').match(/^[\d\s.,=+\-a-zA-Z]+$/)?.[0] ?? '' : text);

// Every available topic can be played, in each subject's trail order.
async function playableTopics(ctx) {
  const { content, i18n } = ctx;
  const { subjects } = await content.loadSubjects();
  const indexes = await Promise.all(subjects.map((subject) => content.loadSubjectIndex(subject.id)));
  const all = subjects.map((subject, i) => ({ subject, topics: indexes[i].topics }));
  const groups = playableGroups(all, () => true);
  return { groups, label: (t) => i18n.tx(t.title) };
}

// The topic a setup starts on: the one a link asked for, else the one last played or studied,
// else the next lesson of the subject, else its first topic.
function defaultTopic(state, groups, wanted) {
  const all = groups.flatMap(({ subject, topics }) => topics.map((topic) => ({ subject, topic })));
  const asked = all.find((e) => e.topic.id === wanted);
  if (asked) return asked;
  const lastAt = (id) => Math.max(0, ...(state.progress[id]?.attempts ?? []).map((a) => a.at ?? 0));
  const touched = all.filter((e) => lastAt(e.topic.id) > 0).sort((a, b) => lastAt(b.topic.id) - lastAt(a.topic.id))[0];
  if (touched) return touched;
  for (const { subject, topics } of groups) {
    const next = nextTopic(state, topics);
    if (next) return { subject, topic: next };
  }
  return all[0] ?? null;
}

export async function render(ctx) {
  const { store, i18n } = ctx;
  const root = h('section', { class: 'view view-play' });
  const loaded = await playableTopics(ctx);
  const { label } = loaded;
  // /play/<subject>: that subject's page only.
  const only = ctx.params?.subject ?? null;
  const groups = only ? loaded.groups.filter(({ subject }) => subject.id === only) : loaded.groups;
  if (only && !groups.length) {
    const { subjects } = await ctx.content.loadSubjects();
    if (!subjects.some((s) => s.id === only)) return renderNotFound(ctx);
  }
  // /play?demo=1: the demo-day order of question kinds (kindFor in game/logic.js).
  const demo = ctx.query?.get('demo') === '1';
  // /play?go=1 (the home call to action) starts the run at once, on the first setup only.
  let go = ctx.query?.get('go') === '1';
  // Quitting comes back to this setup: ?demo and ?topic stay, ?go would start a new run.
  const back = new URLSearchParams(ctx.query ?? '');
  back.delete('go');
  const base = only ? `/play/${encodeURIComponent(only)}` : '/play';
  const setupPath = String(back) ? `${base}?${back}` : base;

  // Topic id → where it lives, for links on the result screen.
  const places = new Map(groups.flatMap(({ subject, topics }) => topics.map((t) => [t.id, { subject, topic: t }])));
  // Start is only offered while a topic is chosen.
  let syncStart = () => {};

  // The pupil's choices survive "Again" and a quit: the subject, the topic and the map.
  let picked = defaultTopic(store.getState(), groups, ctx.query?.get('topic'));
  let map = MAPS.includes(ctx.query?.get('map')) ? ctx.query.get('map') : randomMap();

  function setup() {
    clear(root);
    root.classList.remove('is-setup');
    const subjectName = only && groups[0] ? i18n.tx(groups[0].subject.name) : null;
    if (only) root.append(h('a', { href: `/s/${only}`, class: 'back-link' }, h('span', { class: 'back-arrow', aria: { hidden: 'true' } }, '←'), h('span', null, subjectName ?? i18n.t('topic.toSubject'))));
    root.append(h('h1', null, subjectName ? i18n.t('play.subjectTitle', { subject: subjectName }) : i18n.t('play.title')));
    // Only content with no available topic at all gets here.
    if (!groups.length || !picked) {
      root.append(h('p', { class: 'lead' }, i18n.t('play.noTopics')), h('a', { href: only ? `/s/${only}` : '/subjects', class: 'btn btn-primary' }, i18n.t('play.toSubjects')));
      return;
    }
    const startBtn = h('button', { type: 'button', class: 'btn btn-primary btn-big', dataset: { action: 'start' } }, i18n.t('play.start'));
    syncStart = () => {
      startBtn.disabled = !picked;
    };
    startBtn.addEventListener('click', () => {
      if (picked) startFrom(startBtn, [picked]);
    });

    // The map: drawn at random for each visit; either can be picked instead.
    const mapCard = (id) =>
      h(
        'label',
        { class: `play-map play-map-${id}` },
        h('input', {
          type: 'radio',
          name: 'play-map',
          value: id,
          checked: id === map,
          onchange: () => {
            map = id;
            hint.textContent = i18n.t(`play.hint.${map}`);
          },
        }),
        h('span', { class: 'play-map-art', aria: { hidden: 'true' } }),
        h('span', { class: 'play-map-text' }, h('b', null, i18n.t(`play.map.${id}`)), h('span', null, i18n.t(`play.map.${id}.about`))),
      );
    const mapBox = h(
      'fieldset',
      { class: 'play-maps' },
      h('legend', null, i18n.t('play.mapLegend')),
      h('div', { class: 'play-map-row' }, MAPS.map(mapCard)),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-quiet btn-small',
          dataset: { action: 'shuffle-map' },
          onclick: () => {
            map = randomMap();
                      for (const input of mapBox.querySelectorAll('input')) input.checked = input.value === map;
            hint.textContent = i18n.t(`play.hint.${map}`);
          },
        },
        i18n.t('play.mapRandom'),
      ),
    );

    // The subject (only on /play), then one topic of it.
    const topicBox = h('div', { class: 'play-topics', role: 'radiogroup', aria: { labelledby: 'play-topic-legend' } });
    const drawTopics = () => {
      clear(topicBox);
      const group = groups.find(({ subject }) => subject.id === picked.subject.id) ?? groups[0];
      for (const topic of group.topics) {
        topicBox.append(
          h(
            'label',
            { class: 'play-topic' },
            h('input', {
              type: 'radio',
              name: 'play-topic',
              value: topic.id,
              checked: topic.id === picked.topic.id,
              onchange: () => {
                picked = { subject: group.subject, topic };
              },
            }),
            h('span', null, label(topic), h('span', { class: 'play-topic-subject' }, ` · ${i18n.t('subject.grade', { n: topic.grade })}`)),
          ),
        );
      }
    };
    const subjectBox = only
      ? null
      : h(
          'fieldset',
          { class: 'play-subjects' },
          h('legend', null, i18n.t('play.subjectLegend')),
          h(
            'div',
            { class: 'play-subject-row' },
            groups.map(({ subject, topics }) =>
              h(
                'label',
                { class: 'play-subject' },
                h('input', {
                  type: 'radio',
                  name: 'play-subject',
                  value: subject.id,
                  checked: subject.id === picked.subject.id,
                  onchange: () => {
                    picked = { subject, topic: topics[0] };
                    drawTopics();
                  },
                }),
                h('span', null, i18n.tx(subject.name)),
              ),
            ),
          ),
        );
    drawTopics();
    const room = gameRoom(store.getState(), Date.now());
    const hint = h('p', { class: 'muted play-hint' }, i18n.t(`play.hint.${map}`));
    root.classList.add('is-setup');
    root.append(
      h('p', { class: 'lead' }, i18n.t('play.leadTopic')),
      h(
        'div',
        { class: 'play-setup' },
        h('div', { class: 'play-setup-main' }, mapBox, subjectBox, h('fieldset', { class: 'play-topic-set' }, h('legend', { id: 'play-topic-legend' }, i18n.t('play.topicLegend')), topicBox)),
        h(
          'aside',
          { class: 'play-setup-side' },
          h('p', { class: 'play-daily' }, room > 0 ? i18n.t('play.daily', { n: i18n.fmt(room) }) : i18n.t('play.dailyDone')),
          hint,
          startBtn,
        ),
      ),
    );
    if (go) {
      go = false;
      startFrom(startBtn, [picked], { auto: true });
    }
  }

  // Whether the router has put this page on screen, checked for up to two seconds.
  async function onScreen(gen) {
    for (let i = 0; i < 100; i++) {
      if (gen !== generation) return false;
      if (root.isConnected) return true;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return false;
  }

  // Topics load before the run; the button says so instead of looking dead.
  async function startFrom(button, chosen, options) {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = i18n.t('play.loading');
    try {
      await start(chosen, options);
    } catch (error) {
      console.error(error);
      button.removeAttribute('aria-busy');
      button.textContent = i18n.t('play.start');
      syncStart();
      ctx.toast?.show(i18n.t('play.loadFailed'), { kind: 'warn' });
    }
  }

  async function start(chosen, { auto = false } = {}) {
    const gen = generation;
    const loaded = await Promise.all(chosen.map(({ subject, topic }) => ctx.content.loadTopic(subject.id, topic.id)));
    if (gen !== generation) return;
    // A run started by ?go=1 is set up while the router still swaps pages in; if a newer
    // page takes this one's place, the run never starts behind it.
    if (auto && !(await onScreen(gen))) return;
    // The address then drops ?go=1, so a language switch (a refresh of this page) shows the
    // setup again instead of starting another run. ctx.query is router.current.query itself,
    // from which a cancelled Back puts the address back: it drops ?go too.
    if (auto) {
      if (location.pathname === base) history.replaceState(history.state, '', setupPath);
      ctx.query?.delete('go');
    }
    const pool = loaded.flatMap((data, i) => data.runner.map((task) => ({ topicId: chosen[i].topic.id, task })));
    const state = store.getState();
    const { equipped } = state.inventory;
    const perks = perksFrom(equipped);
    const seconds = timePerQuestion(levelInfo(state.wallet.bilim).level, perks);
    const questions = arrangeForKinds(pickQuestions(pool, { count: RUN_LENGTH, weak: weakTopics(state), recent }), Math.random, { demo, map });
    questions.forEach((q) => recent.add(q.task.id));
    if (recent.size > pool.length - RUN_LENGTH) recent.clear();
    await runGame({ questions, perks, seconds, equipped, gen, map });
  }

  async function runGame({ questions, perks, seconds, equipped, gen, map: runMap }) {
    endSession();
    clear(root);
    document.body.classList.add('is-running');
    const audio = createAudio(store.getState().settings.sound);
    let run = createRun({ questions, perks });
    // The open question: its kind and its options in lane (or letter) order.
    let kind = KINDS.GATES;
    let gates = null;
    // Counts questions asked, so an arrival meant for an earlier one is dropped.
    let asked = 0;
    let locked = true;
    // The question on screen, for the HUD: run.index moves on as soon as an answer counts.
    let shown = 0;
    // The pause between two questions holds still while the run is paused, so a leap over
    // the wave plays out before the next question even after a pause in the middle of it.
    let betweenTimer = 0;
    let gapLeft = 0;
    let gapSince = 0;
    let gapNext = null;
    let countdown = 0;
    // The countdown keeps the time left on the gate as of `since`, so a pause can freeze it.
    let left = 0;
    let since = 0;
    let paused = false;
    // Work that came due during a pause (the next gate, the finish) waits for Resume.
    let deferred = null;
    let focusBack = null;
    // The router may keep this run on screen for a moment after leaving: nothing may restart then.
    let disposed = false;

    const stageHost = h('div', { class: 'run-stage' });
    const question = h('p', { class: 'run-q', aria: { live: 'polite' } });
    // Names the crossroad or the wave, then says how the wave went.
    const note = h('p', { class: 'run-note', aria: { live: 'polite' }, hidden: true });
    const answers = h('div', { class: 'run-answers' });
    const lives = h('span', { class: 'run-lives' });
    const score = h('span', { class: 'run-score' });
    const combo = h('span', { class: 'run-combo' });
    const clock = h('span', { class: 'run-clock' });
    const fill = h('span', { class: 'run-time-fill' });
    const boost = h('button', { type: 'button', class: 'btn run-boost', hidden: run.boosts < 1, onclick: useBoost }, i18n.t('play.boost'));
    const sound = h('button', { type: 'button', class: 'btn btn-quiet run-sound', aria: { pressed: String(audio.on) } }, i18n.t('play.sound'));
    sound.addEventListener('click', () => {
      audio.set(!audio.on);
      sound.setAttribute('aria-pressed', String(audio.on));
      store.setState((s) => ({ ...s, settings: { ...s.settings, sound: audio.on } }));
    });
    const pauseBtn = h(
      'button',
      { type: 'button', class: 'btn btn-quiet', dataset: { action: 'pause' }, aria: { keyshortcuts: 'Escape' }, onclick: () => pause() },
      i18n.t('play.pause'),
    );
    // A red glow over the road for a moment whenever the donkey loses a life.
    const hurt = h('div', { class: 'run-hurt', aria: { hidden: 'true' } });
    let livesShown = null;
    const hud = h('div', { class: 'run-hud' }, lives, combo, score, clock, h('span', { class: 'run-tools' }, boost, sound, pauseBtn));
    const shell = h(
      'div',
      { class: `run run-map-${runMap}` },
      stageHost,
      hurt,
      hud,
      h('div', { class: 'run-time' }, fill),
      question,
      note,
      answers,
    );
    // Quitting is only offered here, so a stray tap never throws a run away.
    const resumeBtn = h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'resume' }, onclick: () => resume() }, i18n.t('subject.continue'));
    const quitLink = h('a', { href: setupPath, class: 'btn', dataset: { action: 'quit' } }, i18n.t('play.quit'));
    quitLink.addEventListener('click', (event) => {
      event.preventDefault();
      // The pause card already said what quitting costs.
      leaveWarning = null;
      ctx.navigate(setupPath, { replace: true });
    });
    const pauseBox = h(
      'div',
      { class: 'run-pause', role: 'dialog', aria: { modal: 'true', labelledby: 'run-pause-title', describedby: 'run-pause-text' }, hidden: true },
      h(
        'div',
        { class: 'run-pause-card' },
        h('h2', { id: 'run-pause-title' }, i18n.t('play.pause')),
        h('p', { id: 'run-pause-text' }, i18n.t('play.quitWarn')),
        h('div', { class: 'task-actions' }, resumeBtn, quitLink),
      ),
    );
    root.append(shell, pauseBox);

    // A lost context hands the run to the quiz. In the gap between two questions the next one
    // is already on its way, so only a question still open is asked again; a loss reported
    // after leaving (the stage disposing) starts nothing.
    const swapToQuiz = () => {
      if (disposed) return;
      driver.dispose();
      driver = createQuizDriver();
      shell.classList.add('run-fallback');
      if (!run.over && !locked) whenRunning(ask);
    };
    let driver = await createDriver(stageHost, {
      map: runMap,
      equipped,
      quality: ctx.world?.tier,
      speedMul: perks.speedMul,
      onCoin: () => {
        if (run.over) return;
        run = collectCoin(run);
        audio.play('coin');
        drawHud();
      },
      // A stone from the siege: the combo starts over.
      onHit: () => {
        if (run.over || disposed) return;
        run = projectileHit(run);
        audio.play('wrong');
        showNote('play.hit');
        drawHud();
        // The last life went: the question on screen is dropped and the run ends.
        if (run.over) {
          locked = true;
          clearInterval(countdown);
          driver.skip();
          next(BETWEEN_MS);
        }
      },
      reducedMotion: matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
      onLost: swapToQuiz,
    });
    if (gen !== generation) {
      disposed = true;
      driver.dispose();
      audio.dispose();
      document.body.classList.remove('is-running');
      return;
    }
    if (driver.mode === 'quiz') shell.classList.add('run-fallback');
    const detachInput = attachRunInput(stageHost, document, {
      onMove: (delta) => {
        if (!paused) driver.move(delta);
      },
      onChoose: (lane) => pick(lane),
      onBoost: useBoost,
      onPause: () => (paused ? resume() : pause()),
      // The quiz has no road to tap; its answers are the buttons.
      onTap: (nx, ny) => {
        if (paused || disposed || driver.mode === 'quiz') return;
        driver.steerAt(nx, ny);
      },
    });
    // The run input answers with 1–3; the closed test has a fourth letter.
    const onFourth = (event) => {
      if (event.key !== '4') return;
      event.preventDefault();
      pick(3);
    };
    document.addEventListener('keydown', onFourth);
    // Spec 7.2: a tab switch, a call or an alt-tab pauses; only the pupil resumes.
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') pause();
    };
    const onBlur = () => pause();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);

    leaveWarning = i18n.t('play.quitWarn');
    session = {
      pause: () => pause(),
      dispose() {
        disposed = true;
        clearTimeout(betweenTimer);
        clearInterval(countdown);
        detachInput();
        document.removeEventListener('keydown', onFourth);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('blur', onBlur);
        deferred = null;
        gapNext = null;
        driver.dispose();
        audio.dispose();
      },
    };

    function whenRunning(fn) {
      if (paused) deferred = fn;
      else fn();
    }

    const timeLeft = () => (paused ? left : Math.max(0, left - (performance.now() - since)));
    function paint() {
      const s = timeLeft() / 1000;
      clock.textContent = String(Math.ceil(s));
      fill.style.width = `${(s / seconds) * 100}%`;
    }

    function pause() {
      if (paused || disposed) return;
      left = timeLeft();
      paused = true;
      clearInterval(countdown);
      if (gapNext) {
        clearTimeout(betweenTimer);
        gapLeft -= performance.now() - gapSince;
      }
      driver.pause();
      shell.setAttribute('inert', '');
      pauseBox.hidden = false;
      focusBack = document.activeElement;
      resumeBtn.focus();
    }

    function resume() {
      if (!paused || disposed) return;
      paused = false;
      since = performance.now();
      pauseBox.hidden = true;
      shell.removeAttribute('inert');
      driver.resume();
      if (!locked) countdown = setInterval(paint, 200);
      if (focusBack?.isConnected && !focusBack.disabled) focusBack.focus();
      focusBack = null;
      if (gapNext) armGap(Math.max(0, gapLeft));
      const fn = deferred;
      deferred = null;
      fn?.();
    }

    function drawHud() {
      if (livesShown != null && run.lives < livesShown) {
        hurt.classList.remove('is-on');
        void hurt.offsetWidth; // restart the flash if it is still fading
        hurt.classList.add('is-on');
      }
      livesShown = run.lives;
      lives.textContent = '♥'.repeat(Math.max(0, run.lives));
      lives.setAttribute('aria-label', `${i18n.t('play.lives')}: ${run.lives}`);
      combo.textContent = `×${run.combo}`;
      score.textContent = i18n.t('play.score', { n: i18n.fmt(run.tanga + run.bonus), index: shown + 1, total: questions.length });
      score.dataset.amount = String(run.tanga + run.bonus);
      boost.hidden = run.boosts < 1;
    }

    function showNote(key) {
      note.hidden = !key;
      note.textContent = key ? i18n.t(key) : '';
    }

    function pick(lane) {
      if (paused || disposed || locked || !gates || lane >= gates.options.length) return;
      // The closed test is answered on its card; the wave is only its clock.
      if (kind === KINDS.TSUNAMI) settle(lane);
      else driver.choose(lane);
    }

    // At a crossroad the lane is an exit, signed with its arrow; elsewhere it is a letter.
    function answerButton(task, option, lane) {
      const exit = kind === KINDS.CROSSROAD ? EXIT_SIGNS[lane] : null;
      return h(
        'button',
        {
          type: 'button',
          class: 'run-answer',
          dataset: { option: String(option), lane: String(lane) },
          onclick: () => pick(lane),
        },
        h('span', { class: 'fan-key', aria: exit ? { hidden: 'true' } : null }, exit ? exit.arrow : LETTERS[lane]),
        exit ? h('span', { class: 'visually-hidden' }, `${i18n.t(exit.name)}: `) : null,
        h('span', null, renderInline(i18n.tx(task.options[option]))),
      );
    }

    function ask() {
      const { task } = run.questions[run.index];
      kind = kindAt(run.index, task, demo, runMap);
      shown = run.index;
      const token = ++asked;
      const current = (fn) => (...args) => {
        if (token === asked) fn(...args);
      };
      if (kind === KINDS.TSUNAMI) {
        const { options, correct } = prepareClosed(task);
        gates = { options, correctLane: correct };
      } else gates = prepareGates(task);
      locked = false;
      shell.dataset.kind = kind;
      clear(question);
      question.append(renderInline(i18n.tx(task.q)));
      showNote(NOTES[kind]);
      clear(answers);
      answers.className = `run-answers run-${kind}`;
      gates.options.forEach((option, lane) => answers.append(answerButton(task, option, lane)));
      left = seconds * 1000;
      since = performance.now();
      clearInterval(countdown);
      paint();
      countdown = setInterval(paint, 200);
      drawHud();
      if (kind === KINDS.TSUNAMI) {
        driver.startTsunami(seconds, current(() => settle(null)));
        return;
      }
      const crossroad = kind === KINDS.CROSSROAD;
      const labels = gates.options.map((option, lane) => ({
        letter: crossroad ? EXIT_SIGNS[lane].arrow : LETTERS[lane],
        text: gateText(i18n.tx(task.options[option])),
      }));
      if (crossroad) driver.startCrossroad(labels, seconds, current(settle));
      else driver.startGate(labels, seconds, current(settle), { correct: gates.correctLane });
    }

    function settle(lane) {
      if (run.over || locked) return;
      locked = true;
      clearInterval(countdown);
      const entry = run.questions[run.index];
      const correct = lane === gates.correctLane;
      const wave = kind === KINDS.TSUNAMI;
      store.setState((s) => recordRunnerAttempt(s, { topicId: entry.topicId, taskId: entry.task.id, correct, at: Date.now() }));
      run = resolveRun(run, correct ? 'correct' : 'wrong', { wave });
      if (wave) {
        driver.effect(correct ? 'jump' : 'wave');
        showNote(correct ? 'play.waveJump' : 'play.waveHit');
      } else driver.effect(correct ? 'correct' : 'wrong');
      audio.play(correct ? 'correct' : 'wrong');
      for (const b of answers.querySelectorAll('.run-answer')) {
        b.disabled = true;
        if (Number(b.dataset.lane) === gates.correctLane) b.dataset.result = 'correct';
        else if (Number(b.dataset.lane) === lane) b.dataset.result = 'wrong';
      }
      drawHud();
      next(wave ? AFTER_WAVE_MS : BETWEEN_MS);
    }

    // One pending gap at a time, and none once the run is gone.
    function next(ms = BETWEEN_MS) {
      gapNext = () => (run.over ? finish() : ask());
      armGap(ms);
    }

    function armGap(ms) {
      clearTimeout(betweenTimer);
      gapLeft = ms;
      gapSince = performance.now();
      betweenTimer = setTimeout(() => {
        const fn = gapNext;
        gapNext = null;
        if (!disposed && fn) whenRunning(fn);
      }, ms);
    }

    function useBoost() {
      if (paused || disposed || locked || run.boosts < 1) return;
      locked = true;
      clearInterval(countdown);
      // A boost over the wave is a leap too: it plays out before the next question.
      const wave = kind === KINDS.TSUNAMI;
      driver.skip();
      driver.effect('boost');
      audio.play('boost');
      run = resolveRun(run, 'skip');
      drawHud();
      next(wave ? AFTER_WAVE_MS : BETWEEN_MS);
    }

    function finish() {
      const at = Date.now();
      const earned = runPayout(run, perks);
      let paid = 0;
      store.setState((s) => {
        const result = applyRunReward(s, { runId: String(at), tanga: earned, at });
        paid = result.paid;
        return result.state;
      });
      audio.play('finish');
      const finished = run;
      endSession();
      showResult(finished, earned, paid);
    }

    // A tab or window left while the questions loaded starts paused.
    if (document.visibilityState === 'hidden' || !document.hasFocus()) pause();
    whenRunning(ask);
  }

  function showResult(run, earned, paid) {
    clear(root);
    const total = run.questions.length;
    const taskAnswer = (task) => i18n.tx(task.options[task.answer]);
    const mistakes = run.mistakes.map(({ task }) =>
      h(
        'article',
        { class: 'run-mistake' },
        h('p', { class: 'task-q' }, renderInline(i18n.tx(task.q))),
        h('p', null, h('b', null, `${i18n.t('play.rightAnswer')}: `), renderInline(taskAnswer(task))),
        h('p', { class: 'task-explain' }, renderInline(i18n.tx(task.explain))),
      ),
    );
    // Spec 7.1: the result names the run's weak topics, each a link back to its lesson.
    const weak = weakTopics(store.getState(), [...new Set(run.questions.map((q) => q.topicId))]).filter((id) => places.has(id));
    const weakList = weak.length
      ? h(
          'section',
          { class: 'run-weak' },
          h('h2', null, i18n.t('me.radar')),
          h(
            'ul',
            null,
            weak.map((id) => {
              const { subject, topic } = places.get(id);
              return h('li', null, h('a', { href: `/s/${subject.id}/${id}` }, label(topic)));
            }),
          ),
        )
      : null;
    root.append(
      h(
        'div',
        { class: 'run-result' },
        h('h1', null, i18n.t(run.correct === total ? 'play.perfect' : 'play.result')),
        h('p', { class: 'run-earned' }, i18n.t('play.earned', { n: i18n.fmt(paid) })),
        paid < earned ? h('p', { class: 'muted' }, i18n.t('play.capped')) : null,
        h('p', { class: 'lead' }, i18n.t('play.accuracy', { correct: run.correct, total })),
        weakList,
        mistakes.length ? h('h2', null, i18n.t('play.mistakes')) : null,
        mistakes,
        h(
          'div',
          { class: 'task-actions' },
          h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'again' }, onclick: setup }, i18n.t('play.again')),
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              dataset: { action: 'share' },
              onclick: async () => {
                const result = await shareCard(cardLines({ name: store.getState().profile?.donkeyName ?? '', ...cardFacts(run) }, i18n));
                if (result === 'saved') ctx.toast?.show(i18n.t('share.saved', { file: CARD_FILE }));
                else if (result === 'failed') ctx.toast?.show(i18n.t('share.failed'), { kind: 'warn' });
              },
            },
            i18n.t('play.share'),
          ),
        ),
      ),
    );
    root.querySelector('h1')?.setAttribute('tabindex', '-1');
    root.querySelector('h1')?.focus?.();
  }

  setup();
  return root;
}
