// Coins arc from where the reward happened into the xurjun.
import { h } from './dom.js';

export async function flyCoins({ root = document.body, from, to, count = 6 }) {
  if (typeof root.animate !== 'function') return;
  const tx = to.left + to.width / 2 - from.x;
  const ty = to.top + to.height / 2 - from.y;

  const flights = Array.from({ length: count }, (_, i) => {
    const coin = h('span', { class: 'coin-fly', aria: { hidden: 'true' } });
    coin.style.left = `${from.x}px`;
    coin.style.top = `${from.y}px`;
    root.append(coin);
    const lift = -70 - i * 12;
    const spread = (i - count / 2) * 16;
    const motion = coin.animate(
      [
        { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
        { transform: `translate(${tx * 0.3 + spread}px, ${ty * 0.2 + lift}px) scale(1.1)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${tx}px, ${ty}px) scale(0.5)`, opacity: 0.8 },
      ],
      { duration: 640, delay: i * 45, easing: 'cubic-bezier(0.45, 0, 0.2, 1)', fill: 'both' },
    );
    return Promise.resolve(motion.finished)
      .catch(() => {})
      .then(() => coin.remove());
  });
  await Promise.all(flights);
}
