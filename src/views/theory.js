// Theory: reading column with the donkey road beside it, then three check questions.
import { h, clear } from '../ui/dom.js';
import { renderInline, renderMathBlock } from '../ui/math.js';
import { createProgressRoad } from '../ui/progress-road.js';
import { createAnswerFan } from '../ui/answer-fan.js';
import { checkAnswer } from '../content/check.js';
import { answerText } from '../content/answer-text.js';
import { markTheoryDone, markPassedIfDone, recordAttempt, topicProgress } from '../store/progress.js';
import { hasEvent, rewardTheory } from '../economy/earn.js';
import { touchStreak } from '../economy/streak.js';
import { withTopic, topicPath, backLink } from './_topic-shell.js';

function renderBlock(block, i18n) {
  const text = () => renderInline(i18n.tx(block));
  switch (block.type) {
    case 'h2':
      return h('h2', { class: 'theory-h2' }, text());
    case 'p':
      return h('p', null, text());
    case 'example':
      return h('div', { class: 'theory-example' }, text());
    case 'note':
      return h('aside', { class: 'theory-note' }, text());
    case 'math':
      return renderMathBlock(block.latex);
    case 'svg': {
      const figure = h('figure', { class: 'theory-figure', role: 'img', aria: { label: i18n.tx(block.alt) } });
      figure.innerHTML = i18n.tx(block.markup);
      return figure;
    }
    default:
      return null;
  }
}

let observer = null;

export function render(ctx) {
  const { store, i18n, toast } = ctx;

  return withTopic(ctx, (topic) => {
    const article = h('article', { class: 'theory-body' });
    const anchors = [];
    // Each h2 and the blocks after it make one section: the board scrolls a section at a time.
    let section = null;
    for (const block of topic.theory.blocks) {
      const el = renderBlock(block, i18n);
      if (!el) continue;
      if (block.type === 'h2' || !section) {
        section = h('section', { class: 'theory-section' });
        article.append(section);
      }
      section.append(el);
      if (block.type === 'h2') anchors.push({ el, label: i18n.tx(block) });
    }
    const missing = topic.theory.blocks.some((b) => b.type !== 'math' && i18n.txMissing(b.type === 'svg' ? b.alt : b));

    const passed = () => topicProgress(store.getState(), topic.id).theory;
    // One live region for every verdict of the check: missing answers, the score, the pass.
    const status = h('p', { class: 'check-status', role: 'status' });
    const toHomework = h('a', { href: topicPath(ctx, 'homework'), class: 'btn btn-primary', hidden: !passed() }, i18n.t('topic.tabs.homework'));

    // Each question says its state in words under the cards; colour only repeats it.
    const setVerdict = (q, state, ...content) => {
      if (state) q.el.dataset.state = state;
      else delete q.el.dataset.state;
      clear(q.verdict);
      q.verdict.append(...content);
    };

    // checked: the current pick was already sent, so pressing Check again records nothing.
    const questions = topic.theory.check.map((task) => {
      const q = { task, verdict: h('p', { class: 'check-verdict' }), checked: false, correct: false };
      q.fan = createAnswerFan({
        options: task.options.map((o) => i18n.tx(o)),
        onChange: () => {
          q.checked = false;
          setVerdict(q, null);
        },
      });
      q.el = h('div', { class: 'check-q' }, h('p', { class: 'task-q' }, renderInline(i18n.tx(task.q))), q.fan, q.verdict);
      return q;
    });

    const checkBtn = h('button', { type: 'button', class: 'btn btn-primary', dataset: { action: 'check-theory' }, hidden: passed() }, i18n.t('task.check'));

    function showDone() {
      checkBtn.hidden = true;
      status.classList.add('done-box');
      status.textContent = i18n.t('theory.check.done');
      toHomework.hidden = false;
    }

    checkBtn.addEventListener('click', () => {
      const open = questions.filter((q) => !q.correct);
      const missing = open.filter((q) => !q.fan.getValue().length);
      if (missing.length) {
        missing.forEach((q) => setVerdict(q, 'missing', i18n.t('theory.check.noAnswer')));
        status.textContent = i18n.t('theory.check.missing');
        return;
      }
      const fresh = open.filter((q) => !q.checked);
      const at = Date.now();
      for (const q of fresh) {
        const [chosen] = q.fan.getValue();
        q.correct = checkAnswer(q.task, chosen).correct;
        q.checked = true;
        // Only the verdict on the pupil's own pick: a wrong try must not reveal the answer.
        q.fan.markResult(q.correct ? { correct: [chosen], chosen: [] } : { correct: [], chosen: [chosen] });
        setVerdict(q, q.correct ? 'correct' : 'wrong', i18n.t(q.correct ? 'task.correct' : 'task.wrong'));
        // A right answer is settled: locked, and never recorded twice.
        if (q.correct) q.fan.setDisabled(true);
      }
      if (fresh.length) {
        store.setState((s) =>
          touchStreak(
            fresh.reduce((next, q) => recordAttempt(next, { topicId: topic.id, section: 'check', taskId: q.task.id, correct: q.correct, at }), s),
            at,
          ),
        );
      }
      const right = questions.filter((q) => q.correct).length;
      if (right < questions.length) {
        status.textContent = i18n.t('theory.check.score', { correct: right, total: questions.length });
        return;
      }
      const firstTime = !hasEvent(store.getState(), 'theory', topic.id);
      store.setState((s) => markPassedIfDone(rewardTheory(markTheoryDone(s, topic.id), topic.id, at), topic.id, topic.homework.map((t) => t.id)));
      if (firstTime) {
        const { tanga, bilim } = store.getState().events.at(-1);
        toast.show(i18n.t('toast.reward', { tanga: i18n.fmt(tanga), bilim: i18n.fmt(bilim) }), { kind: 'reward' });
      }
      showDone();
    });

    // A passed theory comes back read-only, with the right answers shown.
    if (passed()) {
      for (const q of questions) {
        q.correct = true;
        q.fan.setDisabled(true);
        q.fan.markResult({ correct: [q.task.answer], chosen: [] });
        setVerdict(q, 'correct', `${i18n.t('task.answer')}: `, renderInline(answerText(q.task, i18n)));
      }
      showDone();
    }

    const checkTitle = h('h2', { class: 'theory-h2' }, i18n.t('theory.check.title'));
    const checkSection = h('section', { class: 'theory-check' }, checkTitle, ...questions.map((q) => q.el), checkBtn, status, toHomework);
    anchors.push({ el: checkTitle, label: i18n.t('theory.check.title') });

    const road = createProgressRoad({
      stops: anchors.map((a, i) => ({ id: String(i), label: a.label })),
      onJump: (i) => {
        road.setActive(i);
        ctx.scrollToEl?.(anchors[i].el);
      },
      nextLabel: i18n.t('theory.next'),
      label: i18n.t('theory.road'),
    });

    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) road.setActive(anchors.findIndex((a) => a.el === entry.target));
          }
        },
        { rootMargin: '-15% 0px -70% 0px' },
      );
      anchors.forEach((a) => observer.observe(a.el));
    }

    return h(
      'section',
      { class: 'view view-theory' },
      backLink(topicPath(ctx), i18n.t('topic.backToTopic')),
      h('p', { class: 'eyebrow' }, i18n.t('topic.tabs.theory')),
      h('h1', null, i18n.tx(topic.title)),
      missing ? h('p', { class: 'badge' }, i18n.t('translation.missing')) : null,
      h('div', { class: 'theory-layout' }, road, h('div', { class: 'theory-main' }, article, checkSection)),
    );
  });
}

export function unmount() {
  observer?.disconnect();
  observer = null;
}
