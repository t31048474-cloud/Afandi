// A square PNG of a finished run, for sending to friends.
import { DONKEY_PATH } from './donkey-mark.js';

const SIZE = 1080;
const METERS_PER_QUESTION = 80;

export function cardFacts(run) {
  const total = run.questions.length;
  return {
    meters: run.index * METERS_PER_QUESTION,
    accuracy: total ? Math.round((run.correct / total) * 100) : 0,
  };
}

export function cardLines({ name, meters, accuracy }, i18n) {
  return [i18n.t('share.title', { name, meters: i18n.fmt(meters) }), i18n.t('share.accuracy', { n: accuracy })];
}

function drawCard(lines) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');

  const sky = ctx.createLinearGradient(0, 0, 0, SIZE);
  sky.addColorStop(0, '#6fa8d6');
  sky.addColorStop(0.65, '#f6dcae');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SIZE, SIZE);

  ctx.fillStyle = '#7f8aa3';
  ctx.beginPath();
  ctx.moveTo(0, 760);
  for (const [x, y] of [[180, 420], [340, 620], [560, 300], [760, 600], [920, 460], [1080, 700]]) ctx.lineTo(x, y);
  ctx.lineTo(SIZE, SIZE);
  ctx.lineTo(0, SIZE);
  ctx.fill();

  ctx.fillStyle = '#c9b06f';
  ctx.fillRect(0, 780, SIZE, 300);

  ctx.save();
  ctx.translate(340, 560);
  ctx.scale(8, 8);
  ctx.fillStyle = '#c2573a';
  ctx.fill(new Path2D(DONKEY_PATH));
  ctx.restore();

  ctx.fillStyle = '#1e1b18';
  ctx.textAlign = 'center';
  ctx.font = '700 66px Tektur, sans-serif';
  ctx.fillText(lines[0], SIZE / 2, 130, SIZE - 80);
  ctx.font = '600 46px Onest, sans-serif';
  ctx.fillText(lines[1], SIZE / 2, 210, SIZE - 80);
  ctx.font = '700 40px Tektur, sans-serif';
  ctx.fillText('afandi', SIZE / 2, 1020);
  return canvas;
}

// Safari and some Firefox builds ignore a click on a detached link and drop the download
// when its URL is revoked at once, so the link joins the page for a moment.
export function downloadBlob(blob, filename, doc = document) {
  try {
    const url = URL.createObjectURL(blob);
    const link = doc.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    doc.body.append(link);
    link.click();
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

export const CARD_FILE = 'afandi.png';

// Resolves to 'shared', 'saved', 'cancelled' or 'failed', so the caller can say what happened.
export async function shareCard(lines) {
  let blob = null;
  try {
    blob = await new Promise((resolve) => drawCard(lines).toBlob(resolve, 'image/png'));
  } catch {
    // no 2D canvas (old browser, blocked canvas)
  }
  if (!blob) return 'failed';
  const file = new File([blob], CARD_FILE, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  return downloadBlob(blob, CARD_FILE) ? 'saved' : 'failed';
}
