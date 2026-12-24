import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import { MAT } from '../../assets/kit';
import { CAMERA_ONLY } from '../../world/chunks';
import { chestParts } from '../economy/models';
import { itemFor } from '../economy/items';
import { settings } from '../../menu/store';
import type { Game, GameSystem } from '../game';
import { Acts } from './acts';
import { Carried, heldItem } from './items';
import { PRIORITY } from './rig';
import { Self } from './self';
import { defineTools } from './tools';
import { t } from '../../world/language';

/**
 * The parts of the hands that are gameplay: what one carries, eats and drinks, gestures, one's own body, the switch for the
 * movement of the eyes. The hands themselves are in rig.ts and belong to `Game`.
 */
export function create(game: Game): GameSystem {
  const { hands } = game, self = new Self(game), acts = (hands.acts = new Acts(hands)), items = (hands.items = new Carried(hands)); defineTools(() => items);
  items.onUsed = (i, finished) => { if (!i.eaten || !finished) return; if (game.items.get(i.id)) game.give(i.id, -1); game.setHint('food', i.main > 0 ? t('喝完了', 'All drunk') : t('吃完了', 'All eaten'), { seconds: 2 }); };
  /** What there is to eat and drink in the backpack. */
  const snacks = () => [...game.items].filter(([id, n]) => n > 0 && heldItem(id)?.eaten).map(([id]) => id);
  const canHold = () => !game.vehicle && game.ctx.walker.mode !== 'swim' && game.ctx.walker.mode !== 'fly' && hands.available(1, PRIORITY.item + 1) && hands.available(-1, PRIORITY.item + 1);

  /** A chest before the player's feet for the tests and for trying the movement: nothing is in it. */
  let box: { base: THREE.Mesh; lid: THREE.Mesh } | null = null;
  const chest = () => {
    if (!box) { const p = chestParts(2), m = new THREE.MeshStandardNodeMaterial(); m.colorNode = attribute<'vec3'>('tint', 'vec3'); const mat = attribute<'float'>('mat', 'float'); m.roughnessNode = mat.sub(MAT.metal).abs().lessThan(0.5).select(0.4, 0.75) as unknown as typeof m.roughnessNode; hands.light.apply(m); const make = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, m); o.layers.set(CAMERA_ONLY); o.receiveShadow = true; game.ctx.scene.add(o); return o; }; box = { base: make(p.base), lid: make(p.lid) }; }
    const { walker, input, world } = game.ctx, yaw = input.intent.yaw, at = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(0.62).add(walker.feet); at.y = world.physics.floor(at.x, at.z, walker.feet.y + 0.5) + 0.42; // as if it stood on a low table
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), hinge = new THREE.Vector3(0, 0.32, -0.205), b = box; b.base.position.copy(at); b.base.quaternion.copy(turn); b.lid.position.copy(hinge).applyQuaternion(turn).add(at);
    const X = new THREE.Vector3(1, 0, 0), q = new THREE.Quaternion(), open = (a: number) => q.copy(turn).multiply(new THREE.Quaternion().setFromAxisAngle(X, -a)), set = (a: number) => { b.lid.quaternion.copy(open(a)); b.lid.userData.angle = a; }; set(0); b.base.visible = b.lid.visible = true;
    acts.lift((side, a) => { open(a); return { at: new THREE.Vector3(side * 0.17, 0.012, 0.416).applyQuaternion(q).add(b.lid.position), out: new THREE.Vector3(0, 0, 1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q) }; }, 1.35, set); return b;
  };

  const demo = { chest, clear: () => { if (box) box.base.visible = box.lid.visible = false; items.drop(); } };
  Object.assign((window as unknown as { island?: object }).island ?? {}, { hands: { rig: hands, self, acts, items, demo } });
  return {
    key(code, down) {
      if (code === 'KeyN') {
        if (!down) return true; const g = hands.gait; g.view = g.view ? 0 : 1; game.setHint('gait', g.view ? t('已开启镜头起伏', 'Head bob on') : t('已关闭镜头起伏', 'Head bob off'), { seconds: 2 });
        settings.set('bob', !!g.view); return true;
      }
      if (code === 'KeyG') {
        if (!down) return true; if (items.holding) { items.stow(); return true; } if (!canHold()) return true;
        const list = snacks(); if (!list.length) { game.setHint('food', t('背包里没有茶点', 'No snacks in your bag'), { seconds: 2 }); return true; }
        if (list.length === 1) items.take(list[0]); else game.choose(t('取用茶点', 'Have a snack'), list.slice(0, 9).map((id) => itemFor(id).name), (i) => { if (i !== null && canHold()) items.take(list[i]); }); return true;
      }
      if (!items.holding || game.vehicle) return false;
      if (code === 'Mouse0') { if (down) items.use(); return true; }
      if (code === 'Mouse2') { if (down) items.stow(); return true; }
      return false;
    },
    update(dt) {
      self.update(); if (items.holding && (game.ctx.walker.mode === 'swim' || game.ctx.walker.mode === 'fly') && game.controller === game.ctx.walker) items.drop();
      acts.before(dt); items.update(dt);
      const { item } = items, text = item && items.stage !== 'stow' && !game.vehicle ? t(`${item.use ? `左键  ${item.use.hint}    ` : ''}右键  收起`, `${item.use ? `Left click  ${item.use.hint}    ` : ''}Right click  put away`) : null;
      game.setHint('hands', text, { area: 'help', seconds: 5 });
    },
    late() { items.late(); },
  };
}
