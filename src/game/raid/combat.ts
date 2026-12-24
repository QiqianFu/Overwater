import * as THREE from 'three/webgpu';
import type { Game } from '../game';
import { PRIORITY } from '../hands/rig';
import type { RaidHud } from './hud';
import { astray, burn, endReload, fire, inHand, lacks, placeOf, startReload, wear, wound, type RaidState } from './state';
import { RULES, type Guard, type Guards, type RaidSound, type WeaponView } from './types';
import { t, t as say } from '../../world/language';

/** What is in the player's hand, and what a shot or a stab does. The hands show it (weapons, hands/items.ts for the torch), the guards take it. */
export class Combat {
  /** The guard whom the knife would reach now. */
  target: Guard | null = null;
  private from = new THREE.Vector3(); private way = new THREE.Vector3(); private side = new THREE.Vector3(); private stabbing = false; private turn = 0; /** The torch comes out dark and is switched on once it is up. */ private dark = false;
  constructor(private game: Game, private state: () => RaidState | null, private guards: Guards, private view: WeaponView, private hud: RaidHud, private sound: RaidSound) {}

  private look() { const { camera } = this.game.ctx; this.from.copy(camera.position); camera.getWorldDirection(this.way); }
  private tell(text: string) { this.game.setHint('raid.arms', text, { priority: 70, seconds: 1.8 }); }

  /** Keys 1 and 2: takes what is in that place into the hand, or puts it away again. */
  choose(place: 0 | 1) {
    const s = this.state()!, t = s.kit.places[place]; if (this.stabbing) return; if (s.hand === place) { this.away(); return; }
    if (!t) { this.tell(say(`第 ${place + 1} 格是空的`, `Slot ${place + 1} is empty`)); return; } if (t.id === 'pliers') { this.tell(say('钳子带着就行，撬锁时会自动用上', 'Just carry the pliers: they are used when you pick a lock')); return; }
    if (this.game.ctx.walker.mode === 'swim') { this.tell(say('游泳时腾不出手', 'No free hand while swimming')); return; } if (t.id === 'raidtorch' && t.left <= 0) { this.tell(say('手电没电了', 'The torch is flat')); return; }
    this.away(); s.hand = place; if (t.id === 'raidtorch') this.dark = true; else { this.game.hands.items.drop(); this.view.take(t.id); } this.sound.play('draw');
  }
  /** The wheel of the mouse: on to the next thing that can be held, or to empty hands. */
  turnTo(step: 1 | -1) {
    const s = this.state()!, list: (0 | 1 | null)[] = [null, ...([0, 1] as const).filter((i) => { const t = s.kit.places[i]; return t && t.id !== 'pliers' && (t.id !== 'raidtorch' || t.left > 0); })], next = list[(list.indexOf(s.hand) + step + list.length) % list.length];
    if (next !== s.hand) this.choose(next ?? s.hand!);
  }
  /** Is the torch in the hand, and does it burn? */
  get lit() { const s = this.state(), { items } = this.game.hands; return !!s && !!inHand(s, 'raidtorch') && items.torch.held && items.torch.on; }
  /** V: the torch without looking where it is. */
  torch() { const i = placeOf(this.state()!, 'raidtorch'); if (i === null) this.tell(t('身上没有手电', 'You have no torch')); else this.choose(i); }
  /** Empties the hands. */
  away() { const s = this.state(); if (s) { endReload(s, false); s.hand = null; } this.turn++; this.stabbing = false; if (this.view.held) this.view.take(null); const { items } = this.game.hands; if (items.item?.id === 'torch') items.stow(); }
  /** Forgets everything, at the start and at the end. */
  reset() { this.target = null; this.stabbing = false; this.turn++; this.hud.lock(false); this.game.hands.items.drop(); }

  /** The left button. False: no weapon is in the hand. */
  use() {
    const s = this.state()!, { view, guards, sound } = this; if (!view.held) return false; if (!view.ready || this.stabbing) return true; this.look();
    if (view.held === 'knife') {
      const g = guards.near(this.from, this.way, RULES.knife.reach); if (!g || !inHand(s, 'knife')) return true; this.stabbing = true; const mine = this.turn;
      view.stab(g.position.clone().setY(g.position.y + 1.15), () => {
        if (mine !== this.turn) return; this.stabbing = false; if (g.state === 'down') return; sound.play('stab', g.position); this.strike(g, 'knife');
        if (wear(s)) { this.tell(t('刀用坏了，空出一格', 'The knife has broken; a slot is free')); view.take(null); }
      });
      return true;
    }
    const shot = fire(s); if (!shot) return true; view.fire(shot === 'empty'); sound.play(shot === 'empty' ? 'dry' : 'shot');
    if (shot === 'empty') { this.tell(s.kit.rounds ? t('R  换弹', 'R  Reload') : t('没有子弹了', 'Out of rounds')); return true; }
    // off the aim by what the crosshair shows; a shot in a closed room is heard by nobody outside
    const [right, up] = astray(s), { camera } = this.game.ctx; this.way.add(this.side.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(Math.tan(right))).add(this.side.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(Math.tan(up))).normalize(); if (s.phase === 'inside') { if (!inHand(s)?.left) this.empty(s); return true; }
    const hit = guards.ray(this.from, this.way, RULES.pistol.range); if (hit && hit.guard.state !== 'down') this.strike(hit.guard, hit.part);
    guards.noise(this.game.ctx.walker.feet.clone(), RULES.pistol.heard); if (!inHand(s)?.left) this.empty(s); return true;
  }
  private empty(s: RaidState) { this.tell(s.kit.rounds ? t('R  换弹', 'R  Reload') : t('最后一发打完了', 'That was the last round')); }
  private strike(g: Guard, by: 'head' | 'body' | 'knife') {
    const { hurt, down } = wound(g.hurt, by); g.hurt = hurt; this.guards.strike(g, down, this.from.clone()); this.hud.struck(down); if (down) { this.state()!.downs++; this.sound.play('fall', g.position); }
  }

  reload() {
    const s = this.state()!, { view } = this; if (view.held !== 'pistol' || !view.ready) return; if (!lacks(s)) { if (!s.reloading) this.tell(s.kit.rounds ? t('弹匣是满的', 'The magazine is full') : t('没有子弹了', 'Out of rounds')); return; }
    const mine = this.turn, n = startReload(s); this.sound.play('reload'); view.reload(n, () => { if (mine === this.turn) endReload(s, true); });
  }

  /** Holds the torch as long as it is chosen, also after both hands were needed for a moment, and lets its light run out. */
  private shine(s: RaidState, dt: number) {
    if (!inHand(s, 'raidtorch')) return; const { hands } = this.game, { items } = hands;
    if (!items.item) { if (!this.view.held && hands.available(1, PRIORITY.item + 1) && !this.game.busy) { items.take('torch'); this.dark = true; } return; }
    if (this.dark && items.stage === 'carry') { items.torch.on = true; this.dark = false; }
    if (this.lit && burn(s, dt)) { this.away(); items.torch.on = false; this.game.setHint('raid.arms', t('手电没电了', 'The torch is flat'), { area: 'warning', priority: 70, seconds: 2.2 }); }
  }

  update(dt: number) {
    const s = this.state()!; s.wait = Math.max(0, s.wait - dt); if (s.hand !== null && this.game.ctx.walker.mode === 'swim') this.away(); this.shine(s, dt);
    let t: Guard | null = null; if (this.view.held === 'knife' && this.view.ready) { this.look(); t = this.guards.near(this.from, this.way, RULES.knife.reach); } if (t !== this.target) { this.target = t; this.hud.lock(!!t); }
  }
}
