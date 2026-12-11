// KaTeX rendering: $…$ inside text, plus display blocks. Plain text stays text nodes.
import katex from 'katex';

const OPTIONS = { throwOnError: false, output: 'htmlAndMathml' };

function formula(latex, displayMode) {
  const el = document.createElement(displayMode ? 'div' : 'span');
  el.className = displayMode ? 'math-block' : 'math-inline';
  el.innerHTML = katex.renderToString(latex, { ...OPTIONS, displayMode });
  return el;
}

export const renderMathBlock = (latex) => formula(latex, true);

export function renderInline(text) {
  const fragment = document.createDocumentFragment();
  String(text ?? '')
    .split(/\$([^$]+)\$/)
    .forEach((part, i) => {
      if (i % 2 === 1) fragment.append(formula(part, false));
      else if (part) fragment.append(document.createTextNode(part));
    });
  return fragment;
}
