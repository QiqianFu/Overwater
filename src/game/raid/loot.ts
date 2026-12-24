import { RULES, type Tool } from './types';
import type { Find, RaidState, Thing } from './state';
import { t as say } from '../../world/language';

export const NAMES: Record<Tool, string> = { knife: say('刀', 'Knife'), pistol: say('手枪', 'Pistol'), pliers: say('钳子', 'Pliers'), raidtorch: say('手电', 'Torch') };
/** How much of a torch is left, 0 to 100. */
export const charge = (t: Thing) => Math.ceil((t.left / RULES.torch) * 100);
/** What is left of a thing, in words; '' for what does not wear out. */
export const rest = (t: Thing) => (t.id === 'knife' ? say(`还能用 ${t.left} 次`, `Uses left: ${t.left}`) : t.id === 'pistol' ? say(`弹匣 ${t.left} 发`, `Magazine: ${t.left}`) : t.id === 'raidtorch' ? (t.left > 0 ? say(`电量 ${charge(t)}%`, `Charge ${charge(t)}%`) : say('没电', 'Flat')) : '');
export const named = (t: Thing) => { const r = rest(t); return r ? say(`${NAMES[t.id]}（${r}）`, `${NAMES[t.id]} (${r})`) : NAMES[t.id]; };

/** What a find is called on the screen. `kept`: the thing went into the bag. */
export function words(f: Find, kept: boolean) { return [f.coins && say(`${f.coins} 贝币`, `${f.coins} ${f.coins === 1 ? 'cowrie' : 'cowries'}`), f.rounds && say(`${f.rounds} 发子弹`, `${f.rounds} ${f.rounds === 1 ? 'round' : 'rounds'}`), kept && f.thing && NAMES[f.thing.id]].filter(Boolean).join(say('、', ', ')); }
/** What he has now, as rows for the result page and the list: money first, then the bag. */
export function rows(s: RaidState): { id: string; name: string; count: string }[] {
  return [...(s.found.coins ? [{ id: 'money', name: say('贝币', 'Cowries'), count: String(s.found.coins) }] : []), ...s.kit.places.flatMap((t) => (t ? [{ id: t.id as string, name: NAMES[t.id], count: rest(t) }] : [])), ...(s.kit.rounds ? [{ id: 'rounds', name: say('子弹', 'Rounds'), count: say(`${s.kit.rounds} 发`, `${s.kit.rounds}`) }] : [])];
}
