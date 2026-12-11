// Onboarding: the player's name, grade and language. Creates the local profile.
// The donkey is not mentioned here: it starts with a default name and is named in the garage.
// A profile from before the player was asked (only the donkey's name) sees just the name.
import { h } from '../ui/dom.js';
import { setLanguage, LANGS } from '../ui/settings-corner.js';
import { GRADES } from '../store/initial.js';
import { sameName, hasPlayerName } from '../economy/shop.js';

// Survives the re-render that a language switch triggers.
const draft = { name: '', grade: 7 };
// For a pupil whose own name is the default donkey name, so the two still differ.
const SPARE_DONKEY = 'Boyvachcha';
// The villa's front: pediment, columns, an arched door. Not the donkey, which this page leaves out.
const VILLA_MARK = `<svg viewBox="0 0 48 40" aria-hidden="true" fill="currentColor">
  <path d="M24 2 3 12h42z"/>
  <path d="M5 14h38v3H5z"/>
  <path d="M8 19h4v15H8zM15 19h4v15h-4zM29 19h4v15h-4zM36 19h4v15h-4z"/>
  <path d="M21 34v-8a3 3 0 0 1 6 0v8z"/>
  <path d="M3 35h42v3H3z"/>
</svg>`;

function safeNext(query) {
  const next = query.get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/subjects';
}

// A donkey that already has a name of its own keeps it; one named like the player is
// renamed for free, so the free first rename in the garage stays unused.
function donkeyFor(playerName, current, i18n) {
  if (current && !sameName(current, playerName)) return current;
  const name = i18n.t('garage.defaultName');
  return sameName(name, playerName) ? SPARE_DONKEY : name;
}

export function render(ctx) {
  const { store, i18n, navigate, query } = ctx;
  const existing = store.getState().profile;
  if (hasPlayerName(existing)) {
    navigate('/subjects', { replace: true });
    return h('div');
  }
  const nameOnly = Boolean(existing);

  const nameInput = h('input', {
    id: 'player-name',
    class: 'task-input',
    type: 'text',
    maxlength: '20',
    autocomplete: 'off',
    value: draft.name,
    placeholder: i18n.t('start.playerPlaceholder'),
    aria: { describedby: 'player-name-error' },
  });
  const nameError = h('p', { id: 'player-name-error', class: 'field-error', hidden: true }, i18n.t('start.playerRequired'));
  nameInput.addEventListener('input', () => {
    draft.name = nameInput.value;
    nameInput.removeAttribute('aria-invalid');
    nameError.hidden = true;
  });

  const grade = h(
    'select',
    { id: 'grade', class: 'task-input' },
    ...GRADES.map((n) => h('option', { value: n, selected: n === draft.grade }, String(n))),
  );
  grade.addEventListener('change', () => (draft.grade = Number(grade.value)));

  const setLang = (lang) => {
    if (i18n.lang !== lang) setLanguage({ store, i18n }, lang);
  };

  const langChoice = (lang) =>
    h(
      'label',
      { class: 'lang-choice' },
      h('input', {
        type: 'radio',
        name: 'lang',
        value: lang,
        checked: i18n.lang === lang,
        onchange: () => setLang(lang),
      }),
      h('span', null, i18n.t(`lang.${lang}`)),
    );

  // Grade and language were chosen with the old profile and stay as they are.
  const rest = nameOnly
    ? []
    : [
        h('label', { for: 'grade', class: 'field-label' }, i18n.t('start.grade')),
        grade,
        h('p', { class: 'field-label' }, i18n.t('start.lang')),
        h('div', { class: 'lang-row' }, ...(ctx.langs ?? LANGS).map(langChoice)),
      ];

  const form = h(
    'form',
    { class: 'start-form', novalidate: true },
    h('label', { for: 'player-name', class: 'field-label' }, i18n.t('start.playerName')),
    nameInput,
    nameError,
    ...rest,
    h('button', { type: 'submit', class: 'btn btn-primary' }, i18n.t('start.go')),
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const playerName = nameInput.value.trim();
    if (!playerName) {
      nameInput.setAttribute('aria-invalid', 'true');
      nameError.hidden = false;
      nameInput.focus();
      return;
    }
    if (nameOnly) {
      // Only the name is added: the donkey, wallet and progress stay as they were.
      store.setState((s) => ({ ...s, profile: { ...s.profile, playerName, donkeyName: donkeyFor(playerName, s.profile?.donkeyName, i18n) } }));
    } else {
      store.setState({ profile: { playerName, donkeyName: donkeyFor(playerName, null, i18n), grade: Number(grade.value), createdAt: Date.now() } });
    }
    draft.name = '';
    // Replace, so Back from the next page skips the finished form.
    navigate(safeNext(query), { replace: true });
  });

  const mark = h('div', { class: 'start-mark', aria: { hidden: 'true' } });
  mark.innerHTML = VILLA_MARK;

  return h(
    'section',
    { class: 'view view-start' },
    mark,
    h('h1', null, i18n.t('start.title')),
    h('p', { class: 'lead' }, i18n.t('start.lead')),
    form,
  );
}
