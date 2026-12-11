// Surface nets over a signed distance field: one watertight smooth mesh, with normals from the field gradient.
const BLOCK = 6;

function sample(sdf, lo, h, nx, ny, nz) {
  const grid = new Float32Array(nx * ny * nz);
  const active = [];
  const half = (h * BLOCK) / 2, reach = half * 1.75;
  for (let k = 0; k < nz - 1; k += BLOCK) for (let j = 0; j < ny - 1; j += BLOCK) for (let i = 0; i < nx - 1; i += BLOCK) {
    const cx = lo[0] + (i + BLOCK / 2) * h, cy = lo[1] + (j + BLOCK / 2) * h, cz = lo[2] + (k + BLOCK / 2) * h;
    const d = sdf.at(cx, cy, cz);
    if (Math.abs(d) < reach * 1.3 + 0.006) {
      active.push(i, j, k);
      continue;
    }
    const v = d > 0 ? 1 : -1;
    for (let c = k; c <= Math.min(k + BLOCK, nz - 1); c++) for (let b = j; b <= Math.min(j + BLOCK, ny - 1); b++) {
      const row = c * nx * ny + b * nx;
      grid.fill(v, row + i, row + Math.min(i + BLOCK, nx - 1) + 1);
    }
  }
  for (let n = 0; n < active.length; n += 3) {
    const i = active[n], j = active[n + 1], k = active[n + 2];
    const local = sdf.near ? sdf.near(lo[0] + (i + BLOCK / 2) * h, lo[1] + (j + BLOCK / 2) * h, lo[2] + (k + BLOCK / 2) * h, reach * 1.2) : sdf;
    for (let c = k; c <= Math.min(k + BLOCK, nz - 1); c++) for (let b = j; b <= Math.min(j + BLOCK, ny - 1); b++) {
      const row = c * nx * ny + b * nx;
      for (let a = i; a <= Math.min(i + BLOCK, nx - 1); a++) grid[row + a] = local.at(lo[0] + a * h, lo[1] + b * h, lo[2] + c * h);
    }
  }
  return { grid, active };
}

const CORNER = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

export function surfaceNets(sdf, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const { grid, active } = sample(sdf, lo, h, nx, ny, nz);
  const sx = 1, sy = nx, sz = nx * ny;
  const map = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [], idx = [];
  const offs = CORNER.map((c) => c[0] * sx + c[1] * sy + c[2] * sz);
  const vals = new Float32Array(8);

for (let n = 0; n < active.length; n += 3) for (let k = active[n + 2], ke = Math.min(k + BLOCK, nz - 1); k < ke; k++) for (let j = active[n + 1], je = Math.min(j + BLOCK, ny - 1); j < je; j++) for (let i = active[n], ie = Math.min(i + BLOCK, nx - 1); i < ie; i++) {
    const m = i + j * sy + k * sz;
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      vals[c] = grid[m + offs[c]];
      if (vals[c] < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let px = 0, py = 0, pz = 0, count = 0;
    for (const [a, b] of EDGES) {
      if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
      const t = vals[a] / (vals[a] - vals[b]);
      const A = CORNER[a], B = CORNER[b];
      px += A[0] + (B[0] - A[0]) * t;
      py += A[1] + (B[1] - A[1]) * t;
      pz += A[2] + (B[2] - A[2]) * t;
      count++;
    }
    map[m] = pos.length / 3;
    pos.push(lo[0] + (i + px / count) * h, lo[1] + (j + py / count) * h, lo[2] + (k + pz / count) * h);

    const neg = (mask & 1) !== 0;
    const quad = (a, b, c, d) => (neg ? idx.push(a, d, c, a, c, b) : idx.push(a, b, c, a, c, d));
    if (j > 0 && k > 0 && ((mask >> 1) & 1) !== (mask & 1)) quad(map[m], map[m - sz], map[m - sy - sz], map[m - sy]);
    if (i > 0 && k > 0 && ((mask >> 2) & 1) !== (mask & 1)) quad(map[m], map[m - sx], map[m - sx - sz], map[m - sz]);
    if (i > 0 && j > 0 && ((mask >> 4) & 1) !== (mask & 1)) quad(map[m], map[m - sy], map[m - sx - sy], map[m - sx]);
  }
  return refine(new Local(sdf, h * BLOCK), Float32Array.from(pos), idx, h);
}

// Caches a reduced field per block, so reading the surface near a vertex costs a handful of shapes instead of all of them.
export class Local {
  constructor(sdf, size) {
    this.sdf = sdf;
    this.size = size;
    this.map = new Map();
  }

  at(x, y, z) {
    const { size } = this;
    const i = Math.floor(x / size) + 512, j = Math.floor(y / size) + 512, k = Math.floor(z / size) + 512;
    const key = (i << 20) | (j << 10) | k;
    let f = this.map.get(key);
    if (!f) {
      f = this.sdf.near ? this.sdf.near((i - 511.5) * size, (j - 511.5) * size, (k - 511.5) * size, size * 0.9 + 0.006) : this.sdf;
      this.map.set(key, f);
    }
    return f.at(x, y, z);
  }
}

// Tetrahedral gradient: four samples are enough for a clean normal. One Newton step pulls the vertex onto the surface.
const E = 0.0012;
function refine(sdf, pos, idx, h) {
  const nor = new Float32Array(pos.length);
  const limit = h * 0.6;
  for (let v = 0; v < pos.length; v += 3) {
    const x = pos[v], y = pos[v + 1], z = pos[v + 2];
    const a = sdf.at(x + E, y - E, z - E), b = sdf.at(x - E, y - E, z + E), c = sdf.at(x - E, y + E, z - E), d = sdf.at(x + E, y + E, z + E);
    const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, gl = Math.hypot(gx, gy, gz) || 1;
    const nx = gx / gl, ny = gy / gl, nz = gz / gl;
    const dist = Math.max(-limit, Math.min(limit, (a + b + c + d) / 4));
    pos[v] = x - nx * dist; pos[v + 1] = y - ny * dist; pos[v + 2] = z - nz * dist;
    nor[v] = nx; nor[v + 1] = ny; nor[v + 2] = nz;
  }
  return { pos, nor, idx: Uint32Array.from(idx) };
}

// Taubin smoothing: a sharp edge across the grid comes out as stair steps, and paired passes remove them without shrinking the shape.
export function smoothed(m, rounds = 2) {
  const n = m.pos.length / 3, count = new Uint16Array(n), { idx } = m;
  for (let t = 0; t < idx.length; t++) count[idx[t]] += 2;
  const start = new Uint32Array(n + 1);
  for (let v = 0; v < n; v++) start[v + 1] = start[v] + count[v];
  const links = new Uint32Array(start[n]), fill = start.slice(0, n);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = idx[t + e], b = idx[t + (e + 1) % 3], c = idx[t + (e + 2) % 3];
    links[fill[a]++] = b;
    links[fill[a]++] = c;
  }
  const pos = m.pos.slice(), next = new Float32Array(pos.length);
  const pass = (amount) => {
    for (let v = 0; v < n; v++) for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let l = start[v]; l < start[v + 1]; l++) sum += pos[links[l] * 3 + c];
      const own = pos[v * 3 + c], span = start[v + 1] - start[v];
      next[v * 3 + c] = span ? own + (sum / span - own) * amount : own;
    }
    pos.set(next);
  };
  for (let r = 0; r < rounds; r++) {
    pass(0.5);
    pass(-0.53);
  }
  const nor = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    for (const o of [a, b, c]) {
      nor[o] += fx;
      nor[o + 1] += fy;
      nor[o + 2] += fz;
    }
  }
  for (let v = 0; v < nor.length; v += 3) {
    const l = Math.hypot(nor[v], nor[v + 1], nor[v + 2]) || 1;
    nor[v] /= l;
    nor[v + 1] /= l;
    nor[v + 2] /= l;
  }
  return { pos, nor, idx };
}

// Keeps triangles with at least one kept vertex, so two pieces overlap along their cut.
export function keepTris(m, keep) {
  const flags = new Uint8Array(m.pos.length / 3);
  for (let v = 0; v < flags.length; v++) flags[v] = keep(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]) ? 1 : 0;
  const idx = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t], b = m.idx[t + 1], c = m.idx[t + 2];
    if (flags[a] || flags[b] || flags[c]) idx.push(a, b, c);
  }
  return compact(m, idx);
}

function compact(m, idx) {
  const remap = new Int32Array(m.pos.length / 3).fill(-1);
  let n = 0;
  const out = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (remap[v] < 0) remap[v] = n++;
    out[i] = remap[v];
  }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (let v = 0; v < remap.length; v++) {
    const r = remap[v];
    if (r < 0) continue;
    for (let c = 0; c < 3; c++) {
      pos[r * 3 + c] = m.pos[v * 3 + c];
      nor[r * 3 + c] = m.nor[v * 3 + c];
    }
  }
  return { pos, nor, idx: out };
}

export function joinMeshes(list) {
  const verts = list.reduce((s, m) => s + m.pos.length / 3, 0), tris = list.reduce((s, m) => s + m.idx.length, 0);
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), idx = new Uint32Array(tris);
  let v = 0, t = 0;
  for (const m of list) {
    pos.set(m.pos, v * 3);
    nor.set(m.nor, v * 3);
    for (let i = 0; i < m.idx.length; i++) idx[t + i] = m.idx[i] + v;
    v += m.pos.length / 3;
    t += m.idx.length;
  }
  return { pos, nor, idx };
}
