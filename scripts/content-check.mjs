#!/usr/bin/env node
// Validates everything under content/. Exit code 1 when there are errors.
// Usage: node scripts/content-check.mjs [--core=matematika,fizika] [--quiet]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateContent } from '../src/content/schema.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'content');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

function load() {
  const catalogPath = join(root, 'subjects.json');
  if (!existsSync(catalogPath)) return { catalog: null, indexes: {}, topics: {} };
  const catalog = readJson(catalogPath);
  const indexes = {};
  const topics = {};
  for (const subject of catalog.subjects) {
    const dir = join(root, 'subjects', subject.id);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      const data = readJson(join(dir, file));
      if (file === 'index.json') indexes[subject.id] = data;
      else if (data.id) topics[data.id] = data;
    }
  }
  return { catalog, indexes, topics };
}

const content = load();
const coreSubjects = arg('core')?.split(',') ?? [];
const { errors, warnings } = validateContent(content, { coreSubjects });

if (!process.argv.includes('--quiet')) for (const w of warnings) console.warn(`warning  ${w}`);
for (const e of errors) console.error(`error    ${e}`);
console.log(`content: ${Object.keys(content.topics).length} topics, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
