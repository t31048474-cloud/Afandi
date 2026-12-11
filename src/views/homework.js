import { h } from '../ui/dom.js';
import { withTopic, topicPath, backLink } from './_topic-shell.js';
import { createTaskSection } from './_task-section.js';

export function render(ctx) {
  const { i18n } = ctx;
  return withTopic(ctx, (topic) => {
    const done = h(
      'div',
      { class: 'done-box', hidden: true },
      h('p', null, i18n.t('homework.done')),
      h('a', { href: topicPath(ctx, 'olympiad'), class: 'btn btn-primary' }, i18n.t('homework.toOlympiad')),
    );
    const section = createTaskSection({
      ctx,
      topic,
      section: 'homework',
      tasks: topic.homework,
      onAllDone: () => (done.hidden = false),
    });
    return h(
      'section',
      { class: 'view view-tasks' },
      backLink(topicPath(ctx), i18n.tx(topic.title)),
      h('h1', null, i18n.t('homework.title')),
      section,
      done,
    );
  });
}
