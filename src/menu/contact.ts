import { t } from '../world/language';
/**
 * What stands under "关于游戏": the disclaimer, and below it the ways to the author. Each line has a name and a text; with `link`
 * (https:… or mailto:…) the text can be clicked. While the list is empty nothing is shown.
 */
export const ABOUT = t([
  '岛上的景物参考了海岛的自然风貌，灵感来自作者在马尔代夫的旅行见闻。',
  '游戏里的凶杀案纯属虚构，人物、店名和情节也都是编的，与任何真实的人、酒店或事件无关。',
  '我在马尔代夫旅行的时候非常安全，也正是因为太喜欢那段旅行，才做了这个游戏。剧情只是一个彩蛋。',
  '免费游玩，不收费，也没有广告。',
  '源码公开在 GitHub 上，欢迎一起学习、互相进步。喜欢的话，给个 star 吧。',
], [
  'The scenery takes after the look of real tropical islands, and was inspired by the author’s travels in the Maldives.',
  'The killing in this game is pure fiction. The people, the names of places and the plot are all invented, and have nothing to do with any real person, hotel or event.',
  'I was perfectly safe on my trip to the Maldives. I made this game precisely because I loved it so much. The story is just an Easter egg.',
  'Free to play: nothing to pay and no advertising.',
  'The source is open on GitHub, so that we can learn from each other. If you like the game, please give it a star.',
]);
/** Credits that the licences ask for. The texts of the licences are in public/licences.txt. */
export const CREDITS = [
  { name: t('地图', 'Map'), text: '© OpenStreetMap contributors', link: 'https://www.openstreetmap.org/copyright' },
  { name: t('开源许可', 'Open-source licences'), text: t('three.js 等', 'three.js and others'), link: 'licences.txt' },
];
export const CONTACT: { name: string; text: string; link?: string }[] = [
  { name: t('源码', 'Source code'), text: 'github.com/QiqianFu/Overwater', link: 'https://github.com/QiqianFu/Overwater' },
];

/** Shown once a visit before a cheat takes effect; closing it in any way is all it asks for. */
export const THANKS: Record<'zh' | 'en', { title: string; text: string; button: string; link?: { text: string; url: string } }> = {
  zh: { title: '开挂成功', text: '玩得开心！喜欢的话，记得给视频一键三连，支持一下。', button: '好的', link: { text: '去 B 站支持一下', url: 'https://www.bilibili.com/video/BV1G4SszvE9q/' } },
  en: { title: 'Cheat unlocked', text: 'Have fun! If you like the game, please leave a like on my YouTube and Twitter.', button: 'OK' },
};
