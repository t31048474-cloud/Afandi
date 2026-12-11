import { describe, test, expect } from 'vitest';
import { h, clear, on } from '../../src/ui/dom.js';

describe('h', () => {
  test('builds element with class, dataset, aria and listener', () => {
    let hits = 0;
    const el = h(
      'button',
      { class: 'x', dataset: { id: 'a' }, aria: { label: 'Go' }, onclick: () => hits++ },
      'Hi',
      null,
      false,
      ['!', h('b', null, '1')],
    );
    el.click();
    expect(el.tagName).toBe('BUTTON');
    expect(el.className).toBe('x');
    expect(el.dataset.id).toBe('a');
    expect(el.getAttribute('aria-label')).toBe('Go');
    expect(el.textContent).toBe('Hi!1');
    expect(hits).toBe(1);
  });

  test('sets plain attributes and accepts null props', () => {
    const el = h('a', { href: '/x', type: 'button' });
    expect(el.getAttribute('href')).toBe('/x');
    expect(h('span', null).tagName).toBe('SPAN');
  });
});

test('clear removes all children', () => {
  const el = h('div', null, 'a', 'b');
  clear(el);
  expect(el.childNodes.length).toBe(0);
});

test('on attaches a listener and returns an unsubscribe', () => {
  let hits = 0;
  const el = h('button');
  const off = on(el, 'click', () => hits++);
  el.click();
  off();
  el.click();
  expect(hits).toBe(1);
});
