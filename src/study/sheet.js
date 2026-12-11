// Formula sheet: every display formula of a subject's theory, grouped by topic and heading,
// each with the sentence that introduced it. Printable from the subject trail.

export function formulaSheet(topics, lang, { inline = false } = {}) {
  const sheet = [];
  for (const topic of topics) {
    const items = [];
    const seen = new Set();
    let heading = '';
    let note = '';
    const push = (latex) => {
      if (seen.has(latex)) return;
      seen.add(latex);
      items.push({ latex, heading, note });
      note = '';
    };
    for (const block of topic.theory?.blocks ?? []) {
      if (block.type === 'h2') {
        heading = block[lang] ?? block.ru ?? '';
        note = '';
      } else if (block.type === 'math') {
        push(block.latex);
      } else if (block.type === 'p' || block.type === 'example' || block.type === 'note') {
        note = block[lang] ?? block.ru ?? '';
        if (inline) {
          for (const m of note.matchAll(/\$([^$]+)\$/g)) push(m[1].trim());
        }
      }
    }
    if (items.length) sheet.push({ topicId: topic.id, title: topic.title, items });
  }
  return sheet;
}
