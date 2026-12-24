// Near-detail items and furnished buildings: details.html (item grid) or details.html?building=main_hall
import * as THREE from 'three/webgpu';
import { attribute, float, select } from 'three/tsl';
import type { AssetModule, DetailPlacement, RoomModule } from './assets/kit';

const items = import.meta.glob<{ meta: AssetModule['meta']; build(): THREE.BufferGeometry }>('./assets/details/*.ts', { eager: true });
const buildings = import.meta.glob<AssetModule>('./assets/*.ts');
const lists = import.meta.glob<{ details: DetailPlacement[] }>('./details/*.ts');
const q = new URLSearchParams(location.search), building = q.get('building'), prefix = q.get('prefix') ?? '';

async function main() {
  for (let i = 0; i < 5 && !(await navigator.gpu?.requestAdapter()); i++) await new Promise((r) => setTimeout(r, 200));
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement); await renderer.init();
  const m = new THREE.MeshStandardNodeMaterial(), mat = attribute<'float'>('mat', 'float');
  m.colorNode = attribute<'vec3'>('tint', 'vec3');
  m.roughnessNode = select(mat.sub(3).abs().lessThan(0.5), float(0.12), float(0.6));
  m.emissiveNode = attribute<'vec3'>('tint', 'vec3').mul(select(mat.sub(10).abs().lessThan(0.5), float(0.8), float(0)));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xc9dfe8);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0xcabf9f, building ? 2.4 : 1.6));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(6, 14, 9); sun.castShadow = true; sun.shadow.mapSize.setScalar(4096);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 0.1, far: 60 }); sun.shadow.normalBias = 0.02; scene.add(sun);
  const add = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, a = 0, s = 1) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = a; o.scale.setScalar(s); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  const names = Object.keys(items).map((p) => p.split('/').pop()!.replace('.ts', '')).filter((n) => n.startsWith(prefix)).sort();
  const camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 50), innerWidth / innerHeight, 0.05, 200);
  let tris = 0;
  if (building) {
    const b = await buildings[`./assets/${building}.ts`](), d = (await lists[`./details/${building}.ts`]()).details, cache = new Map<string, THREE.BufferGeometry>();
    add(b.build(2));
    const room = b as Partial<RoomModule>;
    if (room.glass) {
      const pane = new THREE.MeshStandardNodeMaterial({ transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }); pane.colorNode = attribute<'vec3'>('tint', 'vec3');
      const clear = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, pane); scene.add(o); return o; };
      clear(room.glass());
      if (room.sheer) { const o = clear(room.sheer()), cloth = pane.clone(); cloth.opacity = 0.45; cloth.roughness = 1; cloth.side = THREE.DoubleSide; cloth.colorNode = pane.colorNode; o.material = cloth; }
      for (const d of room.doors ?? []) for (const o of [add(d.build()), ...(d.glass ? [clear(d.glass())] : [])]) {
        o.position.fromArray(d.at); o.rotation.y = d.angle;
        if (q.get('open') === '1') { if ('turn' in d.open) o.rotation.y += d.open.turn; else o.position.add(new THREE.Vector3(...d.open.slide).applyAxisAngle(new THREE.Vector3(0, 1, 0), d.angle)); }
      }
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ color: 0x4fc9c6 })); if (b.meta.overwater) { sea.position.y = 0.01; scene.add(sea); }
    }
    add(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), 0, -0.02);
    for (const p of d) { let g = cache.get(p.item); if (!g) cache.set(p.item, (g = items[`./assets/details/${p.item}.ts`].build())); tris += g.getAttribute('position').count / 3; add(g, p.x, p.y, p.z, p.angle, p.scale); }
    const eye = (q.get('eye') ?? '0,2,8').split(',').map(Number), at = (q.get('at') ?? '0,1,0').split(',').map(Number);
    camera.position.fromArray(eye); camera.lookAt(at[0], at[1], at[2]);
  } else {
    const cols = Math.ceil(Math.sqrt(names.length * 1.7)), step = 0.9;
    const floor = new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), n = floor.getAttribute('position').count;
    floor.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.55), 3)); floor.setAttribute('mat', new THREE.BufferAttribute(new Float32Array(n), 1)); add(floor, 0, -0.005);
    names.forEach((k, i) => { const it = items[`./assets/details/${k}.ts`], g = it.build(), s = Math.min(1, 0.78 / Math.max(...it.meta.footprint)); tris += g.getAttribute('position').count / 3; add(g, (i % cols - (cols - 1) / 2) * step, 0, (Math.floor(i / cols) - (Math.ceil(names.length / cols) - 1) / 2) * step, 0.3, s); });
    const r = cols * step; camera.position.set(0, r * 0.72, r * 0.62); camera.lookAt(0, 0, 0.1);
  }
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  for (let i = 0; i < 6; i++) { await frame(); renderer.render(scene, camera); }
  Object.assign(window, { ready: true, info: { names, tris }, shot: async () => { await frame(); renderer.render(scene, camera); return renderer.domElement.toDataURL('image/jpeg', 0.92); } });
}
main().catch((e) => Object.assign(window, { failed: String(e.stack ?? e) }));
