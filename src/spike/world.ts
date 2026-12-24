import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, float, instanceIndex, mix, normalize, positionGeometry, positionLocal, positionWorld,
  reflector, sin, smoothstep, time, vec2, vec3,
} from 'three/tsl';
import { MeshletDrawingPipeline } from 'three/addons/pipelines/MeshletDrawingPipeline.js';
import { ImpostorAtlas } from 'three/addons/utils/ImpostorAtlas.js';
import { bushGeometry, jettySegment, palmGeometry, rng, villaGeometry } from './geometry';

export type Mode = 'naive' | 'chunk' | 'meshlet' | 'meshlet-imp';
export interface Options {
  mode: Mode; palms: number; bushes: number; villas: number;
  reflect: number; reflectBushes: boolean; shadows: boolean; wind: boolean; occlusion: boolean;
}

// Blocks out the real proportions of the island: about 600 m x 110 m.
export const ISLAND = { a: 300, b: 55 };
const NO_REFLECT_LAYER = 1;
const CHUNK = 40;

export function groundHeight(x: number, z: number) {
  const r = Math.hypot(x / ISLAND.a, z / ISLAND.b);
  const shore = (1 - r) * ISLAND.b;
  return shore > 0 ? Math.min(1.6, shore * 0.09) : Math.max(-6, shore * 0.05);
}

/** Villas stand along an arc-shaped jetty off the north-east side. */
export function villaTransforms(count: number) {
  const out: { x: number; z: number; angle: number }[] = [];
  for (let i = 0; i < count; i++) {
    const row = i % 2 ? 1 : -1;
    const x = -150 + Math.floor(i / 2) * 19;
    const z = 150 + 22 * Math.sin((x + 150) / 110);
    out.push({ x, z: z + row * 13, angle: row > 0 ? 0 : Math.PI });
  }
  return out;
}

function foliageMaterial(wind: boolean, height: number, amplitude: number) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  m.colorNode = attribute<'vec3'>('tint', 'vec3');
  if (wind) {
    const k = positionGeometry.y.div(height).clamp(0, 1).pow(2).mul(amplitude);
    const phase = time.mul(1.3).add(float(instanceIndex).mul(1.7));
    m.positionNode = positionLocal.add(vec3(sin(phase).mul(k), 0, sin(phase.mul(0.8).add(1)).mul(k)));
  }
  return m;
}

function solidMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  m.colorNode = attribute<'vec3'>('tint', 'vec3');
  return m;
}

export function buildWorld(renderer: THREE.WebGPURenderer, o: Options) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd0ea);
  scene.add(new THREE.HemisphereLight(0xcfe8ff, 0xd9c9a3, 1.6));
  const sun = new THREE.DirectionalLight(0xfff1d6, 3.4);
  sun.position.set(180, 260, 140);
  scene.add(sun);
  if (o.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(4096);
    Object.assign(sun.shadow.camera, { left: -330, right: 330, top: 200, bottom: -200, near: 10, far: 800 });
    sun.shadow.normalBias = 0.4;
  }

  const meshlet = o.mode.startsWith('meshlet')
    ? new MeshletDrawingPipeline({ occlusionCulling: o.occlusion, lodThreshold: 2, lodTransition: 0.5, minScreenRadius: 1 })
    : null;
  if (meshlet) renderer.drawingPipeline = meshlet;

  // Everything static goes in one group.
  const statics = new THREE.Group();
  scene.add(statics);

  const random = rng(42);
  const onIsland = (margin: number) => {
    for (;;) {
      const x = (random() * 2 - 1) * ISLAND.a, z = (random() * 2 - 1) * ISLAND.b;
      if (Math.hypot(x / ISLAND.a, z / ISLAND.b) < margin) return new THREE.Vector3(x, groundHeight(x, z), z);
    }
  };
  const scatter = (count: number, margin: number, s0: number, s1: number) => Array.from({ length: count }, () => {
    const s = s0 + random() * (s1 - s0);
    return new THREE.Matrix4().compose(onIsland(margin), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, random() * 6.283, 0)), new THREE.Vector3(s, s, s));
  });

  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, matrices: THREE.Matrix4[], layer: number) => {
    const mesh = new THREE.InstancedMesh(g, m, matrices.length);
    matrices.forEach((x, i) => mesh.setMatrixAt(i, x));
    mesh.layers.set(layer);
    mesh.castShadow = mesh.receiveShadow = o.shadows;
    return mesh;
  };

  let instancedTriangles = 0;
  const place = (make: (d: 0 | 1 | 2) => THREE.BufferGeometry, m: THREE.Material, matrices: THREE.Matrix4[], layer: number, near: number, far: number, impostor: number) => {
    const high = make(2);
    instancedTriangles += (high.getAttribute('position').count / 3) * matrices.length;
    if (o.mode === 'chunk') {
      const levels = [high, make(1), make(0)];
      const cells = new Map<string, THREE.Matrix4[]>();
      for (const x of matrices) {
        const key = `${Math.floor(x.elements[12] / CHUNK)},${Math.floor(x.elements[14] / CHUNK)}`;
        (cells.get(key) ?? cells.set(key, []).get(key)!).push(x);
      }
      for (const list of cells.values()) {
        const center = new THREE.Vector3();
        for (const x of list) center.add(new THREE.Vector3().setFromMatrixPosition(x));
        center.divideScalar(list.length);
        const local = list.map((x) => new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z).multiply(x));
        const lod = new THREE.LOD();
        lod.position.copy(center);
        lod.layers.enable(NO_REFLECT_LAYER);
        levels.forEach((g, i) => lod.addLevel(instanced(g, m, local, layer), [0, near, far][i]));
        statics.add(lod);
      }
      return;
    }
    const mesh = instanced(high, m, matrices, layer);
    // the GPU culls each instance; the naive mode draws the whole batch
    mesh.frustumCulled = false;
    statics.add(mesh);
    if (o.mode === 'meshlet-imp' && impostor > 0) {
      const atlas = new ImpostorAtlas(new THREE.Mesh(high, m));
      atlas.screenRadius = impostor;
      meshlet!.setImpostor(mesh, atlas);
    }
  };

  place(palmGeometry, foliageMaterial(o.wind, 10, 0.25), scatter(o.palms, 0.86, 0.75, 1.25), 0, 60, 160, 40);
  place(bushGeometry, foliageMaterial(o.wind, 1, 0.04), scatter(o.bushes, 0.88, 0.7, 1.9), o.reflectBushes ? 0 : NO_REFLECT_LAYER, 30, 90, 0);
  const villas = villaTransforms(o.villas);
  const solid = solidMaterial();
  place(villaGeometry, solid, villas.map((v) => new THREE.Matrix4().makeRotationY(v.angle).setPosition(v.x, 0, v.z)), 0, 60, 200, 0);

  const jetty: THREE.Matrix4[] = [];
  for (let x = -165; x < 20 + o.villas * 5; x += 6) {
    const z = 150 + 22 * Math.sin((x + 150) / 110);
    const slope = Math.atan2(-22 / 110 * Math.cos((x + 150) / 110), 1);
    jetty.push(new THREE.Matrix4().makeRotationY(slope).setPosition(x, 0, z));
  }
  for (let z = 48; z < 150; z += 6) jetty.push(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(-150, 0, z));
  place(() => jettySegment(6.2), solid, jetty, 0, 1e4, 2e4, 0);

  // Sand: one terrain mesh for beach and lagoon floor.
  const ground = new THREE.PlaneGeometry(1000, 600, 250, 150).rotateX(-Math.PI / 2);
  const gp = ground.getAttribute('position');
  for (let i = 0; i < gp.count; i++) gp.setY(i, groundHeight(gp.getX(i), gp.getZ(i)));
  ground.computeVertexNormals();
  const sand = new THREE.Mesh(ground, new THREE.MeshStandardNodeMaterial({ color: 0xf1e4c8, roughness: 0.95 }));
  sand.receiveShadow = o.shadows;
  statics.add(sand);

  // Water: planar reflection + Fresnel over a depth tint. Step 2 replaces this material.
  const w = positionWorld.xz;
  const ripple = vec2(
    sin(w.x.mul(1.1).add(w.y.mul(0.6)).add(time)).add(sin(w.x.mul(-0.5).add(w.y.mul(1.7)).add(time.mul(1.4)))),
    sin(w.y.mul(1.3).sub(w.x.mul(0.4)).add(time.mul(1.1))).add(sin(w.x.mul(2.1).add(w.y.mul(0.9)).sub(time))),
  ).mul(0.012);
  const view = normalize(cameraPosition.sub(positionWorld));
  const facing = view.dot(normalize(vec3(ripple.x, 1, ripple.y))).clamp(0, 1);
  const fresnel = float(0.02).add(float(0.98).mul(float(1).sub(facing).pow(5)));
  const shore = w.div(vec2(ISLAND.a, ISLAND.b)).length().sub(1).mul(ISLAND.b);
  const body = mix(vec3(0.42, 0.86, 0.82), vec3(0.02, 0.25, 0.42), smoothstep(0, 150, shore));
  const waterMaterial = new THREE.MeshBasicNodeMaterial();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), waterMaterial);
  let reflection: ReturnType<typeof reflector> | null = null;
  if (o.reflect > 0) {
    reflection = reflector({ resolutionScale: o.reflect });
    reflection.target.rotateX(-Math.PI / 2);
    scene.add(reflection.target);
    reflection.uvNode = reflection.uvNode!.add(ripple);
    waterMaterial.colorNode = mix(body, reflection.rgb, fresnel);
  } else {
    waterMaterial.colorNode = mix(body, vec3(0.35, 0.63, 0.82), fresnel);
  }
  scene.add(water);

  const prepareCamera = (camera: THREE.PerspectiveCamera) => {
    camera.layers.enable(NO_REFLECT_LAYER);
    if (reflection) reflection.reflector.getVirtualCamera(camera).layers.set(0);
  };
  return { scene, sun, meshlet, water, prepareCamera, instancedTriangles };
}
