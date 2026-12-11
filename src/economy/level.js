// Levels from bilim. Thresholds come from the spec; past level 10 each step grows by 200.
import { LEVEL_THRESHOLDS } from './rules.js';

function threshold(level) {
  if (level <= LEVEL_THRESHOLDS.length) return LEVEL_THRESHOLDS[level - 1];
  const n = LEVEL_THRESHOLDS.length;
  let value = LEVEL_THRESHOLDS[n - 1];
  let step = value - LEVEL_THRESHOLDS[n - 2];
  for (let l = n + 1; l <= level; l++) {
    step += 200;
    value += step;
  }
  return value;
}

export function levelInfo(bilim) {
  let level = 1;
  while (bilim >= threshold(level + 1)) level++;
  const floor = threshold(level);
  const next = threshold(level + 1);
  return { level, floor, next, progress: (bilim - floor) / (next - floor) };
}
