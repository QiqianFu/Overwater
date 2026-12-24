import { Vector3 } from 'three/webgpu';
import type { Game } from '../game';
import { BERTH } from './hull';
import { Activity, blocked } from './activity';
import { NAMES } from '../../world/names';
import { t } from '../../world/language';

/** Warm the parked hull during loading. Race assets wait for the dark screen. */
export function create(game: Game) {
  const { camera, walker } = game.ctx;
  const activity = new Activity(game);
  Object.assign((window as unknown as { island: object }).island, { jetski: activity });
  const can = () => !game.vehicle && !game.busy && walker.mode !== 'fly' && !blocked(game) && !game.messages.film;
  const offer = (id: string, position: Vector3, radius: number) => {
    game.interactions.add({
      id, position, radius,
      prompt: () => can() ? t('骑水上摩托', 'Ride a jet ski') : null,
      act() {
        if (!can()) return;
        game.choose(t(`${NAMES.watersports.zh} · 水上摩托`, `${NAMES.watersports.en} · Jet skis`), [t('比赛　外海挑战 · 两圈', 'Race\u2003open-sea challenge · 2 laps'), t('自由骑行', 'Free ride')], i => {
          if (i === null || !can() || camera.position.distanceTo(position) > radius + 1) return;
          activity.board(i === 0);
        });
      },
    });
  };
  offer('jetski', new Vector3(BERTH.x, .64, BERTH.z), 4.6);
  offer('jetski:centre', new Vector3(146, 1.6, -40.5), 6.5);
  return {
    /** For the film, which stages a ride of its own. */
    jetski: async () => activity,
    update(dt: number) {
      const p = camera.position, near = (p.x - BERTH.x) ** 2 + (p.z - BERTH.z) ** 2 < 60 ** 2;
      activity.update(dt, near);
    },
    key(code: string, down: boolean) { return activity.key(code, down); },
  };
}
