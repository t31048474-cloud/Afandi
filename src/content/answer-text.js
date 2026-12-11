// The right answer as text, for read-only review of a solved task.
export function answerText(task, i18n) {
  switch (task.type) {
    case 'choice':
      return i18n.tx(task.options[task.answer]);
    case 'multi':
      return task.answer.map((i) => i18n.tx(task.options[i])).join(', ');
    case 'numeric':
      return [String(task.answer).replace('.', i18n.decimal ?? '.').replace('-', '−'), i18n.tx(task.unit)].filter(Boolean).join(' ');
    case 'short':
      return task.accept[0];
    case 'order':
      return task.answer.map((i) => i18n.tx(task.items[i])).join(' → ');
    default:
      return '';
  }
}
