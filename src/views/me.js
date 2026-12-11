// Men: the pupil's card — level, streak, weak topics, badges, history, demo rating.
import { h } from '../ui/dom.js';
import { levelInfo } from '../economy/level.js';
import { dayKey, streakNow } from '../economy/streak.js';
import { weakTopics, topicAccuracy } from '../economy/radar.js';
import { demoRivals } from '../store/seed.js';
import { exportState, importState } from '../store/persist.js';
import { activityByDay, calendarGrid, weekPadding } from '../study/calendar.js';
import { downloadBlob } from '../ui/share-card.js';
import { applyTheme, applyLang, LANGS } from '../ui/settings-corner.js';
import { findItem } from '../economy/catalog.js';
import { GRADES } from '../store/initial.js';

const HISTORY = 20;
const BACKUP_FILE = 'afandi-progress.json';
const GRADE_TOAST_MS = 700;

let offGrade = null;
let gradeToast = 0;

export function unmount() {
  offGrade?.();
  offGrade = null;
  clearTimeout(gradeToast);
}

const BADGES = [
  { id: 'first', earned: (s) => s.events.some((e) => e.type === 'theory') },
  { id: 'set', earned: (s) => s.events.some((e) => e.type === 'olympiad-set') },
  { id: 'perfect', earned: (s) => s.events.some((e) => e.type === 'olympiad-set' && e.tanga >= 150) },
  { id: 'runner', earned: (s) => s.events.some((e) => e.type === 'game') },
  { id: 'streak7', earned: (s) => s.streak.best >= 7 },
  { id: 'medal', earned: (s) => s.events.some((e) => e.type === 'mock') },
];

// Topic titles from every subject index, and which subject owns each topic id prefix.
async function topicCatalog(content) {
  const { subjects } = await content.loadSubjects();
  const indexes = await Promise.all(subjects.map((subject) => content.loadSubjectIndex(subject.id)));
  const titles = {};
  for (const index of indexes) for (const t of index.topics) titles[t.id] = t.title;
  const subjectByPrefix = Object.fromEntries(subjects.map((subject) => [subject.prefix, subject.id]));
  return { titles, subjectByPrefix };
}

function downloadBackup({ store, i18n, toast }) {
  const blob = new Blob([exportState(store.getState())], { type: 'application/json' });
  if (downloadBlob(blob, BACKUP_FILE)) toast.show(i18n.t('me.exportDone', { file: BACKUP_FILE }));
  else toast.show(i18n.t('me.exportFailed'), { kind: 'warn' });
}

// Some browsers lack Uzbek month names; day.month digits read the same in every language.
function dayFormat(lang) {
  if (Intl.DateTimeFormat.supportedLocalesOf([lang]).length) return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
  return new Intl.DateTimeFormat('ru', { day: '2-digit', month: '2-digit' });
}

function amount(event, i18n) {
  // A chest that held an accessory names the prize instead of an amount.
  const prize = event.item && findItem(event.item);
  if (prize) return h('b', { class: 'earned' }, i18n.tx(prize.name));
  if (event.tanga) {
    return h('b', { class: event.tanga < 0 ? 'spent' : 'earned' }, `${event.tanga < 0 ? '' : '+'}${i18n.money(event.tanga)}`);
  }
  // Flashcards pay bilim only; a bare +0 would read as nothing earned.
  if (event.bilim) return h('b', { class: 'earned' }, i18n.t('me.historyBilim', { n: i18n.fmt(event.bilim) }));
  return null;
}

const summary = (i18n, key, s) =>
  i18n.t(key, {
    // Files from before the player was asked for a name know only the donkey's.
    name: s.profile?.playerName ?? s.profile?.donkeyName ?? '',
    level: levelInfo(s.wallet.bilim).level,
    tanga: i18n.fmt(s.wallet.tanga),
    bilim: i18n.fmt(s.wallet.bilim),
  });

export async function render(ctx) {
  const { store, i18n, content, toast } = ctx;
  const state = store.getState();
  const { titles, subjectByPrefix } = await topicCatalog(content);
  const { level, next, progress } = levelInfo(state.wallet.bilim);

  const stat = (key, value, label) =>
    h('div', { class: 'stat' }, h('b', { dataset: { stat: key } }, String(value)), h('span', null, label));

  const bar = h('span', { class: 'level-fill' });
  bar.style.width = `${Math.round(progress * 100)}%`;

  const weak = weakTopics(state);
  const weakEntry = (id) => {
    const title = i18n.tx(titles[id] ?? { ru: id });
    const subject = subjectByPrefix[id.split('.')[0]];
    return h(
      'li',
      null,
      subject ? h('a', { href: `/s/${subject}/${id}` }, title) : h('span', null, title),
      h('span', { class: 'badge' }, i18n.t('me.radarAccuracy', { n: Math.round(topicAccuracy(state, id) * 100) })),
    );
  };
  const radar = h(
    'section',
    { class: 'me-card radar' },
    h('h2', null, i18n.t('me.radar')),
    weak.length ? h('ul', null, weak.map(weakEntry)) : h('p', { class: 'muted' }, i18n.t('me.radarEmpty')),
  );

  const history = [...state.events].reverse().slice(0, HISTORY);
  const historyBox = history.length
    ? h(
        'ol',
        { class: 'history' },
        history.map((e) => h('li', null, h('span', null, i18n.t(`event.${e.type}`)), amount(e, i18n))),
      )
    : h('p', { class: 'muted' }, i18n.t('me.historyEmpty'));

  const name = state.profile?.playerName ?? '';
  const rows = [...demoRivals(dayKey(Date.now())), { name, points: state.wallet.bilim, me: true }]
    .sort((a, b) => b.points - a.points)
    .map((row, i) =>
      h(
        'li',
        { class: row.me ? 'is-me' : null },
        h('span', { class: 'board-place' }, String(i + 1)),
        h('span', { class: 'board-name' }, row.name),
        h('b', null, i18n.fmt(row.points)),
      ),
    );

  const now = Date.now();
  const cells = calendarGrid(activityByDay(state, now), now);
  const heat = (n) => (n === 0 ? 0 : n < 3 ? 1 : n < 8 ? 2 : n < 15 ? 3 : 4);
  const day = dayFormat(i18n.lang);
  const calendar = h(
    'div',
    { class: 'calendar', role: 'img', aria: { label: i18n.t('me.calendar') } },
    // Blanks before the oldest day, so every column runs Monday to Sunday.
    Array.from({ length: weekPadding(cells) }, () => h('span', { class: 'calendar-pad' })),
    cells.map((cell) =>
      h('span', {
        class: 'calendar-day',
        dataset: { level: String(heat(cell.count)) },
        title: i18n.t('me.calendarDay', { date: day.format(cell.at), n: cell.count }),
      }),
    ),
  );

  const file = h('input', { type: 'file', accept: 'application/json', class: 'visually-hidden', id: 'restore' });
  const backupCard = h(
    'section',
    { class: 'me-card' },
    h('h2', null, i18n.t('me.backup')),
    h('p', { class: 'muted' }, i18n.t('me.backupAbout')),
    h('button', { type: 'button', class: 'btn', onclick: () => downloadBackup(ctx) }, i18n.t('me.export')),
    ' ',
    file,
    h('label', { for: 'restore', class: 'btn' }, i18n.t('me.import')),
  );

  let ask = null;
  const closeAsk = ({ focus = true } = {}) => {
    ask?.remove();
    ask = null;
    if (focus) file.focus();
  };

  // The grade chosen at onboarding can change, e.g. after the summer. Without a known
  // grade nothing is shown as chosen, so every real grade can be picked.
  const known = GRADES.includes(state.profile?.grade);
  const gradeSelect = h(
    'select',
    { id: 'me-grade', class: 'task-input', aria: { describedby: 'me-grade-hint' } },
    known ? null : h('option', { value: '', disabled: true, selected: true, hidden: true }, '—'),
    ...GRADES.map((n) => h('option', { value: n, selected: n === state.profile?.grade }, String(n))),
  );
  // Arrow keys change a closed select step by step: each step is saved, said once.
  gradeSelect.addEventListener('change', () => {
    const grade = Number(gradeSelect.value);
    if (!GRADES.includes(grade) || !store.getState().profile || grade === store.getState().profile.grade) return;
    store.setState((s) => (s.profile ? { ...s, profile: { ...s.profile, grade } } : s));
    clearTimeout(gradeToast);
    gradeToast = setTimeout(() => toast.show(i18n.t('me.gradeSaved', { n: store.getState().profile?.grade })), GRADE_TOAST_MS);
  });
  // Another tab may change the grade while this page is open.
  offGrade?.();
  offGrade = store.subscribe((s) => {
    if (GRADES.includes(s.profile?.grade)) gradeSelect.value = String(s.profile.grade);
  });
  const gradeRow = h(
    'div',
    { class: 'me-grade' },
    h('label', { for: 'me-grade', class: 'field-label' }, i18n.t('start.grade')),
    gradeSelect,
    h('p', { id: 'me-grade-hint', class: 'muted' }, i18n.t('me.gradeHint')),
  );

  const view = h(
    'section',
    { class: 'view view-me' },
    h('p', { class: 'eyebrow' }, i18n.t('nav.men')),
    h('h1', null, name),
    gradeRow,
    h(
      'div',
      { class: 'me-stats' },
      stat('level', level, i18n.t('me.level')),
      stat('streak', streakNow(state, Date.now()), i18n.t('me.streak')),
      stat('best', state.streak.best, i18n.t('me.best')),
      stat('freezes', state.inventory.freezes, i18n.t('me.freezes')),
    ),
    h('div', { class: 'level-bar' }, bar),
    h('p', { class: 'muted' }, i18n.t('me.toNext', { n: i18n.fmt(next - state.wallet.bilim) })),
    h(
      'div',
      { class: 'me-grid' },
      radar,
      h(
        'section',
        { class: 'me-card' },
        h('h2', null, i18n.t('me.badges')),
        h(
          'ul',
          { class: 'badges' },
          // Earned or not is said in words, and a locked badge says how to get it.
          BADGES.map((b) => {
            const earned = b.earned(state);
            return h(
              'li',
              { class: earned ? 'is-earned' : '' },
              h('span', null, i18n.t(`badge.${b.id}`)),
              h('span', { class: 'visually-hidden' }, `: ${i18n.t(earned ? 'me.badgeEarned' : 'me.badgeLocked')}`),
              earned ? null : h('small', { class: 'badge-how' }, i18n.t(`badge.${b.id}.how`)),
            );
          }),
        ),
      ),
      h('section', { class: 'me-card' }, h('h2', null, i18n.t('me.calendar')), h('p', { class: 'muted' }, i18n.t('me.calendarLead')), calendar),
      h('section', { class: 'me-card' }, h('h2', null, i18n.t('me.history')), historyBox),
      h(
        'section',
        { class: 'me-card' },
        h('h2', null, i18n.t('me.rating')),
        h('p', { class: 'muted' }, i18n.t('me.ratingDemo')),
        h('ol', { class: 'board' }, rows),
      ),
      backupCard,
    ),
  );

  async function replace(restored) {
    store.setState(() => restored);
    const { theme, lang } = restored.settings;
    applyTheme(theme);
    if ((ctx.langs ?? LANGS).includes(lang)) {
      applyLang(lang);
      i18n.setLang(lang);
    }
    toast.show(i18n.t('me.importDone'), { kind: 'reward' });
    // Through the router, so the profile guard, the tab title, the compass and the heading
    // focus all follow the restored data, and this wins over the refresh a language change asks for.
    ctx.navigate('/me', { replace: true });
  }

  // Nothing is replaced until the pupil has seen both sides and said so.
  function askToReplace(restored) {
    closeAsk({ focus: false });
    const cancel = h(
      'button',
      { type: 'button', class: 'btn btn-quiet', dataset: { action: 'import-cancel' }, onclick: () => closeAsk() },
      i18n.t('common.cancel'),
    );
    ask = h(
      'div',
      { class: 'import-confirm', role: 'group', aria: { labelledby: 'import-ask', describedby: 'import-what' } },
      h('p', { id: 'import-ask' }, i18n.t('me.importAsk')),
      h(
        'ul',
        { id: 'import-what' },
        h('li', null, summary(i18n, 'me.importNow', store.getState())),
        h('li', null, summary(i18n, 'me.importFile', restored)),
      ),
      h(
        'div',
        { class: 'import-actions' },
        h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'import-replace' }, onclick: () => replace(restored) }, i18n.t('me.importReplace')),
        h('button', { type: 'button', class: 'btn', dataset: { action: 'import-save' }, onclick: () => downloadBackup(ctx) }, i18n.t('me.importSaveFirst')),
        cancel,
      ),
    );
    ask.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeAsk();
    });
    backupCard.append(ask);
    cancel.focus();
  }

  file.addEventListener('change', async () => {
    const picked = file.files[0];
    // Cleared so that choosing the same file again still fires a change.
    file.value = '';
    if (!picked) return;
    const restored = importState(await picked.text());
    if (!restored) {
      toast.show(i18n.t('me.importBad'), { kind: 'warn' });
      return;
    }
    askToReplace(restored);
  });

  return view;
}
