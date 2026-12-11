// Keyboard, swipe and tap input for a run. Returns a function that removes the listeners.

const SWIPE_PX = 30;

export function attachRunInput(target, doc, { onMove, onChoose, onBoost, onPause = () => {}, onTap = () => {} }) {
  let start = null;

  const onKey = (event) => {
    // Esc toggles pause, so a held key must not flip it at the repeat rate.
    if (event.key === 'Escape') {
      if (!event.repeat) onPause();
    }
    else if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') onMove(-1);
    else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') onMove(1);
    else if (event.key === ' ' && event.target?.tagName !== 'BUTTON') onBoost();
    else if (['1', '2', '3'].includes(event.key)) onChoose(Number(event.key) - 1);
    else return;
    event.preventDefault();
  };
  const onDown = (event) => (start = { x: event.clientX, y: event.clientY });
  const onUp = (event) => {
    if (start === null) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) >= SWIPE_PX) onMove(Math.sign(dx));
    else if (Math.abs(dy) < SWIPE_PX) {
      // A tap: where on the stage it landed, from 0 at the top-left to 1 at the bottom-right.
      const { left, top, width, height } = target.getBoundingClientRect();
      if (width > 0 && height > 0) onTap((event.clientX - left) / width, (event.clientY - top) / height);
    }
  };

  doc.addEventListener('keydown', onKey);
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointerup', onUp);
  return () => {
    doc.removeEventListener('keydown', onKey);
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointerup', onUp);
  };
}
