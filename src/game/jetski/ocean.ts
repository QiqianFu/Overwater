import * as T from 'three/webgpu';
import { float, uniform, varying, vec3 } from 'three/tsl';
import { People } from '../people/crowd';
import type { Game } from '../game';
import type { AudioState } from '../../world/soundstate';
import { blueWater } from '../../world/water/blue';
import { gridNodes } from '../../world/water/grid';
import { seaStrength, seaTime } from '../../world/water/surf';
import { swellN } from '../../world/water/swellNodes';
import { swellHeight } from '../../world/water/swell';

// A separate render list, even for matrix updates. Borrow the sky, sun
// and hands without moving them out of the island's scene graph.
export function openOcean(game: Game) {
  const { world, renderer, camera } = game.ctx, { light, water, tier } = world;
  const scene = new T.Scene(), origin = uniform(new T.Vector2());
  scene.backgroundNode = world.scene.backgroundNode; scene.fogNode = world.scene.fogNode;
  scene.children.push(light.ambient, light.sun, light.sun.target, light.night, game.hands.mesh.mesh);
  const crowd = new People({ scene, camera, time: world.time, lod: tier.lod, mirror: 0 });
  crowd.painter.decals = false;
  crowd.painter.group.traverse(o => { o.receiveShadow = false; });
  const { at, spacing } = gridNodes(origin, water.grid.n), deep = swellN(at, seaTime, spacing);
  const mat = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  mat.positionNode = vec3(at.x, deep.y.mul(seaStrength), at.y);
  mat.colorNode = blueWater(light.sky, tier.water, varying(deep.slope.mul(seaStrength)), varying(deep.front), float(1));
  const mesh = new T.Mesh(water.grid.g, mat); mesh.frustumCulled = false; mesh.renderOrder = 10;
  scene.add(mesh);
  const sea = { time: water.sampleTime, height: (x: number, z: number, t: number) => water.surface.strength * swellHeight(x, z, t) };
  const audio: AudioState = {
    mode: 'drive', dt: 0, speed: 0, night: 0, position: [0, 0, 0], forward: [0, 0, -1], surface: 'shallow',
    waterDepth: 100, underwater: false, shoreDistance: Infinity, shoreDirection: [1, 0], stiltsNear: 0, foliage: 0, foliageKind: 0, gust: .6, indoor: 0,
  };
  return { scene, crowd, sea, audio, draw() {
    water.oceanTime(); origin.value.set(camera.position.x, camera.position.z);
    renderer.render(scene, camera);
  } };
}
