// Per-topic progress: attempts, task status and selectors. Pure and immutable.

const MAX_ATTEMPTS = 200;
const emptyTopic = () => ({ theory: false, check: {}, homework: {}, olympiad: {}, attempts: [] });
const emptyTask = () => ({ done: false, attempts: 0, firstTry: false, hinted: false });

export function topicProgress(state, topicId) {
  return state.progress[topicId] ?? emptyTopic();
}

function withTopic(state, topicId, topic) {
  return { ...state, progress: { ...state.progress, [topicId]: topic } };
}

export function recordAttempt(state, { topicId, section, taskId, correct, hinted = false, at }) {
  const topic = topicProgress(state, topicId);
  const prev = topic[section][taskId] ?? emptyTask();
  const next = {
    done: prev.done || correct,
    attempts: prev.attempts + 1,
    firstTry: prev.attempts === 0 ? correct : prev.firstTry,
    hinted: prev.hinted || hinted,
  };
  return withTopic(state, topicId, {
    ...topic,
    [section]: { ...topic[section], [taskId]: next },
    attempts: [...topic.attempts, { taskId, section, correct, at }].slice(-MAX_ATTEMPTS),
  });
}

// A hint counts from the moment it is opened, not from the next attempt.
export function markHinted(state, { topicId, section, taskId }) {
  const topic = topicProgress(state, topicId);
  const prev = topic[section][taskId] ?? emptyTask();
  return withTopic(state, topicId, { ...topic, [section]: { ...topic[section], [taskId]: { ...prev, hinted: true } } });
}

// Game answers count for the radar but never mark a lesson task as solved.
export function recordRunnerAttempt(state, { topicId, taskId, correct, at }) {
  const topic = topicProgress(state, topicId);
  return withTopic(state, topicId, {
    ...topic,
    attempts: [...topic.attempts, { taskId, section: 'runner', correct, at }].slice(-MAX_ATTEMPTS),
  });
}

export function markTheoryDone(state, topicId) {
  return withTopic(state, topicId, { ...topicProgress(state, topicId), theory: true });
}

export const isGameUnlocked = (state, topicId) => topicProgress(state, topicId).theory;

// A lesson is passed once its theory is read and every homework task has been tried. The flag
// is kept in the topic's progress, so the trail can open the next lesson without loading the
// topic file.
export const isPassed = (state, topicId) => Boolean(topicProgress(state, topicId).passed);

export function markPassedIfDone(state, topicId, homeworkIds) {
  const topic = topicProgress(state, topicId);
  if (topic.passed || !topic.theory || !sectionDone(state, topicId, 'homework', homeworkIds)) return state;
  return withTopic(state, topicId, { ...topic, passed: true });
}

export const hasGrade = (state) => Number.isInteger(state.profile?.grade);

// Which topics of a subject (in trail order) the pupil may open, and why the rest are shut:
// - no grade in the profile yet: every topic waits for it ('grade');
// - topics below the pupil's grade stay open for revision;
// - from the pupil's grade up the lessons open one after another: the first available one,
//   then each next one once the one before it is passed ('order', with the topic to pass).
// Topics that are not available yet are left out (the trail marks them "soon").
export function topicLocks(state, topics) {
  const locks = new Map();
  const grade = state.profile?.grade;
  const available = topics.filter((t) => t.available);
  if (!Number.isInteger(grade)) {
    for (const t of available) locks.set(t.id, { locked: true, reason: 'grade' });
    return locks;
  }
  let before = null;
  for (const t of available) {
    if (t.grade < grade) {
      locks.set(t.id, { locked: false });
      continue;
    }
    if (!before || isPassed(state, before.id)) locks.set(t.id, { locked: false });
    else locks.set(t.id, { locked: true, reason: 'order', after: before });
    before = t;
  }
  return locks;
}

export const isTopicOpen = (state, topics, topicId) => topicLocks(state, topics).get(topicId)?.locked === false;

// The lesson to go on with: the first open one not yet passed, from the pupil's own grade up,
// else the first open one. Null until the grade is chosen.
export function nextTopic(state, topics) {
  if (!hasGrade(state)) return null;
  const locks = topicLocks(state, topics);
  const grade = state.profile.grade;
  const open = topics.filter((t) => t.available && locks.get(t.id)?.locked === false && !isPassed(state, t.id));
  return open.find((t) => t.grade >= grade) || open[0] || null;
}

// The lesson after this one on the trail, once it is open.
export function nextOpenAfter(state, topics, topicId) {
  const available = topics.filter((t) => t.available);
  const i = available.findIndex((t) => t.id === topicId);
  const next = i >= 0 ? available[i + 1] : null;
  return next && isTopicOpen(state, topics, next.id) ? next : null;
}

export function sectionDone(state, topicId, section, taskIds) {
  const tasks = topicProgress(state, topicId)[section];
  return taskIds.every((id) => (tasks[id]?.attempts ?? 0) >= 1);
}

export function sectionSolved(state, topicId, section, taskIds) {
  const tasks = topicProgress(state, topicId)[section];
  return taskIds.every((id) => tasks[id]?.done);
}

export function sectionPerfect(state, topicId, section, taskIds) {
  const tasks = topicProgress(state, topicId)[section];
  return taskIds.every((id) => tasks[id]?.firstTry && !tasks[id].hinted);
}

export function subjectCompletion(state, index) {
  const available = index.topics.filter((t) => t.available);
  return {
    done: available.filter((t) => isPassed(state, t.id)).length,
    total: available.length,
  };
}
