// data/layout.json: types, loading and validation. The schema is described in docs/architecture.md.
export type P2 = [number, number];
export interface StaffPlan {
  footprint: [number, number]; bays: number;
  kind: 'quarters' | 'kitchen' | 'workshop' | 'shed' | 'store' | 'canteen' | 'office';
}
export interface Item {
  staff?: StaffPlan;
  id: string; asset: string; x: number; z: number; angle: number; scale?: [number, number, number];
  source: string; note?: string;
  /** Building the player will be able to enter; it uses `<asset>_open` once that file exists. */
  hero?: boolean;
}
export interface Pier { id: string; points: P2[]; width: number; rail: boolean; y: number; drivable?: boolean }
export interface Path { id: string; points: P2[]; width: number; surface: 'sand' | 'paved'; drivable?: boolean }
export interface Breakwater { points: P2[]; width: number; height: number }
export interface Density { area: string; palms: number; trees: number; bushes: number; points: P2[] }
export interface Layout {
  shoreline: P2[]; vegetation: P2[]; reefEdge: P2[];
  lagoon: { points: P2[]; depth: number }[];
  clearings: { id: string; points: P2[] }[];
  buildings: Item[]; props: Item[]; piers: Pier[]; paths: Path[]; breakwaters: Breakwater[]; density: Density[];
  places: { id: string; name: string; x: number; z: number; confidence: string; evidence: string }[];
}

/** Throws one error that lists every bad entry. Unknown fields are ignored, because the schema still grows. */
export function validate(raw: unknown, file: string): Layout {
  const bad: string[] = [];
  const show = (v: unknown) => JSON.stringify(v)?.slice(0, 60) ?? 'undefined';
  const fail = (where: string, what: string) => { bad.push(`${where}: ${what}`); };
  const num = (v: unknown, where: string, min = -1e5, max = 1e5) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(where, `expected a number in ${min}..${max}, got ${show(v)}`);
  };
  const points = (v: unknown, where: string, least: number) => {
    if (!Array.isArray(v) || v.length < least) return fail(where, `expected at least ${least} [x, z] points, got ${Array.isArray(v) ? v.length + ' points' : show(v)}`);
    v.forEach((p, i) => { if (!Array.isArray(p) || p.length !== 2) fail(`${where}[${i}]`, `expected [x, z], got ${show(p)}`); else p.forEach((c) => num(c, `${where}[${i}]`)); });
  };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error(`${file}: expected an object`);
  const o = raw as Record<string, unknown>;
  for (const k of ['shoreline', 'vegetation', 'reefEdge']) points(o[k], k, 3);
  const list = (key: string, check: (e: Record<string, unknown>, where: string) => void) => {
    const v = o[key];
    if (!Array.isArray(v)) return fail(key, `expected a list, got ${show(v)}`);
    v.forEach((e, i) => {
      if (typeof e !== 'object' || e === null) return fail(`${key}[${i}]`, `expected an object, got ${show(e)}`);
      const name = (e as Record<string, unknown>).id ?? (e as Record<string, unknown>).area;
      check(e as Record<string, unknown>, `${key}[${i}]${name === undefined ? '' : ` (${name})`}`);
    });
  };
  const item = (e: Record<string, unknown>, w: string) => {
    if (typeof e.asset !== 'string' || !/^\w+$/.test(e.asset)) fail(w + '.asset', `expected a file name without extension, got ${show(e.asset)}`);
    num(e.x, w + '.x'); num(e.z, w + '.z'); num(e.angle, w + '.angle', -100, 100);
    if (e.scale !== undefined) {
      if (!Array.isArray(e.scale) || e.scale.length !== 3) fail(w + '.scale', `expected [x, y, z], got ${show(e.scale)}`);
      else e.scale.forEach((s) => num(s, w + '.scale', 0.01, 100));
    }
  };
  const line = (e: Record<string, unknown>, w: string) => { points(e.points, w + '.points', 2); num(e.width, w + '.width', 0.2, 60); };
  list('lagoon', (e, w) => { points(e.points, w + '.points', 3); num(e.depth, w + '.depth', 0, 60); });
  list('clearings', (e, w) => points(e.points, w + '.points', 3));
  list('buildings', item); list('props', item);
  list('piers', (e, w) => { line(e, w); num(e.y, w + '.y', 0, 10); });
  list('paths', (e, w) => { line(e, w); if (e.surface !== 'sand' && e.surface !== 'paved') fail(w + '.surface', `expected "sand" or "paved", got ${show(e.surface)}`); });
  list('breakwaters', (e, w) => { line(e, w); num(e.height, w + '.height', 0, 10); });
  list('density', (e, w) => { points(e.points, w + '.points', 3); for (const k of ['palms', 'trees', 'bushes']) num(e[k], `${w}.${k}`, 0, 200); });
  list('places', (e, w) => { num(e.x, w + '.x'); num(e.z, w + '.z'); });
  if (bad.length) throw new Error(`${file} is invalid (${bad.length} problem${bad.length > 1 ? 's' : ''}):\n${bad.slice(0, 20).join('\n')}`);
  return raw as Layout;
}

// A glob matches nothing, instead of breaking the build, while data/layout.json does not exist.
const real = import.meta.glob('/data/layout.json', { query: '?raw', import: 'default' });

export async function loadLayout(useFixture = false): Promise<{ layout: Layout; file: string }> {
  const load = useFixture ? undefined : Object.values(real)[0];
  const file = load ? 'data/layout.json' : 'src/world/fixture.json';
  const text = String(await (load ?? (() => import('./fixture.json?raw').then((m) => m.default)))());
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { throw new Error(`${file} is not valid JSON: ${(e as Error).message}`); }
  return { layout: validate(raw, file), file };
}

/** Reads a size such as "12x15x6 m" or "12 × 15" from a note: x, z and height in metres. */
export function noteSize(note?: string): [number, number, number] | null {
  const n = '(\\d+(?:\\.\\d+)?)\\s*(?:m|米)?', x = '\\s*[x×*✕]\\s*';
  const m = note?.match(new RegExp(`${n}${x}${n}(?:${x}${n})?`, 'i'));
  if (!m) return null;
  const h = m[3] ?? note!.match(/(?:height|高)\D{0,4}(\d+(?:\.\d+)?)/i)?.[1];
  return [Number(m[1]), Number(m[2]), h ? Number(h) : Math.min(6, Math.max(1, Math.min(Number(m[1]), Number(m[2])) * 0.6))];
}
