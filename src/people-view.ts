// Looks at the people without the island: people.html?sheet=roles|faces|actions|lods|walk|strip&action=cook
import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import * as buggy from './assets/buggy';
import * as sunbed from './assets/sunbed';
import { STYLES } from './game/people/body/hair';
import { PART, bit } from './game/people/body/rig';
import { DRIVER_SEAT, People } from './game/people/crowd';
import type { Action, Figure, Role } from './game/people/types';
import { TIMES } from './world/settings';

const q = new URLSearchParams(location.search), time = TIMES.noon;
const ROLES: Role[] = ['chef', 'bartender', 'waiter', 'shopkeeper', 'staff', 'guest'];
const ACTIONS: Action[] = ['stand', 'talk', 'wave', 'walk', 'cook', 'mix', 'wipe', 'serve', 'sit', 'eat', 'drive', 'lie', 'read'];
const WORKS: Partial<Record<Action, Role>> = { cook: 'chef', mix: 'bartender', wipe: 'waiter', serve: 'waiter', drive: 'staff' };

async function main() {
  for (let i = 0; i < 5 && !(await navigator.gpu?.requestAdapter()); i++) await new Promise((r) => setTimeout(r, 200));
  const renderer = new THREE.WebGPURenderer({ antialias: q.get('msaa') === '1' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = time.exposure;
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.05, 500); camera.layers.enableAll();
  scene.background = new THREE.Color(0xbcd8ea);
  scene.add(new THREE.HemisphereLight(time.ambientSky, time.ambientGround, time.ambientIntensity));
  const sun = new THREE.DirectionalLight(time.sunColor, time.sunIntensity); sun.position.set(...time.sun); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(200, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0xd9cdb0, roughness: 0.95 })); scene.add(ground);
  const wood = new THREE.MeshStandardNodeMaterial({ color: 0x8a6a4a, roughness: 0.8 }), tinted = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 }); tinted.colorNode = attribute('tint', 'vec3');
  const people = new People({ scene, camera, time, lod: Number(q.get('lod') ?? 1), mirror: 0 });
  people.force.every = true;
  const props = new THREE.Group(); scene.add(props);
  const walkers: Figure[] = []; let figures: Figure[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, angle: number, at: THREE.Vector3) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); m.position.set(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle).add(at); m.rotation.y = angle; props.add(m); };
  const reset = () => { for (const f of figures) people.remove(f); figures = []; walkers.length = 0; props.clear(); };
  /** One figure with the furniture its action needs. */
  const put = (seed: number, role: Role, female: boolean, action: Action, x: number, z: number, angle = 0, speed = 1.3) => {
    const f = people.add({ seed, role, female }), at = new THREE.Vector3(x, 0, z);
    f.action = action; f.angle = angle; f.speed = action === 'walk' || action === 'patrol' ? speed : 0;
    if (['cook', 'mix', 'wipe', 'serve'].includes(action)) box(1.4, 0.95, 0.6, 0, 0.475, 0.2 + 0.3, angle, at);
    if (action === 'sit' || action === 'eat') { at.y = 0.45; box(0.44, 0.04, 0.44, 0, 0.43, 0, angle, new THREE.Vector3(x, 0, z)); for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) box(0.04, 0.42, 0.04, lx, 0.21, lz, angle, new THREE.Vector3(x, 0, z)); box(0.44, 0.45, 0.03, 0, 0.7, -0.22, angle, new THREE.Vector3(x, 0, z)); }
    if (action === 'eat') { box(0.8, 0.04, 0.7, 0, 0.73, 0.62, angle, new THREE.Vector3(x, 0, z)); box(0.06, 0.72, 0.06, 0, 0.36, 0.62, angle, new THREE.Vector3(x, 0, z)); }
    if (action === 'lie' || action === 'read') { at.y = 0.375; const m = new THREE.Mesh(sunbed.build(2), tinted); m.position.set(x, 0, z); m.rotation.y = angle; props.add(m); }
    if (action === 'drive') { const m = new THREE.Mesh(buggy.build(2), tinted); m.position.set(x, 0, z); m.rotation.y = angle; props.add(m); at.add(new THREE.Vector3(...DRIVER_SEAT).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle)); }
    f.position.copy(at); figures.push(f); if (action === 'walk' || action === 'patrol') walkers.push(f);
    return f;
  };
  const advance = (seconds: number) => { for (let t = 0; t < seconds - 1e-6; t += 1 / 60) { for (const f of walkers) { f.position.x += Math.sin(f.angle) * f.speed / 60; f.position.z += Math.cos(f.angle) * f.speed / 60; } people.update(1 / 60); } };
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const paper = document.createElement('canvas'), pen = paper.getContext('2d')!;
  /** Draws the scene into one cell of the sheet. */
  const cell = async (col: number, row: number, w: number, h: number, eye: number[], target: number[], fov: number, label = '', detail?: number) => {
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = fov; camera.position.set(eye[0], eye[1], eye[2]); camera.lookAt(target[0], target[1], target[2]); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    people.force.detail = detail; people.update(0); renderer.render(scene, camera); await frame(); people.update(0); renderer.render(scene, camera);
    const picture = new Image(); picture.src = renderer.domElement.toDataURL('image/png'); await picture.decode(); pen.drawImage(picture, col * w, row * h);
    if (label) { pen.font = '15px sans-serif'; pen.fillStyle = '#000a'; pen.fillRect(col * w, row * h, pen.measureText(label).width + 12, 22); pen.fillStyle = '#fff'; pen.fillText(label, col * w + 6, row * h + 16); }
  };
  const start = (cols: number, rows: number, w: number, h: number) => { paper.width = cols * w; paper.height = rows * h; };
  const sheets: Record<string, (arg: string) => Promise<void>> = {
    /** Every role, both sexes, three people each. */
    async roles(arg) {
      const detail = arg ? Number(arg) : 2; start(6, 2, 400, 520); reset();
      for (const [r, role] of ROLES.entries()) for (const female of [false, true]) {
        reset(); for (let i = 0; i < 3; i++) put(r * 20 + i * 7 + (female ? 3 : 0) + 1, role, female, 'stand', (i - 1) * 0.72, 0, (1 - i) * 0.25); advance(1.5);
        await cell(r, +female, 400, 520, [0, 1.25, 7.6], [0, 0.88, 0], 22, `${role} ${female ? '女' : '男'}`, detail);
      }
    },
    /** Heads, close. */
    async faces() {
      start(6, 3, 360, 400); reset(); let n = 0;
      for (const female of [false, true]) for (let i = 0; i < 9; i++) {
        reset(); const role = ROLES[(i * 5 + (female ? 2 : 0)) % 6], f = put(i * 13 + 5 + (female ? 100 : 0), role, female, 'stand', 0, 0, (i % 3 - 1) * 0.45); advance(1.2);
        const h = people.inspect(f)!.look.scale * 1.56;
        await cell(n % 6, Math.floor(n / 6), 360, 400, [0, h + 0.03, 1.45], [0, h - 0.02, 0], 20, `${role} ${female ? '女' : '男'}`, 2); n++;
      }
    },
    /** One action over time: six moments, front and side. */
    async strip(arg) {
      const action = (arg || 'walk') as Action, n = 8, step = action === 'walk' ? 0.14 : ['wave'].includes(action) ? 0.1 : ['lie', 'sit', 'stand'].includes(action) ? 1.5 : 0.6;
      start(n, 2, 300, 420); reset();
      const f = put(11, WORKS[action] ?? 'guest', action === 'serve' || action === 'read' || action === 'eat', action, 0, 0, 0); advance(1.2);
      const flat = action === 'lie' || action === 'read', low = flat || ['sit', 'eat', 'drive'].includes(action);
      for (let i = 0; i < n; i++) {
        const p = f.position, y = low ? p.y + 0.3 : 0.86;
        await cell(i, 0, 300, 420, [p.x + 1.8, y + 0.5, p.z + 4.8], [p.x, y, p.z + (flat ? 0.1 : 0)], 24, i ? `${(i * step).toFixed(2)} s` : action, 2);
        await cell(i, 1, 300, 420, [p.x - 5.2, y + 0.2, p.z + 0.3], [p.x, y, p.z + 0.1], 24, '', 2);
        advance(step);
      }
    },
    /** All actions at one moment. */
    async actions(arg) {
      const t = Number(arg || 2.5); start(7, 2, 340, 460);
      for (const [i, action] of ACTIONS.entries()) {
        reset(); const f = put(31 + i * 3, WORKS[action] ?? 'guest', i % 2 === 1, action, 0, 0, 0); advance(t);
        const p = f.position, flat = action === 'lie' || action === 'read', low = flat || ['sit', 'eat', 'drive'].includes(action), y = low ? p.y + 0.3 : 0.9;
        await cell(i % 7, Math.floor(i / 7), 340, 460, [p.x + 2.3, y + 0.9, p.z + 3.8], [p.x, y, p.z + 0.1], 26, action, 2);
      }
    },
    /** The three levels of detail side by side, near and at the distance where each is used. */
    async lods() {
      start(6, 2, 320, 480);
      for (const [k, [role, female, action]] of ([['guest', true, 'stand'], ['chef', false, 'cook']] as [Role, boolean, Action][]).entries()) {
        reset(); const f = put(k ? 5 : 42, role, female, action, 0, 0, 0.3); advance(1.5);
        for (const detail of [2, 1, 0]) {
          await cell(2 - detail, k, 320, 480, [0.6, 1.3, 4.6], [0, 0.9, 0.1], 24, `detail ${detail} 近看`, detail);
          const d = [40, 12, 3][detail];
          await cell(5 - detail, k, 320, 480, [d * 0.13, 1.5, d], [0, 0.9, 0], (Math.atan(1.25 / d) * 360) / Math.PI * 0.42 * (d < 5 ? 2.2 : d < 20 ? 3.2 : 4), `detail ${detail}，${d} 米处的大小`, detail);
        }
        void f;
      }
    },
    /** Every way of wearing hair: front, three quarters, side and back at the finest detail, then the two coarser ones. */
    async hair() {
      const rows = [false, true].flatMap((female) => STYLES[female ? 'female' : 'male'].map((style, i) => ({ female, style, i })));
      start(6, rows.length, 300, 320); const all = [PART.hairShort, PART.hairLong, PART.hairBob, PART.hairBun, PART.hairTail, PART.cap, PART.toque, PART.straw, PART.glasses, PART.beard].reduce((m, q) => m | bit(q), 0);
      for (const [r, { female, style, i }] of rows.entries()) {
        reset(); const f = put(r * 3 + (female ? 100 : 5), i % 2 ? 'guest' : 'waiter', female, 'stand', 0, 0, 0), look = people.inspect(f)!.look;
        look.parts = (look.parts & ~all) | style.parts.reduce((m, q) => m | bit(q), 0); new THREE.Color([0x3a2618, 0x16110f, 0x9a7442, 0x5e4028][r % 4]).toArray(look.colours, 3); people.refresh(f); advance(1);
        const h = look.scale * 1.55, view = (a: number, d = 1.5) => [Math.sin(a) * d, h + 0.06, Math.cos(a) * d];
        for (const [c, a] of [0, 0.75, 1.57, 3.14].entries()) await cell(c, r, 300, 320, view(a), [0, h - 0.03, 0], 20, c ? '' : `${female ? '女' : '男'} ${i}: ${style.parts.join('+')}${style.tidy ? ' tidy' : ''}${style.flat ? ' flat' : ''}`, 2);
        await cell(4, r, 300, 320, view(0.5, 3.2), [0, h - 0.25, 0], 20, 'detail 1', 1); await cell(5, r, 300, 320, view(0.5, 6), [0, h - 0.5, 0], 20, 'detail 0', 0);
      }
    },
    /** A group as the game would show it, with shadows on the ground. */
    async group() {
      start(1, 1, 1600, 900); reset(); let n = 0;
      for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 1.5 + 0.9 * Math.sqrt(i) * 1.6, walking = i % 3 === 0; put(200 + i, ROLES[i % 6 === 0 ? 4 : 5], i % 2 === 0, walking ? 'walk' : i % 5 === 1 ? 'talk' : i % 7 === 2 ? 'wave' : 'stand', Math.cos(a) * r, -Math.sin(a) * r - 4, walking ? a : Math.PI - a + 1.5, 1 + (i % 4) * 0.25); n++; }
      advance(2.2); people.force.detail = undefined;
      await cell(0, 0, 1600, 900, [0.5, 1.65, 6], [0.3, 0.9, -3], 46, `${n} 人，按距离取精度`);
    },
  };
  Object.assign(window, { people, put, reset, advance, sheets, cell, start, THREE, camera, renderer,
    sheet: async (name: string, arg = '') => { await sheets[name](arg); return paper.toDataURL('image/jpeg', 0.9); },
    /** How far a foot slides over the ground while it stands on it, per second of walking, at several paces; and steps per minute. */
    slip: (action = 'walk', paces = [0.7, 1.0, 1.3, 1.7]) => paces.map((speed) => {
      reset(); const f = put(77, 'guest', false, action as 'walk', 0, 0, 0.4, speed), b = people.inspect(f)!.body, sc = people.inspect(f)!.look.scale, last = [[0, 0, 0], [0, 0, 0]]; camera.position.set(0, 1.5, 6); camera.lookAt(0, 1, 0); camera.updateMatrixWorld(); advance(1);
      let slid = 0, time = 0, steps = 0, phase = b.phase;
      for (let i = 0; i < 600; i++) {
        camera.position.set(f.position.x, 1.5, f.position.z + 6); camera.lookAt(f.position.x, 1, f.position.z); camera.updateMatrixWorld();
        advance(1 / 60); const c = Math.cos(f.angle), s = Math.sin(f.angle);
        for (const k of [0, 1]) {
          const x = b.soles[k * 3] * sc, y = b.soles[k * 3 + 1] * sc, z = b.soles[k * 3 + 2] * sc, wx = f.position.x + x * c + z * s, wz = f.position.z + z * c - x * s, down = y < 0.004;
          if (down && last[k][2]) { slid += Math.hypot(wx - last[k][0], wz - last[k][1]); time += 1 / 60; }
          last[k] = [wx, wz, down ? 1 : 0];
        }
        if (b.phase < phase) steps += 2; phase = b.phase;
      }
      return { speed, slidePerSecond: +(slid / Math.max(time, 1e-6)).toFixed(4), stepsPerMinute: steps * 6, step: +b.step.toFixed(3) };
    }),
    counts: () => [false, true].map((female) => [2, 1, 0].map((d) => { reset(); people.force.detail = d; put(1, 'guest', female, 'stand', 0, 0); camera.position.set(0, 1, 5); camera.lookAt(0, 1, 0); people.update(0); return people.painter.info.triangles; })) });
  const name = q.get('sheet');
  if (name) { await sheets[name](q.get('arg') ?? q.get('action') ?? ''); paper.style.cssText = 'position:fixed;left:0;top:0;max-width:100vw;max-height:100vh'; document.body.appendChild(paper); }
  Object.assign(window, { ready: true });
}
main().catch((e) => { Object.assign(window, { failed: String(e.stack ?? e) }); console.error(e); });
