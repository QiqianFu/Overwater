import { NAMES as N } from '../../../world/names';
import { t } from '../../../world/language';

// What people say when the player greets them. Every list is used up in random order before a sentence comes back.
export const LINES: Record<string, string[]> = t({
  chef: ['您好！今天的炒面刚出锅，趁热。', '那边的咖喱不辣，孩子也能吃。', '想要现切的烤肉就跟我说，我给您切薄一点。', '今早的金枪鱼是渔船直接送来的。', '辣度可以调，您能吃辣吗？', '蒸笼里是虾饺，小心烫。', '晚上我们换菜单，记得再来。', '盘子在左手边，请随意。', `欢迎来${N.buffet.zh}，慢慢挑。`],
  bartender: ['您好，外面热吧？先来杯冰的。', '今天的椰子特别甜。', '全包套餐，想喝什么都行，别客气。', '不喝酒也没关系，我给您调无酒精的。', '日落的时候来，这里的位置最好。', '我调酒八年了，您出个难题试试。', '薄荷是今早刚摘的。', '上一位客人连喝了三杯这个。'],
  waiter: ['您好，几位？随便坐。', '需要加水就叫我一声。', '甜品台刚补了芒果，去看看吧。', '小心，地上刚擦过。', '靠海那排桌子风最舒服。', '用餐愉快！', '您的房号告诉我就行，不用带钱包。'],
  shopkeeper: ['你好呀！听到中文是不是很亲切？', '随便看，冰箱贴卖得最好。', '防晒霜在左边架子上，这边太阳可毒了。', '我来岛上两年了，老家是成都的。', '明信片可以在前台寄，大概三个星期到国内。', '草帽可以试戴，镜子在那边。', '浮潜的话，记得买个防水手机袋。', '今天又有好几位中国客人，真热闹。'],
  desk: ['您好，欢迎来到海上度假村！', '需要电瓶车的话，去站牌那里叫就行。', '明天的天气很好，适合出海。', '水屋那边的栈桥晚上有灯，放心走。', '房卡有问题随时来找我。', '快艇和水飞的时间，我们会提前一天通知您。', '今天想安排点什么活动吗？', `晚餐想安静些，可以去${N.overwater.zh}。`, `${N.lobbyBar.zh}就在大堂隔壁，随时能坐。`],
  staff: ['您好！今天过得怎么样？', '前面路口小心电瓶车。', '下班后我们在球场踢球，来看看？', '我正要去水屋那边。', '有什么需要，随时说。', '今天风小，水特别清。', '那棵椰子树下面别站太久。', `日落的时候去${N.westPool.zh}，那边看得最清楚。`],
  driver: ['您先请，我不着急。', '我去送行李，前面就到。', '要坐车的话，站牌那里可以叫。', '慢慢走，我等您。', '今天跑了十几趟了。'],
  guest: ['嗨，天气真好。', '你们也是刚到吗？', '早上看到海龟了，就在栈桥旁边。', '这沙子一点都不烫脚。', '我们打算去看日落。', '你好！水屋那边的风景太美了。', '刚浮潜回来，腿都软了。', '还有三天就要回去了，真舍不得。', '听说北边的礁石有个拱门，你去过吗？', '走着走着就不知道今天星期几了。', `昨晚在${N.overwater.zh}吃的，脚底下就有鱼游过去。`, `孩子在${N.kids.zh}，我们总算能散个步。`, '一起走一段？开玩笑的，玩得开心！'],
  diner: ['嗨，这里的鱼很新鲜，试试。', '我已经吃第三盘了，别告诉别人。', '咖喱很香，推荐！', '甜品留点肚子。', '这张桌子能看到海，真不错。', '你好，也来吃饭？', '早知道就穿条松一点的裤子。'],
  drinker: ['干杯！', '这杯是调酒师推荐的，味道不错。', '坐这儿吹风，比什么都强。', '嗨，来一杯？', '下午就开始喝，这才叫度假。', '别点太甜的，会渴。'],
  lounger: ['嗯……我快睡着了。', '再晒十分钟就翻面。', '这个位置我一早就占好了。', '帮我看看，肩膀红了吗？', '听着海浪什么都不想做。', '嗨，记得涂防晒。', '这本书我看了三天，还在第一章。', `睡醒了去${N.beachBar.zh}喝一杯。`],
  lobby: ['我们在等快艇。', '嗨，刚办完入住，兴奋得坐不住。', '欢迎饮料真好喝。', '飞了十几个小时，一看到海就不累了。', '行李先送过去了，我们歇一会儿。'],
}, {
  chef: ['Hello! The fried noodles are just out of the wok; have them hot.', 'That curry isn’t spicy. Fine for children too.', 'If you’d like a carving, say the word and I’ll slice it thin.', 'This morning’s tuna came straight off the boat.', 'I can do it mild or hot. How are you with chilli?', 'Prawn dumplings in the steamer. Careful, they’re hot.', 'We change the menu at night, so do come back.', 'Plates on your left. Help yourself.', `Welcome to ${N.buffet.en}. Take your time.`],
  bartender: ['Hello. Hot out there, isn’t it? Something cold first.', 'The coconuts are especially sweet today.', 'It’s all inclusive, so order whatever you fancy.', 'No alcohol? No trouble. I’ll mix you one without.', 'Come at sunset. This is the best spot.', 'Eight years I’ve been mixing drinks. Try and stump me.', 'The mint was picked this morning.', 'The last guest had three of these in a row.'],
  waiter: ['Hello, how many of you? Sit anywhere you like.', 'Just call if you’d like more water.', 'There’s fresh mango at the dessert counter. Do have a look.', 'Careful, the floor’s just been mopped.', 'The tables by the sea get the best breeze.', 'Enjoy your meal!', 'Just give me your villa number; no need for a wallet.'],
  shopkeeper: ['Hello there! Nice to see a new face.', 'Have a browse. The fridge magnets are the best sellers.', 'Sun cream’s on the left shelf. The sun’s fierce here.', 'I’ve been on the island two years. I’m from Chengdu, back home.', 'You can post cards from reception. About three weeks to get there.', 'Try the straw hats on; there’s a mirror over there.', 'If you’re snorkelling, get a waterproof pouch for your phone.', 'Lots of visitors in today. Lovely and lively.'],
  desk: ['Hello, and welcome to Overwater!', 'If you need a buggy, just call one at a stop sign.', 'Tomorrow looks fine. A good day for a boat.', 'The villa jetties are lit at night, so walk without a worry.', 'Any trouble with your key card, come and find me.', 'We’ll give you your boat or seaplane time a day ahead.', 'Is there anything you’d like to arrange today?', `For a quieter dinner, try ${N.overwater.en}.`, `${N.lobbyBar.en} is just next door to the lobby. There’s always a seat.`],
  staff: ['Hello! How’s your day going?', 'Watch out for buggies at the junction ahead.', 'We play football after work. Come and watch?', 'I’m just off to the water villas.', 'Anything you need, just say.', 'Not much wind today. The water’s clear as glass.', 'Don’t stand too long under that palm.', `Go to ${N.westPool.en} at sunset. Best view there is.`],
  driver: ['After you. I’m in no hurry.', 'Taking some luggage down, just up ahead.', 'If you want a lift, you can call from the stop sign.', 'Take your time. I’ll wait.', 'A dozen runs already today.'],
  guest: ['Hi. Gorgeous day.', 'Did you just get here too?', 'Saw a turtle this morning, right by the jetty.', 'This sand doesn’t burn your feet at all.', 'We’re going to watch the sunset.', 'Hello! The view from the water villas is something else.', 'Just back from snorkelling. My legs have gone.', 'Three days left and then home. I don’t want to go.', 'I hear there’s an arch in the reef up north. Have you been?', 'I’ve completely lost track of what day it is.', `We ate at ${N.overwater.en} last night. Fish swimming right under our feet.`, `The children are at ${N.kids.en}, so we finally get a stroll.`, 'Fancy walking with us? Only joking. Have fun!'],
  diner: ['Hi, the fish is very fresh here. Try it.', 'I’m on my third plate. Don’t tell anyone.', 'The curry smells wonderful. Recommended!', 'Save room for pudding.', 'You can see the sea from this table. Lovely.', 'Hello, come to eat as well?', 'I should have worn looser trousers.'],
  drinker: ['Cheers!', 'The bartender recommended this one. Not bad at all.', 'Sitting here in the breeze beats anything.', 'Hi, joining me for one?', 'Drinking since the afternoon. Now that’s a holiday.', 'Don’t order anything too sweet; you’ll be thirsty.'],
  lounger: ['Mmm... nearly asleep.', 'Ten more minutes and I’ll turn over.', 'I bagged this spot first thing.', 'Have a look, are my shoulders red?', 'With those waves I don’t want to do a thing.', 'Hi. Don’t forget your sun cream.', 'Three days with this book and I’m still on chapter one.', `When I wake up it’s ${N.beachBar.en} for a drink.`],
  lobby: ['We’re waiting for the speedboat.', 'Hi, we’ve just checked in. Too excited to sit still.', 'The welcome drink is lovely.', 'Over ten hours in the air, and one look at the sea and I’m not tired.', 'Our luggage has gone ahead, so we’re having a breather.'],
});
/** What one can order (the Chinese name is its id), and what the person says while handing it over. */
export const MENUS = {
  drink: [['鲜椰子', t('刚开的，慢点喝。', 'Just opened. Sip it slowly.')], ['芒果冰沙', t('芒果是本地的，很甜。', 'Local mango, very sweet.')], ['莫吉托', t('薄荷多放了几片。', 'Extra mint in that one.')], ['椰林飘香', t('度假就得喝这个。', 'It isn’t a holiday without one.')], ['日出鸡尾酒', t('先别搅，看看颜色。', 'Don’t stir yet. Look at the colours.')], ['柠檬气泡水', t('加了冰，解暑。', 'With ice, to cool you down.')]],
  food: [['现炒面条', t('来，刚出锅，小心烫。', 'Here, straight from the wok. Careful, it’s hot.')], ['烤牛肉', t('给您切了最嫩的一块。', 'I’ve cut you the tenderest piece.')], ['虾饺', t('一笼四个，趁热吃。', 'Four to the basket. Eat them hot.')], ['咖喱饭', t('不够再来添。', 'Come back if that’s not enough.')], ['金枪鱼寿司', t('鱼是今早的。', 'This morning’s fish.')], ['水果拼盘', t('木瓜今天特别熟。', 'The papaya is beautifully ripe today.')]],
} as const;
/** The names of these as the player reads them. */
export const DISH: Record<string, string> = {
  鲜椰子: t('鲜椰子', 'Fresh coconut'), 芒果冰沙: t('芒果冰沙', 'Mango smoothie'), 莫吉托: t('莫吉托', 'Mojito'), 椰林飘香: t('椰林飘香', 'Piña colada'), 日出鸡尾酒: t('日出鸡尾酒', 'Sunrise cocktail'), 柠檬气泡水: t('柠檬气泡水', 'Lemon soda'),
  现炒面条: t('现炒面条', 'Fried noodles'), 烤牛肉: t('烤牛肉', 'Roast beef'), 虾饺: t('虾饺', 'Prawn dumplings'), 咖喱饭: t('咖喱饭', 'Curry and rice'), 金枪鱼寿司: t('金枪鱼寿司', 'Tuna sushi'), 水果拼盘: t('水果拼盘', 'Fruit platter'),
};

export class Talk {
  private bags = new Map<string, string[]>();
  constructor(private random: () => number) {}
  say(of: string) {
    let bag = this.bags.get(of); if (!bag?.length) { const last = this.last.get(of); bag = [...(LINES[of] ?? LINES.guest)]; for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (bag[bag.length - 1] === last) bag.reverse(); this.bags.set(of, bag); }
    const line = bag.pop()!; this.last.set(of, line); return line;
  }
  private last = new Map<string, string>();
}
