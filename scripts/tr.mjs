#!/usr/bin/env node
// Translation helper for one topic.
//   node scripts/tr.mjs extract <subject>/<topic>   writes content/tr/src/<topic>.json, the Russian source
//   node scripts/tr.mjs check <subject>/<topic>     validates content/tr/<topic>.en.json and .de.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { collectTexts, checkTranslation } from '../src/content/translate.js';

const [command, target] = process.argv.slice(2);
const [, topicId] = target.split('/');
const source = collectTexts(JSON.parse(readFileSync(`content/subjects/${target}.json`, 'utf8')));

if (command === 'extract') {
  mkdirSync('content/tr/src', { recursive: true });
  writeFileSync(`content/tr/src/${topicId}.json`, JSON.stringify(source, null, 1));
  console.log(`${Object.keys(source).length} strings in content/tr/src/${topicId}.json`);
} else {
  let failed = false;
  for (const lang of ['en', 'de']) {
    const path = `content/tr/${topicId}.${lang}.json`;
    if (!existsSync(path)) {
      console.log(`${lang}: file missing`);
      failed = true;
      continue;
    }
    const errors = checkTranslation(source, JSON.parse(readFileSync(path, 'utf8')));
    console.log(`${lang}: ${errors.length} problems`);
    errors.slice(0, 40).forEach((e) => console.log(`  ${e}`));
    if (errors.length) failed = true;
  }
  process.exit(failed ? 1 : 0);
}
