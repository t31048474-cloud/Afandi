// Mock olympiad: ten tasks from opened topics, a clock, a medal, one reward a week.
// The week's try is used the moment it starts. The run (its tasks, position, score and
// deadline) is kept in state, so a reload or a language switch carries on where it was,
// and the explanations seen on the way cannot be used for a second go. Leaving does not
// stop the clock: a run whose time ran out while the pupil was away counts as it stands.
import { h, clear } from '../ui/dom.js';
import { createTaskPlayer } from '../ui/task-player.js';
import { checkAnswer } from '../content/check.js';
import { isGameUnlocked } from '../store/progress.js';
import { hasEvent, rewardMock } from '../economy/earn.js';
import { weekKey } from '../economy/streak.js';
import { mockRivals } from '../store/seed.js';
import { render as renderNotFound } from './not-found.js';

const COUNT = 10;
const MINUTES = 20;
const LEVELS = ['maktab', 'tuman', 'viloyat', 'respublika'];

const ABANDON_MS = 5000;

let timer = 0;
// What to confirm before leaving while a run is on screen; null when nothing is running.
let leaveWarning = null;
// The page of the running run. A render that another navigation overtook is never
// unmounted, so the clock and the leave prompts act only while this page is on screen.
let owner = null;

function holdUnload(event) {
  if (!owner?.isConnected) return;
  event.preventDefault();
  event.returnValue = '';
}

function stopRun() {
  clearInterval(timer);
  timer = 0;
  leaveWarning = null;
  owner = null;
  window.removeEventListener('beforeunload', holdUnload);
}

export function unmount() {
  stopRun();
}

// Asked before in-app navigation away from the page: false keeps the pupil on the run.
export function beforeLeave() {
  return leaveWarning === null || !owner?.isConnected || window.confirm(leaveWarning);
}

// Runs live in state.study.mock by subject; persistence keeps unknown keys inside a slice.
const runOf = (state, subjectId) => state.study?.mock?.[subjectId] ?? null;
const withRun = (state, subjectId, run) => ({ ...state, study: { ...state.study, mock: { ...state.study?.mock, [subjectId]: run } } });

// Closes a run: pays the week's reward once and keeps the result for the week's screen.
function settle(store, subjectId, run, at) {
  const place = 1 + mockRivals(run.week, run.ids.length).filter((r) => r > run.score).length;
  const paid = !hasEvent(store.getState(), 'mock', `${subjectId}:${run.week}`);
  store.setState((s) => withRun(rewardMock(s, subjectId, run.week, place, at), subjectId, { ...run, done: true, place }));
  return { place, paid };
}

function seededShuffle(list, seedText) {
  let seed = 7;
  for (const ch of seedText) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function render(ctx) {
  const { store, i18n, content, params, toast } = ctx;
  const { subjects } = await content.loadSubjects();
  const subject = subjects.find((s) => s.id === params.subject);
  if (!subject) return renderNotFound(ctx);

  const root = h('section', { class: 'view view-mock' });
  const heading = h('h1', null, `${i18n.t('mock.title')}: ${i18n.tx(subject.name)}`);
  const back = h('a', { href: `/s/${subject.id}`, class: 'back-link' }, h('span', { aria: { hidden: 'true' } }, '← '), i18n.tx(subject.name));
  root.append(back, heading);
  const toSubject = () => h('a', { href: `/s/${subject.id}`, class: 'btn btn-primary' }, i18n.tx(subject.name));
  const paidToast = () => {
    const { tanga, bilim } = store.getState().events.at(-1);
    toast.show(i18n.t('toast.reward', { tanga: i18n.fmt(tanga), bilim: i18n.fmt(bilim) }), { kind: 'reward', ttl: 5000 });
  };

  const index = await content.loadSubjectIndex(subject.id);
  const open = index.topics.filter((t) => t.available && isGameUnlocked(store.getState(), t.id));
  if (!open.length) {
    const first = index.topics.find((t) => t.available);
    root.append(
      h('p', { class: 'lead' }, i18n.t('mock.locked')),
      first ? h('a', { href: `/s/${subject.id}/${first.id}/theory`, class: 'btn btn-primary' }, i18n.tx(first.title)) : null,
    );
    return root;
  }

  const week = weekKey(Date.now());
  let run = runOf(store.getState(), subject.id);
  // A run that ran out of time while the pupil was away counts as it stands. One started
  // late on Sunday still carries on after midnight until its own deadline.
  if (run && !run.done && Date.now() >= run.deadline) {
    if (settle(store, subject.id, run, Date.now()).paid) paidToast();
    run = runOf(store.getState(), subject.id);
  }
  const thisWeek = run && (!run.done || run.week === week) ? run : null;
  if (thisWeek?.done || hasEvent(store.getState(), 'mock', `${subject.id}:${week}`)) {
    root.append(
      h('p', { class: 'lead' }, i18n.t('mock.nextWeek')),
      thisWeek?.done ? h('p', { class: 'run-earned' }, i18n.t('mock.result', { score: thisWeek.score, total: thisWeek.ids.length })) : null,
      thisWeek?.done ? h('p', null, i18n.t('mock.place', { place: thisWeek.place })) : null,
      toSubject(),
    );
    return root;
  }

  const topics = await Promise.all(open.map((t) => content.loadTopic(subject.id, t.id)));
  const all = topics.flatMap((t) => LEVELS.flatMap((level) => t.olympiad[level] ?? []));
  const byId = new Map(all.map((t) => [t.id, t]));
  // A resumed run keeps its own tasks, even if more topics have opened since it started.
  const tasks = thisWeek ? thisWeek.ids.map((id) => byId.get(id)).filter(Boolean) : seededShuffle(all, week).slice(0, COUNT);

  const stage = h('div', { class: 'mock-stage' });
  const clock = h('p', { class: 'mock-clock', role: 'timer' });
  const rules = h('p', { class: 'muted mock-rules' }, i18n.t('mock.rules'));
  let current = thisWeek;
  let finished = false;

  const save = (patch) => {
    current = { ...current, ...patch };
    store.setState((s) => withRun(s, subject.id, current));
  };

  function play() {
    stopRun();
    owner = root;
    leaveWarning = i18n.t('mock.leaveWarn');
    window.addEventListener('beforeunload', holdUnload);
    root.insertBefore(clock, rules);
    const paint = () => {
      const left = Math.max(0, current.deadline - Date.now());
      const pad = String(Math.floor(left / 1000) % 60).padStart(2, '0');
      clock.textContent = `${Math.floor(left / 60000)}:${pad}`;
      if (left === 0) finish();
    };
    paint();
    if (finished) return;
    const started = Date.now();
    let shown = false;
    const mine = setInterval(() => {
      if (root.isConnected) shown = true;
      else if (shown || Date.now() - started > ABANDON_MS) {
        // This page is gone without an unmount: let go quietly. The run stays saved and
        // is settled or resumed when the mock is opened again.
        clearInterval(mine);
        if (owner === root) stopRun();
        return;
      }
      paint();
    }, 1000);
    timer = mine;
  }

  function next({ focus = false } = {}) {
    if (finished) return;
    clear(stage);
    if (current.index >= tasks.length) {
      finish();
      return;
    }
    const task = tasks[current.index];
    const player = createTaskPlayer({
      task,
      i18n,
      index: current.index + 1,
      total: tasks.length,
      onCheck: (answer) => {
        const { correct } = checkAnswer(task, answer);
        // Saved at once: after a reload the explained task is behind, not ahead.
        save({ index: current.index + 1, score: current.score + (correct ? 1 : 0) });
        return { correct };
      },
      onNext: () => next({ focus: true }),
    });
    stage.append(player);
    if (focus) player.focusFirst();
  }

  function finish() {
    if (finished) return;
    finished = true;
    stopRun();
    clear(stage);
    clock.remove();
    rules.remove();
    const { place, paid } = settle(store, subject.id, current, Date.now());
    if (paid) paidToast();
    const medal = place <= 3 ? `medal.${place}` : null;
    stage.append(
      h(
        'div',
        { class: 'mock-result' },
        medal ? h('p', { class: 'mock-medal' }, i18n.t(medal)) : null,
        h('p', { class: 'run-earned' }, i18n.t('mock.result', { score: current.score, total: current.ids.length })),
        h('p', { class: 'lead' }, i18n.t('mock.place', { place })),
        h('p', { class: 'muted' }, i18n.t('me.ratingDemo')),
        toSubject(),
      ),
    );
  }

  if (current) {
    root.append(rules, stage);
    play();
    next();
    return root;
  }

  const lead = h('p', { class: 'lead' }, i18n.t('mock.lead', { count: tasks.length, minutes: MINUTES }));
  const startBtn = h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'start' } }, i18n.t('mock.start'));
  startBtn.addEventListener('click', () => {
    current = { week, ids: tasks.map((t) => t.id), index: 0, score: 0, deadline: Date.now() + MINUTES * 60000, done: false };
    store.setState((s) => withRun(s, subject.id, current));
    lead.remove();
    startBtn.remove();
    play();
    next({ focus: true });
  });
  root.append(lead, rules, startBtn, stage);
  return root;
}
