// The siege's fire on the Great Wall map: burning stones lobbed over the parapet from the
// besiegers below, who are never seen. Each one marks the lane it will land in with a red ring
// on the walkway; the ring rides the walkway towards the donkey and the stone comes down on it.
// A donkey still in that lane when it lands is hit.
//
// Donkey space, as in the scene driver: the donkey stays at z = 0 and the walkway moves towards
// +z at the run's speed, so a ring laid `speed × seconds` ahead reaches him as the stone lands.
import * as THREE from 'three';

const POOL = 4;
const APEX = 7; // how high the lob rises above the straight line
const RISE = 13; // where the stone comes up over the parapet
const BURST_SECONDS = 0.7;

function puff(inner, outer) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createProjectiles(scene, { laneX, lane: laneWidth = 2.6 } = {}) {
  const fireTex = puff('rgba(255,230,160,1)', 'rgba(255,90,20,0)');
  const smokeTex = puff('rgba(70,60,60,0.8)', 'rgba(70,60,60,0)');
  const stoneGeo = new THREE.IcosahedronGeometry(0.42, 1);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff5a1a, emissiveIntensity: 0.9, roughness: 0.8 });
  const ringGeo = new THREE.RingGeometry(0.85, 1.2, 40).rotateX(-Math.PI / 2);
  const dotGeo = new THREE.CircleGeometry(0.85, 40).rotateX(-Math.PI / 2);

  const shots = Array.from({ length: POOL }, () => {
    const stone = new THREE.Mesh(stoneGeo, stoneMat);
    stone.castShadow = true;
    stone.visible = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(2.2);
    stone.add(glow);
    const trail = Array.from({ length: 5 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
      scene.add(s);
      return s;
    });
    // Drawn over the paving whatever is in front, so the warning is never lost in the stones.
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3b2a, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false });
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xff3b2a, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    const dot = new THREE.Mesh(dotGeo, dotMat);
    ring.visible = dot.visible = false;
    ring.renderOrder = dot.renderOrder = 5;
    scene.add(stone, ring, dot);
    const burst = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
    scene.add(burst, smoke);
    return { stone, glow, trail, ring, dot, ringMat, dotMat, burst, smoke, live: false, t: 0, T: 1, lane: 1, side: 1, boom: -1, x0: 0, z0: 0 };
  });

  let clock = 0;

  return {
    // How many stones are in the air (the driver lays no new one while three are).
    get flying() {
      return shots.filter((s) => s.live).length;
    },
    // A stone for `lane`, landing in `seconds`; it comes over the parapet on a random side.
    spawn(lane, seconds = 1.6) {
      const shot = shots.find((s) => !s.live && s.boom < 0) ?? shots.find((s) => !s.live);
      if (!shot) return false;
      shot.live = true;
      shot.t = 0;
      shot.T = seconds;
      shot.lane = lane;
      shot.side = Math.random() < 0.5 ? -1 : 1;
      shot.x0 = shot.side * 9;
      shot.z0 = -28 - Math.random() * 10;
      shot.stone.visible = true;
      shot.ring.visible = shot.dot.visible = true;
      return true;
    },
    // dt: the frame's seconds; speed: the walkway's; x: where the donkey is across it.
    // Returns the stones that landed this frame: { lane, hit }.
    update(dt, { speed = 15, x = 0 } = {}) {
      clock += dt;
      const landed = [];
      for (const shot of shots) {
        if (shot.boom >= 0) {
          shot.boom += dt / BURST_SECONDS;
          const k = Math.min(1, shot.boom);
          shot.burst.scale.setScalar(1.5 + k * 5);
          shot.burst.material.opacity = 1 - k;
          shot.smoke.scale.setScalar(2 + k * 6);
          shot.smoke.position.y = 0.8 + k * 2.4;
          shot.smoke.position.z += dt * speed;
          shot.burst.position.z += dt * speed;
          shot.smoke.material.opacity = 0.7 * (1 - k);
          if (k >= 1) {
            shot.boom = -1;
            shot.burst.material.opacity = 0;
            shot.smoke.material.opacity = 0;
          }
        }
        if (!shot.live) continue;
        shot.t += dt;
        const k = Math.min(1, shot.t / shot.T);
        const tx = laneX(shot.lane);
        // The lob: from over the parapet down to the ring, highest in the middle.
        const px = shot.x0 + (tx - shot.x0) * k;
        const pz = shot.z0 * (1 - k);
        const py = RISE * (1 - k) + 0.4 * k + 4 * k * (1 - k) * APEX;
        shot.stone.position.set(px, py, pz);
        shot.stone.rotation.x += dt * 7;
        shot.stone.rotation.z += dt * 5;
        shot.glow.material.opacity = 0.75 + Math.sin(clock * 30) * 0.2;
        shot.trail.forEach((s, i) => {
          const back = Math.max(0, k - (i + 1) * 0.035);
          s.position.set(shot.x0 + (tx - shot.x0) * back, RISE * (1 - back) + 0.4 * back + 4 * back * (1 - back) * APEX, shot.z0 * (1 - back) + (k - back) * speed * shot.T * 0.2);
          s.scale.setScalar(0.8 + i * 0.35);
          s.material.opacity = 0.45 * (1 - i / 5) * Math.min(1, k * 4);
        });
        // The ring on the walkway, riding towards the donkey, pulsing faster as it comes.
        const ringZ = -speed * (shot.T - shot.t);
        const pulse = 0.5 + 0.5 * Math.sin(clock * (8 + k * 16));
        shot.ring.position.set(tx, 0.12, ringZ);
        shot.dot.position.set(tx, 0.11, ringZ);
        shot.ring.scale.setScalar(1 + pulse * 0.15);
        shot.ringMat.opacity = Math.min(1, 0.4 + k * 3) * (0.7 + pulse * 0.3);
        shot.dotMat.opacity = Math.min(0.45, 0.15 + k * 0.6);
        if (k >= 1) {
          shot.live = false;
          shot.stone.visible = false;
          shot.ring.visible = shot.dot.visible = false;
          shot.trail.forEach((s) => (s.material.opacity = 0));
          shot.boom = 0;
          shot.burst.position.set(tx, 0.8, 0);
          shot.smoke.position.set(tx, 0.8, 0);
          landed.push({ lane: shot.lane, hit: Math.abs(x - tx) < laneWidth * 0.6 });
        }
      }
      return landed;
    },
    clear() {
      for (const shot of shots) {
        shot.live = false;
        shot.boom = -1;
        shot.stone.visible = false;
        shot.ring.visible = shot.dot.visible = false;
        shot.trail.forEach((s) => (s.material.opacity = 0));
        shot.burst.material.opacity = 0;
        shot.smoke.material.opacity = 0;
      }
    },
    dispose() {
      for (const shot of shots) {
        scene.remove(shot.stone, shot.ring, shot.dot, shot.burst, shot.smoke, ...shot.trail);
        shot.glow.material.dispose();
        shot.ringMat.dispose();
        shot.dotMat.dispose();
        shot.burst.material.dispose();
        shot.smoke.material.dispose();
        shot.trail.forEach((s) => s.material.dispose());
      }
      for (const item of [fireTex, smokeTex, stoneGeo, stoneMat, ringGeo, dotGeo]) item.dispose();
    },
  };
}
