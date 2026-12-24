import type { Look, Role } from '../people/types';

const look=(seed:number,role:Role,female=false,outfit?:Look['outfit']):Look=>({seed,role,female,outfit});

export const looks={
  梁柏年: look(404,'guest',false,{skin:0xc69575,hair:0xe4e0ce,shirt:0xf9f4df,trousers:0x494a48,girth:.84,longSleeves:true,watch:true}),
  伊布: look(617,'staff',false,{shirt:0x167683}),
  尼尚: look(316,'waiter',false,{skin:0xb27c55}),
  老穆萨: look(415,'staff',false,{hair:0x948378}),
  哈里斯: look(217,'staff'),
  梁以宁: look(218,'guest',true,{skin:0xd4a27c,hair:0x272125,shirt:0x8caeaa,plain:true}),
  梁以诚: look(219,'guest',false,{skin:0xc99a74,hair:0x342924,shirt:0xd5dfed,trousers:0x303746,longSleeves:true}),
  拉菲克: look(711,'bartender'),
  周蔓: look(227,'shopkeeper',true),
  桑吉夫: look(470,'chef'),
  乔伊: look(212,'chef',true,{skin:0xb98463}),
  阿里夫: look(119,'waiter'),
  苏妮塔: look(334,'waiter',true),
  巡夜员: look(312,'staff'),
};
