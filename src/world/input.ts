import type { Intent } from './player';

/** Keyboard and mouse. It only fills in an Intent and never touches the camera or the body. */
export class Input {
  readonly intent: Intent = { forward: 0, right: 0, up: 0, fast: false, yaw: 0, pitch: 0 };
  private keys = new Set<string>();
  /** Factor on the speed of the mouse, from the settings. */
  sensitivity = 1;
  lock?: () => void;

  constructor(canvas: HTMLElement, onKey: (code: string, down: boolean) => void) {
    addEventListener('keydown', (e) => {
      if (e.code === 'Space') e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) onKey(e.code, true);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); onKey(e.code, false); });
    const locked = () => document.pointerLockElement === canvas; // the click that catches the mouse does not count
    addEventListener('mousedown', (e) => { if (locked()) onKey(`Mouse${e.button}`, true); });
    addEventListener('mouseup', (e) => { if (locked()) onKey(`Mouse${e.button}`, false); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('click', () => {
      if (locked()) return;
      if (this.lock) this.lock(); else void canvas.requestPointerLock();
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      const k = 0.002 * this.sensitivity; this.intent.yaw -= e.movementX * k;
      this.intent.pitch = Math.max(-1.5, Math.min(1.5, this.intent.pitch - e.movementY * k));
    });
  }

  clear() { this.keys.clear(); }

  read() {
    const k = (...c: string[]) => Number(c.some((x) => this.keys.has(x))), i = this.intent;
    i.forward = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'); i.right = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    i.up = k('Space') - k('KeyC', 'ControlLeft'); i.fast = !!k('ShiftLeft', 'ShiftRight');
    return i;
  }
}
