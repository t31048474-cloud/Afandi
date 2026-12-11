import { h } from '../ui/dom.js';

export function render({ i18n }) {
  return h(
    'section',
    { class: 'view view-notfound' },
    h('h1', null, i18n.t('notFound.title')),
    h('a', { href: '/', class: 'btn btn-primary' }, i18n.t('notFound.back')),
  );
}
