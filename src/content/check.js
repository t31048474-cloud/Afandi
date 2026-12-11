// Answer checking for the five task types. Never throws on malformed input.

const APOSTROPHES = /[ʻʼ'’‘`´]/g;

export function parseNumber(input) {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (typeof input !== 'string') return null;
  const s = input.replace(/[\s  ]/g, '').replace(/[−–—]/g, '-').replace(',', '.');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  return Number(s);
}

export function normalizeShort(s) {
  return String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(APOSTROPHES, "'")
    .replace(/\.+$/, '')
    .trim();
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const sorted = (a) => [...a].sort((x, y) => x - y);

export function checkAnswer(task, answer) {
  let correct = false;
  switch (task.type) {
    case 'choice':
      correct = answer === task.answer;
      break;
    case 'multi':
      correct = Array.isArray(answer) && sameList(sorted(answer), sorted(task.answer));
      break;
    case 'numeric': {
      const parsed = parseNumber(answer);
      correct = parsed !== null && Math.abs(parsed - task.answer) <= (task.tolerance ?? 0) + 1e-9;
      break;
    }
    case 'short': {
      const given = normalizeShort(answer);
      correct = given !== '' && task.accept.some((a) => normalizeShort(a) === given);
      break;
    }
    case 'order':
      correct = Array.isArray(answer) && sameList(answer, task.answer);
      break;
    default:
      correct = false;
  }
  return { correct };
}
