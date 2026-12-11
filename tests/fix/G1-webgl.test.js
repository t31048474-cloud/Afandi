// perf M5 and G2's tier probe: the WebGL probe releases its context, is made once per
// document, and also names the GPU.
import { test, expect, vi, afterEach } from 'vitest';
import { hasWebGL, probeGpu } from '../../src/ui/webgl.js';

afterEach(() => vi.restoreAllMocks());

const fakeGl = (renderer = 'ANGLE (NVIDIA GeForce RTX 3060)') => {
  const lose = { loseContext: vi.fn() };
  const gl = {
    RENDERER: 0x1f01,
    getExtension: vi.fn((name) => (name === 'WEBGL_lose_context' ? lose : name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null)),
    getParameter: vi.fn((p) => (p === 0x9246 ? renderer : 'WebKit WebGL')),
  };
  return { gl, lose };
};

const fakeDoc = (getContext) => ({ createElement: () => ({ getContext }) });

test('hasWebGL releases its probe context and asks only once per document', () => {
  const { gl, lose } = fakeGl();
  const getContext = vi.fn(() => gl);
  const doc = fakeDoc(getContext);
  expect(hasWebGL(doc)).toBe(true);
  expect(lose.loseContext).toHaveBeenCalledTimes(1);
  expect(hasWebGL(doc)).toBe(true);
  expect(getContext).toHaveBeenCalledTimes(1);
});

test('no WebGL 2: false, and nothing to release', () => {
  const doc = fakeDoc(vi.fn(() => null));
  expect(hasWebGL(doc)).toBe(false);
  expect(probeGpu(doc)).toBe('');
  const throwing = fakeDoc(() => {
    throw new Error('blocked');
  });
  expect(hasWebGL(throwing)).toBe(false);
});

test('probeGpu names the unmasked renderer from the same single probe', () => {
  const { gl, lose } = fakeGl('Mali-G52');
  const getContext = vi.fn(() => gl);
  const doc = fakeDoc(getContext);
  expect(probeGpu(doc)).toBe('Mali-G52');
  expect(hasWebGL(doc)).toBe(true);
  expect(getContext).toHaveBeenCalledTimes(1);
  expect(lose.loseContext).toHaveBeenCalledTimes(1);
});

test('without the debug extension probeGpu falls back to RENDERER; a bare context still counts', () => {
  const gl = { RENDERER: 0x1f01, getExtension: () => null, getParameter: (p) => (p === 0x1f01 ? 'Apple GPU' : '') };
  expect(probeGpu(fakeDoc(() => gl))).toBe('Apple GPU');
  expect(hasWebGL(fakeDoc(() => ({})))).toBe(true);
  expect(probeGpu(fakeDoc(() => ({})))).toBe('');
});
