// Probes for WebGL 2 without loading Three.js: whether it works and which GPU draws it. One
// probe per document, and its context is released at once: a browser keeps only a handful of
// live contexts, and the world and the game each need one.
const probes = new WeakMap();

function rendererName(gl) {
  try {
    const info = gl.getExtension?.('WEBGL_debug_renderer_info');
    const name = gl.getParameter?.(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

function probe(doc) {
  if (probes.has(doc)) return probes.get(doc);
  let result = { webgl: false, gpu: '' };
  try {
    const gl = doc.createElement('canvas').getContext('webgl2');
    if (gl) {
      result = { webgl: true, gpu: rendererName(gl) };
      gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    // A blocked or crashed GPU throws instead of returning null.
  }
  probes.set(doc, result);
  return result;
}

export const hasWebGL = (doc = document) => probe(doc).webgl;

// The unmasked renderer string ('' without WebGL), for the quality tier.
export const probeGpu = (doc = document) => probe(doc).gpu;
