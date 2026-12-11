// Shpargalka: every formula of a subject's theory on one printable page.
import { h } from '../ui/dom.js';
import { renderInline, renderMathBlock } from '../ui/math.js';
import { formulaSheet } from '../study/sheet.js';
import { render as renderNotFound } from './not-found.js';

export async function render(ctx) {
  const { i18n, content, params } = ctx;
  const { subjects } = await content.loadSubjects();
  const subject = subjects.find((s) => s.id === params.subject);
  if (!subject) return renderNotFound(ctx);
  const index = await content.loadSubjectIndex(subject.id);
  const topics = await Promise.all(index.topics.filter((t) => t.available).map((t) => content.loadTopic(subject.id, t.id)));
  const sheet = formulaSheet(topics, i18n.lang);

  const groups = sheet.map((group) =>
    h(
      'section',
      { class: 'sheet-topic' },
      h('h2', null, i18n.tx(group.title)),
      h(
        'dl',
        { class: 'sheet-list' },
        group.items.flatMap((item) => [
          h('dt', null, item.heading, item.note ? h('span', { class: 'sheet-note' }, renderInline(item.note)) : null),
          h('dd', null, renderMathBlock(item.latex)),
        ]),
      ),
    ),
  );

  return h(
    'section',
    { class: 'view view-sheet' },
    h('a', { href: `/s/${subject.id}`, class: 'back-link' }, h('span', { aria: { hidden: 'true' } }, '← '), i18n.tx(subject.name)),
    h('h1', null, `${i18n.t('sheet.title')}: ${i18n.tx(subject.name)}`),
    h('p', { class: 'lead' }, i18n.t('sheet.lead')),
    sheet.length
      ? h('button', { type: 'button', class: 'btn', dataset: { action: 'print' }, onclick: () => window.print() }, i18n.t('sheet.print'))
      : h('p', { class: 'muted' }, i18n.t('sheet.empty')),
    ...groups,
  );
}
