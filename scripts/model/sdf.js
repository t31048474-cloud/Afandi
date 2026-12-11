// Signed distance shapes. Every body part, garment and hair style is built from these, so one surface blends smoothly.
export const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const lerp3 = (a, b, t) => add(a, b.map((v, i) => v - a[i]), t);
export { unit, dot };

// A capsule whose radius tapers from r1 at a to r2 at b.
export class Cone {
  constructor(a, b, r1, r2 = r1) {
    this.a = a;
    this.ba = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    this.m = dot(this.ba, this.ba) || 1e-9;
    this.r1 = r1;
    this.dr = r2 - r1;
  }

  at(x, y, z) {
    const a = this.a, ba = this.ba;
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const t = Math.max(0, Math.min(1, (px * ba[0] + py * ba[1] + pz * ba[2]) / this.m));
    return Math.hypot(px - ba[0] * t, py - ba[1] * t, pz - ba[2] * t) - (this.r1 + this.dr * t);
  }
}

// axes, when given, are three orthonormal rows of the ellipsoid's local frame.
export class Ell {
  constructor(c, r, axes = null) {
    this.c = c;
    this.r = r;
    this.axes = axes;
    this.min = Math.min(...r);
  }

  at(x, y, z) {
    let dx = x - this.c[0], dy = y - this.c[1], dz = z - this.c[2];
    const m = this.axes;
    if (m) {
      const u = dx * m[0][0] + dy * m[0][1] + dz * m[0][2];
      const v = dx * m[1][0] + dy * m[1][1] + dz * m[1][2];
      const w = dx * m[2][0] + dy * m[2][1] + dz * m[2][2];
      dx = u; dy = v; dz = w;
    }
    const [rx, ry, rz] = this.r;
    const ax = dx / rx, ay = dy / ry, az = dz / rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / rx, by = ay / ry, bz = az / rz;
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 < 1e-9 ? -this.min : (k0 * (k0 - 1)) / k1;
  }
}

// Negative on the side the normal points away from. Half space n.p <= c.
export class Plane {
  constructor(n, c) {
    this.n = unit(n);
    this.c = c;
  }

  at(x, y, z) {
    const n = this.n;
    return x * n[0] + y * n[1] + z * n[2] - this.c;
  }
}

// A band around the local Y axis, squashed to an ellipse: collars and cuffs. tilt leans it forward about X.
export class Ring {
  constructor(c, rx, rz, tube, tilt = 0) {
    Object.assign(this, { c, rx, rz, tube, cos: Math.cos(tilt), sin: Math.sin(tilt) });
  }

  at(x, y, z) {
    const dx = x - this.c[0], dy = y - this.c[1], dz = z - this.c[2];
    const v = dy * this.cos - dz * this.sin, w = dy * this.sin + dz * this.cos;
    const q = Math.hypot(dx / this.rx, w / this.rz);
    return Math.hypot((q - 1) * Math.min(this.rx, this.rz), v) - this.tube;
  }
}

export const planeAt = (n, q) => new Plane(n, dot(unit(n), q));

// Items are applied in order: { s, k } adds with blend radius k, { s, k, cut: true } carves.
export class Blend {
  constructor(items) {
    this.items = items.map((e) => (e.at ? { s: e, k: 0 } : e));
    // An item also shows through the fillet of every item after it, so its own k is not how far it matters.
    this.reach = new Array(this.items.length);
    for (let i = this.items.length - 1, widest = 0; i >= 0; i--) {
      widest = Math.max(widest, this.items[i].k);
      this.reach[i] = widest;
    }
  }

  at(x, y, z) {
    let d = 8;
    const it = this.items;
    for (let i = 0; i < it.length; i++) {
      const e = it[i], v = e.s.at(x, y, z);
      if (e.cut) d = e.k ? smax(d, -v, e.k) : Math.max(d, -v);
      else d = e.k ? smin(d, v, e.k) : Math.min(d, v);
    }
    return d;
  }

  near(x, y, z, r) {
    const items = [];
    this.items.forEach((e, i) => {
      const reach = r + this.reach[i];
      if (e.s.at(x, y, z) > reach + 0.01) return;
      items.push(e.s.near ? { ...e, s: e.s.near(x, y, z, reach) } : e); // an inner shape still matters as far as this blend reaches
    });
    return items.length === 1 && !items[0].cut ? items[0].s : new Blend(items);
  }
}

export class Offset {
  constructor(s, t) {
    this.s = s;
    this.t = t;
  }

  at(x, y, z) {
    return this.s.at(x, y, z) - this.t;
  }

  near(x, y, z, r) {
    return this.s.near ? new Offset(this.s.near(x, y, z, r + this.t), this.t) : this;
  }
}

export class Meet {
  constructor(a, b, k = 0.004) {
    this.a = a;
    this.b = b;
    this.k = k;
  }

  at(x, y, z) {
    return smax(this.a.at(x, y, z), this.b.at(x, y, z), this.k);
  }

  near(x, y, z, r) {
    const a = this.a.near ? this.a.near(x, y, z, r + this.k) : this.a;
    const b = this.b.near ? this.b.near(x, y, z, r + this.k) : this.b;
    return new Meet(a, b, this.k);
  }
}

// Adds a small bounded surface displacement such as cloth folds or hair clumps.
export class Warp {
  constructor(s, fn, reach = 0.006) {
    this.s = s;
    this.fn = fn;
    this.reach = reach;
  }

  at(x, y, z) {
    return this.s.at(x, y, z) + this.fn(x, y, z);
  }

  near(x, y, z, r) {
    return this.s.near ? new Warp(this.s.near(x, y, z, r + this.reach), this.fn, this.reach) : this;
  }
}
