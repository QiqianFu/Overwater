// The names of the places on the island, all invented. Signs, buggy stops, lists and talk lines take them from here, so a
// name is changed in one place: `en` is on the boards and for an English version of the game, `zh` goes into Chinese text.

import { english } from './language';

/** The game itself. */
export const GAME = { en: 'Overwater', zh: '海上度假村' } as const;

export interface Name { en: string; zh: string; /** What the place is, as a second line on a sign. */ kind?: string }
export const NAMES = {
  buffet: { en: 'Tideline', zh: '潮间餐厅', kind: 'Restaurant' },
  westPool: { en: 'Afterglow', zh: '余晖餐吧', kind: 'Restaurant & Bar' },
  overwater: { en: 'Sea Lantern', zh: '渔灯餐厅' },
  eastPool: { en: 'Daybreak', zh: '破晓酒吧', kind: 'Pool Bar' },
  lobbyBar: { en: 'Slack Tide', zh: '平潮酒吧' },
  beachBar: { en: 'Driftwood', zh: '浮木沙滩吧' },
  spa: { en: 'Lull', zh: '静澜水疗', kind: 'Spa' },
  dive: { en: 'Fathom', zh: '知深潜水中心', kind: 'Dive Centre' },
  kids: { en: 'Little Crabs', zh: '小螃蟹俱乐部' },
  shop: { en: 'Cowrie', zh: '拾贝小铺' },
  watersports: { en: 'Tailwind', zh: '乘风水上运动中心', kind: 'Water Sports' },
} as const satisfies Record<string, Name>;
export type Venue = keyof typeof NAMES;
/** The name in the player's language. */
export const venue = (n: Name) => (english ? n.en : n.zh);
