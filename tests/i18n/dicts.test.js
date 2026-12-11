import { test, expect, describe } from 'vitest';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';
import subjects from '../../content/subjects.json';

const placeholders = (text) => (typeof text === 'string' ? (text.match(/\{\w+\}/g) ?? []).sort().join() : '');

describe.each([
  ['uz', uz],
  ['en', en],
  ['de', de],
])('%s dictionary', (_lang, dict) => {
  test('has exactly the Russian keys', () => {
    expect(Object.keys(dict).sort()).toEqual(Object.keys(ru).sort());
  });

  test('keeps every placeholder', () => {
    for (const key of Object.keys(ru)) expect([key, placeholders(dict[key])]).toEqual([key, placeholders(ru[key])]);
  });

  test('names each language in its own language', () => {
    for (const key of ['lang.ru', 'lang.uz', 'lang.en', 'lang.de']) expect(dict[key]).toBe(ru[key]);
  });
});

test('every subject and stage has English and German names', () => {
  for (const s of subjects.subjects) expect([s.id, Boolean(s.name.en && s.name.de)]).toEqual([s.id, true]);
  for (const [id, stage] of Object.entries(subjects.stages)) {
    expect([id, Boolean(stage.title.en && stage.title.de && stage.when.en && stage.when.de)]).toEqual([id, true]);
  }
});
