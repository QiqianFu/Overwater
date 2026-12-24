import * as THREE from 'three/webgpu';
import { SWIM } from '../../world/player';
import type { Game, GameSystem } from '../game';
import { Arms } from './arms';
import { t } from '../../world/language';

const HINT = t('X  游泳', 'X  Swim'), NEAR = t('下水后按 X 游泳', 'In the water, press X to swim'), HOW = t('空格 上浮　C 下潜　X 站起', 'Space up\u2003C down\u2003X stand');
/** The water moves where somebody touches it; see docs/architecture.md. Optional, as the sea may be built without it. */
type Disturb = { disturb?(x: number, z: number, strength: number, radius?: number): void };

/** Swimming: the X key, what the player is told about it, his arms, and the waves he makes. The body itself is Walker in src/world/player.ts. */
export function create(game: Game): GameSystem {
  const { world, walker, input } = game.ctx, arms = new Arms(game.hands);
  const eye = new THREE.Vector3(), last = walker.feet.clone(), ahead = new THREE.Vector3();
  let mine: string | null = null, clock = 0, scan = 0, quietTill = 0, nearTill = 0, was: string = walker.mode, wet = false, path = 0, stroke = 0, deep = false, speed = 0;
  const stats = { cpuMs: 0 };
  let under = 0;

  const show = (text: string | null, seconds?: number) => {
    if (game.messages.film) return;
    mine = text;
    game.setHint('swim', text, { seconds });
  };
  const stir = (x: number, z: number, strength: number, radius?: number) => (world.water as Disturb).disturb?.(x, z, strength, radius);

  /** Is there water to swim in a few steps ahead of somebody who stands on dry ground? */
  const waterAhead = () => {
    const { feet } = walker; ahead.set(-Math.sin(input.intent.yaw), 0, -Math.cos(input.intent.yaw));
    for (const b of world.physics.basins) if (Math.abs(b.level - feet.y) < 0.8) for (const d of [0.6, 1.2, 1.8]) if (world.physics.basin(feet.x + ahead.x * d, b.level - 0.05, feet.z + ahead.z * d) === b) return b.level - b.bottom >= SWIM.DEEP_ENOUGH;
    return feet.y < 0.6 && world.field.at(feet.x, feet.z) > feet.y - 0.3 && world.field.at(feet.x + ahead.x * 4, feet.z + ahead.z * 4) < -0.1;
  };

  const api = { arms, stats };
  Object.assign((window as unknown as { island?: object }).island ?? {}, { swim: api });
  return {
    key(code, down) {
      if (code !== 'KeyX' || game.vehicle) return false;
      if (!down || game.busy) return true;
      const answer = walker.toggleSwim(input.intent.pitch);
      if (answer === 'dry') show(t('下水后按 X 游泳', 'In the water, press X to swim'), 2.5);
      if (answer === 'shallow') show(t('水太浅，再往前走走', 'Too shallow. Wade a little further'), 2.5);
      if (answer === 'deep') show(t('水太深，够不到底', 'Too deep to stand'), 2.5);
      return true;
    },
    update(dt) {
      const start = performance.now(), body = game.controller === walker, swims = body && walker.mode === 'swim', { feet } = walker; clock += dt;
      const moved = Math.hypot(feet.x - last.x, feet.z - last.z), climbed = Math.abs(feet.y - last.y), jumped = moved > 3; last.copy(feet);
      speed = jumped ? 0 : speed + ((swims && world.sound.state.underwater ? Math.hypot(moved, climbed) : moved) / Math.max(dt, 1e-3) - speed) * (1 - Math.exp(-dt * 8));

      // ---- what the player is told
      if ((scan += dt) > 0.25) {
        scan = 0; const depth = body && !swims && walker.mode === 'walk' ? walker.depth() : 0, now = depth >= SWIM.DEEP_ENOUGH;
        if (now && !deep && clock > quietTill) { show(HINT, 5); quietTill = clock + 40; }
        else if (!now && body && walker.mode === 'walk' && depth <= 0.03 && clock > nearTill && waterAhead()) { show(NEAR, 3); nearTill = clock + 120; }
        if (mine === HINT && !now) show(null);
        deep = now;
      }
      if (swims && was !== 'swim') {
        show(null);
        game.setHint('stroke', HOW, { area: 'help', seconds: 6 });
        if (!game.mode) game.guide('swim');
      }
      if (swims) {
        const metres = (walker.pool?.level ?? world.water.surface.height(feet.x, feet.z)) - walker.eye.y;
        under = metres > .15 ? under + dt : 0;
        game.setHint('depth', under ? t(`潜水 ${metres.toFixed(1)} 米　闭气 ${Math.floor(under)} 秒`, `Depth ${metres.toFixed(1)} m\u2003breath held ${Math.floor(under)} s`) : t('水面 · 换气', 'Surface · breathing'), { area: 'meter', priority: 15 });
      } else if (was === 'swim') {
        under = 0; game.setHint('stroke', null); game.setHint('depth', null);
      }
      if (mine && game.vehicle) show(null);

      // ---- the water around the body
      const depth = body && walker.mode !== 'fly' ? (swims ? 1 : walker.depth()) : 0, inWater = depth > 0.05;
      if (inWater && !jumped) {
        const x = feet.x, z = feet.z, fx = -Math.sin(input.intent.yaw), fz = -Math.cos(input.intent.yaw), shallow = !swims || eye.copy(walker.eye).y > (walker.pool ? walker.pool.level : world.water.surface.height(x, z)) - 0.6;
        if (swims && was !== 'swim') stir(x, z, was === 'air' ? 1 : 0.7, 0.8);
        else if (!wet && was === 'air') stir(x, z, 0.8, 0.6);
        else if (!swims && was === 'swim') stir(x, z, 0.5, 0.6);
        path += moved;
        if (path > 0.3 && shallow) { path = 0; stir(x, z, Math.min(1, (swims ? 0.12 : 0.18) + 0.12 * speed), swims ? 0.45 : 0.3); }
        const p = world.sound.stroked; if (swims && p < stroke && shallow) for (const s of [1, -1]) stir(x + fx * 0.6 - fz * s * 0.4, z + fz * 0.6 + fx * s * 0.4, 0.45, 0.35); // both hands start to pull
      }
      wet = inWater; stroke = world.sound.stroked; was = walker.mode;

      // ---- arms
      arms.update(dt, swims, stroke, speed); if (swims) game.hands.wet = 1;
      stats.cpuMs += (performance.now() - start - stats.cpuMs) * 0.02;
    },
  };
}
