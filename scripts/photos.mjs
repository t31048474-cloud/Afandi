#!/usr/bin/env node
// Turns raw-photos/<subject>.(jpg|png) into public/photos/<subject>.webp (900×560 cover crop)
// and public/photos/<subject>-thumb.webp (300×190). Credits live in content/photos.json.
import { readdirSync, mkdirSync, existsSync } from 'node:fs';
import sharp from 'sharp';

const src = 'raw-photos';
const out = 'public/photos';
mkdirSync(out, { recursive: true });
if (!existsSync(src)) {
  console.log('no raw-photos folder');
  process.exit(0);
}
for (const file of readdirSync(src)) {
  const m = file.match(/^([a-z-]+)\.(jpe?g|png|webp)$/i);
  if (!m) continue;
  const id = m[1];
  const image = sharp(`${src}/${file}`).rotate();
  await image.clone().resize(900, 560, { fit: 'cover', position: 'attention' }).webp({ quality: 74 }).toFile(`${out}/${id}.webp`);
  await image.clone().resize(300, 190, { fit: 'cover', position: 'attention' }).webp({ quality: 70 }).toFile(`${out}/${id}-thumb.webp`);
  console.log(id);
}
