import * as THREE from 'three/webgpu';

export interface GpuTime { /** From the start of the first pass to the end of the last one, waits for the CPU included. */ span: number; /** Time in which the GPU really worked on this frame. */ busy: number }
interface Timer { begin: bigint | null; finish: bigint | null }

/**
 * THREE.GPUTimer reports the span only. A frame is submitted pass by pass, so when the GPU is faster than the CPU that span
 * is mostly the time in which the CPU records the next pass. This one also adds up the passes themselves.
 */
export class PassTimer {
  private timer: THREE.GPUTimer;
  constructor(renderer: THREE.WebGPURenderer) { this.timer = new THREE.GPUTimer(renderer); }
  private passes: [bigint, bigint][] = [];

  begin() {
    this.timer.begin();
    const passes: [bigint, bigint][] = (this.passes = []), m = (this.timer as unknown as { _measurement: Timer | null })._measurement; let start = 0n;
    // the pool compares each pass with `begin` and `finish`; when they always read null, it hands over every pass
    if (m) Object.defineProperties(m, { begin: { get: () => null, set: (v: bigint) => { start = v; } }, finish: { get: () => null, set: (v: bigint) => { passes.push([start, v]); } } });
  }

  async end(): Promise<GpuTime | null> {
    const passes = this.passes, r = await this.timer.end();
    if (!r || !passes.length) return null;
    passes.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    let busy = 0n, until = passes[0][0];
    for (const [a, b] of passes) { const from = a > until ? a : until; if (b > from) { busy += b - from; until = b; } }
    return { span: Number(until - passes[0][0]) / 1e6, busy: Number(busy) / 1e6 };
  }
}
