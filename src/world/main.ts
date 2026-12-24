import * as THREE from 'three/webgpu';
import { startGame } from '../game';
import type { Film } from '../demo/film';
import type { Game } from '../game/game';
import { paintEarly } from '../game/fish/models';
import type { Host } from '../menu/boot';
import { Session, resume } from '../menu/session';
import { settings } from '../menu/store';
import { loadAssets } from './assets';
import { PassTimer } from './gputime';
import { useGrade } from './grade';
import { Input } from './input';
import { loadLayout } from './layout';
import { Walker, type Controller } from './player';
import { SoundPlayer } from './sound';
import { offline } from './offline';
import { TIERS, TIMES, chosen, type Tier } from './settings';
import { namedViews } from './views';
import { audit, driveTest, seaRoute, soundTest, seaLanternTest, venueTest, walkTest } from './walktest';
import { buildWorld } from './world';
import { t } from './language';

// Page options: ?tier=low|medium|high &view=<name> &layout=fixture &labels=0 &wind=0 &reflect=0..1 &msaa=1 &lod=1 &shadows=0 &ripples=0 &density=2.5,1.8,4
const q = new URLSearchParams(location.search);
const flag = (k: string, d: boolean) => (q.get(k) ?? (d ? '1' : '0')) === '1';
const bench = flag('bench', false);
const hud = document.getElementById('hud')!;

/** The first adapter request right after Chrome starts can return null. */
async function waitForAdapter() {
  for (let i = 0; i < 5; i++) {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (a) return a.info;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(t('此浏览器没有可用的 WebGPU', 'WebGPU is not available in this browser'));
}
const median = (v: number[], p = 0.5) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))];
/** Lets the page answer the mouse and draw itself between two long pieces of work. */
const breathe = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; requestAnimationFrame(() => c.port2.postMessage(0)); });
const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));
const BURST = 4;

/** Builds the island and starts the game. `host` is the page around it: the start page, or the plain cover of a page that leads straight into the game. */
export async function run(host: Host) {
  // where the player was, if this page was loaded again for other settings
  const back = resume(); chosen.tier = q.get('tier') ?? settings.tier; chosen.time = back?.time ?? settings.get('time');
  const tierName = chosen.tier as keyof typeof TIERS, timeName = chosen.time as keyof typeof TIMES;
  if (!TIERS[tierName] || !TIMES[timeName]) throw new Error(`unknown tier "${tierName}" or time "${timeName}"`);
  const tier: Tier = { ...TIERS[tierName] }, time = TIMES[timeName];
  if (q.has('reflect')) tier.reflect = Number(q.get('reflect'));
  if (q.has('lod')) tier.lod = Number(q.get('lod'));
  if (q.has('msaa')) tier.msaa = flag('msaa', false);
  const { layout, file } = await loadLayout(q.get('layout') === 'fixture');
  const plants = q.get('density')?.split(',').map(Number); // palms, trees and bushes per 100 m2 everywhere, for load tests
  if (plants?.length === 3) layout.density = [{ area: 'test', palms: plants[0], trees: plants[1], bushes: plants[2], points: layout.vegetation }];
  const assets = loadAssets(layout); if (!bench) void assets.then(() => paintEarly(), () => {}); // background threads begin with this while the graphics card is asked for
  const adapter = await waitForAdapter(); host.tell(t('正在堆起沙滩…', 'Heaping up the beach…'), 0.1);
  const renderer = new THREE.WebGPURenderer({ antialias: tier.msaa, powerPreference: 'high-performance', ...(offline.on ? { requiredLimits: { maxTextureDimension2D: 16384, maxBufferSize: 2 ** 31, maxStorageBufferBindingSize: 2 ** 30 } } : {}) } as ConstructorParameters<typeof THREE.WebGPURenderer>[0]);
  renderer.setPixelRatio(tier.pixelRatio); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMappingExposure = time.exposure;
  renderer.shadowMap.enabled = flag('shadows', true);
  renderer.info.autoReset = false;
  document.body.appendChild(renderer.domElement);
  await renderer.init(); useGrade(renderer);
  if (!(renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('fell back to WebGL');
  let deviceError = '';
  (renderer.backend as unknown as { device: GPUDevice }).device.addEventListener('uncapturederror', (e) => { deviceError ||= e.error.message; });

  const world = await buildWorld(renderer, layout, { tier, time, timeName, assets, step: async (done) => { host.tell(done < 0.5 ? t('正在堆起沙滩…', 'Heaping up the beach…') : done < 0.8 ? t('正在搭好木屋…', 'Building the villas…') : t('正在种下椰树…', 'Planting the palms…'), 0.1 + done * 0.5); await breathe(); }, wind: flag('wind', true), labels: flag('labels', !bench), ripples: Number(q.get('ripples') ?? 1), surface: q.get('surface') === 'off' ? -1 : undefined });
  host.tell(t('正在调好光线和海浪…', 'Tuning the light and the surf…'), 0.62); await nextFrame();
  const views = namedViews(world.placed), names = Object.keys(views);
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 9000);
  camera.layers.enableAll();

  const lens = (fov: number) => {
    // detail distances are meant for a 60 degree lens; `zoom` tells them how much a longer lens magnifies
    camera.zoom = Math.tan(Math.PI / 6) / Math.tan((fov * Math.PI) / 360); camera.fov = 60; camera.updateProjectionMatrix();
  };
  // where each view really stands: on the floor, and out of whatever has been planted or built at that spot
  const spots = new Map<string, THREE.Vector3>();
  const standing = (name: string) => {
    const known = name === 'free' ? undefined : spots.get(name); if (known) return known;
    const v = views[name], eye = new THREE.Vector3(...v.eye), p = new THREE.Vector3();
    if (v.land) {
      const floor = (x: number, z: number) => Math.max(world.physics.floor(x, z, v.eye[1]), -1.2), y = floor(eye.x, eye.z);
      for (let i = 0; i < 120; i++) {
        const x = v.eye[0] + Math.cos(i * 2.4) * 0.3 * Math.sqrt(i), z = v.eye[2] + Math.sin(i * 2.4) * 0.3 * Math.sqrt(i);
        if (Math.abs(floor(x, z) - y) > 0.2 || world.physics.trunkWithin(x, z, 1.5) || world.physics.push(p.set(x, floor(x, z), z), 0.46, 1.78, 0.5, true) > 0.01) continue;
        eye.set(x, 0, z); break;
      }
      eye.y = floor(eye.x, eye.z) + 1.65;
    }
    spots.set(name, eye); return eye;
  };
  const aim = (name: string, sweep = 0) => {
    const v = views[name];
    camera.position.copy(standing(name));
    camera.up.set(0, 1, 0); if (name === 'aerial_top') camera.up.set(0, 0, -1);
    camera.lookAt(v.target[0], v.land ? camera.position.y + v.target[1] - v.eye[1] : v.target[1], v.target[2]);
    lens(v.fov ?? 60);
    if (sweep) camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), (sweep * (v.fov ?? 60)) / 60);
  };

  const timer = new PassTimer(renderer); let body: Walker | undefined;
  const frame = (whole = false) => {
    if (world.den) {
      if (camera.near !== 0.1) { camera.near = 0.1; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
      const t = performance.now(); world.light.under.value = 0; world.light.pool.value = -999; renderer.toneMappingExposure = world.time.exposure; renderer.info.reset(); timer.begin();
      if (!game?.isolated) { world.torches.update(camera.position); world.torches.finish(); }
      world.den();
      const gpu = timer.end(); return { cpu: performance.now() - t, gpu };
    }
    // a near plane that grows with the height above ground keeps depth precise in aerial views
    const near = THREE.MathUtils.clamp((camera.position.y - 8) * 0.12, 0.1, 40);
    if (Math.abs(near - camera.near) > 0.02 * camera.near) { camera.near = near; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    const pool = world.physics.basin(camera.position.x, camera.position.y, camera.position.z), under = pool ? camera.position.y < pool.level : world.water.under(camera); world.light.under.value = under ? 1 : 0; world.light.pool.value = pool ? pool.level : -999; world.ground.dive(under && !pool);
    world.water.prepare(camera);
    const t = performance.now();
    renderer.toneMappingExposure = world.time.exposure * world.gain * world.rooms.update(renderer, camera.position, body);
    world.details.update(camera.position);
    renderer.info.reset(); // counts of exactly this frame, mirror and shadows included
    timer.begin();
    world.torches.update(camera.position);
    world.light.shadows.follow(renderer, camera.position, whole);
    world.torches.finish();
    world.plantCull.update(camera);
    renderer.render(world.scene, camera);
    const gpu = timer.end();
    return { cpu: performance.now() - t, gpu };
  };

  /** Lets objects near the camera load and fade in. */
  const settle = async () => { for (let i = 0, calm = 0; i < 600 && calm < 20; i++) { await nextFrame(); frame(); calm = world.details.idle ? calm + 1 : 0; } };
  const measure = async (name: string, frames: number) => {
    aim(name);
    for (let i = 0; i < 40; i++) { await nextFrame(); frame(); }
    await settle();
    const cpu: number[] = [], gpu: number[] = [], busy: number[] = [], pending: Promise<void>[] = [];
    let triangles = 0, calls = 0;
    const mirror = { ...world.water.info }, start = performance.now();
    for (let i = 0; i < frames; i++) {
      if (i % 8 === 0) await nextFrame(); // see src/spike/main.ts: presenting every frame lets the GPU idle
      aim(name, 0.15 * Math.sin((i / frames) * Math.PI * 2));
      for (let k = 0; k < BURST; k++) { const g = frame(); cpu.push(g.cpu); pending.push(g.gpu.then((r) => { if (r) { gpu.push(r.span); busy.push(r.busy); } })); }
      calls = renderer.info.render.drawCalls; triangles = renderer.info.render.triangles;
      if (pending.length > BURST) await pending[pending.length - BURST - 1];
    }
    await Promise.all(pending);
    const wall = (performance.now() - start) / (frames * BURST), drawn = world.water.info.drawn - mirror.drawn;
    return { view: name, frames: gpu.length, gpu: median(gpu), busy: median(busy), busyP10: median(busy, 0.1), busyP90: median(busy, 0.9), gpuP10: median(gpu, 0.1), gpuP95: median(gpu, 0.95), cpu: median(cpu), cpuP95: median(cpu, 0.95), wall, calls, triangles, mirror: drawn / (frames * BURST) };
  };

  Object.assign(window, {
    island: {
      options: { tier: tierName, time: timeName, ...tier, layout: file, density: q.get('density') ?? 'layout' }, views: names, adapter: { vendor: adapter.vendor, architecture: adapter.architecture, fallback: adapter.isFallbackAdapter },
      instancedTriangles: world.fullTriangles, times: world.times, counts: world.counts, missing: world.missing, measure, error: () => deviceError, world, camera, renderer,
      show: async (name: string) => { aim(name); for (let i = 0; i < 30; i++) { await nextFrame(); frame(); } },
      // headless Chrome does not composite the WebGPU canvas into screenshots, so read it in the task that drew it
      shot: async (name: string) => { aim(name); for (let i = 0; i < 12; i++) { await nextFrame(); frame(); } await settle(); return renderer.domElement.toDataURL('image/png'); },
      shotAt: async (eye: number[], target: number[], fov = 60) => {
        views.free = { eye: eye as [number, number, number], target: target as [number, number, number], fov };
        aim('free'); for (let i = 0; i < 12; i++) { await nextFrame(); frame(); } await settle(); return renderer.domElement.toDataURL('image/png');
      },
      /**
       * Cost of renewing the sharp shadow map while walking. `whole`: all in one frame; `slice`: the frames that draw a part
       * of it, against the `still` frames between them.
       */
      shadowCost: async (name: string) => {
        aim(name); for (let i = 0; i < 40; i++) { await nextFrame(); frame(); }
        const { shadows } = world.light, still: number[] = [], slice: number[] = [], whole_: number[] = [], cpu: number[] = [], maps = shadows.info.maps, from = camera.position.clone(), step = new THREE.Vector3(); camera.getWorldDirection(step).setY(0).setLength(tier.nearRange * 0.26);
        const pending: Promise<unknown>[] = [];
        let turn = 0;
        const run = async (n: number, list: () => number[], whole = false) => { // in bursts, like measure()
          for (let k = 0; k < n; k++) {
            if (turn++ % BURST === 0) await nextFrame();
            const f = frame(whole), v = list(); if (v === slice) cpu.push(f.cpu); pending.push(f.gpu.then((r) => { if (r) v.push(r.busy); }));
            if (pending.length > BURST) await pending[pending.length - BURST - 1];
          }
        };
        for (let i = 0; i < 12; i++) {
          camera.position.copy(from).addScaledVector(step, i % 2 ? 0 : 1);
          let n = shadows.info.slices, last = still;
          for (let k = 0; k < 60 && (k < 1 || last === slice); k++) await run(1, () => (last = shadows.info.slices > n ? (n = shadows.info.slices, slice) : still));
          for (; shadows.busy; await run(1, () => still));
          await run(24, () => still); await run(4, () => whole_, true);
        }
        await Promise.all(pending);
        const show = (v: number[]) => v.length ? [median(v, 0.1), median(v), median(v, 0.9)].map((x) => +x.toFixed(2)) : [];
        return { still: show(still), slice: show(slice), whole: show(whole_), sliceCpu: show(cpu), framesPerMap: +(slice.length / Math.max(1, shadows.info.maps - maps)).toFixed(1), plan: shadows.plan(camera.position) };
      },
      /**
       * Walks in a straight line at 2.4 m/s, looking at `target`. Returns pictures from the way (`shots` > 0) or the frame
       * times. Points are local to a building.
       */
      approach: async (id: string, from: number[], to: number[], target: number[], shots = 0) => {
        const m = world.placed.find((p) => p.item.id === id)!.matrix, [a, b, c] = [from, to, target].map((p) => new THREE.Vector3(...(p as [number, number, number])).applyMatrix4(m));
        const length = a.distanceTo(b), frames = Math.ceil((length / 2.4) * 60), pictures: { distance: number; url: string }[] = [], cpu: number[] = [], gpu: number[] = [], pending: Promise<unknown>[] = [], meshes: number[] = [];
        for (let i = -30; i <= frames; i++) {
          await nextFrame();
          camera.position.lerpVectors(a, b, Math.max(0, i) / frames); camera.position.y = world.physics.floor(camera.position.x, camera.position.z, a.y) + 1.65; camera.up.set(0, 1, 0); camera.lookAt(c); lens(60);
          const f = frame(); if (i < 0) continue;
          cpu.push(f.cpu); pending.push(f.gpu.then((r) => { if (r) gpu.push(r.busy); })); meshes.push(world.details.info.meshes);
          if (shots && i % Math.floor(frames / (shots - 1)) === 0) pictures.push({ distance: camera.position.distanceTo(c), url: renderer.domElement.toDataURL('image/jpeg', 0.9) });
        }
        await Promise.all(pending); const x = (v: number) => +v.toFixed(2), worst = cpu.indexOf(Math.max(...cpu));
        return { metres: x(length), frames, cpu: [median(cpu), median(cpu, 0.99), Math.max(...cpu)].map(x), worstFrame: worst, gpu: [median(gpu), median(gpu, 0.99), Math.max(...gpu)].map(x), slowestBuild: x(world.details.info.slowestMs), meshesEverySecond: meshes.filter((_, i) => i % 60 === 0), pictures };
      },
      /** GPU and CPU time with and without the small objects, in alternating bursts. */
      detailCost: async (name: string) => {
        aim(name); await settle(); const on: number[] = [], off: number[] = [], cpuOn: number[] = [], cpuOff: number[] = [], pending: Promise<unknown>[] = [], d = world.details, { updateMs, buildMs, slowestMs, ...counts } = { ...d.info };
        for (let i = 0; i < 480; i++) {
          if (i % BURST === 0) await nextFrame();
          const with_ = i % 24 < 12; d.group.visible = d.enabled = with_;
          const f = frame(); (with_ ? cpuOn : cpuOff).push(f.cpu); pending.push(f.gpu.then((r) => { if (r) (with_ ? on : off).push(r.busy); }));
          if (pending.length > BURST) await pending[pending.length - BURST - 1];
        }
        d.enabled = true; await Promise.all(pending); const x = (v: number) => +v.toFixed(3);
        return { ...counts, gpuOn: x(median(on)), gpuOff: x(median(off)), cpuOn: x(median(cpuOn)), cpuOff: x(median(cpuOff)), updateMs: x(updateMs), buildMs: x(buildMs), slowestMs: x(slowestMs), problems: [...d.problems] };
      },
      position: () => camera.position.toArray(), memory: () => ({ ...renderer.info.memory }),
      floor: (x: number, z: number, y: number) => world.physics.floor(x, z, y),
      walkTest: () => { aim('arrival_jetty'); const p = camera.position.clone(); p.y -= 1.65; return { ...walkTest(world.physics, world.placed, p), drive: driveTest(world.physics, layout), venues: venueTest(world.physics, layout, world.placed), audit: audit(world.placed), sea_lantern: seaLanternTest(world.physics, layout, world.placed), sound: soundTest(world.physics, layout, world.placed, world.sound) }; },
    },
  });

  // let shaders compile and draw the first shadow maps
  aim('aerial_top');
  const warmed = world.details.warm();
  for (let i = 0; i < 4; i++) { await nextFrame(); frame(); }
  warmed(); world.details.enabled = flag('details', true);
  const look = () => {
    const retired: THREE.CubeRenderTarget[] = [], still = world.water.info.still, position = camera.position.clone();
    world.water.info.still = true;
    try {
      for (const r of world.rooms.list) r.look(renderer, world.scene, (eye) => {
        camera.position.copy(eye); camera.updateMatrixWorld(); world.water.prepare(camera);
      }, retired);
    } finally {
      world.water.info.still = still; camera.position.copy(position); camera.updateMatrixWorld();
      // Other rooms can still sample the previous pictures during this batch.
      for (const target of retired) target.dispose();
    }
  };
  // draw every detail level once: sending its data to the GPU on first use would stop a walking player for up to 0.2 s
  const lods: THREE.LOD[] = [], meshes: THREE.Mesh[] = []; for (const g of [world.scenery, world.movable]) g.traverse((o) => { if (o instanceof THREE.LOD) lods.push(o); if (o instanceof THREE.Mesh && o.frustumCulled) meshes.push(o); });
  for (const l of lods) l.autoUpdate = false; for (const m of meshes) m.frustumCulled = false;
  for (let i = 0; i < 3; i++) { for (const l of lods) l.levels.forEach((v, k) => { v.object.visible = k === i; }); await nextFrame(); frame(); }
  for (const l of lods) { l.autoUpdate = true; for (const v of l.levels) v.object.visible = true; } for (const m of meshes) m.frustumCulled = true;
  for (const n of ['grove', 'villa_deck']) { aim(n); for (let i = 0; i < 8; i++) { await nextFrame(); frame(); } }
  world.rooms.raidMode(false);
  look();
  if (!bench) world.rooms.raidMode(true); // the raid surveys the original doors during game setup
  /** Changes the time of day in place; the frames it takes are hidden by whoever calls it. */
  let relit = 0;
  world.onTime((_, name) => {
    // the shadow maps from the new sun, then what the polished surfaces of the rooms mirror
    const t = performance.now(), eye = camera.position.clone(), turn = camera.quaternion.clone();
    frame(true); look(); camera.position.copy(eye); camera.quaternion.copy(turn); camera.updateMatrixWorld();
    (window as unknown as { island: { options: { time: string } } }).island.options.time = name; relit = performance.now() - t;
  });
  /** Changes the time of day in place and tells how many milliseconds it took; the game hides them behind a dark screen. */
  const setTime = async (name: string) => { const ms = world.retime(name) + relit; await nextFrame(); frame(); return ms; };
  Object.assign((window as unknown as { island: object }).island, { setTime });
  if (bench) Object.assign(window, { ready: true });
  console.info('island', file, world.counts, world.times, 'missing assets:', world.missing);
  if (bench) { hud.remove(); host.lift(); return; }

  // Input fills an intent, a controller moves a body, and the camera follows its eye.
  const walker = new Walker(world.physics); let game: Game | null = null;
  walker.sea = world.sound.sea = world.water.surface; body = walker;
  const still = { forward: 0, right: 0, up: 0 };
  let current = q.get('view') ?? 'arrival_jetty';
  const jump = (n: string) => {
    current = n; aim(n);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    input.intent.yaw = e.y; input.intent.pitch = e.x; camera.up.set(0, 1, 0);
    if (game) game.vehicle = null;
    walker.place(camera.position, !!views[n].land);
  };
  // ?sound=0 leaves the sound out
  const sound = flag('sound', true) ? new SoundPlayer() : null; if (sound) { world.sound.play = sound.play; world.water.surface.onBreak(sound.waveBreak); }
  let session: Session | null = null;
  // the film (src/demo) is loaded when somebody wants to see it: key P, or ?demo=1; ?demo=<shot> starts there
  let film: Film | null = null, asked = false;
  const roll = async (from = 0) => { if (asked || !game) return; asked = true; try { film ??= new (await import('../demo/film')).Film(game, sound); film.start(from); Object.assign((window as unknown as { island: object }).island, { film }); } finally { asked = false; } };
  const input = new Input(renderer.domElement, (code, down) => {
    if (film?.key(code, down)) return;
    if ((!film?.playing && game?.key(code, down)) || !down || session?.soundKey(code)) return;
    if (code === 'Escape') session?.escape();
    if (code === 'KeyP') void roll();
    if (code === 'KeyF') { if (settings.get('fly') || walker.mode === 'fly') { walker.toggleFly(); lens(60); } else game?.setHint('fly', t('飞行可在“设置 · 开挂”里打开', 'Flying can be switched on under ‘Settings · Cheats’'), { seconds: 3 }); }
    const n = names[['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'].indexOf(code)]; if (n && settings.get('fly')) jump(n);
  });
  jump(views[current] ? current : names[0]);
  Object.assign((window as unknown as { island: object }).island, { walker, jump, input, sound, seaRoute: () => seaRoute(world.physics, layout, walker.feet) });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  const help = t(`点击画面后用鼠标看，WASD 移动，Shift 加速，空格跳 / 上浮，X 游泳，C 下潜，E 互动，G 拿出 / 收起吃喝，T 换时段，V 手电筒，F 飞行（空格升，C 降），N 镜头起伏，Esc 菜单，1-9、0 切换机位，P 看短片，M 静音，-/= 调音量`, `Click the picture, then look with the mouse. WASD move, Shift faster, Space jump / surface, X swim, C dive, E interact, G take out / put away food and drink, T time of day, V torch, F fly (Space up, C down), N head bob, Esc menu, 1-9 and 0 viewpoints, P film, M mute, -/= volume`);
  // ?fps=60: every frame counts as 1/60 s however long it takes, so that automatic tests run faster than life and always alike
  const fixed = Number(q.get('fps') ?? 0), stats = { cpu: 0, gpu: 0, frames: 0 }; Object.assign((window as unknown as { island: object }).island, { stats });
  let last = performance.now(), gpuMs = 0, cpuMs = 0, shown = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now(); if (!game || (session && !session.due(now))) return; // while things are still being loaded nobody sees the picture
    const dt = fixed ? 1 / fixed : Math.min(0.1, (now - last) / 1000); last = now;
    const halted = !!session?.halted, want = film?.playing ? film.frame(dt) : session?.want(dt) ?? input.read(); if (!want) return; // the film is halted: the last picture stays
    let controller: Controller = game?.controller ?? walker;
    const pace = controller === walker ? (game?.pace ?? 1) * (game?.breath ?? 1) : 1; // gameplay can slow the walker down, for example in the water
    if (!halted) controller.update(dt, game?.busy ? { ...want, ...still } : pace !== 1 ? { ...want, forward: want.forward * pace, right: want.right * pace } : want); if (!halted) game?.update(dt);
    controller = game?.controller ?? walker; // getting in or out changes it
    camera.position.copy(controller.eye); if (controller.view) camera.quaternion.copy(controller.view); else camera.rotation.set(input.intent.pitch, input.intent.yaw, 0, 'YXZ');
    if (game && controller === walker) { camera.position.copy(game.hands.eye); camera.quaternion.copy(game.hands.view); } // with the slight movement of the steps, see game/hands/gait.ts
    session?.look();
    if (game.isolated) sound?.update(game.isolated.audio);
    else { world.sound.update(dt, { feet: controller.feet ?? walker.feet, eye: controller.eye, mode: controller.mode, pool: controller === walker ? walker.pool : null }, camera); sound?.update(world.sound.state); }
    const f = frame();
    stats.cpu = f.cpu; stats.frames++; cpuMs += (f.cpu - cpuMs) * 0.05; void f.gpu.then((r) => { if (r) { stats.gpu = r.busy; session?.measured(r.busy); } if (r) gpuMs += (r.busy - gpuMs) * 0.05; });
    if (now - shown > 250 && hud.style.display !== 'none') {
      shown = now; const p = controller.eye;
      hud.textContent = `${tierName}  ${current}  ${controller.mode}  ${sound?.label ?? ''}  x ${p.x.toFixed(1)} y ${p.y.toFixed(1)} z ${p.z.toFixed(1)}\nGPU ${gpuMs.toFixed(2)} ms  CPU ${cpuMs.toFixed(2)} ms  draw ${renderer.info.render.drawCalls}\n${names.map((n, i) => `${'1234567890'[i] ?? '·'} ${n}`).join('  ')}\n${help}`;
    }
  });
  sound?.load();
  game = await startGame({ renderer, scene: world.scene, camera, world, walker, input }, async (done) => { host.tell(t('岛上的人和鱼正在就位…', 'People and fish are taking their places…'), 0.75 + done * 0.22); await nextFrame(); });
  Object.assign((window as unknown as { island: object }).island, { game });
  const s = new Session({ renderer, camera, world, walker, input, sound, hud, tier, tierName, lens, setTime, filming: () => !!film?.playing }, host.menu); s.game = game; await s.begin(back, host.plain); session = s;
  Object.assign((window as unknown as { island: object }).island, { session, settings });
  // the first frames with people, birds and fish still compile their shaders
  for (let i = 0; i < 20; i++) await nextFrame();
  Object.assign(window, { ready: true }); if (q.has('demo')) await roll(Math.max(0, Number(q.get('demo')) - 1 || 0)); host.lift(); const chosenStart = host.menu.ready(s); if (chosenStart === 'raid') s.raid(); else if (chosenStart) s.enter();
}
