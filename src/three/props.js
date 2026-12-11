// Hats, packs and machines worn by the donkey. All smooth primitives; each piece hangs on a
// bone, so it follows the walk. pos arguments are in model space at rest.
import * as THREE from 'three';

const PI = Math.PI;

class Kit {
  constructor(rig) {
    this.rig = rig;
    this.spin = [];
    this.materials = new Map();
    this.geometries = [];
  }

  mat(color, options = {}) {
    const key = `${color}:${JSON.stringify(options)}`;
    if (!this.materials.has(key)) {
      const { basic, ...rest } = options;
      this.materials.set(
        key,
        basic
          ? new THREE.MeshBasicMaterial({ color, ...rest })
          : new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...rest }),
      );
    }
    return this.materials.get(key);
  }

  add(bone, geometry, material, pos, rot, scale) {
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    const parent = this.rig.bones[bone];
    const rest = this.rig.rest[bone];
    mesh.position.set(pos[0] - rest[0], pos[1] - rest[1], pos[2] - rest[2]);
    if (rot) mesh.rotation.set(...rot);
    if (scale) mesh.scale.set(...scale);
    mesh.castShadow = true;
    parent.add(mesh);
    this.rig.worn.push(mesh);
    return mesh;
  }

  ball(bone, r, material, pos, scale) {
    return this.add(bone, new THREE.SphereGeometry(r, 24, 16), material, pos, null, scale);
  }

  tube(bone, r1, r2, h, material, pos, rot) {
    return this.add(bone, new THREE.CylinderGeometry(r1, r2, h, 24), material, pos, rot);
  }

  cap(bone, r, h, material, pos, rot) {
    return this.add(bone, new THREE.CapsuleGeometry(r, h, 8, 20), material, pos, rot);
  }

  ring(bone, r, t, material, pos, rot, scale) {
    return this.add(bone, new THREE.TorusGeometry(r, t, 12, 36), material, pos, rot, scale);
  }

  turn(bone, points, material, pos, rot) {
    const profile = points.map(([x, y]) => new THREE.Vector2(x, y));
    return this.add(bone, new THREE.LatheGeometry(profile, 28), material, pos, rot);
  }

  block(bone, size, material, pos, rot) {
    return this.add(bone, new THREE.BoxGeometry(...size), material, pos, rot);
  }

  dispose() {
    for (const mesh of this.rig.worn) mesh.parent?.remove(mesh);
    this.rig.worn.length = 0;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials.values()) m.dispose();
  }
}

const HEAD_TOP = [0, 3.0, -1.46];

// Saddle blanket shaped over the back: a shell of the torso ellipsoid.
function blanket(kit, colors) {
  colors.forEach((color, i) => {
    const z = -0.42 + i * 0.27;
    kit.add(
      'spine',
      new THREE.CylinderGeometry(0.54, 0.54, 0.25, 28, 1, true, -PI * 0.56, PI * 1.12),
      kit.mat(color, { side: THREE.DoubleSide, roughness: 0.85 }),
      [0, 1.46, z],
      [PI / 2, 0, 0],
      [1, 1, 0.98],
    );
  });
}

function bells(kit) {
  kit.ring('neck', 0.36, 0.04, kit.mat(0xc2573a), [0, 1.98, -0.92], [PI / 2 - 0.5, 0, 0], [1, 1, 0.9]);
  kit.ball('neck', 0.09, kit.mat(0xf2b134, { metalness: 0.8, roughness: 0.3 }), [0, 1.7, -1.16]);
}

const SKIN_PROPS = {
  afandi(k) {
    const white = k.mat(0xf4efe6, { roughness: 0.8 });
    k.ring('head', 0.3, 0.13, white, HEAD_TOP, [PI / 2, 0, 0.2]);
    k.ring('head', 0.25, 0.12, white, [0.02, 3.13, -1.46], [PI / 2 + 0.12, 0, 0]);
    k.ball('head', 0.22, k.mat(0xc2573a), [0, 3.1, -1.46], [1, 0.75, 1]);
    blanket(k, [0x1f4fa3, 0xf2b134, 0xc2573a, 0x2ba3a0, 0x1f4fa3]);
  },
  oshpaz(k) {
    const white = k.mat(0xffffff, { roughness: 0.75 });
    k.tube('head', 0.27, 0.27, 0.2, white, [0, 3.03, -1.46]);
    k.ball('head', 0.36, white, [0, 3.34, -1.46], [1, 0.7, 1]);
    const iron = k.mat(0x2b2b30, { metalness: 0.6, roughness: 0.45 });
    k.turn('spine', [[0, 0], [0.34, 0.03], [0.48, 0.2], [0.52, 0.34]], iron, [0, 1.98, 0.05]);
    k.tube('spine', 0.5, 0.5, 0.05, k.mat(0xd9a441), [0, 2.32, 0.05]);
    k.ring('spine', 0.08, 0.02, iron, [0, 2.4, 0.05], [PI / 2, 0, 0]);
  },
  shrek(k) {
    const tooth = k.mat(0xf6f1e4, { roughness: 0.35 });
    k.block('head', [0.1, 0.1, 0.05], tooth, [-0.06, 2.13, -2.25]);
    k.block('head', [0.1, 0.1, 0.05], tooth, [0.06, 2.13, -2.25]);
  },
  yuliy(k) {
    const leather = k.mat(0x7a2e12, { roughness: 0.5 });
    k.add('spine', new THREE.TorusGeometry(0.52, 0.16, 12, 36, PI), leather, [0, 1.56, -0.1], [0, PI / 2, 0], [1, 0.95, 0.9]);
    k.ball('head', 0.06, k.mat(0xf2b134, { metalness: 0.9, roughness: 0.3 }), [0, 2.6, -1.8]);
  },
  kosmo(k) {
    const glass = k.mat(0xbfe6ff, { transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0.1, depthWrite: false });
    k.ball('head', 0.82, glass, [0, 2.6, -1.62]).castShadow = false;
    k.ring('head', 0.62, 0.05, k.mat(0xc2573a), [0, 2.48, -1.08], [PI / 2 - 0.25, 0, 0]);
    k.cap('spine', 0.2, 0.55, k.mat(0xc5cbd6, { metalness: 0.5 }), [0, 2.02, 0.2], [PI / 2, 0, 0]);
  },
  oltin(k) {
    const gold = k.mat(0xffe08a, { metalness: 1, roughness: 0.2 });
    k.ring('head', 0.27, 0.05, gold, HEAD_TOP, [PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      k.add('head', new THREE.ConeGeometry(0.06, 0.18, 12), gold, [Math.cos(a) * 0.27, 3.1, -1.46 + Math.sin(a) * 0.27]);
    }
  },
  ia(k) {
    const pink = k.mat(0xe88fb0, { roughness: 0.6 });
    const left = k.ball('tailB', 0.13, pink, [0.14, 0.86, 1.47], [1.3, 0.7, 0.5]);
    left.rotation.z = 0.5;
    const right = k.ball('tailB', 0.13, pink, [-0.14, 0.86, 1.47], [1.3, 0.7, 0.5]);
    right.rotation.z = -0.5;
    k.ball('tailB', 0.06, pink, [0, 0.86, 1.47]);
  },
  bremen(k) {
    bells(k);
    const wood = k.mat(0xb5762e, { roughness: 0.4 });
    k.ball('spine', 0.33, wood, [0.56, 1.42, 0.12], [0.4, 1, 1]);
    k.ball('spine', 0.24, wood, [0.56, 1.42, -0.32], [0.4, 1, 1]);
    k.block('spine', [0.05, 0.08, 1.0], k.mat(0x3a2412), [0.58, 1.44, -0.78]);
  },
  ogr(k) {
    k.ball('head', 0.05, k.mat(0x1f1e1d), [0.52, 2.98, -1.2]);
  },
  pikachu(k) {
    const red = k.mat(0xd9322c, { roughness: 0.55 });
    k.ball('head', 0.13, red, [0.31, 2.4, -1.72], [0.4, 1, 1]);
    k.ball('head', 0.13, red, [-0.31, 2.4, -1.72], [0.4, 1, 1]);
    const bolt = new THREE.Shape([[0, 0], [0.24, 0.3], [0.1, 0.34], [0.34, 0.74], [-0.06, 0.4], [0.1, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)));
    const yellow = k.mat(0xf5c83a, { roughness: 0.5 });
    k.add('tailA', new THREE.ExtrudeGeometry(bolt, { depth: 0.06, bevelEnabled: false }), yellow, [0, 1.72, 1.34], [0, PI / 2, 0], [1.1, 1.1, 1.1]);
  },
  stich(k) {
    k.ball('head', 0.1, k.mat(0x1d2f5c, { roughness: 0.4 }), [0, 2.42, -2.28], [1.3, 0.9, 0.7]);
  },
  kot(k) {
    const felt = k.mat(0x2a2320, { roughness: 0.9 });
    k.turn('head', [[0, 0], [0.62, 0], [0.64, 0.04], [0.28, 0.08], [0.25, 0.36], [0, 0.42]], felt, [0, 2.96, -1.44], [-0.1, 0, 0.06]);
    k.add('head', new THREE.SphereGeometry(0.18, 16, 12), k.mat(0xd9322c), [0.2, 3.22, -1.1], [0.2, 0, 0.5], [0.34, 1.9, 0.5]);
    k.ring('spine', 0.53, 0.05, k.mat(0x5a3418), [0, 1.42, 0.2], [0, 0, 0], [1, 1, 1]);
  },
  luntik(k) {
    k.ball('head', 0.06, k.mat(0xf0a8d0), [0, 2.46, -2.3]);
  },
  minion(k) {
    const steel = k.mat(0xc9ced6, { metalness: 0.9, roughness: 0.25 });
    k.ring('head', 0.17, 0.05, steel, [0.31, 2.68, -1.68], [0, PI / 2 + 0.68, 0]);
    k.ring('head', 0.17, 0.05, steel, [-0.31, 2.68, -1.68], [0, PI / 2 - 0.68, 0]);
    k.add('head', new THREE.TorusGeometry(0.42, 0.035, 10, 40), k.mat(0x1f1e1d), [0, 2.68, -1.36], [PI / 2 - 1.5, 0, 0], [1, 0.95, 1]);
  },
  panda(k) {
    k.ball('head', 0.18, k.mat(0x1f1e1d), [0.3, 2.68, -1.58], [0.5, 1, 1.1]);
    k.ball('head', 0.18, k.mat(0x1f1e1d), [-0.3, 2.68, -1.58], [0.5, 1, 1.1]);
  },
};

const BACK = {
  metan(k) {
    const steel = k.mat(0xb8c0cc, { metalness: 0.85, roughness: 0.3 });
    k.cap('spine', 0.2, 0.75, steel, [0.23, 2.1, 0.2], [PI / 2, 0, 0]);
    k.cap('spine', 0.2, 0.75, steel, [-0.23, 2.1, 0.2], [PI / 2, 0, 0]);
    for (const z of [-0.1, 0.5]) k.tube('spine', 0.46, 0.46, 0.08, k.mat(0x2ba3a0, { metalness: 0.4 }), [0, 2.04, z], [PI / 2, 0, 0]);
    k.tube('spine', 0.13, 0.2, 0.36, k.mat(0x30343c, { metalness: 0.7, roughness: 0.35 }), [0, 2.06, 1.0], [PI / 2, 0, 0]);
    k.add('spine', new THREE.ConeGeometry(0.15, 0.6, 16), k.mat(0x6fd0ff, { basic: true, transparent: true, opacity: 0.8 }), [0, 2.06, 1.46], [-PI / 2, 0, 0]);
  },
  raketa(k) {
    for (const x of [-0.72, 0.72]) {
      k.cap('spine', 0.17, 1.0, k.mat(0xe6e9ef, { metalness: 0.5, roughness: 0.3 }), [x, 1.72, 0.2], [PI / 2, 0, 0]);
      k.add('spine', new THREE.ConeGeometry(0.17, 0.34, 20), k.mat(0xc2573a), [x, 1.72, -0.62], [-PI / 2, 0, 0]);
      k.add('spine', new THREE.ConeGeometry(0.12, 0.6, 16), k.mat(0xffb030, { basic: true, transparent: true, opacity: 0.9 }), [x, 1.72, 1.1], [-PI / 2, 0, 0]);
    }
    k.tube('spine', 0.05, 0.05, 1.4, k.mat(0x30343c), [0, 1.98, 0.2], [0, 0, PI / 2]);
  },
  arava(k) {
    const wood = k.mat(0x8a5a33, { roughness: 0.75 });
    const dark = k.mat(0x4a2f1a, { roughness: 0.8 });
    k.block('hips', [1.5, 0.16, 1.5], wood, [0, 1.0, 2.5]);
    k.block('hips', [1.5, 0.5, 0.1], wood, [0, 1.3, 1.78]);
    k.block('hips', [1.5, 0.5, 0.1], wood, [0, 1.3, 3.22]);
    for (const x of [-0.75, 0.75]) {
      k.block('hips', [0.1, 0.5, 1.5], wood, [x, 1.3, 2.5]);
      k.block('hips', [0.08, 0.08, 1.7], dark, [x * 0.8, 1.2, 1.1]);
      const wheel = new THREE.Group();
      wheel.position.set(x * 1.18, 0.62 - this_rest(k, 'hips')[1], 2.5 - this_rest(k, 'hips')[2]);
      k.rig.bones.hips.add(wheel);
      k.rig.worn.push(wheel);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.06, 12, 40), dark);
      rim.rotation.y = PI / 2;
      wheel.add(rim);
      k.geometries.push(rim.geometry);
      for (let i = 0; i < 4; i++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.12, 8), wood);
        spoke.rotation.x = (i / 4) * PI;
        wheel.add(spoke);
        k.geometries.push(spoke.geometry);
      }
      k.spin.push({ obj: wheel, axis: 'x', rate: 1 });
    }
  },
  propeller(k) {
    k.tube('spine', 0.05, 0.07, 0.6, k.mat(0x30343c, { metalness: 0.6 }), [0, 2.2, 0.2]);
    const rotor = new THREE.Group();
    const rest = this_rest(k, 'spine');
    rotor.position.set(-rest[0], 2.52 - rest[1], 0.2 - rest[2]);
    k.rig.bones.spine.add(rotor);
    k.rig.worn.push(rotor);
    for (let i = 0; i < 2; i++) {
      const blade = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 12), k.mat(i ? 0xf2b134 : 0xc2573a, { metalness: 0.2 }));
      blade.scale.set(2, 0.05, 0.28);
      blade.rotation.y = (i * PI) / 2;
      rotor.add(blade);
      k.geometries.push(blade.geometry);
    }
    k.spin.push({ obj: rotor, axis: 'y', rate: 3, always: true });
  },
};

function this_rest(k, bone) {
  return k.rig.rest[bone];
}

const HEAD = {
  doppi(k) {
    const black = k.mat(0x1c1c20, { roughness: 0.7 });
    k.turn('head', [[0.33, 0], [0.34, 0.12], [0.3, 0.2], [0, 0.22]], black, [0, 2.92, -1.5]);
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      k.ball('head', 0.05, k.mat(0xf4efe6), [Math.cos(a) * 0.3, 3.0, -1.5 + Math.sin(a) * 0.3], [1, 1.4, 1]);
    }
  },
  kozoynak(k) {
    const dark = k.mat(0x101014, { roughness: 0.3 });
    const lens = k.mat(0x2a3a4a, { transparent: true, opacity: 0.45, roughness: 0.08, metalness: 0.2 });
    for (const side of [1, -1]) {
      k.ring('head', 0.17, 0.022, dark, [side * 0.27, 2.68, -1.76], [0, side * 0.34, 0]);
      k.add('head', new THREE.CircleGeometry(0.16, 24), lens, [side * 0.27, 2.68, -1.76], [0, PI + side * 0.34, 0]);
    }
    k.add('head', new THREE.TorusGeometry(0.1, 0.02, 8, 16, PI), dark, [0, 2.68, -1.8]);
  },
  soyabon(k) {
    k.tube('head', 0.025, 0.025, 1.4, k.mat(0x4a2f1a), [0.3, 3.5, -1.1]);
    const canopy = k.mat(0xc2573a, { side: THREE.DoubleSide, roughness: 0.6 });
    k.add('head', new THREE.SphereGeometry(1.05, 28, 10, 0, PI * 2, 0, PI / 2.6), canopy, [0.3, 3.5, -1.1]);
  },
};

export function dress(rig, { skin, back, head }) {
  const kit = new Kit(rig);
  SKIN_PROPS[skin]?.(kit);
  if (back) BACK[back]?.(kit);
  if (head) HEAD[head]?.(kit);
  return kit;
}
