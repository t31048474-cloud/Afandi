// G1: the villa caption's toggle (i18n-a11y M6) and the sheet across a re-render (world M6).
import { test, expect, beforeEach } from 'vitest';
import { attachPanel, detachPanel } from '../../src/world/panel.js';
import { placeFor } from '../../src/world/places.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';
import en from '../../src/i18n/en.json';
import de from '../../src/i18n/de.json';

const i18n = createI18n({ ru, uz, en, de }, 'en');
const world = { anchorRect: () => null, onSettled: () => () => {} };

// Home's shape: the kept button sits in a row of actions, the story follows the card.
const page = () => {
  const outlet = document.createElement('main');
  outlet.innerHTML =
    '<section class="view"><div class="card"><p class="eyebrow">Hi</p><h1>Afandi</h1><p class="lead">Lead</p><div class="actions"><a class="btn btn-primary" href="/play">Play</a><a class="btn btn-primary" href="/subjects">Topics</a></div></div><section class="chapter"><h2>Story</h2><a href="/x">More</a></section></section>';
  document.body.append(outlet);
  return outlet;
};

beforeEach(() => {
  document.body.innerHTML = '';
});

test('the toggle follows the kept part, so the page it opens comes next in the tab order', () => {
  const outlet = page();
  attachPanel(outlet, world, placeFor('/'), { i18n });
  const bar = outlet.querySelector('.world-bar');
  // Right after the row holding the kept button, inside the card, before the story.
  expect(bar.previousElementSibling.className).toBe('actions');
  expect(bar.parentElement.className).toBe('card');
  const order = [...outlet.querySelectorAll('a, button')].map((el) => el.textContent);
  expect(order.indexOf(en['world.showList'])).toBeLessThan(order.indexOf('More'));
  detachPanel(outlet);
  expect(outlet.querySelector('.world-bar')).toBeNull();
});

test('collapsed, every main button of the hero card shows; the repeat at the end stays folded', () => {
  const outlet = page();
  outlet.querySelector('.chapter').append(Object.assign(document.createElement('a'), { className: 'btn btn-primary', href: '/subjects', textContent: 'Again' }));
  attachPanel(outlet, world, placeFor('/'), { i18n });
  expect(outlet.dataset.sheet).toBe('closed');
  const folded = (el) => Boolean(el.closest('[data-caption-hide]'));
  const [play, topics, again] = outlet.querySelectorAll('a.btn-primary');
  expect([play.textContent, topics.textContent, again.textContent]).toEqual(['Play', 'Topics', 'Again']);
  expect(folded(play)).toBe(false);
  expect(folded(topics)).toBe(false);
  expect(folded(again)).toBe(true);
});

test('a sheet that opens by itself (the sign-up form) has no toggle and hides nothing', () => {
  const outlet = page();
  attachPanel(outlet, world, placeFor('/start'), { i18n });
  expect(outlet.dataset.sheet).toBe('open');
  expect(outlet.querySelector('.world-toggle')).toBeNull();
  expect(outlet.querySelector('[data-caption-hide]')).toBeNull();
});

test('nothing to hide, no toggle', () => {
  const outlet = document.createElement('main');
  outlet.innerHTML = '<section class="view"><h1>Only</h1><p class="lead">this</p></section>';
  document.body.append(outlet);
  attachPanel(outlet, world, placeFor('/subjects'), { i18n });
  expect(outlet.querySelector('.world-toggle')).toBeNull();
  expect(outlet.dataset.sheet).toBe('open');
});

test("the error page shown at a caption place keeps its only action, so there's nothing to fold", () => {
  const outlet = document.createElement('main');
  outlet.innerHTML = '<section class="view view-error"><h1>No connection</h1><p class="lead">Try again</p><button type="button" class="btn btn-primary">Reload</button></section>';
  document.body.append(outlet);
  attachPanel(outlet, world, placeFor('/subjects'), { i18n });
  expect(outlet.querySelector('button.btn-primary').hasAttribute('data-caption-hide')).toBe(false);
  expect(outlet.querySelector('.world-toggle')).toBeNull();
  expect(outlet.dataset.sheet).toBe('open');
});

test("a form's own primary button (the riddle's Check) still folds away with the rest", () => {
  const outlet = document.createElement('main');
  outlet.innerHTML = '<section class="view"><h1>Subjects</h1><p class="lead">Pick</p><div class="riddle"><button type="button" class="btn btn-primary">Check</button></div></section>';
  document.body.append(outlet);
  attachPanel(outlet, world, placeFor('/subjects'), { i18n });
  expect(outlet.querySelector('.riddle').hasAttribute('data-caption-hide')).toBe(true);
});

test('the labels say what the toggle does on every caption page, in four languages', () => {
  const want = {
    en: ['Show everything', 'Show less'],
    ru: ['Показать всё', 'Показать меньше'],
    uz: ['Hammasini koʻrsatish', 'Kamroq koʻrsatish'],
    de: ['Alles zeigen', 'Weniger zeigen'],
  };
  for (const [lang, dict] of Object.entries({ en, ru, uz, de })) expect([dict['world.showList'], dict['world.hideList']], lang).toEqual(want[lang]);
});

test('a re-render of the same page (a language switch) keeps an open sheet open', () => {
  const outlet = page();
  const place = placeFor('/subjects');
  attachPanel(outlet, world, place, { i18n });
  outlet.querySelector('.world-toggle').click();
  expect(outlet.dataset.sheet).toBe('open');
  attachPanel(outlet, world, place, { i18n, refresh: true });
  expect(outlet.dataset.sheet).toBe('open');
  expect(outlet.querySelector('.world-toggle').getAttribute('aria-expanded')).toBe('true');
  // A new page starts collapsed again.
  attachPanel(outlet, world, placeFor('/'), { i18n });
  expect(outlet.dataset.sheet).toBe('closed');
});
