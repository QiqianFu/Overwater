import type { IslandAudio } from '../audio';
import { settings } from '../menu/store';
import type { AudioState, Play } from './soundstate';
import { t } from './language';

const STEP = 0.1;
/** Which slider of the settings each kind of sound follows, besides the volume of all. */
const PART: Record<string, 'sea' | 'steps' | 'birds'> = { water: 'sea', wind: 'sea', footsteps: 'steps', ambience: 'birds' };

/**
 * Connects src/audio to the game: loads it after the island is on screen, starts it with the first click or key press (the
 * browser forbids sound before that). Volume and mute are part of the player's settings (menu/store.ts).
 */
export class SoundPlayer {
  /** Null until the module has loaded. */
  audio: IslandAudio | null = null;
  get volume() { return settings.get('volume'); }
  get muted() { return settings.get('muted'); }
  private defaults: Readonly<Record<string, number>> = {}; private touched = false;

  constructor() {
    settings.onChange(() => this.apply());
    // a browser can also suspend sound later on, so this stays in place
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => this.start());
  }

  /** Something has been clicked or pressed. */
  start() { this.touched = true; void this.audio?.unlock().catch((e) => console.warn('sound cannot start', e)); }

  /** Call when the first frames have been shown. */
  load() {
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
    idle(async () => {
      try {
        const [{ IslandAudio, categories }, { defaultVolumes }] = await Promise.all([import('../audio'), import('../audio/mixer')]);
        this.defaults = Object.fromEntries(categories.map((c) => [c, defaultVolumes[c]]));
        this.audio = new IslandAudio(); this.apply();
        if (this.touched) await this.audio.unlock();
      } catch (e) { console.warn('the game goes on without sound', e); }
    }, { timeout: 1000 });
  }

  private apply() {
    if (!this.audio) return;
    this.audio.muted = this.muted;
    for (const [c, v] of Object.entries(this.defaults)) this.audio.setVolume(c as Parameters<IslandAudio['setVolume']>[0], v * (this.volume / 0.8) * (PART[c] ? settings.get(PART[c]) : 1));
  }

  /** M: mute, minus and equals: volume. Returns true when the key was one of these. */
  key(code: string) {
    if (code === 'KeyM') settings.set('muted', !this.muted);
    else if (code === 'Minus' || code === 'Equal') { settings.set('volume', Math.round(Math.max(0, Math.min(1, this.volume + (code === 'Equal' ? STEP : -STEP))) * 10) / 10); if (code === 'Equal') settings.set('muted', false); }
    else return false;
    return true;
  }

  play: Play = (name, options) => this.audio?.play(name, options);
  /** A wave of the sea has reached the beach near the listener (world.water.surface.onBreak). */
  waveBreak = (e: { position: [number, number, number]; strength: number }) => this.audio?.play('waveBreak', e);
  update(state: AudioState) { this.audio?.update(state); }
  get label() { return this.muted ? t('声音 已静音', 'Sound muted') : t(`声音 ${Math.round(this.volume * 100)}%`, `Sound ${Math.round(this.volume * 100)}%`); }
}
