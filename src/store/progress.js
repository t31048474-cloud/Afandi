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

// The next open topic without theory: from the pupil's own grade up, else the first one.
// Earlier grades stay open on the trail, but "Continue" starts where the pupil's olympiad is.
export function nextTopic(state, topics) {
  const grade = state.profile?.grade;
  const open = topics.filter((t) => t.available && !topicProgress(state, t.id).theory);
  return (Number.isInteger(grade) && open.find((t) => t.grade >= grade)) || open[0] || null;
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
    done: available.filter((t) => topicProgress(state, t.id).theory).length,
    total: available.length,
  };
}
