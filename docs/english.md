# English version ("Overwater")

## How it works
- The language is decided once, by the small script in `index.html`: `?lang=zh|en`, else the setting (`maldives.settings`, `language`), else the browser (`zh*` is Chinese, anything else English). Test pages and `?menu=1` are Chinese unless `?lang=en` says otherwise. Changing the setting (Settings, Picture, first row) loads the page again, in the game at the same place. Saves are shared.
- In code both languages stand side by side: `t('打开', 'Open')` (`src/world/language.ts`). Write whole sentences; do not glue fragments.
- Chinese strings that are ids (items, drinks, dishes, tabs, categories, people's looks) stay as they are; only what is shown is translated.
- Story: `src/game/story/en.json`, same ids as `zh.json`. `node tools/check_story.mjs` compares the two: ids, number of sentences and pages, `~` and `@who` marks, `{gaps}`, the seal row.
- English-only styling: `src/game/ui/english.css`.

## Glossary
| 中文 | English |
|---|---|
| 海上度假村 | Overwater |
| 夺宝行动 | The Heist |
| 贝币 | cowrie, cowries (the shop is also Cowrie, as in `names.ts`) |
| 图鉴 | field guide |
| 线索 / 线索笔记 / 我的笔记 | Clues / Case notes / My notes |
| 金鳐 / 老金 | golden ray (the company: Golden Ray) / Old Gold |
| 早点上岸 | Come Ashore Early (title and engraving) |
| 水屋 / 沙屋 / 日落套房 | water villa / beach villa / Sunset Suites |
| “空屋” | the ‘empty villa’ |
| 业主 / 东家 | the owner |
| 值班室 | duty room |
| 水上运动中心 / 主餐厅 | water sports centre (Tailwind) / main restaurant (Tideline) |
| 电瓶车 / 水上摩托 | buggy / jet ski |
| 背包 / 存放箱 / 房卡 | bag / storage / key card |
| 导潜 / 备用小瓶 / 备用嘴 | guide / pony bottle / spare (regulator) |

### Set phrases (one rendering each)
| 中文 | English |
|---|---|
| 照旧 | As before. |
| 照实 | Plainly. |
| 问什么，答什么 | Answer what you are asked. |
| 走水路 | Come by water. |
| 没用 (the letter) | It was no use. |
| 再想。 (Ibbe) | Think again. |
| 赶车的只看路 | Driver watches the road. |
| 利息另算 | Interest charged separately. |

### People
Penang family, surname first, Hokkien spelling: 梁柏年 **Leong Pek Nian** (Mr Leong), 梁以诚 **Leong Yee Cheng**, 梁以宁 **Leong Yee Ling**, 贞 **Ching**. `docs/story.md` gives no romanisation.
伊布 Ibbe (a Maldivian short name; "Ibu" would read as "mother" in Malay), 尼尚 Nishan, 老穆萨 Old Musa, 哈里斯 Haris, 拉菲克 Rafiq, 周蔓 Zhou Man, 桑吉夫 Sanjeev, 乔伊 Joy, 阿里夫 Areef, 苏妮塔 Sunita, 巡夜员工 night watchman.

### Voices
Ibbe quick and short with sea jokes; Nishan whole sentences without contractions, "sir", exact times; Musa drops words ("Driver watches the road"); Haris brisk and rehearsed; Leong formal, no contractions to speak of, short accounts; Yee Ling quiet; Yee Cheng businesslike; Rafiq chatty; Zhou Man casual.

