/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from 'three/webgpu';
import { cameraPosition, float, instanceIndex, positionWorld, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { day } from '../daylight';
import { causticTexture } from './caustics';
import { causticGain, seaTime, ss } from './surf';

type N = any;
const BOX = 9;

/**
 * What a diver sees besides the fog: motes that drift in the water, shafts of sunlight, and the waterline across the lens
 * while the eye is half in and half out. All of it is hidden above water and costs nothing there.
 */
export function buildUnderwater(scene: THREE.Scene, o: { shafts: number; motes: number }) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const lean: N = day.lean;

  if (o.motes > 0) {
    // every mote has a home in a box that wraps around the camera, and wanders slowly
    const i: N = float(instanceIndex), home: N = vec3(i.mul(0.7548).fract(), i.mul(0.5698).fract(), i.mul(0.3183).add(0.31).fract());
    const drift: N = vec3(0.021, -0.006, 0.013).mul(seaTime).add(vec3(i.mul(1.7).add(seaTime.mul(0.31)).sin(), i.mul(2.3).add(seaTime.mul(0.23)).sin(), i.mul(1.1).add(seaTime.mul(0.27)).cos()).mul(0.012));
    const place: N = home.add(drift).sub(cameraPosition.div(BOX)).fract().sub(0.5).mul(BOX).add(cameraPosition);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const away: N = place.sub(cameraPosition).length(), round: N = ss(0.5, 0.15, (uv() as N).sub(0.5).length());
    m.positionNode = place; m.scaleNode = i.mul(0.913).fract().mul(0.012).add(0.006);
    m.colorNode = vec4((day.sunColor as N).mul(0.5).mul(causticGain.mul(0.85).add(0.15)), round.mul(ss(0.25, 0.9, away)).mul(ss(BOX * 0.5, BOX * 0.3, away)).mul(ss(0, -0.15, place.y)).mul(0.55));
    m.fog = false;
    const motes = new THREE.Sprite(m); motes.count = o.motes; motes.frustumCulled = false; motes.renderOrder = 12; motes.layers.set(1);
    group.add(motes);
  }

  // Below the horizon nothing is drawn beyond the range of the sea bed: a bowl in the colour of the distance closes that gap.
  // It is fogged like everything else, and at its distance the fog is all there is.
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(2500, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }));
  bowl.frustumCulled = false; bowl.renderOrder = -5; bowl.layers.set(1); group.add(bowl);

  const sheets: THREE.Mesh[] = [];
  if (o.shafts > 0) {
    // Shafts of light: upright sheets across the view, each showing where the net of light on the surface lets the sun through.
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const p: N = positionWorld, depth: N = p.y.negate().max(0), q: N = p.xz.add(lean.mul(depth)), map = causticTexture();
    const a: N = texture(map, q.div(17).add(vec2(0.005, 0.003).mul(seaTime))).level(float(3.5)).r, b: N = texture(map, vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8))).div(9.3).sub(vec2(0.004, -0.006).mul(seaTime))).level(float(3)).g;
    const away: N = p.sub(cameraPosition).length(), beam: N = ss(0.05, 0.16, a.mul(b));
    m.colorNode = vec4((day.sunColor as N).mul((day.diveWater as N).mul(0.6).add(0.4)).mul(beam).mul(depth.mul(-0.3).exp()).mul(ss(0, -0.5, p.y)).mul(ss(1.5, 5, away)).mul(ss(24, 10, away)).mul(causticGain).mul(0.085 / Math.sqrt(o.shafts / 5)), 1);
    m.fog = false;
    const g = new THREE.PlaneGeometry(60, 14).translate(0, -7, 0);
    for (let k = 0; k < o.shafts; k++) { const s = new THREE.Mesh(g, m); s.frustumCulled = false; s.renderOrder = 11; s.layers.set(1); sheets.push(s); group.add(s); }
  }

  // The waterline on the lens: what is below it is tinted and dimmed like water, with the dark edge of the meniscus.
  const level: N = uniform(0), lens = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  const drop: N = level.sub((positionWorld as N).y); // metres below the surface, measured on a sheet 12 cm in front of the eye
  lens.colorNode = vec4((day.diveWater as N).mul(0.5).mul(causticGain.mul(0.9).add(0.1)).mul(ss(0.0035, 0.0008, drop.abs()).mul(-0.45).add(1)), ss(-0.0012, 0.0012, drop).mul(0.8).max(ss(0.003, 0.0008, drop.abs()).mul(0.5)));
  lens.fog = false;
  const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lens); line.frustumCulled = false; line.renderOrder = 30; line.layers.set(1); line.visible = false; scene.add(line);

  const forward = new THREE.Vector3();
  return {
    /** `over` is the height of the eye above the surface. */
    update(camera: THREE.PerspectiveCamera, under: boolean, over: number) {
      group.visible = under;
      if (under) { bowl.position.set(camera.position.x, 0.5, camera.position.z); bowl.updateMatrixWorld(); }
      if (under && sheets.length) {
        camera.getWorldDirection(forward).setY(0); if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1); forward.normalize();
        const yaw = Math.atan2(-forward.x, -forward.z);
        sheets.forEach((s, k) => {
          // sheets keep their distance from the eye, a little further apart with distance
          const d = 2.2 + ((k + 0.5) / sheets.length) ** 1.4 * 19;
          s.position.set(camera.position.x + forward.x * d, 0, camera.position.z + forward.z * d); s.rotation.y = yaw; s.updateMatrixWorld();
        });
      }
      line.visible = !under && over < 0.2;
      if (line.visible) {
        const d = camera.near + 0.02, h = 2 * d * Math.tan((camera.fov * Math.PI) / 360) / camera.zoom * 1.6;
        camera.getWorldDirection(forward);
        line.position.copy(camera.position).addScaledVector(forward, d); line.quaternion.copy(camera.quaternion); line.scale.set(h * camera.aspect, h, 1); line.updateMatrixWorld();
        level.value = camera.position.y - over;
      }
    },
  };
}
