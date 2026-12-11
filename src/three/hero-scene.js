// Home page scene: the pupil's own donkey walks the road as the page scrolls.
import { createStage } from './renderer.js';
import { createRoadWorld } from './road-world.js';
import { createDonkey } from './donkey.js';
import { cameraAt } from './camera-path.js';

const ROAD_PER_PAGE = 260;
const FOLLOW = 7;

export function createHeroScene(host, { look, getProgress, onLost }) {
  const stage = createStage(host, { fov: 44, onLost });
  const { scene, camera } = stage;
  const world = createRoadWorld(scene);
  const donkey = createDonkey(look);
  scene.add(donkey.group);

  let shown = getProgress();

  stage.start((dt) => {
    const before = shown;
    shown += (getProgress() - shown) * Math.min(1, dt * FOLLOW);
    world.update(shown * ROAD_PER_PAGE, dt);
    const pace = dt > 0 ? (Math.abs(shown - before) * ROAD_PER_PAGE) / dt : 0;
    donkey.update(dt, Math.min(pace, 24));
    const { position, look: target } = cameraAt(shown);
    camera.position.set(...position);
    camera.lookAt(...target);
  });

  return {
    dispose() {
      donkey.dispose();
      stage.dispose();
    },
  };
}
