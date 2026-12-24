import * as THREE from 'three/webgpu';
import type { Torch } from '../../world/torch';
import type { Game, GameSystem } from '../game';
import { t } from '../../world/language';

/**
 * The light of the torch in the player's hand. The hands hold and switch it (hands/items.ts, the item `torch`); this part
 * only puts a spot light of the world (world/torch.ts) where the hands say the lens is. V takes the torch out or puts it
 * away: a shortcut for trying the night, until the game hands torches out.
 */
export function create(game: Game): GameSystem {
  const { world, camera } = game.ctx, ahead = new THREE.Vector3();
  let light: Torch | null = null;
  return {
    update() {},
    late() {
      const t = game.hands?.items?.torch; if (!t) return;
      const on = t.held && t.on;
      if (!light) { if (!on) return; light = world.torch(); light.beam = false; } // one looks along one's own beam
      light.on = on; if (!on) return;
      // The lens is where the hand holds it, but the beam goes where the player looks, a little below the middle of the view:
      // the wrist follows the eyes, which the pose of the hand does not show. A quarter of the tube's own direction is kept.
      camera.getWorldDirection(ahead); ahead.y -= 0.07; light.position.copy(t.position); light.direction.copy(t.direction).normalize().multiplyScalar(0.25).addScaledVector(ahead.normalize(), 0.75);
    },
    key(code, down) {
      if (code !== 'KeyV') return false;
      const items = game.hands?.items; if (!down || !items || game.vehicle || game.inventoryOpen) return true;
      if (items.holding) items.stow(); else if (!items.take('torch')) game.setHint('torch', t('先腾出手', 'Free your hands first'), { seconds: 2 });
      return true;
    },
  };
}
