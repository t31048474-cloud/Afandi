// Fix round G2: the stage (src/three/renderer.js) with a stand-in WebGLRenderer, since jsdom
// has no WebGL. Its forceContextLoss fires webglcontextlost on the canvas, as browsers do.
import { test, expect, vi, beforeEach, afterEach } from 'vitest';

const made = vi.hoisted(() => ({ renderers: [], pmrem: 0 }));
vi.mock('three', async (importOriginal) => {
  const THREE = await importOriginal();
  class WebGLRenderer {
    constructor(params) {
      this.params = params;
      this.domElement = document.createElement('canvas');
      this.shadowMap = { enabled: false };
      made.renderers.push(this);
    }
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {}
    forceContextLoss() {
      this.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    }
  }
  class PMREMGenerator {
    constructor() {
      made.pmrem += 1;
    }
    fromScene() {
      return { texture: new THREE.Texture() };
    }
    dispose() {}
  }
  return { ...THREE, WebGLRenderer, PMREMGenerator };
});

const { createStage } = await import('../../src/three/renderer.js');

let host;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => {
  vi.unstubAllGlobals();
  host.remove();
});

test('dispose drops the lost-context listener before it forces the loss', () => {
  const onLost = vi.fn();
  const stage = createStage(host, { onLost });
  stage.dispose();
  expect(onLost).not.toHaveBeenCalled();
  expect(host.querySelector('canvas')).toBeNull();
});

test('a real loss while the stage runs still reports once', () => {
  const onLost = vi.fn();
  const stage = createStage(host, { onLost });
  stage.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  expect(onLost).toHaveBeenCalledTimes(1);
  stage.dispose();
  expect(onLost).toHaveBeenCalledTimes(1);
});

test('environment: false builds no room environment; the default still does', () => {
  const before = made.pmrem;
  const bare = createStage(host, { environment: false });
  expect(made.pmrem).toBe(before);
  expect(bare.scene.environment).toBeNull();
  expect(() => bare.dispose()).not.toThrow();
  const lit = createStage(host);
  expect(made.pmrem).toBe(before + 1);
  expect(lit.scene.environment).not.toBeNull();
  lit.dispose();
});

test('antialias and shadows reach the renderer', () => {
  createStage(host, { antialias: false, shadows: false }).dispose();
  const renderer = made.renderers.at(-1);
  expect(renderer.params.antialias).toBe(false);
  expect(renderer.shadowMap.enabled).toBe(false);
});
