// Shown when a screen or its data failed to load, usually a bad connection.
import { h } from '../ui/dom.js';

export function render({ i18n }) {
  return h(
    'section',
    { class: 'view view-error' },
    h('h1', null, i18n.t('error.title')),
    h('p', { class: 'lead' }, i18n.t('error.lead')),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: () => window.location.reload() }, i18n.t('error.reload')),
  );
}
