# 第三方代码与素材

| 名称 | 版本 | 许可证 | 用途 |
|---|---|---|---|
| three.js | 0.188.0 | MIT | 渲染 |
| three-mesh-bvh | 0.10.1 | MIT | 第一人称行走的碰撞检测（npm 依赖，未改动） |
| web-ocean-3d（Pranshul Chandhok 等） | 2026 年的版本 | MIT | 岸边浪的闭式模型：`src/ocean/Surf.ts` 的波峰编号、冲流前沿 `swashFront` 及其反函数、`swashOnSand` 的湿沙与泡沫线、成组的浪高。改写后移植到 `src/world/water/model.ts` 和 `src/world/water/surf.ts`（未复制它的素材、FFT 海面和后期） |
| Marcellus（Brian J. Bonislawsky / Astigmatic，保留字体名 “Marcellus”）、Fredoka（The Fredoka Project Authors），取自 [google/fonts](https://github.com/google/fonts) | 2026-12-23 下载 | SIL OFL 1.1（全文 `docs/licenses/OFL-*.txt`） | 招牌字母的轮廓：`tools/glyphs.py` 只取大小写字母和 &，折线化后存进 `src/assets/signs/glyphs.ts`，不随游戏发布字体文件；发布时在署名里列出 |

除上表外没有复制参考项目的代码，也没有使用外部素材。许可证全文见 `docs/licenses/` 和 `public/licences.txt`。

## 只借鉴思路、未复制代码

- 外礁（`src/world/reef/`、`src/game/fish/reef/outer.ts`）：没有复制任何代码或素材。用到的都是通用做法——三向投影贴图（triplanar mapping）、Worley 细胞噪声、值噪声；地形和生物分带参考的是对马尔代夫屋礁的一般描述，没有使用他人的模型。

- Web Ocean 3D（`src/scene/Fish.ts`，MIT，© 2026 Pranshul Chandhok and contributors）：鱼的做法参考了它的三个思路——身体摆动在顶点着色器里按相位计算、相位由 CPU 累加后取模、远处鱼群沿闭式路径移动。`src/game/fish/` 的代码全部重写，没有复制它的源码或素材。

- 黄昏和夜晚（`src/world/lamps.ts`、`torch.ts`、`grade.ts`、`nightsky.ts`）：结构上参考了 three.js r188 自带的 `examples/jsm/tsl/lighting/ClusteredLightsNode.js` 和 `lighting/DynamicLighting.js`（MIT，three.js 已在上表）：在循环里调用 `setupDirectLight`、用定长缓冲区存灯。没有复制其中的代码。色温到颜色用 Krystek 1985 的黑体轨迹近似公式；色调曲线调用 three.js 自带的 `acesFilmicToneMapping`。色卡的 24 个颜色是通用色卡的常见 sRGB 近似值。

## 地图数据

`data/layout.json`（以及测试用的 `src/world/fixture.json`）含有 © OpenStreetMap contributors 的数据，经过大量修改，按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供，不适用本仓库的 MIT 许可证。
再发布时请保留署名；公开发布派生的地图数据库时，须用同一许可证。
