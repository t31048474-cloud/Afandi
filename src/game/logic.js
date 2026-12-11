// Runner rules with no rendering: perks, question choice, kinds of question, gates, run
// state, payout.
import { REWARDS } from '../economy/rules.js';

const LIVES = 3;
export const RUN_LENGTH = 15;
export const COIN_CAP = 30;
export const WAVE_BONUS = 5;
const WEAK_WEIGHT = 3;
const CLOSED_OPTIONS = 4;

export const KINDS = { GATES: 'gates', CROSSROAD: 'crossroad', TSUNAMI: 'tsunami' };

// The two maps a run can take place on. Los Angeles mixes arches, crossroads and the tsunami;
// the Great Wall asks every question with archways, and its siege throws stones to dodge.
export const MAPS = ['la', 'china'];
export const randomMap = (rng = Math.random) => MAPS[Math.floor(rng() * MAPS.length) % MAPS.length];

// Every 4th question is the wave; of the rest, every 3rd is a crossroad, from question 2 on
// (2, 6, 10, 14). Counting only the questions that are not the wave keeps a crossroad off
// both sides of it, so a turn never runs into the wave or its leap. The demo order (?demo=1)
// shows all three kinds in the first three questions and then repeats them.
const DEMO_ORDER = [KINDS.GATES, KINDS.CROSSROAD, KINDS.TSUNAMI];
export function kindFor(index, { demo = false, map = 'la' } = {}) {
  if (map === 'china') return KINDS.GATES;
  if (demo) return DEMO_ORDER[index % DEMO_ORDER.length];
  if ((index + 1) % 4 === 0) return KINDS.TSUNAMI;
  const rest = index - Math.floor(index / 4);
  return rest % 3 === 1 ? KINDS.CROSSROAD : KINDS.GATES;
}

// The closed test is A–D, so tsunami slots take four-option tasks when the run has them.
// A slot is filled by swapping with a random other slot; everything else stays in place.
export function arrangeForKinds(questions, rng = Math.random, { demo = false, map = 'la' } = {}) {
  const out = [...questions];
  const wide = (i) => out[i].task.options.length >= CLOSED_OPTIONS;
  const isWave = (i) => kindFor(i, { demo, map }) === KINDS.TSUNAMI;
  const slots = out.map((_, i) => i).filter(isWave);
  const spare = out.map((_, i) => i).filter((i) => !isWave(i) && wide(i));
  for (const slot of slots) {
    if (wide(slot) || !spare.length) continue;
    const from = spare.splice(Math.floor(rng() * spare.length), 1)[0];
    [out[slot], out[from]] = [out[from], out[slot]];
  }
  return out;
}

// Opened topics only; a pupil who has opened nothing yet may still play every available one.
export function playableGroups(groups, isOpen) {
  const keep = (test) =>
    groups.map(({ subject, topics }) => ({ subject, topics: topics.filter(test) })).filter(({ topics }) => topics.length);
  const open = keep((t) => t.available && isOpen(t.id));
  return open.length ? open : keep((t) => t.available);
}

export function perksFrom(equipped) {
  const { back, head } = equipped ?? {};
  return {
    extraLives: head === 'doppi' ? 1 : 0,
    extraTime: head === 'kozoynak' ? 2 : 0,
    comboStart: back === 'raketa' ? 2 : 1,
    tangaMul: back === 'arava' ? 1.5 : 1,
    speedMul: back === 'arava' ? 0.85 : 1,
    boosts: back === 'metan' ? 1 : 0,
  };
}

export function timePerQuestion(level, perks) {
  const base = level <= 5 ? 8 : level <= 10 ? 7 : level <= 15 ? 6 : 5;
  return base + perks.extraTime;
}

export function pickQuestions(pool, { count = RUN_LENGTH, weak = [], recent = new Set(), rng = Math.random } = {}) {
  const fresh = pool.filter((p) => !recent.has(p.task.id));
  const source = fresh.length >= count ? fresh : pool;
  const left = [...source];
  const picked = [];
  while (picked.length < count && left.length) {
    const weights = left.map((p) => (weak.includes(p.topicId) ? WEAK_WEIGHT : 1));
    let roll = rng() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < left.length - 1 && roll >= weights[i]) {
      roll -= weights[i];
      i++;
    }
    picked.push(left.splice(i, 1)[0]);
  }
  return picked;
}

function shuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// One gate per lane holding an option index. Spare wrong options are dropped at random.
export function prepareGates(task, rng = Math.random) {
  const wrong = shuffle(
    task.options.map((_, i) => i).filter((i) => i !== task.answer),
    rng,
  ).slice(0, 2);
  const options = shuffle([task.answer, ...wrong], rng);
  return { options, correctLane: options.indexOf(task.answer) };
}

// The tsunami's closed test: up to four option indexes behind the letters A–D.
export function prepareClosed(task, rng = Math.random) {
  const wrong = shuffle(
    task.options.map((_, i) => i).filter((i) => i !== task.answer),
    rng,
  ).slice(0, CLOSED_OPTIONS - 1);
  const options = shuffle([task.answer, ...wrong], rng);
  return { options, correct: options.indexOf(task.answer) };
}

export function createRun({ questions, perks }) {
  return {
    questions,
    index: 0,
    lives: LIVES + perks.extraLives,
    comboStart: perks.comboStart,
    combo: perks.comboStart,
    boosts: perks.boosts,
    tanga: 0,
    bonus: 0,
    // The part of `bonus` paid for jumps over the wave: a flat £5 each, which the cart does not multiply.
    waveBonus: 0,
    coins: 0,
    correct: 0,
    skipped: 0,
    mistakes: [],
    over: false,
  };
}

// `wave`: the question was the tsunami, where a right answer is also a jump over the crest.
export function resolveRun(run, outcome, { wave = false } = {}) {
  if (run.over || (outcome === 'skip' && run.boosts < 1)) return run;
  const next = { ...run, index: run.index + 1 };
  if (outcome === 'correct') {
    next.tanga += REWARDS.game.perCorrect * run.combo;
    next.combo = Math.min(REWARDS.game.maxCombo, run.combo + 1);
    next.correct += 1;
    if (wave) {
      next.bonus += WAVE_BONUS;
      next.waveBonus += WAVE_BONUS;
    }
  } else if (outcome === 'wrong') {
    next.lives -= 1;
    next.combo = run.comboStart;
    next.mistakes = [...run.mistakes, run.questions[run.index]];
  } else {
    next.boosts -= 1;
    next.skipped += 1;
  }
  next.over = next.lives <= 0 || next.index >= run.questions.length;
  return next;
}

// A stone from the siege on the wall: a life is lost and the combo starts over. The last life
// ends the run.
export function projectileHit(run) {
  if (run.over) return run;
  const lives = run.lives - 1;
  return { ...run, lives, combo: run.comboStart, hits: (run.hits ?? 0) + 1, over: lives <= 0 };
}

// Coins lying on the road between gates; a lane change picks them up. The cap counts coins
// only, so a jump over the wave never makes the road pay less.
export function collectCoin(run) {
  if (run.over || run.coins >= COIN_CAP) return run;
  return { ...run, coins: run.coins + 1, bonus: run.bonus + 1 };
}

export function runPayout(run, perks) {
  const perfect = run.correct === run.questions.length;
  const wave = run.waveBonus ?? 0;
  return Math.round((run.tanga + run.bonus - wave) * perks.tangaMul) + wave + (perfect ? REWARDS.game.perfectBonus : 0);
}
