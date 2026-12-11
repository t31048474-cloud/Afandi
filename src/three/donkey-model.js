// Loads the sculpted donkey built by scripts/model/build-donkey.mjs.

const TYPES = { Int16Array, Uint8Array, Uint16Array, Uint32Array };

function parse(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  const start = 4 + size;
  const read = (name) => {
    const { type, offset, length } = header.arrays[name];
    const Type = TYPES[type];
    return new Type(buffer.slice(start + offset, start + offset + length * Type.BYTES_PER_ELEMENT));
  };
  const position = Float32Array.from(read('position'), (v) => v / header.scale);
  const normal = Float32Array.from(read('normal'), (v) => v / 32767);
  return {
    ...header,
    position,
    normal,
    data: read('data'),
    joints: read('joints'),
    weights: read('weights'),
    index: read('index'),
  };
}

let pending = null;

export function loadDonkeyModel() {
  pending ??= fetch('/models/donkey.bin')
    .then((response) => {
      if (!response.ok) throw new Error(`donkey model: ${response.status}`);
      return response.arrayBuffer();
    })
    .then(parse)
    .catch((error) => {
      pending = null;
      throw error;
    });
  return pending;
}
