// Contact sheets of the animals and of the reef life: fishlab.html?show=fish|reef|atlas&phase=1.2
import * as THREE from 'three/webgpu';
import { TIMES } from '../../world/settings';
import { fishMaterial } from './material';
import { buildModels } from './models';
import { Shoal } from './render';
import { SPECIES } from './species';

const q = new URLSearchParams(location.search), show = q.get('show') ?? 'fish';

async function main() {
  for (let i = 0; i < 5 && !(await navigator.gpu?.requestAdapter()); i++) await new Promise((r) => setTimeout(r, 200));
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2a86a8);
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x8fb6c0, 1.7));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(...TIMES.noon.sun); scene.add(sun);
  const aspect = innerWidth / innerHeight, camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, 0.1, 100);
  camera.position.set(0, 0.5, 20); camera.lookAt(0, 0, 0); camera.layers.enableAll();
  const info: Record<string, unknown> = {};

  if (show === 'atlas') {
    const models = await buildModels(), m = new THREE.MeshBasicNodeMaterial({ map: models.atlas });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(2 * aspect, 2 * aspect / 2), m); scene.add(plane); camera.position.set(0, 0, 20); camera.lookAt(0, 0, 0);
  } else if (show === 'fish') {
    const t0 = performance.now(), models = await buildModels(); info.buildMs = Math.round(performance.now() - t0);
    const far = { value: 500 }, shoal = new Shoal(models.built, fishMaterial(models.atlas, TIMES.noon, far), 64); scene.add(shoal.group);
    const phase = Number(q.get('phase') ?? 1.2), only = q.get('only'), list = SPECIES.map((s, i) => ({ s, i })).filter((e) => !only || only.split(',').includes(e.s.id));
    const cols = only ? Math.min(list.length, 2) : 4, rows = Math.ceil(list.length / cols), cw = (2 * aspect) / cols, ch = 2 / rows;
    shoal.begin();
    list.forEach(({ s, i }, n) => {
      const cx = -aspect + cw * ((n % cols) + 0.5), cy = 1 - ch * (Math.floor(n / cols) + 0.5), top = s.shape.kind === 'top';
      const b = models.built[i].model, len = Math.min(cw * 0.5, (ch * 0.36) / Math.max(b.halfHeight, top ? b.halfWidth : 0.1)) * (top ? 0.75 : 1);
      // the finest level large, the two coarser ones small below it; flat animals are shown from above
      shoal.add(i, 0, cx - cw * 0.1, cy + ch * 0.12, 0, len, 0, 0, top ? 1.2 : 0.12, 0, phase, 0.06 * s.wave, 1, top ? 0.25 : 0.02);
      shoal.add(i, 1, cx + cw * 0.3, cy + ch * 0.2, 0, len * 0.42, 0, 0, top ? 1.2 : 0.12, 0, phase, 0.06 * s.wave, 1, top ? 0.25 : 0.02);
      shoal.add(i, 2, cx + cw * 0.3, cy - ch * 0.25, 0, len * 0.42, 0, 0, top ? 1.2 : 0.12, 0, phase, 0.06 * s.wave, 1, top ? 0.25 : 0.02);
      // from above and behind, as a swimmer over the school sees it
      shoal.add(i, 0, cx - cw * 0.22, cy - ch * 0.3, 0, len * 0.5, 0.5, 0, top ? 0.3 : 1.1, 0.06, phase + 1, 0.06 * s.wave, 1, top ? 0.25 : 0.02);
    });
    shoal.end();
    info.triangles = Object.fromEntries(models.built.map((b) => [b.species.id, b.triangles]));
  } else {
    const { reefLab } = await import('./reef/lab'); Object.assign(info, reefLab(scene, camera, aspect, q));
  }
  const frame = () => renderer.render(scene, camera);
  for (let i = 0; i < 6; i++) { await new Promise(requestAnimationFrame); frame(); }
  Object.assign(window, { ready: true, info, shot: async () => { await new Promise(requestAnimationFrame); frame(); return renderer.domElement.toDataURL('image/jpeg', 0.93); } });
}
main().catch((e) => { Object.assign(window, { failed: String(e.stack ?? e) }); console.error(e); });
