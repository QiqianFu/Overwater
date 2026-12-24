// Pictures of the birds: birdlab.html?show=all|wings|levels|close|walk &only=heron &yaw=0.6
import * as THREE from 'three/webgpu';
import { TIMES } from '../../world/settings';
import { birdMaterial } from './material';
import { Flock, restPose, type Pose } from './render';
import { SPECIES } from './species';

const q = new URLSearchParams(location.search), show = q.get('show') ?? 'all';
async function main() {
  for (let i = 0; i < 5 && !(await navigator.gpu?.requestAdapter()); i++) await new Promise((r) => setTimeout(r, 200));
  const renderer = new THREE.WebGPURenderer({ antialias: true }); renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  document.body.appendChild(renderer.domElement); await renderer.init();
  const t = TIMES.noon, scene = new THREE.Scene(); scene.background = new THREE.Color(0x8fb4c9);
  scene.add(new THREE.HemisphereLight(t.ambientSky, t.ambientGround, t.ambientIntensity)); const sun = new THREE.DirectionalLight(t.sunColor, t.sunIntensity); sun.position.set(...t.sun); scene.add(sun);
  const aspect = innerWidth / innerHeight, camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, 0.1, 100); camera.position.set(0, 0, show === 'close' ? 4 : 8); camera.layers.enableAll();
  const t0 = performance.now(), flock = new Flock(birdMaterial(t), 80), info: Record<string, unknown> = { buildMs: Math.round(performance.now() - t0), triangles: Object.fromEntries(SPECIES.map((s, i) => [s.id, flock.triangles[i]])) };
  scene.add(flock.group); flock.begin();
  const only = q.get('only')?.split(','), list = SPECIES.map((s, i) => ({ s, i })).filter((e) => !only || only.includes(e.s.id)), yaw = Number(q.get('yaw') ?? 0.5);
  /** Puts the middle of a bird at a place on the picture; `span` is the size on the picture of its whole length. */
  const put = (e: (typeof list)[0], level: number, x: number, y: number, span: number, pose: Partial<Pose>) => {
    const p = { ...restPose(), ...pose }, tall = e.s.id === 'heron' ? 1.05 : e.s.id === 'waterhen' ? 0.3 : e.s.size * 0.6; p.size = span / (p.open ? e.s.shape.wing.span * 2.2 : e.s.id === 'heron' ? 1.15 : e.s.size * 1.1);
    const hip = e.s.shape.hip; p.x = x; p.z = 0; p.y = y - (p.open > 0.5 ? hip : e.s.id === 'bat' ? -0.14 : tall * 0.5) * p.size; flock.add(e.i, level, p);
  };
  const flying = (e: (typeof list)[0], phase: number, more: Partial<Pose> = {}): Partial<Pose> => ({ open: 1, legs: 1, tuck: 1, phase, beat: e.s.stroke, hold: e.s.hold, ...more });
  const w = 2 * aspect;
  if (show === 'all') list.forEach((e, n) => {
    const cw = w / 4, ch = 1, cx = -aspect + cw * ((n % 4) + 0.5), cy = 1 - ch * (Math.floor(n / 4) + 0.5);
    put(e, 0, cx - cw * 0.22, cy - 0.12, 0.46, { yaw }); put(e, 0, cx + cw * 0.2, cy + 0.24, 0.72, flying(e, 0, { beat: 0, yaw: -0.5, pitch: 0.1, roll: -0.7 })); put(e, 0, cx + cw * 0.22, cy - 0.22, 0.6, flying(e, 1.4, { yaw: 0.6, roll: 0.35 }));
  });
  else if (show === 'wings') list.forEach((e, r) => { const rows = list.length; for (let k = 0; k < 8; k++) put(e, 0, -aspect + (w / 8) * (k + 0.5), 1 - (2 / rows) * (r + 0.5), Math.min(w / 8.5, 3.2 / rows), flying(e, (k / 8) * Math.PI * 2, { yaw: 0.9, roll: 0.12, pitch: 0.05 })); });
  else if (show === 'levels') list.forEach((e, r) => { const rows = list.length; for (let k = 0; k < 6; k++) put(e, k % 3, -aspect + (w / 6) * (k + 0.5), 1 - (2 / rows) * (r + 0.5), Math.min(w / 7, 2.6 / rows) * (k < 3 ? 0.62 : 1), k < 3 ? { yaw } : flying(e, 0.6, { yaw: -0.4, roll: -0.6 })); });
  else if (show === 'walk') list.forEach((e, r) => { const rows = list.length; for (let k = 0; k < 8; k++) put(e, 0, -aspect + (w / 8) * (k + 0.5), 1 - (2 / rows) * (r + 0.5), Math.min(w / 8.5, 1.8 / rows), k < 5 ? { yaw: 0.2, stride: e.s.step, stepPhase: (k / 5) * 6.28 } : k === 5 ? { yaw: 0.2, nod: 1.2, tilt: 0.35 } : k === 6 ? { yaw: 0.2, look: 0.9 } : { yaw: 0.2, crouch: 0.12 * e.s.shape.hip, open: 0.5, tuck: 0.2, tilt: 0.1 }); });
  else put(list[0], 0, 0, 0, Number(q.get('span') ?? 1.7), q.get('fly') ? flying(list[0], Number(q.get('fly')), { yaw, roll: Number(q.get('roll') ?? 0) }) : { yaw });
  flock.end();
  const frame = () => renderer.render(scene, camera); for (let i = 0; i < 6; i++) { await new Promise(requestAnimationFrame); frame(); }
  Object.assign(window, { ready: true, info, shot: async () => { await new Promise(requestAnimationFrame); frame(); return renderer.domElement.toDataURL('image/jpeg', 0.93); } });
}
main().catch((e) => { Object.assign(window, { failed: String(e.stack ?? e) }); console.error(e); });
