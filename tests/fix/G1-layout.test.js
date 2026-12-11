// G1: the panel layout rules in world.css, read as text: the ✦ compass clearance, and bottom
// sheets exactly where the camera frames the scene above one (director.js) and where panel.js
// tells the scene the page covers nothing (SHEET_QUERY).
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { SHEET_QUERY } from '../../src/world/panel.js';
import { poseFor } from '../../src/world/director.js';

const css = readFileSync('src/styles/world.css', 'utf8');

// Every rule with the @media it sits in ('' at the top level) and its declarations. Quotes and
// spaces are normalised, so a rule cannot slip past by being written differently.
function rules(text) {
  const out = [];
  const stack = [];
  let buf = '';
  const norm = (s) => s.replace(/"/g, "'").replace(/\s+/g, ' ').trim();
  for (const ch of text.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '{') {
      stack.push(norm(buf));
      buf = '';
    } else if (ch === '}') {
      const head = stack.pop();
      if (head !== undefined && !head.startsWith('@')) {
        const decls = {};
        for (const part of buf.split(';')) {
          const at = part.indexOf(':');
          if (at > 0) decls[part.slice(0, at).trim()] = norm(part.slice(at + 1));
        }
        out.push({ media: stack.filter((s) => s.startsWith('@media')).join(' '), selector: head, decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

const all = rules(css);
const px = (value) => Number(/(-?\d+(?:\.\d+)?)px/.exec(value ?? '')?.[1]);
const isZero = (value) => /^0(?:px)?$/.test(value ?? '');
// A rule that pins the outlet to the bottom edge: bottom 0, or an inset whose bottom is 0.
const pinsBottom = (decls) => isZero(decls.bottom) || (decls.inset && isZero(decls.inset.split(' ')[2] ?? decls.inset.split(' ')[0]));
const media = `@media ${SHEET_QUERY.replace(/\s+/g, ' ')}`;

// The compass (components.css): 64px tall, 16px off the bottom edge.
const COMPASS_TOP = 64 + 16;

test('the free page and the docked one end at least 16px above the ✦ compass (wide screens)', () => {
  const free = all.find((r) => r.media === '' && /\[data-dock='free'\]/.test(r.selector) && /\[data-dock='flying'\]/.test(r.selector) && r.decls.bottom);
  const docked = all.find((r) => r.media === '' && /\[data-dock='docked'\]/.test(r.selector) && r.decls.height);
  expect(px(free.decls.bottom)).toBeGreaterThanOrEqual(COMPASS_TOP + 16);
  // The docked height cap keeps the same clearance below the panel.
  const cap = /-\s*(\d+)px\)\s*\)$/.exec(docked.decls.height)?.[1];
  expect(Number(cap)).toBe(px(free.decls.bottom));
});

test('every rule that turns the page into a bottom sheet sits under SHEET_QUERY, and all three kinds are there', () => {
  const sheets = all.filter((r) => /\.outlet/.test(r.selector) && /data-dock|data-panel='caption'/.test(r.selector) && pinsBottom(r.decls));
  for (const r of sheets) expect(r.media, r.selector).toBe(media);
  const covers = (state) => sheets.some((r) => r.selector.includes(`[data-dock='${state}']`) || /\[data-dock\](?!=)/.test(r.selector));
  expect(covers('docked')).toBe(true);
  expect(covers('free')).toBe(true);
  expect(sheets.some((r) => r.selector.includes("[data-panel='caption']"))).toBe(true);
});

// SHEET_QUERY for a viewport, with the media features world.css uses.
function sheetFor(width, height) {
  return SHEET_QUERY.split(',').some((part) =>
    part
      .trim()
      .split(/\s+and\s+/)
      .every((feature) => {
        const f = feature.replace(/[()]/g, '').trim();
        let m;
        if ((m = /^max-width:\s*(\d+)px$/.exec(f))) return width <= Number(m[1]);
        if ((m = /^aspect-ratio\s*<\s*(\d+)\/(\d+)$/.exec(f))) return width / height < Number(m[1]) / Number(m[2]);
        throw new Error(`unknown media feature: ${f}`);
      }),
  );
}

// Whether the director takes the portrait eye at this viewport.
function portraitEye(width, height) {
  const anchor = new THREE.Object3D();
  anchor.userData = { eye: [0, 0, 5], eyePortrait: [0, 0, 9] };
  return poseFor({ view: 'x' }, { x: anchor }, { aspect: width / height }).position[2] === 9;
}

test('a sheet exactly where the camera frames for one: every portrait screen (a square is not one) and phones', () => {
  const screens = [
    [375, 812],
    [768, 1024],
    [1024, 1366],
    [1080, 1920],
    [899, 900],
    [900, 900],
    [1280, 720],
    [1024, 768],
    [812, 375],
  ];
  for (const [w, h] of screens) expect(sheetFor(w, h), `${w}×${h}`).toBe(portraitEye(w, h) || w <= 640);
  expect(sheetFor(900, 900)).toBe(false);
});
