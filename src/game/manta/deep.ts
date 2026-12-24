import * as T from 'three/webgpu';
import { cameraPosition, mix, normalWorld, positionWorld, refract, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { day, now } from '../../world/daylight';
import { noiseAt } from '../../world/noise';
import { reefZone } from '../../world/terrain';
import { depthTint } from '../../world/reef/rock';
import { seaTime } from '../../world/water/surf';
import type { Game } from '../game';
import { chest } from './route';
import { dapple } from '../fish/material';

// The same seabed triangles. Below the drop there are no islands in sight,
// so we need neither terrain shadows nor a copy of the frame for refraction.
export function deepWater(game: Game) {
  const { world, camera, renderer, scene } = game.ctx, { water, scenery, ground } = world;
  const bottom = new T.MeshBasicNodeMaterial();
  const p = positionWorld, n = normalWorld, distance = p.distance(cameraPosition);
  const grit = noiseAt(p.xz, .82).g, patch = noiseAt(p.xz, .095).r;
  const rock = reefZone.at!(p.xz).r.add(n.y.oneMinus().mul(.79)).add(patch.mul(.38));
  const ripple = sin(p.z.mul(19).add(p.x.mul(8)).add(patch.mul(13))).mul(.032).mul(smoothstep(18, 4, distance));
  const sand = vec3(.66, .579, .431).mul(grit.mul(.24).add(.75).add(ripple));
  const colour = mix(sand, vec3(.14, .128, .097).mul(grit.add(patch)), smoothstep(.38, .95, rock));
  const sun = day.sunLight.mul(n.dot(day.sun).max(0)).mul(.298).mul(mix(1, dapple(p.xz), smoothstep(-19, -2, p.y).mul(.76)));
  // Shade the bed itself. A flat shadow intersects the slope below the mooring.
  const w = p.xz.sub(vec2(chest.x, chest.z)), hull = w.add(vec2(0, 2.6)).mul(vec2(.084, .23));
  const cover = smoothstep(1.88, .06, hull.x.abs().pow(3).add(hull.y.mul(hull.y)).add(patch.sub(.5).mul(.26)));
  const dark = cover.mul(.76).add(smoothstep(1.08, .3, w.length()).mul(.38)).min(.86);
  const manta = uniform(new T.Vector3()), delta = p.sub(manta);
  const halo = delta.dot(delta).mul(-.027).exp().mul(smoothstep(28, 12, w.length()));
  const drift = noiseAt(w.add(vec2(.12, -.06).mul(seaTime as T.Node<'float'>)), .024).r;
  const plankton = w.dot(w).mul(-.011).exp().mul(drift.mul(.64).add(.42));
  const glow = vec3(.012, .041, .052).mul(day.stars).mul(plankton.add(halo.mul(.7)));
  const light = day.skyLight.mul(.29).add(sun).mul(depthTint(p, distance)).add(glow);
  bottom.colorNode = colour.mul(light).mul(patch.mul(.38).add(.76)).mul(dark.oneMinus());

  const ceiling = new T.MeshBasicNodeMaterial({ side: T.DoubleSide });
  const wind = noiseAt(p.xz.add(vec2(.3, -.12).mul(seaTime as T.Node<'float'>)), .31).rg
    .add(noiseAt(p.xz.sub(vec2(.19, .07).mul(seaTime as T.Node<'float'>)), .77).rg).sub(1).mul(.31);
  const up = p.sub(cameraPosition).normalize(), normal = vec3(wind.x, 1, wind.y).normalize();
  const bent = refract(up, normal.negate(), 1.333);
  const sky = world.light.sky(vec3(bent.x, bent.y.max(.03), bent.z).normalize());
  ceiling.colorNode = mix(day.diveWater.mul(day.level).mul(wind.length().add(.57)), sky, smoothstep(.65, .76, up.dot(normal)));
  const top = new T.Mesh(new T.PlaneGeometry(450, 450).rotateX(-Math.PI / 2), ceiling);
  const group = new T.Group(), tiles: T.Mesh[] = [];
  for (const m of ground.group.children as T.Mesh[]) {
    const box = m.geometry.boundingBox!;
    if (box.min.z > 355 || box.max.z < 0 || box.max.x < -305 || box.min.x > 310) continue;
    const tile = new T.Mesh(m.geometry, bottom); tile.matrixAutoUpdate = false;
    group.add(tile); tiles.push(tile);
  }
  // Close the sliver above the horizon beyond the last visible wave.
  const haze = new T.Mesh(new T.SphereGeometry(640, 24, 12), new T.MeshBasicNodeMaterial({ side: T.BackSide }));
  haze.renderOrder = 9;
  group.add(top, haze);
  function draw() {
    const exposure = renderer.toneMappingExposure;
    const waterVisible = water.water.visible, land = scenery.visible, terrain = ground.group.visible;
    try {
      world.light.under.value = 1;
      renderer.toneMappingExposure = exposure * (1 + T.MathUtils.smoothstep(-camera.position.y, .45, 5) * (now.time.night ?? 0) ** 2 * 2.7);
      water.prepare(camera);
      const near = camera.position.y > -2.6;
      scenery.visible = near; ground.group.visible = false;
      water.water.visible = near; top.visible = !near;
      haze.position.copy(camera.position);
      top.position.copy(camera.position).setY(0);
      for (const tile of tiles) tile.visible = tile.geometry.boundingBox!.distanceToPoint(camera.position) < 83;
      renderer.render(scene, camera);
    } finally {
      renderer.toneMappingExposure = exposure;
      scenery.visible = land; ground.group.visible = terrain; water.water.visible = waterVisible;
    }
  }
  // Waterline and dive effects normally wait until a swimmer first goes under.
  function warm(y: number) {
    const eye = camera.position.clone(), turn = camera.quaternion.clone();
    try {
      camera.position.set(228, y, 55); camera.lookAt(228, -.15, 68);
      camera.updateMatrixWorld();
      world.light.under.value = y < 0 ? 1 : 0;
      ground.dive(y < 0); water.prepare(camera);
      renderer.render(scene, camera);
    } finally {
      camera.position.copy(eye); camera.quaternion.copy(turn); camera.updateMatrixWorld();
      const below = water.under(camera);
      world.light.under.value = below ? 1 : 0; ground.dive(below); water.prepare(camera);
    }
  }
  return { group, draw, warm, manta };
}
