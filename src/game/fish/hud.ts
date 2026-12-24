import type { Game } from '../game';

/** The sight contracts as a catch gets easier. */
export class Hud {
  private mark = document.createElement('div');
  private strength: number | null = null;
  private guarded = false;

  constructor(private game: Game) {
    this.mark.className = 'reach';
    this.mark.hidden = true;
    game.messages.root.append(this.mark);
  }

  reach(strength: number | null, guarded = false) {
    if (this.strength === strength && this.guarded === guarded) return;
    this.strength = strength;
    this.guarded = guarded;
    this.mark.hidden = strength === null;
    if (strength === null) return;
    this.mark.style.opacity = String(0.25 + 0.6 * strength);
    this.mark.style.borderColor = guarded ? '#ffd27a' : strength > 0.6 ? '#9dffc9' : '#fff';
    this.mark.style.transform = `scale(${1.1 - 0.4 * strength})`;
  }

  tip(text: string | null, area?: 'focus' | 'help') {
    this.game.setHint('fish', text, { area, seconds: area === 'help' ? 6 : undefined, priority: area === 'focus' ? 58 : 70 });
  }

  bar(value: number | null, label = '', zone: [number, number] | null = null, alarm = false) {
    this.game.setHint('line', value === null ? null : label, {
      area: zone ? 'meter' : 'focus', priority: 90, progress: Math.max(0, Math.min(1, value ?? 0)), zone, alarm,
    });
  }

  catch(text: string | null) {
    const [summary, keys] = text?.split('\n') ?? [];
    this.game.setHint('catch', summary, { area: 'meter', priority: 94 });
    this.game.setHint('decision', keys, { area: 'focus', priority: 100 });
  }
}
