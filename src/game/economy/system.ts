import { Vector3 } from 'three/webgpu';
import { Talk } from '../people/life/lines';
import type { Game, GameSystem } from '../game';
import { openEconomy } from './logic';
import { picture } from './pictures';
import { Panel } from './panel';
import { NAMES } from '../../world/names';
import { t } from '../../world/language';

export function create(game: Game): GameSystem {
  let storage;
  try { storage = localStorage; } catch { /* storage may be disabled */ }
  const e = game.economy = openEconomy(storage, carried => {
    game.items.clear();
    for (const l of carried) game.items.set(l.id, (game.items.get(l.id) ?? 0) + l.count);
  }, () => game.setHint('save', t('无法保存，物品只保留到退出', 'Saving failed: things are kept only until you leave'), { priority: 45 }));
  addEventListener('pagehide', () => e.save());
  const panel = new Panel(game, e);
  game.messages.picture = id => picture(game.ctx.renderer, id, game.fishPortrait);
  game.messages.bag = reward => panel.open(false, undefined, reward);
  e.onReward = reward => { game.notify(reward); if (game.inventoryOpen) panel.refresh(); };
  e.onExpiry = () => {
    const pass = game.messages.cards.find(c => c.notice.kind === 'item' && c.notice.id === 'villa.day');
    if (pass) game.messages.remove(pass);
    game.setHint('expiry', t('水屋一日卡已到期', 'Your villa day pass has ended'), { priority: 85, seconds: 5 });
    panel.refresh();
  };
  // three small shops look alike; the Chinese shopkeeper works in this one, and talking to her is how one trades
  const store = game.ctx.world.placed.find(p => p.item.id === 'shop'), clerk = new Talk(Math.random);
  if (store) game.interactions.add({
    id: 'souvenir_shop.counter', position: new Vector3(1.48, 1.46, 1.25).applyMatrix4(store.matrix),
    radius: 2.15, sight: true, prompt: () => t(`逛${NAMES.shop.zh}`, `Browse ${NAMES.shop.en}`), act: () => { const trade = () => panel.open(true, clerk.say('shopkeeper')); if (!game.tale?.shop(trade)) trade(); },
  });
  return {
    update(dt) {
      if (game.economy === e && (e.villa || !e.wreckReady) && !game.mode && !game.messages.film && !document.hidden) e.advance(dt);
    },
  };
}
