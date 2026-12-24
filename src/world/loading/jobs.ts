import type { StaffPlan } from '../layout';
import * as THREE from 'three/webgpu';

/** What the helpers can do: build the three detail levels of a model, or paint the picture of a species of fish. */
export type Job = { kind: 'asset'; name: string; staff?: StaffPlan } | { kind: 'fish'; index: number };
interface Packed { index: Uint16Array | Uint32Array | null; attributes: { name: string; size: number; normalized: boolean; array: Float32Array }[] }

/**
 * A few background threads that build models while the page itself works out the terrain. They end once nothing has been asked
 * of them for a while. Whoever asks must be able to do the work himself: a browser may refuse to start them.
 */
const MOST = 6;
interface Task { done(v: unknown): void; fail(e: Error): void }
interface Helper { worker: Worker; tasks: Map<number, Task> }
let team: Helper[] = [], count = 0, bye = 0, broken = false;

function hire() {
  const h: Helper = { worker: new Worker(new URL('./job.worker.ts', import.meta.url), { type: 'module' }), tasks: new Map() };
  h.worker.onmessage = ({ data: { id, result, error } }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const t = h.tasks.get(id); h.tasks.delete(id); if (error) t?.fail(new Error(error)); else t?.done(result);
    clearTimeout(bye); bye = window.setTimeout(() => { if (team.every((q) => !q.tasks.size)) { for (const q of team) q.worker.terminate(); team = []; } }, 20000);
  };
  h.worker.onerror = (e) => { broken = true; for (const t of h.tasks.values()) t.fail(new Error(e.message || 'the helper has stopped')); h.tasks.clear(); };
  team.push(h); return h;
}

/** Everything is handed out at once: a helper that had to ask for its next piece would wait until the page has a moment to answer. */
export function ask<T>(job: Job): Promise<T> {
  return new Promise((done, fail) => {
    if (broken || typeof Worker === 'undefined') { fail(new Error('no helpers')); return; }
    let h = team.reduce<Helper | null>((a, b) => (!a || b.tasks.size < a.tasks.size ? b : a), null);
    try { if (!h || (h.tasks.size && team.length < Math.min(MOST, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)))) h = hire(); } catch (e) { broken = true; fail(e as Error); return; }
    const id = count++; h.tasks.set(id, { done: done as (v: unknown) => void, fail }); h.worker.postMessage({ id, job });
  });
}

export async function buildElsewhere(name: string, staff?: StaffPlan) {
  return (await ask<Packed[]>({ kind: 'asset', name, staff })).map((p) => {
    const g = new THREE.BufferGeometry(); if (p.index) g.setIndex(new THREE.BufferAttribute(p.index, 1));
    for (const a of p.attributes) g.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.size, a.normalized)); return g;
  });
}
