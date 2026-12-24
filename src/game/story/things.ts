import type { Game, Interaction } from '../game';
import type { Plot } from './plot';
import { story, ui } from './text';
import type { ThingData } from './types';
import type { StoryWorld } from './world';

/** Everything of the story that one looks at with E. `ready`: whether the player may use things now. */
export function things(game: Game, plot: Plot, world: StoryWorld, ready: (id: string) => boolean, act: (o: ThingData) => void) {
  for (const o of story.objects) {
    const spot = world.spot(o.id), words = ui(`use.${o.id}`); if (!spot || !words) continue;
    const i: Interaction = { id: `story:${o.id}`, position: spot.at, radius: spot.radius, sight: !spot.through, prompt: () => (!game.choosing && ready(o.id) && plot.thing(o.id, game.ctx.world.timeName as never) ? words : null), act: () => act(o) }; game.interactions.add(i);
  }
}
