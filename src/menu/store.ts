import { query, straight } from './route';

export type Level = 'low' | 'medium' | 'high';
export interface Settings {
  /** Quality of the picture as a whole; 'auto' takes what this graphics card was measured to manage. */
  preset: 'auto' | Level;
  /** Rendered pixels per pixel of the page; 'auto' follows the time a frame takes. */
  scale: 'auto' | number;
  /** How far away things keep their full detail; null: as the preset has it. */
  detail: Level | null;
  /** Most frames per second; 0: as many as the screen shows. */
  fps: number;
  volume: number; muted: boolean;
  /** Shares of the volume, 0..1: sea and wind, steps and what is close by, birds and insects. */
  sea: number; steps: number; birds: number;
  time: string;
  /** Factor on the speed of the mouse. */
  mouse: number; ui: number;
  /** Cheat: flying with F and jumping to places with the number keys. */
  fly: boolean;
  /** Slight movement of the view with the steps. */
  bob: boolean;
  /** The lines of figures in the corner. */
  debug: boolean;
  /** The language of all texts; null: as the browser has it. A change loads the page again, see src/world/language.ts. */
  language: 'zh' | 'en' | null;
  /** What the graphics card was measured to manage, and the milliseconds a frame took it at the medium preset. */
  measured: { tier: Level; ms: number } | null;
}
export const DEFAULTS: Readonly<Settings> = { preset: 'auto', scale: 'auto', detail: null, fps: 0, volume: 0.8, muted: false, sea: 1, steps: 1, birds: 1, time: 'noon', mouse: 1, ui: 1, bob: true, fly: false, debug: false, language: null, measured: null };
export const LEVELS: readonly Level[] = ['low', 'medium', 'high'];

const KEY = 'maldives.settings', isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level), share = (v: unknown) => typeof v === 'number' && v >= 0 && v <= 1;
/** Whether a stored value can be used: the file may be old or edited by hand. */
const VALID: { [K in keyof Settings]: (v: unknown) => boolean } = {
  preset: (v) => v === 'auto' || isLevel(v), scale: (v) => v === 'auto' || (typeof v === 'number' && v >= 0.4 && v <= 3), detail: (v) => v === null || isLevel(v), fps: (v) => [0, 30, 60, 120].includes(v as number),
  ui: (v) => v === .9 || v === 1 || v === 1.2, volume: share, muted: (v) => typeof v === 'boolean', fly: (v) => typeof v === 'boolean', sea: share, steps: share, birds: share, time: (v) => typeof v === 'string' && /^[a-z]+$/.test(v), mouse: (v) => typeof v === 'number' && v >= 0.2 && v <= 3, bob: (v) => typeof v === 'boolean', debug: (v) => typeof v === 'boolean',
  language: (v) => v === null || v === 'zh' || v === 'en',
  measured: (v) => v === null || isLevel((v as Settings['measured'])?.tier),
};

/** The player's settings, kept in localStorage under one key. The start page, the pause menu, the sound and the game all use this one object. */
class Store {
  private own: Settings = { ...DEFAULTS };
  /** What the page address asks for. It wins for this visit until the player changes the same setting, and it is not saved. */
  private over: Partial<Settings> = {};
  private listeners = new Set<(key: keyof Settings) => void>();

  constructor() {
    try {
      const text = localStorage.getItem(KEY), saved = JSON.parse(text ?? '{}') as Record<string, unknown>;
      if (!text) { // the two settings that earlier versions kept by themselves
        const s = JSON.parse(localStorage.getItem('maldives.sound') ?? '{}'); if (share(s.volume)) saved.volume = s.volume; if (s.muted === true) saved.muted = true;
        if (localStorage.getItem('maldives.bob') === '0') saved.bob = false;
      }
      for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (k in saved && VALID[k](saved[k])) (this.own as unknown as Record<string, unknown>)[k] = saved[k];
    } catch { /* storage is blocked or damaged: the defaults hold */ }
    const tier = query.get('tier'), time = query.get('time'), { over } = this;
    if (straight) Object.assign(over, { preset: isLevel(tier) ? tier : 'medium', scale: isLevel(tier) && tier === 'low' ? 0.6 : 1, detail: null, fps: 0, time: 'noon', fly: true, debug: true });
    else if (isLevel(tier)) over.preset = tier;
    if (time) over.time = time; if (query.has('debug')) over.debug = query.get('debug') !== '0';
  }

  get<K extends keyof Settings>(key: K): Settings[K] { return (key in this.over ? this.over[key] : this.own[key]) as Settings[K]; }
  set<K extends keyof Settings>(key: K, value: Settings[K]) {
    if (key in this.over) delete this.over[key]; else if (this.own[key] === value) return;
    this.own[key] = value; this.save(); for (const f of this.listeners) f(key);
  }
  /** Something has changed by itself, such as the time of day after a night's sleep: known until the page is left, not saved. */
  note<K extends keyof Settings>(key: K, value: Settings[K]) { if (this.get(key) !== value) this.over[key] = value; }
  /** The tier that these settings ask for. */
  get tier(): Level { const p = this.get('preset'); return p === 'auto' ? this.get('measured')?.tier ?? 'medium' : p; }
  onChange(f: (key: keyof Settings) => void) { this.listeners.add(f); }
  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.own)); } catch { /* not remembered */ } }
}
export const settings = new Store();
