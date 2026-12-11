// Weak topics: accuracy over the last 20 attempts of homework, olympiad and game.

const WINDOW = 20;
const MIN_ATTEMPTS = 5;
const WEAK_BELOW = 0.6;

function recent(state, topicId) {
  return (state.progress[topicId]?.attempts ?? []).slice(-WINDOW);
}

export function topicAccuracy(state, topicId) {
  const attempts = recent(state, topicId);
  if (!attempts.length) return null;
  return attempts.filter((a) => a.correct).length / attempts.length;
}

export function weakTopics(state, topicIds = Object.keys(state.progress)) {
  return topicIds.filter(
    (id) => recent(state, id).length >= MIN_ATTEMPTS && topicAccuracy(state, id) < WEAK_BELOW,
  );
}
