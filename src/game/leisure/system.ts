import * as THREE from 'three/webgpu';
import type { Game, GameSystem, Interaction } from '../game';
import type { People } from '../people/system';
import { PRIORITY } from '../hands/rig';
import { guide, type Guide } from './guide';
import { Bars } from './bars';
import { Seats, cue, type Place } from './seats';
import { Rest, landing } from './rest';
import { t } from '../../world/language';

export async function create(game: Game) { return new Leisure(game,await guide(game)); }

class Leisure implements GameSystem {
  private people!: People;
  seats!: Seats;
  bars!: Bars;
  rest?: Rest;
  private target: Place | null = null;
  private use?: { prompt: string; act(): void };
  private readonly approach: Interaction;
  private readonly seated: Interaction;
  constructor(private game: Game, private book?: Guide) {
    this.approach = { id: 'leisure-seat', position: new THREE.Vector3(), radius: 2.55, sight: true, onFoot: true,
      prompt: () => this.target && !game.mode && !game.choosing ? cue(this.target) : null,
      act: () => { if (this.target) this.sit(this.target); } };
    this.seated = { id: 'leisure-rest', position: new THREE.Vector3(), radius: 1, fromVehicle: true,
      prompt: () => !game.mode && !game.choosing && this.ready ? this.use?.prompt ?? null : null,
      act: () => { if (this.ready && !game.mode && !this.bars.sip) this.use?.act(); } };
    game.interactions.add(this.approach); game.interactions.add(this.seated);
  }
  get ready() { return !!this.rest?.ready; }
  sit(s: Place) {
    const { game, people } = this, { walker } = game.ctx;
    if (game.mode || game.busy || game.vehicle || walker.mode !== 'walk' || people.occupied(s)) return;
    const exit = landing(game,people,s,walker.feet);
    if (!exit) { game.setHint('leisure',t('换到座位旁边再试试', 'Move beside the seat and try again'),{ seconds: 2 }); return; }
    game.hands.items.drop();
    people.reserved = s;
    game.vehicle = this.rest = new Rest(s,exit,game);
    this.target = null;
  }
  private rise = () => { if (this.rest) this.rest.wantsUp = true; };
  private release() {
    this.people.reserved = null; this.rest = undefined; this.use = undefined;
    this.game.setHint('leisure',null);
  }
  key(code: string, down: boolean) {
    if (!this.rest || this.game.mode) return false;
    if (code === 'KeyF' || code === 'KeyX') return true;
    if (!down || this.game.choosing) return false;
    if (this.rest.ready && this.rest.lying && this.book?.key(code)) return true;
    if (code === 'KeyE' && this.rest.ready && !this.game.focused && !this.bars.sip) { this.rise(); return true; }
    if (/^(Key[WASDC]|Arrow(Left|Right|Up|Down)|Space)$/.test(code)) { this.rise(); return true; }
    return false;
  }
  update(dt: number) {
    const { game } = this, { walker, camera, world } = game.ctx;
    if (!this.people) {
      const p = game.systems.find((s): s is People => 'residents' in s);
      if (!p) { this.book?.update(dt); return; }
      this.people = p; this.seats = new Seats(world,p.seats);
      this.bars = new Bars(game,p,this.rise);
    }
    if (this.rest && (game.vehicle !== this.rest || game.mode)) {
      if (game.vehicle === this.rest) game.vehicle = null;
      this.release();
    }
    this.book?.update(dt,this.rest);
    if (game.mode) { this.target = null; this.bars.clear(); return; }
    const { bars, rest } = this;
    if (!(dt > 0)) return;
    bars.update(dt,rest?.seat);
    if (!rest) {
      const walking = !game.vehicle && !game.busy && !game.choosing && walker.mode === 'walk';
      this.target = walking && game.hands.available(1,PRIORITY.rod) && game.hands.available(-1,PRIORITY.rod)
        ? this.seats.find(camera,this.people.occupied) : null;
      if (this.target) { this.approach.position.copy(this.target.position); this.approach.position.y += .13; }
      return;
    }
    if (!rest.leaving && rest.bodyVisible) rest.hands();
    this.use = undefined;
    if (!rest.ready) return;
    if (bars.sip) { game.setHint('leisure',null); return; }
    if (rest.wantsUp) {
      const p = landing(game,this.people,rest.seat,rest.exit);
      if (p) {
        if (game.choosing) game.dismiss();
        rest.rise(p); game.setHint('leisure',null);
      }
      return;
    }
    if (rest.lying && (this.book?.active || rest.quiet)) {
      game.setHint('leisure',this.book?.active ? t('左键 翻页　R 放下书', 'Left click turn the page\u2003R put the book down') : null, { area: 'help' });
      return;
    }
    const stool = rest.seat.kind === 'stool';
    this.seated.position.copy(camera.position); camera.getWorldDirection(this.ahead);
    this.seated.position.addScaledVector(this.ahead,.35);
    this.use = (stool && bars.focus(rest.seat)) || { prompt: t('起身', 'Stand up'), act: this.rise };
    let hint = null;
    if (rest.lying && this.book) hint = t('R  翻阅鱼类图册', 'R  Browse the fish guide');
    if (stool) hint = bars.glasses.some(g => g.seat === rest.seat && g.left) ? t('低头看杯子喝一口　移动键起身', 'Look down at your glass to sip\u2003WASD stand up') : t('移动键起身', 'WASD stand up');
    game.setHint('leisure',hint);
  }
  private ahead = new THREE.Vector3();
}
