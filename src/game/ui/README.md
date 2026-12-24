# 岛上界面

游戏入口已加载 `hud.css`。各玩法可直接用下列组件，不必另建样式表。

| 用途 | 接口 |
|---|---|
| 尺寸、字体 | `--ui-size` 跟随屏幕高度和设置。字族用 `--ui-sans`、`--ui-serif`，边距用 `--ui-edge`、`--ui-bottom` |
| 颜色、投影 | `--ui-paper` 正文、`--ui-ink` 深色字、`--ui-gold` 选中、`--ui-foam` 安全区、`--ui-shadow` 文字阴影 |
| 键帽、两格 | `<div class="ui-slot" aria-current="true"><kbd class="ui-key">1</kbd>手电筒</div>`。第二格同样写，非当前格移除 aria-current。 |
| 中心进度 | `game.setHint('raid.pick', '正在撬锁', {area:'focus', priority:100, progress:p})`。进度 0–1，结束传 null。独立用 `<i class="ui-ring" style="--progress:.4"></i>`，父级定位在圆心 |
| 指引 | `game.guide('raid')` 在开场淡入完成后调用。保留 `.raid .belt`、`.raid .goal`、`.raid .aim svg` 作为箭头目标。清单打开用 `.raid .bag.on`，右侧通知自动让位 |

普通动作注册 Interaction，准星键帽由 Game 添加。其他提示按来源名撤回。临时按键说明用 `area:'help', seconds:6`，按住 Q 可复看，离开活动务必传 null。读数用 meter，警告用 warning，未分区消息在左下按优先级保留两条。角色说话用 `game.say('店员：“欢迎光临。”')`，列表打开期间保留字幕。

内置指引在 `guide.ts`。自定义可传 `game.guide(id, [{text, target}])`，target 是页面选择器或随物体移动的世界坐标向量。自动首次触发记在本机 `maldives.guide.<id>`，直达测试页默认跳过，`guides=1` 强制启用首次触发。暂停菜单可随时重读内置六篇。

谈话或演出时不想让右侧卡片打扰，用 `game.messages.hold('来源', true)`，结束时传 false。卡片只是排队，不会丢，也不计时。
