import { TIMES } from '../../world/settings';
import type { Game, GameSystem } from '../game';
import { t } from '../../world/language';

/** The times of day in the order in which a day passes, with what the player reads. */
export const HOURS: { id: keyof typeof TIMES; name: string; woke: string }[] = [
  { id: 'noon', name: t('正午', 'Noon'), woke: t('一觉睡到中午，阳光正好。', 'You slept till noon. The sun is just right.') },
  { id: 'sunset', name: t('日落', 'Sunset'), woke: t('醒来正赶上日落，太阳快落到水屋后面了。', 'You wake just in time for sunset; the sun is sinking behind the water villas.') },
  { id: 'dusk', name: t('黄昏', 'Dusk'), woke: t('醒来天刚擦黑，灯都亮了，天边还剩一抹粉色。', 'You wake at dusk. The lamps are on, with a last streak of pink in the sky.') },
  { id: 'night', name: t('夜晚', 'Night'), woke: t('醒来天已经黑了，栈桥上的灯都亮着。', 'It is dark when you wake, and the jetty lamps are lit.') },
];

/**
 * Changing the time of day: T opens a list, and sleeping moves on to the next time. The screen is dark while the world is
 * relit, which takes a fraction of a second; the page is not loaded again and the player keeps place, items and vehicle.
 */
export function create(game: Game): GameSystem {
  const { world } = game.ctx;
  let changing = false;
  const set = (id: string) => { world.retime(id); };
  const next = () => HOURS[(HOURS.findIndex((h) => h.id === world.timeName) + 1) % HOURS.length];
  game.sleep = () => { const h = next(); set(h.id); return h.woke; };
  const api = {
    /** Changes the time behind a dark screen. */
    change: async (id: string) => { if (changing || id === world.timeName) return; changing = true; try { await game.fade(0.5, () => set(id)); } finally { changing = false; } },
    /** Without the dark screen, for tests. */
    set,
  };
  Object.assign(game, { time: api });
  return {
    update() {},
    key(code, down) {
      if (code !== 'KeyT' || game.inventoryOpen) return false;
      if (down && !changing && !game.choosing) game.choose(t('切换时段 · 当前', 'Time of day · now ') + (HOURS.find((h) => h.id === world.timeName)?.name ?? ''), HOURS.map((h) => h.name), (i) => { if (i !== null) void api.change(HOURS[i].id); });
      return true;
    },
  };
}
