// Contact view of one asset: asset.html?name=water_villa
import * as THREE from 'three/webgpu';
import { attribute, float, select } from 'three/tsl';
import type { AssetModule, Detail } from './assets/kit';

const modules = import.meta.glob<AssetModule>('./assets/*.ts');
const name = new URLSearchParams(location.search).get('name') ?? 'water_villa';

async function main() {
  const load = modules[`./assets/${name}.ts`];
  if (!load) throw new Error(`no asset ${name}`);
  const { meta, build } = await load();
  for (let i = 0; i < 5 && !(await navigator.gpu?.requestAdapter()); i++) await new Promise((r) => setTimeout(r, 200));
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.setScissorTest(true);
  document.body.appendChild(renderer.domElement);
  await renderer.init();

  const material = new THREE.MeshStandardNodeMaterial();
  const mat = attribute<'float'>('mat', 'float');
  material.colorNode = attribute<'vec3'>('tint', 'vec3');
  material.roughnessNode = select(mat.sub(3).abs().lessThan(0.5).or(mat.sub(6).abs().lessThan(0.5)), float(0.12), float(0.8));

  const scenes = ([2, 1, 0] as Detail[]).map((d) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc9dfe8);
    scene.add(new THREE.HemisphereLight(0xdcecff, 0xcabf9f, 1.5));
    const geometry = build(d);
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    const r = Math.max(...meta.footprint, meta.height);
    const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
    sun.position.set(r, r * 1.6, r * 1.2);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(2048);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 5 });
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    const base = new THREE.Mesh(new THREE.CircleGeometry(r * 3, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: meta.overwater ? 0x54b8bd : 0xe9dcc0, roughness: 0.9 }));
    base.receiveShadow = true;
    scene.add(base);
    return { scene, geometry, r };
  });

  // detail 2: front, back, top, eye level. Then detail 1 and 0 from the front.
  const eye = meta.overwater ? 3.3 : 1.7;
  const shots: [number, (r: number) => THREE.Vector3, number][] = [
    [0, (r) => new THREE.Vector3(0.9 * r, 0.75 * r, 1.25 * r), 0.35],
    [0, (r) => new THREE.Vector3(-0.9 * r, 0.6 * r, -1.25 * r), 0.35],
    [0, (r) => new THREE.Vector3(0, 2 * r, 0.01), 0],
    [0, (r) => new THREE.Vector3(0.25 * r, Math.min(eye, r), 0.95 * r), 0.4],
    [1, (r) => new THREE.Vector3(0.9 * r, 0.75 * r, 1.25 * r), 0.35],
    [2, (r) => new THREE.Vector3(0.9 * r, 0.75 * r, 1.25 * r), 0.35],
  ];
  const w = Math.floor(innerWidth / 3), h = Math.floor(innerHeight / 2);
  const draw = () => shots.forEach(([level, at, aim], i) => {
    const { scene, r } = scenes[level];
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.05, r * 20);
    camera.position.copy(at(r));
    camera.lookAt(0, meta.height * aim, 0);
    const x = (i % 3) * w, y = Math.floor(i / 3) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, camera);
  });
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  for (let i = 0; i < 5; i++) { await frame(); draw(); }
  Object.assign(window, {
    shot: async () => { await frame(); draw(); return renderer.domElement.toDataURL('image/jpeg', 0.92); },
    info: scenes.map(({ geometry }) => {
      const p = geometry.getAttribute('position').array, b = geometry.boundingBox!;
      let bad = 0;
      for (const v of p) if (!Number.isFinite(v)) bad++;
      return { tris: p.length / 9, min: b.min.toArray().map((v) => +v.toFixed(2)), max: b.max.toArray().map((v) => +v.toFixed(2)), bad, attributes: Object.keys(geometry.attributes) };
    }),
    meta, ready: true,
  });
}
main().catch((e) => Object.assign(window, { failed: String(e.stack ?? e) }));
