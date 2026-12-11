// Fix round G5b (review minor 2): the stage hands its tick the capped seconds of a frame and,
// beside them, the uncapped ones, so the LA scene keeps to the wall clock without reading it.
// A stand-in WebGLRenderer, since jsdom has no WebGL.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('three', async (importOriginal) => {
  const THREE = await importOriginal();
  class WebGLRenderer {
    constructor() {
      this.domElement = document.createElement('canvas');
      this.shadowMap = { enabled: false };
    }
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {}
    forceContextLoss() {}
  }
  class PMREMGenerator {
    fromScene() {
      return { texture: new THREE.Texture() };
    }
    dispose() {}
  }
  return { ...THREE, WebGLRenderer, PMREMGenerator };
});

const { createStage } = await import('../../src/three/renderer.js');

let host;
let queued;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  queued = null;
  vi.stubGlobal('requestAnimationFrame', vi.fn((fn) => ((queued = fn), 1)));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => {
  vi.unstubAllGlobals();
  host.remove();
});

test('a 100 ms frame ticks 0.05 s (capped) and passes the 0.1 s it really took', () => {
  const stage = createStage(host, { environment: false });
  const tick = vi.fn();
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  stage.start(tick);
  queued(1016);
  queued(1116);
  expect(tick.mock.calls[0][0]).toBeCloseTo(0.016, 6);
  expect(tick.mock.calls[0][1]).toBeCloseTo(0.016, 6);
  expect(tick.mock.calls[1][0]).toBeCloseTo(0.05, 6);
  expect(tick.mock.calls[1][1]).toBeCloseTo(0.1, 6);
  stage.dispose();
});

test('the first frame after a resume does not pass the time spent halted', () => {
  const stage = createStage(host, { environment: false });
  const tick = vi.fn();
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  stage.start(tick);
  queued(1016);
  stage.halt();
  performance.now.mockReturnValue(61000);
  stage.resume();
  queued(61016);
  expect(tick.mock.lastCall[1]).toBeCloseTo(0.016, 6);
  stage.dispose();
});
