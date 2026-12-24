import * as THREE from 'three/webgpu';
import { buildWorld, type Mode, type Options } from './world';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => Number(q.get(k) ?? d);
const flag = (k: string, d: boolean) => (q.get(k) ?? (d ? '1' : '0')) === '1';
const options: Options = {
  mode: (q.get('mode') ?? 'chunk') as Mode,
  palms: num('palms', 1500), bushes: num('bushes', 6000), villas: num('villas', 40),
  reflect: num('reflect', 0.5), reflectBushes: flag('reflectBushes', false),
  shadows: flag('shadows', true), wind: flag('wind', true), occlusion: flag('occlusion', true),
};
const bench = flag('bench', false);
const hud = document.getElementById('hud')!;

// Fixed views, [position, target]. Benchmarks sweep each one slightly so culling has to work every frame.
export const VIEWS: Record<string, [number[], number[]]> = {
  beach: [[-120, 2.6, 52], [40, 4, 60]],
  jetty: [[-150, 3.5, 118], [40, 3, 158]],
  deck: [[-55, 3.6, 185], [-35, 0, 230]],
  grove: [[-40, 3.2, 0], [80, 4, 5]],
  lagoon: [[60, 1.6, 100], [-60, 6, 20]],
  aerial: [[330, 140, 330], [0, 0, 60]],
};

/** The first adapter request right after Chrome starts can return null. */
async function waitForAdapter() {
  for (let i = 0; i < 5; i++) {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (a) return a.info;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('此浏览器没有可用的 WebGPU');
}

const median = (v: number[], p = 0.5) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))];
const BURST = 4;
const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

async function main() {
  const adapter = await waitForAdapter();
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = options.shadows;
  document.body.appendChild(renderer.domElement);
  await renderer.init();
  if (!(renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('fell back to WebGL');
  let deviceError = '';
  (renderer.backend as unknown as { device: GPUDevice }).device.addEventListener('uncapturederror', (e) => { deviceError ||= e.error.message; });

  const world = buildWorld(renderer, options);
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 3000);
  world.prepareCamera(camera);
  const aim = (name: string, sweep: number) => {
    const [p, t] = VIEWS[name];
    camera.position.set(p[0], p[1], p[2]);
    camera.lookAt(t[0], t[1], t[2]);
    camera.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), sweep);
  };

  const timer = new THREE.GPUTimer(renderer);
  let shadowFrames = 0;
  const frame = () => {
    // static world: draw the shadow map while assets settle, then keep it
    if (options.shadows && shadowFrames++ > 90) world.sun.shadow.autoUpdate = false;
    const t = performance.now();
    timer.begin();
    renderer.render(world.scene, camera);
    const gpu = timer.end();
    return { cpu: performance.now() - t, gpu };
  };

  const measure = async (name: string, frames: number) => {
    aim(name, 0);
    for (let i = 0; i < 40; i++) { await nextFrame(); frame(); }
    const cpu: number[] = [], gpu: number[] = [], pending: Promise<void>[] = [];
    let triangles = 0, calls = 0;
    const start = performance.now();
    for (let i = 0; i < frames; i++) {
      // presenting the canvas on every frame leaves the GPU idle for about 10 ms in headless Chrome
      if (i % 8 === 0) await nextFrame();
      aim(name, 0.15 * Math.sin((i / frames) * Math.PI * 2));
      // several frames per tick keep the GPU loaded, so it holds its clocks and the timings are comparable
      for (let k = 0; k < BURST - 1; k++) { const g = frame(); cpu.push(g.cpu); pending.push(g.gpu.then((r) => { if (r) gpu.push(r.delta); })); }
      const f = frame();
      cpu.push(f.cpu);
      calls = renderer.info.render.drawCalls; triangles = renderer.info.render.triangles;
      pending.push(f.gpu.then((r) => { if (r) gpu.push(r.delta); }));
      // keep the GPU busy without letting the queue grow
      if (pending.length > BURST) await pending[pending.length - BURST - 1];
    }
    await Promise.all(pending);
    const wall = (performance.now() - start) / (frames * BURST);
    aim(name, 0); await nextFrame(); frame();
    return {
      view: name, frames: gpu.length, gpu: median(gpu), gpuP95: median(gpu, 0.95), cpu: median(cpu), cpuP95: median(cpu, 0.95), wall,
      calls, triangles, meshlet: world.meshlet ? { ...world.meshlet.info } : null,
    };
  };

  Object.assign(window, {
    spike: { options, views: Object.keys(VIEWS), adapter: { vendor: adapter.vendor, architecture: adapter.architecture, fallback: adapter.isFallbackAdapter },
      instancedTriangles: world.instancedTriangles, measure, error: () => deviceError,
      show: async (name: string) => { aim(name, 0); for (let i = 0; i < 30; i++) { await nextFrame(); frame(); } },
      // headless Chrome does not composite the WebGPU canvas into screenshots, so read it in the task that drew it
      shot: async (name: string) => { aim(name, 0); for (let i = 0; i < 10; i++) { await nextFrame(); frame(); } return renderer.domElement.toDataURL('image/png'); },
      position: () => camera.position.toArray(),
      memory: () => ({ ...renderer.info.memory }) },
  });

  // let geometry processing, impostor baking and shader compilation finish
  aim('aerial', 0);
  for (let i = 0; i < 100; i++) { await nextFrame(); frame(); }
  Object.assign(window, { ready: true });
  if (bench) { hud.remove(); return; }

  const names = Object.keys(VIEWS);
  let current = q.get('view') ?? 'jetty', yaw = 0, pitch = 0;
  const keys = new Set<string>();
  const jump = (n: string) => { current = n; aim(n, 0); const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); yaw = e.y; pitch = e.x; };
  jump(current);
  addEventListener('keydown', (e) => { keys.add(e.code); const i = Number(e.key) - 1; if (names[i]) jump(names[i]); });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  renderer.domElement.addEventListener('click', () => renderer.domElement.requestPointerLock());
  addEventListener('mousemove', (e) => { if (document.pointerLockElement) { yaw -= e.movementX * 0.002; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.002)); } });
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  let last = performance.now(), gpuMs = 0, cpuMs = 0, shown = 0;
  renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    const speed = (keys.has('ShiftLeft') ? 30 : 6) * dt;
    camera.translateX((Number(keys.has('KeyD')) - Number(keys.has('KeyA'))) * speed);
    camera.translateZ((Number(keys.has('KeyS')) - Number(keys.has('KeyW'))) * speed);
    camera.position.y = Math.max(camera.position.y, 0.4);
    const f = frame();
    cpuMs += (f.cpu - cpuMs) * 0.05;
    void f.gpu.then((r) => { if (r) gpuMs += (r.delta - gpuMs) * 0.05; });
    if (now - shown > 250) { shown = now; hud.textContent = `${options.mode}  ${current}\nGPU ${gpuMs.toFixed(2)} ms  CPU ${cpuMs.toFixed(2)} ms  draw ${renderer.info.render.drawCalls}\n点击画面后用鼠标看，WASD 移动，Shift 加速，1-6 切换机位`; }
  });
}

main().catch((e) => { hud.textContent = String(e.message ?? e); Object.assign(window, { failed: String(e.stack ?? e) }); });
