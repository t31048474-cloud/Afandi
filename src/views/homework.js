import { h } from '../ui/dom.js';
import { withTopic, topicPath, backLink } from './_topic-shell.js';
import { createTaskSection } from './_task-section.js';
import { markPassedIfDone } from '../store/progress.js';

export function render(ctx) {
  const { i18n, store } = ctx;
  return withTopic(ctx, (topic) => {
    const ids = topic.homework.map((t) => t.id);
    // Every homework task tried, with the theory read, passes the lesson and opens the next.
    const pass = () => store.setState((s) => markPassedIfDone(s, topic.id, ids));
    pass();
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
      onAttempt: pass,
    });
    return h(
      'section',
      { class: 'view view-tasks' },
      backLink(topicPath(ctx), i18n.t('topic.backToTopic')),
      h('p', { class: 'eyebrow' }, i18n.tx(topic.title)),
      h('h1', null, i18n.t('homework.title')),
      section,
      done,
    );
  });
}
