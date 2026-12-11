// The run's way through the city: streets, crossroads where the donkey turns, the beach
// where the wave comes in. Pure, so the play view and the 3D scene agree on it.
export const EXITS = ['left', 'straight', 'right'];

// Exit index → yaw direction: -1 turns left, 0 runs straight on, 1 turns right.
export function turnFor(exit) {
  return [-1, 0, 1][exit] ?? 0;
}

const SEGMENTS = { gates: 'street', crossroad: 'crossroad', tsunami: 'beach' };

export function segmentFor(kind) {
  return SEGMENTS[kind] ?? 'street';
}
