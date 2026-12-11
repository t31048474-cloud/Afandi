import { test, expect, vi } from 'vitest';
import { render as renderSubjects } from '../../src/views/subjects.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const text = (s) => ({ ru: s, uz: s });
const catalog = {
  subjects: [
    { id: 'matematika', prefix: 'mat', name: text('Математика'), color: '#C2573A', order: 1 },
    { id: 'kimyo', prefix: 'kim', name: text('Химия'), color: '#7A4FA3', order: 5 },
  ],
  stages: {},
};
const photos = {
  matematika: { file: 'matematika.webp', title: 'Blackboard', author: 'Jane Doe', license: 'CC BY 4.0', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Blackboard.jpg' },
};

const ctx = () => ({
  store: createStore({ ...initialState(), profile: { donkeyName: 'B', grade: 7, createdAt: 1 } }),
  i18n: createI18n({ ru, uz }, 'ru'),
  toast: { show: vi.fn() },
  navigate: vi.fn(),
  params: {},
  query: new URLSearchParams(),
  content: {
    loadSubjects: async () => catalog,
    loadSubjectIndex: async (id) => ({ subject: id, topics: [] }),
    loadRiddles: async () => [],
    loadPhotos: async () => photos,
  },
});

test('a subject with a photo shows it inside the peak; one without keeps the plain peak', async () => {
  const el = await renderSubjects(ctx());
  const [math, chem] = el.querySelectorAll('.peak');
  expect(math.classList.contains('has-photo')).toBe(true);
  expect(math.style.getPropertyValue('--photo')).toBe('url("/photos/matematika.webp")');
  expect(math.querySelector('img').getAttribute('alt')).toBe('');
  expect(math.querySelector('img').getAttribute('loading')).toBe('lazy');
  expect(chem.classList.contains('has-photo')).toBe(false);
});

test('photo credits are listed with author, licence and a source link', async () => {
  const el = await renderSubjects(ctx());
  const credits = el.querySelector('.photo-credits');
  expect(credits.textContent).toContain('Jane Doe');
  expect(credits.textContent).toContain('CC BY 4.0');
  expect(credits.querySelector('a').getAttribute('href')).toBe(photos.matematika.sourceUrl);
  expect(credits.querySelector('a').getAttribute('rel')).toContain('noopener');
});

test('without any photos there is no credits block', async () => {
  const c = ctx();
  c.content.loadPhotos = async () => ({});
  const el = await renderSubjects(c);
  expect(el.querySelector('.photo-credits')).toBeNull();
});
