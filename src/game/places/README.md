# 《早点上岸》场景接口

在剧情系统的 `create(game)` 里从 `../places/system` 导入 `places, looks`，取 `const p = places(game)!`。本模块不判断步骤、不写存档、不注册线索互动。剧情负责读档后重设开关、注册 E、显示全文和翻页。

- `game.ctx.world.rooms.unlock('wv_316')` 允许正常开门，再传第二参数 `false` 收回。门扇和室内设施沿用房间互动。初始上锁。
- `p.pull(true)` 拉开西帘，`false` 合上。互动点 `p.curtain` 随帘边移动。`p.villa.guest` 留言簿，`p.villa.desk` 桌上条子，`p.villa.keys.visible` 临别信和钥匙，`p.tube.visible` 桩上的铜筒。
- `p.deck.sign` 门牌，`p.deck.box` 铜箱。`p.tray.visible` 送餐，`p.deck.letter.visible` 折纸，`p.deck.letters.visible` 退回的信封。`p.deck.dim(true/false)` 窗灯变暗、复原。
- `p.lamp(true/false)` 水下灯。`p.lampPosition` 是灯的世界坐标 (−540.84, −1.20, 181.75)，沿套房局部 (+0.61, −0.19, +1) 照出。露台木阶在局部 (8, 0, 5.87)，朝 −x 游可上岸。`p.owner(true/false)` 请老人入座、离开，`p.deck.owner` 是坐垫点，`p.figure` 仅近处有值。其他人可用 `crowd.add(looks.伊布)` 等，名单在 `cast.ts`。
- `p.office.open(true/false)` 推开、关上值班室的门，初始关闭。把手 `p.office.handle`、排班表 `roster`、文件夹 `file`、硬皮本 `book`、条子 `note`。墙牌和潮汐页为 `p.wall.safety`、`p.wall.tide`。
- 取上述物体的位置用 `物体.getWorldPosition(vector)`，直接读 `position` 是相对父级的坐标。近看文字在 `paper.ts`，纸面用 `p.paper.get(id)` 取，失物标签为 `fins`、`teeth`、`ring`。`p.paper.write('letter', 正文, 'seal')` 可重画带鳐印的纸，`p.paper.write('letter')` 还原。
- `p.watch(true, id => …)` 开两岗，每次走入光区回调一次，`id` 为 `bridge` 或 `office`。也可单设 `p.onLit`。`p.watch(false)` 撤岗。回大堂由剧情处理。夜间行动暂停站岗、老人和水下灯。
