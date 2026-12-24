import './ui/hud.css';
import { Game, type GameContext, type GameSystem } from './game';
import { Hands } from './hands/rig';

/** Every file src/game/<name>/system.ts adds one part of the gameplay by exporting `create`. */
const parts = import.meta.glob<{ create(game: Game): GameSystem | Promise<GameSystem> }>('./*/system.ts');

/** `step` is told about the progress, from 0 to 1, and may let the page draw in between. */
export async function startGame(ctx: GameContext, step: (done: number) => Promise<unknown> = async () => {}) {
  const game = new Game(ctx), all = Object.entries(parts); game.hands = new Hands(game);
  for (const [i, [path, load]] of all.entries()) {
    await step(i / all.length);
    try { game.systems.push(await (await load()).create(game)); } catch (e) { console.error('gameplay part failed:', path, e); }
  }
  return game;
}
