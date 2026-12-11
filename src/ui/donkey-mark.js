// Flat side-view donkey used as the marker on progress roads and on share cards.
export const DONKEY_PATH =
  'M33 3c-1.6 0-2.4 3.2-2.2 7l-2 .4c-.6-3.8-2-7-3.6-6.6-1.8.5-1.6 5-.2 9L14 15C9 16 6 19.5 6 23.5l-3 5c-.6 1 .8 2 1.7 1.2L8 26.2V36h4.6l1.4-7h11l1.4 7H31V25.5c2.6-.5 4.6-1.7 6-3.5l5.2 1.2c2.4.5 4.3-1.8 3.4-4l-3-7c-.9-2-2.7-3.2-4.8-3.3C37 6.200 35 3 33 3z';

export const DONKEY_MARK = `<svg viewBox="0 0 48 40" aria-hidden="true">
  <path d="${DONKEY_PATH}" fill="currentColor"/>
  <circle cx="37.500" cy="13.500" r="1.500" fill="var(--bone)"/>
</svg>`;
