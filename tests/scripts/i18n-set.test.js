// @vitest-environment node
import { test, expect, describe, beforeEach, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setKeys, withLock, LOCK_DIR } from '../../scripts/i18n-set.mjs';

const SCRIPT = fileURLToPath(new URL('../../scripts/i18n-set.mjs', import.meta.url));
const REAL_DIR = fileURLToPath(new URL('../../src/i18n/', import.meta.url));
const LANGS = ['ru', 'uz', 'en', 'de'];

const base = () => ({
  ru: { 'a.one': 'Один', 'a.two': 'Два {n}' },
  uz: { 'a.one': 'Bir', 'a.two': 'Ikki {n}' },
  en: { 'a.one': 'One', 'a.two': 'Two {n}' },
  de: { 'a.one': 'Eins', 'a.two': 'Zwei {n}' },
});

describe('setKeys', () => {
  test('adds a new key to all four dictionaries, at the end', () => {
    const out = setKeys(base(), { 'b.new': { ru: 'Новый', uz: 'Yangi', en: 'New', de: 'Neu' } });
    expect(out.ru['b.new']).toBe('Новый');
    expect(out.uz['b.new']).toBe('Yangi');
    expect(out.en['b.new']).toBe('New');
    expect(out.de['b.new']).toBe('Neu');
    for (const lang of LANGS) expect(Object.keys(out[lang])).toEqual(['a.one', 'a.two', 'b.new']);
  });

  test('replaces an existing value and keeps its place', () => {
    const out = setKeys(base(), { 'a.one': { ru: 'Первый', uz: 'Birinchi', en: 'First', de: 'Erster' } });
    expect(out.en['a.one']).toBe('First');
    expect(out.de['a.one']).toBe('Erster');
    for (const lang of LANGS) expect(Object.keys(out[lang])).toEqual(['a.one', 'a.two']);
  });

  test('does not change the dictionaries it was given', () => {
    const dicts = base();
    setKeys(dicts, { 'a.one': { ru: 'Первый', uz: 'Birinchi', en: 'First', de: 'Erster' } });
    expect(dicts).toEqual(base());
  });

  test('throws when a language is absent', () => {
    expect(() => setKeys(base(), { 'b.new': { ru: 'Новый', uz: 'Yangi', en: 'New' } })).toThrow('b.new: de is missing');
    expect(() => setKeys(base(), { 'b.new': { ru: 'Новый', uz: 'Yangi', en: '', de: 'Neu' } })).toThrow(
      'b.new: en is missing',
    );
  });

  test('throws when the placeholders differ from Russian', () => {
    expect(() => setKeys(base(), { 'b.n': { ru: '{n} раз', uz: '{n} marta', en: '{count} times', de: '{n} Mal' } })).toThrow(
      'b.n: en placeholders differ from ru',
    );
    expect(() => setKeys(base(), { 'b.n': { ru: '{n} из {total}', uz: '{n}', en: '{n} of {total}', de: '{total}: {n}' } })).toThrow(
      'b.n: uz placeholders differ from ru',
    );
  });

  test('accepts the same placeholders in another order', () => {
    const out = setKeys(base(), { 'b.n': { ru: '{n} из {total}', uz: '{total} tadan {n}', en: '{n} of {total}', de: '{n} von {total}' } });
    expect(out.uz['b.n']).toBe('{total} tadan {n}');
  });

  test('rejects an unknown language, a non-string value and a malformed key', () => {
    const ok = { ru: 'а', uz: 'a', en: 'a', de: 'a' };
    expect(() => setKeys(base(), { 'b.x': { ...ok, fr: 'a' } })).toThrow('b.x: fr is not one of ru, uz, en, de');
    expect(() => setKeys(base(), { 'b.x': { ...ok, de: 5 } })).toThrow('b.x: de must be text');
    expect(() => setKeys(base(), { 'b x': ok })).toThrow('b x: not a valid key');
    expect(() => setKeys(base(), { 'b.x': 'text' })).toThrow('b.x: must be an object');
  });

  test('refuses tanga in shown text but allows it as a placeholder name', () => {
    expect(() => setKeys(base(), { 'b.m': { ru: '+{n} танга', uz: '+£{n}', en: '+£{n}', de: '+£{n}' } })).toThrow(
      'b.m: ru mentions tanga',
    );
    expect(() => setKeys(base(), { 'b.m': { ru: '+£{n}', uz: '+£{n}', en: '+£{n}', de: '+{n} Tanga' } })).toThrow(
      'b.m: de mentions tanga',
    );
    const out = setKeys(base(), { 'b.m': { ru: '+£{tanga}', uz: '+£{tanga}', en: '+£{tanga}', de: '+£{tanga}' } });
    expect(out.ru['b.m']).toBe('+£{tanga}');
  });

  test('refuses an ASCII or curly apostrophe in Uzbek', () => {
    const value = (uz) => ({ 'b.u': { ru: 'Мой', uz, en: 'My', de: 'Mein' } });
    expect(() => setKeys(base(), value("O'zim"))).toThrow('b.u: uz');
    expect(() => setKeys(base(), value('O‘zim'))).toThrow('b.u: uz');
    expect(setKeys(base(), value('Oʻzimniki, taʼlim')).uz['b.u']).toBe('Oʻzimniki, taʼlim');
  });

  test('reports every problem at once and changes nothing', () => {
    let message = '';
    try {
      setKeys(base(), {
        'b.one': { ru: 'Один', uz: 'Bir', en: 'One' },
        'b.two': { ru: '{n}', uz: '{n}', en: '{n}', de: '{m}' },
      });
    } catch (error) {
      message = error.message;
    }
    expect(message.split('\n')).toEqual(['b.one: de is missing', 'b.two: de placeholders differ from ru']);
  });
});

describe('withLock', () => {
  let dir;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'i18n-set-lock-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test('the shared lock lives in the system temp folder', () => {
    expect(LOCK_DIR).toBe(join(tmpdir(), 'afandi-i18n.lock'));
  });

  test('holds the lock directory while the work runs and frees it after, even on error', async () => {
    const lock = join(dir, 'x.lock');
    const seen = await withLock(lock, () => existsSync(lock));
    expect(seen).toBe(true);
    expect(existsSync(lock)).toBe(false);
    await expect(
      withLock(lock, () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(existsSync(lock)).toBe(false);
  });

  test('waits for a held lock and gives up after the timeout', async () => {
    const lock = join(dir, 'x.lock');
    mkdirSync(lock);
    const started = Date.now();
    await expect(withLock(lock, () => 'never', { timeoutMs: 300 })).rejects.toThrow(lock);
    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
    setTimeout(() => rmSync(lock, { recursive: true, force: true }), 150);
    await expect(withLock(lock, () => 'got it', { timeoutMs: 5000 })).resolves.toBe('got it');
  });
});

describe('the command line', () => {
  let work;
  let dictDir;
  const run = (file) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [SCRIPT, file], {
        env: { ...process.env, AFANDI_I18N_DIR: dictDir, AFANDI_I18N_LOCK: join(work, 'test.lock') },
      });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
      child.on('close', (code) => resolve({ code, out }));
    });
  const read = (lang) => readFileSync(join(dictDir, `${lang}.json`), 'utf8');

  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 'i18n-set-cli-'));
    dictDir = join(work, 'i18n');
    mkdirSync(dictDir);
    for (const lang of LANGS) copyFileSync(join(REAL_DIR, `${lang}.json`), join(dictDir, `${lang}.json`));
  });
  afterEach(() => rmSync(work, { recursive: true, force: true }));

  test('setting an existing key to its current value leaves every file byte for byte', async () => {
    const before = Object.fromEntries(LANGS.map((l) => [l, read(l)]));
    const value = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(before[l])['nav.yol']]));
    const file = join(work, 'same.json');
    writeFileSync(file, JSON.stringify({ 'nav.yol': value }));
    const { code, out } = await run(file);
    expect([code, out]).toEqual([0, expect.any(String)]);
    for (const lang of LANGS) expect(read(lang)).toBe(before[lang]);
  }, 20000);

  test('writes added keys at the end in the two-space format, and accepts a BOM', async () => {
    const file = join(work, 'add.json');
    writeFileSync(file, '﻿' + JSON.stringify({ 'zz.cli': { ru: 'Привет', uz: 'Salom', en: 'Hi', de: 'Hallo' } }));
    const { code } = await run(file);
    expect(code).toBe(0);
    for (const lang of LANGS) {
      const text = read(lang);
      const dict = JSON.parse(text);
      expect(text).toBe(JSON.stringify(dict, null, 2) + '\n');
      expect(Object.keys(dict).at(-1)).toBe('zz.cli');
    }
    expect(JSON.parse(read('de'))['zz.cli']).toBe('Hallo');
  }, 20000);

  test('a bad file exits non-zero, names the problem and writes nothing', async () => {
    const before = Object.fromEntries(LANGS.map((l) => [l, read(l)]));
    const file = join(work, 'bad.json');
    writeFileSync(file, JSON.stringify({ 'zz.bad': { ru: 'Привет', uz: 'Salom', en: 'Hi' } }));
    const { code, out } = await run(file);
    expect(code).not.toBe(0);
    expect(out).toContain('zz.bad: de is missing');
    for (const lang of LANGS) expect(read(lang)).toBe(before[lang]);
  }, 20000);

  // Without the lock, 12 parallel runs lose some writes (seen while building the script).
  test('several runs at the same moment all land', async () => {
    const files = Array.from({ length: 12 }, (_, i) => {
      const file = join(work, `p${i}.json`);
      writeFileSync(file, JSON.stringify({ [`zz.p${i}`]: { ru: `р${i}`, uz: `u${i}`, en: `e${i}`, de: `d${i}` } }));
      return file;
    });
    const results = await Promise.all(files.map(run));
    expect(results.map((r) => r.code)).toEqual(files.map(() => 0));
    for (const lang of LANGS) {
      const dict = JSON.parse(read(lang));
      for (let i = 0; i < files.length; i++) expect(dict[`zz.p${i}`]).toBeDefined();
    }
    expect(existsSync(join(work, 'test.lock'))).toBe(false);
  }, 60000);
});
