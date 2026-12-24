// Which language the player reads. It is decided once, by the small script in index.html (the setting, `?lang=zh|en`, the
// browser), before anything else is loaded; a change of the setting loads the page again. Without a page (tests in Node,
// the model viewers) it is Chinese. Both languages stand next to each other where a text is used: t('打开', 'Open').
export type Language = 'zh' | 'en';
export const english: boolean = typeof document !== 'undefined' && document.documentElement.dataset.lang === 'en';
export const language: Language = english ? 'en' : 'zh';
export const t = <A, B = A>(zh: A, en: B): A | B => (english ? en : zh);
/** A sentence that somebody says, with the name in front. The subtitles split it again, see ui/hud.ts. */
export const quote = (name: string, words: string) => t(`${name}：“${words}”`, `${name}: “${words}”`);
