// Content validator shared by the CLI (scripts/content-check.mjs) and the test suite.
// Errors block the build; warnings flag missing Uzbek text or hints.

const STAGES = ['maktab', 'tuman', 'viloyat', 'respublika'];
const TASK_TYPES = ['choice', 'multi', 'numeric', 'short', 'order'];
const TEXT_BLOCKS = ['p', 'h2', 'example', 'note'];
const ID_RE = /^[a-z]{3}(\.[a-z0-9-]+){2,}$/;
const SUBJECT_COUNT = 14;

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const hasRu = (obj) => isText(obj?.ru);
const isIndex = (v, length) => Number.isInteger(v) && v >= 0 && v < length;

function collector() {
  const errors = [];
  const warnings = [];
  return {
    errors,
    warnings,
    error: (msg) => errors.push(msg),
    warn: (msg) => warnings.push(msg),
    requireRu(obj, id, field) {
      if (!hasRu(obj)) errors.push(`${id}: ${field}.ru is missing`);
      else if (!isText(obj.uz)) warnings.push(`${id}: ${field}.uz is missing`);
    },
    // Options and items may be a plain language-neutral string (numbers, formulas, English).
    requireOption(obj, id, field) {
      if (isText(obj)) return;
      this.requireRu(obj, id, field);
    },
  };
}

function checkTask(task, topicId, seen, out) {
  const id = task?.id ?? '(no id)';
  if (!isText(task?.id) || !task.id.startsWith(`${topicId}.`)) {
    out.error(`${id}: task id must use the topic prefix ${topicId}.`);
  }
  if (seen.has(id)) out.error(`${id}: duplicate task id`);
  seen.add(id);
  if (!TASK_TYPES.includes(task?.type)) {
    out.error(`${id}: unknown task type "${task?.type}"`);
    return;
  }
  out.requireRu(task.q, id, 'q');
  out.requireRu(task.explain, id, 'explain');
  if (!task.hint) out.warn(`${id}: hint is missing`);
  else out.requireRu(task.hint, id, 'hint');

  if (task.type === 'choice' || task.type === 'multi') {
    const options = task.options;
    if (!Array.isArray(options) || options.length < 2 || options.length > 5) {
      out.error(`${id}: options must hold 2 to 5 items`);
      return;
    }
    options.forEach((o, i) => out.requireOption(o, id, `options[${i}]`));
    if (task.type === 'choice' && !isIndex(task.answer, options.length)) {
      out.error(`${id}: answer must be a valid option index`);
    }
    if (task.type === 'multi') {
      const a = task.answer;
      const ok = Array.isArray(a) && a.length > 0 && new Set(a).size === a.length && a.every((x) => isIndex(x, options.length));
      if (!ok) out.error(`${id}: answer must be a non-empty list of option indexes`);
    }
  } else if (task.type === 'numeric') {
    if (typeof task.answer !== 'number' || !Number.isFinite(task.answer)) {
      out.error(`${id}: answer must be a number`);
    }
    if (task.tolerance !== undefined && !(typeof task.tolerance === 'number' && task.tolerance >= 0)) {
      out.error(`${id}: tolerance must be a non-negative number`);
    }
  } else if (task.type === 'short') {
    if (!Array.isArray(task.accept) || task.accept.length === 0 || !task.accept.every(isText)) {
      out.error(`${id}: accept must be a non-empty list of strings`);
    }
  } else if (task.type === 'order') {
    const items = task.items;
    if (!Array.isArray(items) || items.length < 3) {
      out.error(`${id}: items must hold at least 3 entries`);
      return;
    }
    items.forEach((o, i) => out.requireOption(o, id, `items[${i}]`));
    const a = task.answer;
    const ok = Array.isArray(a) && a.length === items.length && new Set(a).size === a.length && a.every((x) => isIndex(x, items.length));
    if (!ok) out.error(`${id}: answer must be a permutation of item indexes`);
    else if (a.every((x, i) => x === i)) out.error(`${id}: items are already in the right order`);
  }
}

function checkBlock(block, id, i, out) {
  const where = `theory.blocks[${i}]`;
  if (TEXT_BLOCKS.includes(block?.type)) out.requireRu(block, id, where);
  else if (block?.type === 'math') {
    if (!isText(block.latex)) out.error(`${id}: ${where} needs latex`);
  } else if (block?.type === 'svg') {
    // Markup is one string, or { ru, uz, en, de } when the drawing carries words.
    if (!isText(block.markup) && !hasRu(block.markup)) out.error(`${id}: ${where} needs markup`);
    out.requireRu(block.alt, id, `${where}.alt`);
  } else out.error(`${id}: unknown block type "${block?.type}"`);
}

export function validateTopic(topic, { core = false } = {}) {
  const out = collector();
  const id = topic?.id ?? '(no id)';
  if (!isText(topic?.id) || !ID_RE.test(topic.id)) out.error(`${id}: bad topic id`);
  out.requireRu(topic?.title, id, 'title');
  if (!(Number.isInteger(topic?.grade) && topic.grade >= 5 && topic.grade <= 11)) {
    out.error(`${id}: grade must be between 5 and 11`);
  }
  if (!STAGES.includes(topic?.stage)) out.error(`${id}: unknown stage "${topic?.stage}"`);
  if (typeof topic?.reviewed !== 'boolean') out.error(`${id}: reviewed must be true or false`);

  const blocks = topic?.theory?.blocks;
  if (!Array.isArray(blocks) || blocks.length === 0) out.error(`${id}: theory.blocks is empty`);
  else blocks.forEach((b, i) => checkBlock(b, id, i, out));

  const seen = new Set();
  const check = topic?.theory?.check ?? [];
  if (check.length !== 3) out.error(`${id}: theory.check needs exactly 3 tasks`);
  if (check.some((t) => t.type !== 'choice')) out.error(`${id}: theory.check tasks must be choice`);
  check.forEach((t) => checkTask(t, id, seen, out));

  const homework = topic?.homework ?? [];
  if (homework.length < 5) out.error(`${id}: homework needs at least 5 tasks`);
  homework.forEach((t) => checkTask(t, id, seen, out));

  const olympiad = STAGES.flatMap((s) => topic?.olympiad?.[s] ?? []);
  const minOlympiad = core ? 12 : 10;
  if (olympiad.length < minOlympiad) out.error(`${id}: olympiad needs at least ${minOlympiad} tasks`);
  olympiad.forEach((t) => checkTask(t, id, seen, out));

  const runner = topic?.runner ?? [];
  if (runner.length < 30) out.error(`${id}: runner needs at least 30 tasks`);
  if (runner.some((t) => t.type !== 'choice')) out.error(`${id}: runner tasks must be choice`);
  runner.forEach((t) => checkTask(t, id, seen, out));

  return { errors: out.errors, warnings: out.warnings };
}

export function validateSubjectIndex(index, topicsById) {
  const out = collector();
  const seen = new Set();
  for (const entry of index?.topics ?? []) {
    if (seen.has(entry.id)) out.error(`${entry.id}: duplicate topic in index ${index.subject}`);
    seen.add(entry.id);
    out.requireRu(entry.title, entry.id, 'title');
    if (!STAGES.includes(entry.stage)) out.error(`${entry.id}: unknown stage "${entry.stage}"`);
    if (typeof entry.available !== 'boolean') out.error(`${entry.id}: available must be boolean`);
    if (entry.available && !topicsById[entry.id]) out.error(`${entry.id}: available but its file is missing`);
  }
  return { errors: out.errors, warnings: out.warnings };
}

export function validateCatalog(catalog) {
  const out = collector();
  const subjects = catalog?.subjects ?? [];
  if (subjects.length !== SUBJECT_COUNT) out.error(`catalog: expected ${SUBJECT_COUNT} subjects, got ${subjects.length}`);
  for (const s of subjects) {
    out.requireRu(s.name, s.id, 'name');
    if (!isText(s.id) || !isText(s.color) || !/^[a-z]{3}$/.test(s.prefix ?? '')) out.error(`${s.id}: bad subject entry`);
  }
  for (const stage of STAGES) {
    const entry = catalog?.stages?.[stage];
    if (!hasRu(entry?.title) || !hasRu(entry?.when)) out.error(`catalog: stage ${stage} is incomplete`);
  }
  return { errors: out.errors, warnings: out.warnings };
}

export function validateContent({ catalog, indexes, topics }, { coreSubjects = [] } = {}) {
  const errors = [];
  const warnings = [];
  const add = (r) => {
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  };
  add(validateCatalog(catalog));
  for (const subject of catalog?.subjects ?? []) {
    const index = indexes[subject.id];
    if (!index) {
      errors.push(`${subject.id}: index is missing`);
      continue;
    }
    if (index.subject !== subject.id) errors.push(`${subject.id}: index names subject "${index.subject}"`);
    add(validateSubjectIndex(index, topics));
    for (const entry of index.topics) {
      const topic = topics[entry.id];
      if (topic) add(validateTopic(topic, { core: coreSubjects.includes(subject.id) }));
    }
  }
  return { errors, warnings };
}
