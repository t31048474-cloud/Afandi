import { test, expect, vi, describe } from 'vitest';
import { renderInline, renderMathBlock } from '../../src/ui/math.js';
import { createAnswerFan } from '../../src/ui/answer-fan.js';
import { createToaster } from '../../src/ui/toast.js';
import { createProgressRoad } from '../../src/ui/progress-road.js';
import { createTaskPlayer } from '../../src/ui/task-player.js';
import { createI18n } from '../../src/i18n/i18n.js';
import ru from '../../src/i18n/ru.json';
import uz from '../../src/i18n/uz.json';

const i18n = createI18n({ ru, uz }, 'ru');
const text = (s) => ({ ru: s, uz: s });

describe('math', () => {
  test('renderInline splits text and formulas', () => {
    const box = document.createElement('div');
    box.append(renderInline('a $x^2$ b'));
    expect(box.childNodes).toHaveLength(3);
    expect(box.querySelector('.katex')).not.toBeNull();
    expect(box.textContent.startsWith('a ')).toBe(true);
  });

  test('renderInline never interprets text as HTML', () => {
    const box = document.createElement('div');
    box.append(renderInline('<img src=x>'));
    expect(box.querySelector('img')).toBeNull();
  });

  test('renderMathBlock renders MathML, and bad latex does not throw', () => {
    expect(renderMathBlock('x^2').querySelector('math')).not.toBeNull();
    expect(() => renderMathBlock('\\frac{')).not.toThrow();
  });
});

describe('answer fan', () => {
  const buttons = (fan) => [...fan.querySelectorAll('button')];

  test('single choice keeps one selection and reports it', () => {
    const onChange = vi.fn();
    const fan = createAnswerFan({ options: ['a', 'b', 'c'], onChange });
    buttons(fan)[0].click();
    buttons(fan)[2].click();
    expect(fan.getValue()).toEqual([2]);
    expect(onChange).toHaveBeenLastCalledWith([2]);
    expect(buttons(fan).map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(fan.getAttribute('role')).toBe('radiogroup');
  });

  test('multi accumulates and toggles', () => {
    const fan = createAnswerFan({ options: ['a', 'b', 'c'], multi: true });
    buttons(fan)[0].click();
    buttons(fan)[1].click();
    buttons(fan)[0].click();
    expect(fan.getValue()).toEqual([1]);
    expect(buttons(fan)[0].getAttribute('role')).toBe('checkbox');
  });

  test('setDisabled blocks clicks and markResult tags the buttons', () => {
    const fan = createAnswerFan({ options: ['a', 'b'] });
    buttons(fan)[0].click();
    fan.setDisabled(true);
    buttons(fan)[1].click();
    expect(fan.getValue()).toEqual([0]);
    fan.markResult({ correct: [1], chosen: [0] });
    expect(buttons(fan)[0].dataset.result).toBe('wrong');
    expect(buttons(fan)[1].dataset.result).toBe('correct');
  });

  test('arrow keys move focus between options', () => {
    const fan = createAnswerFan({ options: ['a', 'b', 'c'] });
    document.body.append(fan);
    buttons(fan)[0].focus();
    buttons(fan)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(buttons(fan)[1]);
    fan.remove();
  });
});

test('toaster shows a message and removes it after ttl', () => {
  vi.useFakeTimers();
  const root = document.createElement('div');
  const toaster = createToaster({ root });
  toaster.show('hello', { kind: 'reward', ttl: 1000 });
  expect(root.textContent).toContain('hello');
  expect(root.querySelector('[role="status"]')).not.toBeNull();
  vi.advanceTimersByTime(1500);
  expect(root.textContent).not.toContain('hello');
  vi.useRealTimers();
});

test('progress road moves the marker and jumps to the next stop', () => {
  const onJump = vi.fn();
  const road = createProgressRoad({
    stops: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id })),
    onJump,
    nextLabel: 'next',
  });
  road.setActive(2);
  expect(road.dataset.active).toBe('2');
  road.querySelector('.road-marker').click();
  expect(onJump).toHaveBeenCalledWith(3);
  road.setActive(3);
  road.querySelector('.road-marker').click();
  expect(onJump).toHaveBeenCalledTimes(1);
});

describe('task player', () => {
  const base = { id: 't1', q: text('Вопрос'), hint: text('Подсказка'), explain: text('Разбор') };
  const setup = (task, correct = true) => {
    const onCheck = vi.fn(() => ({ correct }));
    const onNext = vi.fn();
    const el = createTaskPlayer({ task: { ...base, ...task }, i18n, onCheck, onNext, index: 1, total: 3 });
    document.body.append(el);
    return { el, onCheck, onNext, checkBtn: el.querySelector('[data-action="check"]') };
  };

  test('choice: check disabled until answered, then verdict, explanation and next', () => {
    const { el, onCheck, onNext, checkBtn } = setup({ type: 'choice', options: ['a', 'b', 'c'], answer: 2 });
    expect(checkBtn.disabled).toBe(true);
    el.querySelectorAll('.fan-card')[2].click();
    expect(checkBtn.disabled).toBe(false);
    checkBtn.click();
    expect(onCheck).toHaveBeenCalledWith(2, { hinted: false });
    expect(el.textContent).toContain('Верно!');
    expect(el.textContent).toContain('Разбор');
    el.querySelector('[data-action="next"]').click();
    expect(onNext).toHaveBeenCalled();
  });

  test('hint reveals text and marks the answer as hinted', () => {
    const { el, onCheck, checkBtn } = setup({ type: 'choice', options: ['a', 'b'], answer: 0 });
    el.querySelector('[data-action="hint"]').click();
    expect(el.textContent).toContain('Подсказка');
    expect(el.querySelector('[data-action="hint"]')).toBeNull();
    el.querySelectorAll('.fan-card')[0].click();
    checkBtn.click();
    expect(onCheck).toHaveBeenCalledWith(0, { hinted: true });
  });

  test('numeric: Enter submits the raw string', () => {
    const { el, onCheck } = setup({ type: 'numeric', answer: 7.5 });
    const input = el.querySelector('input');
    input.value = '7,5';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onCheck).toHaveBeenCalledWith('7,5', { hinted: false });
  });

  test('short: typed text is submitted', () => {
    const { el, onCheck, checkBtn } = setup({ type: 'short', accept: ['да'] });
    const input = el.querySelector('input');
    input.value = 'да';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    checkBtn.click();
    expect(onCheck).toHaveBeenCalledWith('да', { hinted: false });
  });

  test('order: moving an item down changes the submitted order', () => {
    const { el, onCheck, checkBtn } = setup({ type: 'order', items: ['a', 'b', 'c'], answer: [1, 0, 2] });
    expect(checkBtn.disabled).toBe(false);
    el.querySelector('[data-move="down"]').click();
    checkBtn.click();
    expect(onCheck).toHaveBeenCalledWith([1, 0, 2], { hinted: false });
  });

  test('a wrong verdict still shows the explanation and locks the input', () => {
    const { el, checkBtn } = setup({ type: 'numeric', answer: 1 }, false);
    const input = el.querySelector('input');
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    checkBtn.click();
    expect(el.textContent).toContain('Неверно');
    expect(input.disabled).toBe(true);
  });
});
