import type { Game } from '../game';

/** 面板接管输入，游戏继续运行。 */
export function capturePanel(game: Game, key: (event: KeyboardEvent) => void, scroll?: (dy: number) => void) {
  const events = new AbortController(), options = { capture: true, signal: events.signal };
  const busy = game.busy;
  game.busy = game.inventoryOpen = true;
  game.messages.help(false);
  game.messages.freeze(true);
  game.ctx.input.clear();
  game.cancelMouse?.();
  const stop = (event: Event) => event.stopImmediatePropagation();
  window.addEventListener('keydown', event => { stop(event); key(event); }, options);
  window.addEventListener('wheel', event => {
    stop(event);
    if (scroll) { event.preventDefault(); scroll(event.deltaY); }
  }, { ...options, passive: false });
  for (const name of ['keyup', 'mousedown', 'mouseup', 'mousemove']) window.addEventListener(name, stop, options);
  return () => {
    events.abort();
    game.inventoryOpen = false;
    game.busy = busy;
    game.messages.freeze(false);
  };
}
