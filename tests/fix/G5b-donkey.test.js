// Fix round G5b: the donkey model failing to load (ledger 4) is caught, and the next donkey
// tries again. The real loader runs against a stubbed fetch, with the real model file.
import { test, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createDonkey } from '../../src/three/donkey.js';

const bytes = () => {
  const file = readFileSync('public/models/donkey.bin');
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a model that fails to load leaves an empty donkey, no unhandled rejection, and the next donkey loads it', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 503 })
    .mockResolvedValueOnce({ ok: true, arrayBuffer: async () => bytes() });
  vi.stubGlobal('fetch', fetch);
  try {
    const first = createDonkey({ skin: 'oddiy', back: null, head: null });
    await settle();
    expect(first.group.children).toHaveLength(0);
    first.update(0.016, 5); // nothing to animate yet, and no error
    const second = createDonkey({ skin: 'oddiy', back: null, head: null });
    await settle();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(second.group.getObjectByProperty('isSkinnedMesh', true)).toBeDefined();
    first.dispose();
    second.dispose();
    await settle();
    expect(unhandled).toEqual([]);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
