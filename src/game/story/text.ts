import { language as chosen } from '../../world/language';
import en from './en.json' with { type: 'json' };
import zh from './zh.json' with { type: 'json' };
import type { Line, StoryData } from './types';

/** What happens and in which order is read from this file alone, whatever the language. */
export const story = zh as unknown as StoryData;

/** Other languages: a file with the same ids next to zh.json. What it lacks is shown in Chinese. */
const languages: Record<string, StoryData> = { zh: story, en: en as unknown as StoryData };
const tables = new Map<string, Map<string, string | string[]>>();

function table(language: string) {
  const found = tables.get(language); if (found) return found;
  const t = new Map<string, string | string[]>(), d = languages[language]; tables.set(language, t);
  if (!d) return t;
  for (const [k, v] of Object.entries(d.ui)) t.set(`ui.${k}`, v);
  for (const p of d.places) t.set(`${p.id}.name`, p.name);
  for (const p of d.persons) { t.set(`${p.id}.name`, p.name); t.set(`${p.id}.idle`, p.idle); }
  for (const s of d.steps) { t.set(`${s.id}.title`, s.title); t.set(`${s.id}.note`, s.note); t.set(`${s.id}.hint1`, s.hint1.lines); t.set(`${s.id}.hint2`, s.hint2.text); }
  for (const p of d.papers) { t.set(`${p.id}.title`, p.title); p.pages.forEach((g, i) => t.set(`${p.id}.${i}`, g)); }
  for (const o of d.objects) { t.set(`${o.id}.name`, o.name); t.set(`${o.id}.lines`, o.text); if (o.after) t.set(`${o.id}.after`, o.after); }
  const walk = (n: Line) => { if (n.option) t.set(`${n.id}.option`, n.option); t.set(`${n.id}.lines`, n.lines); n.options?.forEach(walk); };
  d.dialogues.forEach(walk);
  return t;
}
let current: string = chosen;
export const setLanguage = (language: string) => { current = language; };
const find = (id: string, language: string) => table(language).get(id) ?? table('zh').get(id);

/** One text by its id: `ibu.name`, `d_ibu_ask.option`, `s2_hut.hint2`, `p_log.title`, `ui.next`. */
export function text(id: string, language = current): string { const v = find(id, language); return Array.isArray(v) ? v.join('\n') : v ?? ''; }
/** A list of sentences by its id: `d_ibu_ask.lines`, `s2_hut.note`, `p_log.0` (a page), `o_board.lines`, `ibu.idle`. */
export function lines(id: string, language = current): string[] { const v = find(id, language); return Array.isArray(v) ? v : v ? [v] : []; }
/** A text of the interface, with its gaps filled. */
export function ui(id: string, fill: Record<string, string | number> = {}) { return text(`ui.${id}`).replace(/\{(\w+)\}/g, (_, k: string) => String(fill[k] ?? '')); }
