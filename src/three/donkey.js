// The sculpted donkey: one smooth skinned mesh, painted per skin, with a walk cycle.
// Faces -Z. A look is { skin, back, head }. The model loads once and appears when ready.
import * as THREE from 'three';
import { loadDonkeyModel } from './donkey-model.js';
import { skinFor } from './skins.js';
import { dress } from './props.js';

const CH = { belly: 0, muzzle: 1, ring: 2, earIn: 3, mane: 4, hoof: 5, ao: 6 };
const UP = new THREE.Vector3(0, 0, 1);
// Walk is a four-beat lateral sequence (LH, LF, RH, RF a quarter cycle apart); past nine
// units per second it blends into a trot of diagonal pairs with a bounce. Per leg: its two
// bones and its phase in each gait, in one table so a frame builds no arrays or names.
const LEGS = [
  { up: 'upFL', lo: 'loFL', walk: 0.25, trot: 0.5, hind: false },
  { up: 'upFR', lo: 'loFR', walk: 0.75, trot: 0, hind: false },
  { up: 'upHL', lo: 'loHL', walk: 0, trot: 0, hind: true },
  { up: 'upHR', lo: 'loHR', walk: 0.5, trot: 0.5, hind: true },
];
const NONE = [];

function buildGeometry(model) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(model.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(model.normal, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(model.joints, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(model.weights, 4, true));
  const n = model.position.length / 3;
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geometry.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n), 1));
  geometry.setIndex(new THREE.BufferAttribute(model.index, 1));
  return geometry;
}

function buildMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 });
  material.userData.fur = { value: 1 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.furAmount = material.userData.fur;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvRest = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float furAmount;\nvarying float vGlow;\nvarying vec3 vRest;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 furCell = floor(vRest * vec3(120.0, 46.0, 120.0));
        float furNoise = fract(sin(dot(furCell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= 1.0 + (furNoise - 0.5) * 0.11 * furAmount;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float furRim = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.4);
        outgoingLight += diffuseColor.rgb * furRim * 0.5 * furAmount + vColor.rgb * vGlow * 2.0;
        #include <opaque_fragment>`,
      );
  };
  return material;
}

const c1 = new THREE.Color();
const c2 = new THREE.Color();

// Colours come from the sculpt's region masks, the skin's pattern and baked occlusion.
function paint(model, geometry, skin) {
  const { palette, paint: pattern, glow } = skin;
  const { position, data, channels } = model;
  const colors = geometry.attributes.color.array;
  const glowing = geometry.attributes.glow.array;
  const tone = Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, new THREE.Color(v)]));
  const n = position.length / 3;
  for (let v = 0; v < n; v++) {
    const x = position[v * 3], y = position[v * 3 + 1], z = position[v * 3 + 2];
    const at = (channel) => data[v * channels + channel] / 255;
    const painted = pattern?.(x, y, z) ?? null;
    c1.copy(tone.body);
    if (painted !== null) c1.set(painted);
    c1.lerp(tone.belly, painted !== null ? 0 : at(CH.belly));
    c1.lerp(tone.ring, at(CH.ring) * 0.75);
    c1.lerp(tone.muzzle, at(CH.muzzle));
    c1.lerp(tone.earIn, at(CH.earIn));
    c1.lerp(tone.mane, at(CH.mane));
    c1.lerp(tone.hoof, at(CH.hoof));
    // Occlusion tints towards warm shadow instead of grey, which reads as soft light.
    const ao = at(CH.ao);
    c2.copy(c1).multiplyScalar(ao * ao * 0.82 + 0.18);
    colors[v * 3] = c2.r;
    colors[v * 3 + 1] = c2.g * (0.985 + 0.015 * ao);
    colors[v * 3 + 2] = c2.b * (0.96 + 0.04 * ao);
    glowing[v] = painted !== null && glow ? glow(painted) : 0;
  }
  geometry.attributes.color.needsUpdate = true;
  geometry.attributes.glow.needsUpdate = true;
}

function buildEye(model, side, shared) {
  const [x, y, z] = model.eye;
  const dir = new THREE.Vector3(side * 0.62, 0.02, -0.78).normalize();
  const eye = new THREE.Group();
  eye.position.set(x * side, y, z);
  eye.quaternion.setFromUnitVectors(UP, dir);
  const ball = new THREE.Mesh(shared.ball, shared.white);
  const iris = new THREE.Mesh(shared.iris, shared.irisMat);
  iris.position.z = 0.078;
  iris.scale.set(1, 1, 0.42);
  // Donkeys have horizontal pupils.
  const pupil = new THREE.Mesh(shared.pupil, shared.black);
  pupil.position.z = 0.1;
  pupil.scale.set(1.9, 0.72, 0.4);
  const shine = new THREE.Mesh(shared.shine, shared.shineMat);
  shine.position.set(side * 0.03, 0.05, 0.123);
  eye.add(ball, iris, pupil, shine);
  return eye;
}

function buildRig(model) {
  const geometry = buildGeometry(model);
  const material = buildMaterial();
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const bones = {};
  const rest = {};
  const list = model.bones.map((b) => {
    const bone = new THREE.Bone();
    bone.name = b.name;
    const parent = b.parent >= 0 ? model.bones[b.parent] : null;
    bone.position.set(b.pos[0] - (parent?.pos[0] ?? 0), b.pos[1] - (parent?.pos[1] ?? 0), b.pos[2] - (parent?.pos[2] ?? 0));
    bones[b.name] = bone;
    rest[b.name] = b.pos;
    return bone;
  });
  model.bones.forEach((b, i) => {
    if (b.parent >= 0) list[b.parent].add(list[i]);
  });
  mesh.add(list[0]);
  mesh.bind(new THREE.Skeleton(list));

  const shared = {
    ball: new THREE.SphereGeometry(0.118, 24, 18),
    iris: new THREE.SphereGeometry(0.086, 20, 14),
    pupil: new THREE.SphereGeometry(0.05, 16, 12),
    shine: new THREE.SphereGeometry(0.02, 10, 8),
    white: new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 0.18 }),
    irisMat: new THREE.MeshStandardMaterial({ color: 0x3b2612, roughness: 0.22 }),
    black: new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 0.12 }),
    shineMat: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    lid: new THREE.SphereGeometry(0.125, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    lidMat: new THREE.MeshStandardMaterial({ color: 0x8d8f95, roughness: 0.7 }),
  };
  const eyes = [1, -1].map((side) => {
    const eye = buildEye(model, side, shared);
    const lid = new THREE.Mesh(shared.lid, shared.lidMat);
    lid.visible = false;
    eye.add(lid);
    eye.position.sub(new THREE.Vector3(...rest.head));
    bones.head.add(eye);
    return { eye, lid };
  });

  return { model, geometry, material, mesh, bones, rest, eyes, shared, worn: [] };
}

function applySkin(rig, skinId) {
  const skin = skinFor(skinId);
  paint(rig.model, rig.geometry, skin);
  const surface = skin.surface ?? {};
  rig.material.roughness = surface.roughness ?? 0.74;
  rig.material.metalness = surface.metalness ?? 0;
  rig.material.userData.fur.value = surface.fur === false ? 0 : 1;

  const ears = skin.ears ?? {};
  const [sx, sy, sz] = ears.scale ?? [1, 1, 1];
  rig.earBase = { droop: ears.droop ?? 0, spread: ears.spread ?? 0 };
  rig.bones.earL.scale.set(sx, sy, sz);
  rig.bones.earR.scale.set(sx, sy, sz);

  const eyes = skin.eyes ?? {};
  rig.shared.irisMat.color.set(eyes.iris ?? 0x3b2612);
  rig.shared.irisMat.emissive.set(eyes.glow ? eyes.iris : 0x000000);
  rig.shared.lidMat.color.set(skin.palette.body);
  for (const { eye, lid } of rig.eyes) {
    const size = eyes.size ?? 1;
    eye.scale.setScalar(size);
    rig.eyeScale = size;
    lid.visible = eyes.lid !== undefined;
    if (eyes.lid !== undefined) lid.rotation.x = -(eyes.lid - 0.5) * Math.PI;
  }
}

export function createDonkey(look) {
  const group = new THREE.Group();
  let rig = null;
  let kit = null;
  let wanted = look;
  let disposed = false;
  let time = Math.random() * 10;
  let stride = 0;
  let nextBlink = 2;

  function wear(next) {
    wanted = next;
    if (!rig) return;
    kit?.dispose();
    applySkin(rig, next.skin);
    kit = dress(rig, next);
  }

  // A model that fails to load leaves this donkey empty; the loader forgets the failure, so
  // the next donkey made tries again. (Only the load is caught: a bug building the rig shows.)
  loadDonkeyModel().then(
    (model) => {
      if (disposed) return;
      rig = buildRig(model);
      group.add(rig.mesh);
      wear(wanted);
    },
    () => {},
  );

  let flickAt = 3;

  function animate(dt, speed) {
    const b = rig.bones;
    time += dt;
    const moving = speed > 0.2;
    const trot = Math.min(1, Math.max(0, (speed - 9) / 6));
    const rate = moving ? 2.4 + speed * 0.22 : 0;
    stride += dt * rate * Math.PI * 2;
    const amp = moving ? 0.26 + Math.min(0.3, speed * 0.02) : 0;

    for (const leg of LEGS) {
      const phase = leg.walk * (1 - trot) + leg.trot * trot;
      const p = stride + phase * Math.PI * 2;
      const swing = Math.max(0, Math.cos(p));
      b[leg.up].rotation.x = Math.sin(p) * amp * (leg.hind ? 0.9 : 1);
      b[leg.lo].rotation.x = -swing * amp * (leg.hind ? 1.15 : 1.55);
    }

    const breath = Math.sin(time * 1.5);
    const bob = moving ? Math.abs(Math.sin(stride)) * (0.025 + trot * 0.07) : breath * 0.008;
    b.hips.position.y = rig.rest.hips[1] + bob;
    b.hips.rotation.z = moving ? Math.sin(stride) * 0.03 * (1 - trot) : 0;
    b.spine.rotation.x = moving ? Math.cos(stride * 2) * 0.015 : breath * 0.006;
    b.neck.rotation.x = moving ? Math.sin(stride * 2) * 0.045 * (1 - trot) + trot * 0.06 : breath * 0.012;
    b.head.rotation.x = moving ? -Math.sin(stride * 2 + 0.5) * 0.06 * (1 - trot) : Math.sin(time * 0.7) * 0.03;
    b.head.rotation.y = moving ? 0 : Math.sin(time * 0.43) * 0.14;

    if (time > flickAt) flickAt = time + 2 + Math.random() * 5;
    const flick = Math.max(0, 1 - Math.abs(flickAt - time - 0.15) * 5) * 0.55;
    const { droop, spread } = rig.earBase;
    const forward = moving ? 0.22 : 0;
    b.earL.rotation.x = droop + forward + Math.sin(time * 1.3) * 0.06 + (moving ? Math.cos(stride) * 0.05 : 0);
    b.earR.rotation.x = droop + forward + Math.cos(time * 1.1) * 0.06 + (moving ? -Math.cos(stride) * 0.05 : 0) + flick;
    b.earL.rotation.z = -spread + (moving ? 0 : Math.sin(time * 0.9) * 0.08);
    b.earR.rotation.z = spread + (moving ? 0 : Math.cos(time * 0.8) * 0.08);

    b.tailA.rotation.z = Math.sin(time * 2.3) * 0.22 + (moving ? Math.sin(stride) * 0.12 : 0);
    b.tailB.rotation.z = Math.sin(time * 2.3 - 0.8) * 0.34;
    b.tailA.rotation.x = moving ? 0.22 + trot * 0.25 : 0;

    nextBlink -= dt;
    const closing = nextBlink < 0.12 && nextBlink > -0.02;
    if (nextBlink < -0.02) nextBlink = 2 + Math.random() * 4;
    for (const { eye } of rig.eyes) eye.scale.y = (closing ? 0.12 : 1) * rig.eyeScale;

    for (const item of kit?.spin ?? NONE) {
      if (item.always || moving) item.obj.rotation[item.axis] += dt * (item.rate * 6 + speed * 0.4);
    }
  }

  return {
    group,
    setLook: wear,
    update(dt, speed = 0) {
      if (rig) animate(dt, speed);
    },
    dispose() {
      disposed = true;
      if (!rig) return;
      kit?.dispose();
      group.remove(rig.mesh);
      rig.geometry.dispose();
      rig.material.dispose();
      rig.mesh.skeleton.dispose();
      for (const item of Object.values(rig.shared)) item.dispose();
    },
  };
}

