// Quality tiers: the device picks one (memory, cores, GPU string, measured fps), ?q= overrides
// it, and slow frames lower it a step at a time. Pure, apart from detectDevice().

export const QUALITY = {
  high: { dpr: 2, shadows: 2048, bloom: true, density: 1 },
  mid: { dpr: 1.5, shadows: 1024, bloom: false, density: 0.7 },
  low: { dpr: 1, shadows: 0, bloom: false, density: 0.4 },
};

const ORDER = ['high', 'mid', 'low'];
// Software rasterisers: a headless or blocklisted GPU renders on the CPU.
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
// Integrated and mobile GPUs never start on high; Intel HD 2000–5000 (2011–2014) starts on low.
const INTEGRATED = /intel|mali|adreno|powervr|videocore|apple gpu/i;
const OLD_INTEL = /intel.*\bhd graphics(?: [2-5]\d{3})?(?!\s*\d)\b/i;

export function qualityTier({ memory, cores, gpu, fps, override } = {}) {
  if (Object.hasOwn(QUALITY, override ?? '')) return override;
  const name = String(gpu ?? '');
  if (SOFTWARE.test(name)) return 'low';
  if (Number.isFinite(fps) && fps < 30) return 'low';
  if (Number.isFinite(memory) && memory <= 2) return 'low';
  if (Number.isFinite(cores) && cores <= 2) return 'low';
  if (OLD_INTEL.test(name) && !/uhd|iris/i.test(name)) return 'low';
  if ((memory ?? 0) >= 8 && (cores ?? 0) >= 8 && !INTEGRATED.test(name)) return 'high';
  return 'mid';
}

export const lowerTier = (tier) => ORDER[Math.min(ORDER.indexOf(tier) + 1, ORDER.length - 1)] ?? 'low';

// What a builder is told: its tier, the object density, the shadow map size and the scale of
// its canvas textures (signs and boards drawn at half size on low save most of their memory).
export const builderQuality = (tier) => ({ tier, density: QUALITY[tier].density, shadows: QUALITY[tier].shadows, texture: tier === 'low' ? 0.5 : 1 });

// The device facts qualityTier reads; gl is the renderer's WebGL context (or null).
export function detectDevice(win, gl) {
  const nav = win?.navigator ?? {};
  let gpu = '';
  try {
    const info = gl?.getExtension?.('WEBGL_debug_renderer_info');
    gpu = String(gl?.getParameter?.(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  } catch {
    gpu = '';
  }
  let override = null;
  try {
    override = new URLSearchParams(win?.location?.search ?? '').get('q');
  } catch {
    override = null;
  }
  return { memory: nav.deviceMemory, cores: nav.hardwareConcurrency, gpu, override };
}
