// A canvas with a render loop: filmic colour, soft shadows, capped DPR, automatic quality
// drop on weak GPUs, and clean disposal.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const MAX_DPR = 1.5;
const PROBE_FRAMES = 90;
const SLOW_FRAME = 1 / 38;

// antialias: false on the low tier — multisampling costs the most on integrated GPUs.
// environment: false for callers whose scenes bring their own (the world's builders do), so
// no room environment is rendered into a cube map only to be thrown away.
export function createStage(host, { alpha = false, fov = 42, shadows = true, antialias = true, environment: withEnvironment = true, onLost, onSlow } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias, alpha, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = shadows;
  // PCFSoftShadowMap was removed in r187 and only warns before falling back to this.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  host.append(canvas);

  const scene = new THREE.Scene();
  let room = null;
  let environment = null;
  if (withEnvironment) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    room = new RoomEnvironment();
    environment = pmrem.fromScene(room, 0.04).texture;
    scene.environment = environment;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 700);
  let raf = 0;
  let last = 0;
  let tick = () => {};
  let frames = 0;
  let spent = 0;

  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  // The tick gets the frame's seconds capped at 0.05 (so a stall does not throw things across
  // the scene) and, beside them, the seconds it really took (a game clock keeps to those).
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const raw = Math.max(0, (now - last) / 1000);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (frames < PROBE_FRAMES) {
      frames += 1;
      spent += dt;
      if (frames === PROBE_FRAMES && spent / frames > SLOW_FRAME) {
        renderer.setPixelRatio(1);
        renderer.shadowMap.enabled = false;
        scene.traverse((obj) => {
          if (obj.material) obj.material.needsUpdate = true;
        });
        onSlow?.();
      }
    }
    tick(dt, raw);
    renderer.render(scene, camera);
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const onContextLost = (event) => {
    event.preventDefault();
    stop();
    onLost?.();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  return {
    scene,
    camera,
    canvas,
    renderer,
    start(fn) {
      tick = fn;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    // While halted the canvas keeps showing its last frame and the GPU rests.
    halt() {
      stop();
    },
    resume() {
      if (raf || !tick) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    dispose() {
      stop();
      observer.disconnect();
      scene.traverse((obj) => {
        obj.geometry?.dispose?.();
        for (const material of [obj.material].flat()) {
          material?.map?.dispose?.();
          material?.dispose?.();
        }
      });
      scene.background?.dispose?.();
      environment?.dispose();
      room?.traverse?.((obj) => obj.geometry?.dispose?.());
      // forceContextLoss fires webglcontextlost: a stage being let go is not a lost stage.
      canvas.removeEventListener('webglcontextlost', onContextLost);
      renderer.dispose();
      renderer.forceContextLoss?.();
      canvas.remove();
    },
  };
}
