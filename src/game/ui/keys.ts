import { t } from '../../world/language';
/** Player-facing strings stay plain text, including names supplied by gameplay. */
// What becomes a key cap: the names of keys and buttons, and single capital letters. In English 'A' and 'I' are words as well.
const KEY_NAMES = t(
  /(左键|右键|空格|滚轮|退格|方向键|Shift|Esc|Tab|WASD|AD|[↑↓←→]|(?<=按 )1(?= 或)|(?<=或 )2(?= 切换)|(?<![a-zA-Z])[A-Z](?![a-zA-Z]))/g,
  /(Left click|Right click|Space|Scroll wheel|Backspace|Arrow keys|Enter|Shift|Esc|Tab|WASD|(?<![a-zA-Z])AD(?![a-zA-Z])|[↑↓←→]|(?<=Press )1(?= or 2)|(?<=or )2(?= to switch)|(?<![a-zA-Z’'])(?!A (?!and |or )[a-z])(?!I )[A-Z](?![a-zA-Z’'-]))/g,
);
export function keys(el: HTMLElement, text = '') {
  if (el.dataset.text === text) return;
  el.dataset.text = text;
  el.replaceChildren();
  for (const [i, part] of text.split(KEY_NAMES).entries()) {
    if (!part) continue;
    if (i % 2 === 0) el.append(part);
    else {
      const cap = document.createElement('kbd');
      cap.textContent = part;
      el.append(cap);
    }
  }
}
