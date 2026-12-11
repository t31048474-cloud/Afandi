#!/usr/bin/env node
// Adds or replaces interface strings in all four dictionaries at once.
//   node scripts/i18n-set.mjs <file.json>
// where the file is { "key": { "ru": "…", "uz": "…", "en": "…", "de": "…" } }.
// Several agents edit the same checkout at once, so the read-modify-write of
// src/i18n/*.json runs under a lock directory: mkdir is atomic on every OS.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LANGS = ['ru', 'uz', 'en', 'de'];
export const LOCK_DIR = join(tmpdir(), 'afandi-i18n.lock');

// The keys in use look like "nav.yol" or "event.olympiad-set"; no "_" also keeps "__proto__" out.
const KEY = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*$/;
// Money is shown as £; a placeholder named {tanga} is code, not text, so it is cut out first.
const TANGA = /(?<!\p{L})(?:tanga|танга)/iu;
// Uzbek Latin writes oʻ/gʻ with U+02BB and the tutuq belgisi with U+02BC.
const UZ_APOSTROPHE = /['‘’`]/;

const placeholders = (texts) =>
  texts
    .flatMap((t) => t.match(/\{\w+\}/g) ?? [])
    .sort()
    .join();

const isText = (v) => typeof v === 'string' || (Array.isArray(v) && v.length > 0 && v.every((s) => typeof s === 'string'));
const texts = (v) => (Array.isArray(v) ? v : [v]);

function problems(key, entry) {
  if (!KEY.test(key)) return [`${key}: not a valid key`];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [`${key}: must be an object of ${LANGS.join(', ')}`];
  const found = [];
  for (const lang of Object.keys(entry)) if (!LANGS.includes(lang)) found.push(`${key}: ${lang} is not one of ${LANGS.join(', ')}`);
  for (const lang of LANGS) {
    const v = entry[lang];
    if (v === undefined || v === null || v === '') found.push(`${key}: ${lang} is missing`);
    else if (!isText(v)) found.push(`${key}: ${lang} must be text`);
  }
  if (found.length) return found;
  const ru = placeholders(texts(entry.ru));
  for (const lang of LANGS.slice(1)) {
    if (placeholders(texts(entry[lang])) !== ru) found.push(`${key}: ${lang} placeholders differ from ru`);
  }
  for (const lang of LANGS) {
    if (texts(entry[lang]).some((t) => TANGA.test(t.replace(/\{\w+\}/g, '')))) {
      found.push(`${key}: ${lang} mentions tanga; amounts are shown as £`);
    }
  }
  if (texts(entry.uz).some((t) => UZ_APOSTROPHE.test(t))) {
    found.push(`${key}: uz has an apostrophe; write ʻ (U+02BB) in oʻ and gʻ, ʼ (U+02BC) elsewhere`);
  }
  return found;
}

// Pure: returns new dictionaries; existing keys keep their place, new ones go at the end.
// Every problem in the input is reported together, and then nothing is changed.
export function setKeys(dicts, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('input must be an object of keys');
  const found = Object.entries(input).flatMap(([key, entry]) => problems(key, entry));
  if (found.length) throw new Error(found.join('\n'));
  const out = Object.fromEntries(LANGS.map((lang) => [lang, { ...dicts[lang] }]));
  for (const [key, entry] of Object.entries(input)) for (const lang of LANGS) out[lang][key] = entry[lang];
  return out;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Windows reports EPERM/EACCES for a moment while another process removes the directory.
const BUSY = new Set(['EEXIST', 'EPERM', 'EACCES', 'EBUSY']);

export async function withLock(lockDir, work, { retryMs = 50, timeoutMs = 20000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (error) {
      if (!BUSY.has(error.code)) throw error;
      if (Date.now() >= deadline) {
        throw new Error(
          `could not take the lock ${lockDir} within ${timeoutMs / 1000} s (${error.code}); ` +
            'if no other i18n-set is running, delete that folder and run again',
        );
      }
      await sleep(retryMs);
    }
  }
  try {
    return await work();
  } finally {
    rmSync(lockDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}

// Files saved from PowerShell often start with a byte order mark, which JSON.parse rejects.
const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''));
  } catch (error) {
    throw new Error(`${path}: ${error.message}`);
  }
};

async function main(args) {
  if (args.length !== 1) {
    console.error('usage: node scripts/i18n-set.mjs <file.json>  ({ "key": { "ru", "uz", "en", "de" } })');
    return 2;
  }
  const input = readJson(resolve(args[0]));
  // The overrides exist for the tests, which work on a copy of the dictionaries.
  const dir = process.env.AFANDI_I18N_DIR || fileURLToPath(new URL('../src/i18n/', import.meta.url));
  const lock = process.env.AFANDI_I18N_LOCK || LOCK_DIR;
  // Validate before waiting for the lock, so a bad file fails at once.
  setKeys(Object.fromEntries(LANGS.map((lang) => [lang, {}])), input);
  const keys = Object.keys(input);
  const added = await withLock(lock, () => {
    const paths = Object.fromEntries(LANGS.map((lang) => [lang, join(dir, `${lang}.json`)]));
    const before = Object.fromEntries(LANGS.map((lang) => [lang, readJson(paths[lang])]));
    const after = setKeys(before, input);
    for (const lang of LANGS) writeFileSync(paths[lang], JSON.stringify(after[lang], null, 2) + '\n');
    return keys.filter((key) => !Object.hasOwn(before.ru, key)).length;
  });
  console.log(`i18n-set: ${keys.length} key(s), ${added} added, ${keys.length - added} replaced in ${LANGS.join(', ')}`);
  return 0;
}

const invoked = process.argv[1] ? resolve(process.argv[1]) : '';
const self = fileURLToPath(import.meta.url);
if (process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`i18n-set: ${error.message}`);
      process.exit(1);
    },
  );
}
