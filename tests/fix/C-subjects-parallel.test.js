// The catalog page asks for the subject list, the riddles and the photo list at once, so a
// slow phone waits for one round trip instead of three in a row.
import { test, expect } from 'vitest';
import { render } from '../../src/views/subjects.js';
import { createStore } from '../../src/store/store.js';
import { initialState } from '../../src/store/initial.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const catalog = { subjects: [{ id: 'matematika', name: { ru: 'Математика', uz: 'Matematika' }, color: '#c33' }] };

function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test('the subject list, riddles and photos are requested together', async () => {
  const subjects = deferred();
  const asked = [];
  const content = {
    loadSubjects: () => {
      asked.push('subjects');
      return subjects.promise;
    },
    loadRiddles: async () => {
      asked.push('riddles');
      return [];
    },
    loadPhotos: async () => {
      asked.push('photos');
      return {};
    },
    loadSubjectIndex: async () => ({ subject: 'matematika', topics: [] }),
  };
  const store = createStore(initialState());
  const i18n = createI18n({ ru, uz }, 'ru');
  const page = render({ store, i18n, content });
  await Promise.resolve();
  await Promise.resolve();
  // The subject list has not arrived yet, and the other two are already on their way.
  expect(asked.sort()).toEqual(['photos', 'riddles', 'subjects']);
  subjects.resolve(catalog);
  const el = await page;
  expect(el.querySelector('h1')).not.toBeNull();
  expect(el.querySelectorAll('.peak')).toHaveLength(1);
});

test('a catalog without riddle or photo loaders still renders', async () => {
  const content = {
    loadSubjects: async () => catalog,
    loadSubjectIndex: async () => ({ subject: 'matematika', topics: [] }),
  };
  const store = createStore(initialState());
  const i18n = createI18n({ ru, uz }, 'ru');
  const el = await render({ store, i18n, content });
  expect(el.querySelectorAll('.peak')).toHaveLength(1);
});
