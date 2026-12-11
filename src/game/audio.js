// Synthesised sound effects. Created on the first user gesture, off by default.

export function createAudio(enabled = false) {
  let on = enabled;
  let ctx = null;
  // When the last scheduled tone ends, in the context's clock.
  let until = 0;

  const tone = (freq, duration, { type = 'sine', gain = 0.12, slideTo = null, delay = 0 } = {}) => {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
    until = Math.max(until, start + duration);
  };

  const SOUNDS = {
    correct() {
      tone(988, 0.08, { type: 'square', gain: 0.05 });
      tone(1319, 0.2, { type: 'square', gain: 0.05, delay: 0.07 });
    },
    wrong() {
      // Hee-haw: a rising then falling sawtooth.
      tone(420, 0.28, { type: 'sawtooth', gain: 0.08, slideTo: 760 });
      tone(760, 0.34, { type: 'sawtooth', gain: 0.08, slideTo: 300, delay: 0.28 });
    },
    coin() {
      tone(1568, 0.09, { type: 'triangle', gain: 0.05 });
      tone(2093, 0.14, { type: 'triangle', gain: 0.05, delay: 0.06 });
    },
    boost() {
      tone(180, 0.5, { type: 'sawtooth', gain: 0.07, slideTo: 1100 });
    },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', delay: i * 0.1 }));
    },
  };

  return {
    get on() {
      return on;
    },
    set(value) {
      on = value;
    },
    play(name) {
      if (!on) return;
      const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Ctx) return;
      ctx ??= new Ctx();
      ctx.resume?.();
      SOUNDS[name]?.();
    },
    // The finish jingle plays as the run ends: the context closes once it has sounded.
    dispose() {
      const done = ctx;
      ctx = null;
      if (!done) return;
      const left = until - done.currentTime;
      until = 0;
      if (left > 0) setTimeout(() => done.close?.(), left * 1000 + 50);
      else done.close?.();
    },
  };
}
