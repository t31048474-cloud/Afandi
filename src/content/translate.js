// English and German live in content/tr/<topic>.<lang>.json as { path: text }, so topic
// files stay small and a pupil downloads one extra language at most.

const SKIP = new Set(['markup', 'latex', 'id', 'type', 'answer']);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function collectTexts(topic) {
  const out = {};
  const walk = (node, path) => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, path ? `${path}.${i}` : String(i)));
    } else if (isObject(node)) {
      if (typeof node.ru === 'string') out[path] = node.ru;
      for (const [key, value] of Object.entries(node)) {
        if (SKIP.has(key) || key === 'ru' || key === 'uz') continue;
        if (key === 'accept') out[`${path}.accept`] = value;
        else walk(value, path ? `${path}.${key}` : key);
      }
    }
  };
  walk(topic, '');
  return out;
}

export function applyTranslation(topic, translation, lang) {
  const out = structuredClone(topic);
  for (const [path, value] of Object.entries(translation)) {
    const keys = path.split('.');
    const last = keys.at(-1);
    const parent = keys.slice(0, -1).reduce((node, key) => node?.[key], out);
    if (!parent) continue;
    if (last === 'accept') parent.accept = [...parent.accept, ...value];
    else if (isObject(parent[last])) parent[last][lang] = value;
  }
  return out;
}

const formulas = (text) => (text.match(/\$[^$]+\$/g) ?? []).join(' ');
const numbers = (text) => (text.replace(/\$[^$]+\$/g, '').match(/\d+/g) ?? []).map(Number).sort((a, b) => a - b).join(' ');

export function checkTranslation(source, translation) {
  const errors = [];
  for (const [path, ru] of Object.entries(source)) {
    const text = translation[path];
    if (text === undefined || text === '') errors.push(`${path}: missing`);
    else if (Array.isArray(ru)) {
      if (!Array.isArray(text)) errors.push(`${path}: must be a list`);
    } else {
      if (formulas(ru) !== formulas(text)) errors.push(`${path}: formula differs`);
      if (numbers(ru) !== numbers(text)) errors.push(`${path}: number differs`);
    }
  }
  for (const path of Object.keys(translation)) if (!(path in source)) errors.push(`${path}: unknown path`);
  return errors;
}
