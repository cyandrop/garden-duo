# 萌植战僵尸 · 双人传送带

[**打开游戏**](https://cyandrop.github.io/garden-duo/)　·　[下载离线单文件](https://github.com/cyandrop/garden-duo/releases/latest/download/garden-duo.html)　·　[完整项目 ZIP](https://github.com/cyandrop/garden-duo/releases/latest/download/garden-duo.zip)　·　[大肥鱼接入文档](docs/AI.md)

一人一条传送带，合守同一片花园。你操作左边的金色传送带，大肥鱼操作右边的蓝色传送带。两边独立发牌、独立计时，植物可以种在同一片 5 行 × 8 列的草地上。两名队员的植物相邻时会亮起共生连线。

![萤火林地实战。蓝色和金色底圈标出双方植物，底部是两条独立传送带](docs/img/meadow.webp)

## 直接玩

1. 打开[网页版](https://cyandrop.github.io/garden-duo/)，或下载单文件 `garden-duo.html`，用 Chrome、Edge 等现代浏览器打开。已经下载源码的玩家可以直接双击 `index.html`。
2. 点「开始游戏」。第一张草莓弩手已选中，点草地上的闪光格开战。种下第一株之前，僵尸不会前进。
3. 点击或拖放金色传送带里的卡牌。先让每行都有能射击的植物，再将榴莲卫士放在它们右边。每条传送带最多存 5 张牌，满了会暂停补牌。
4. 提防右侧的来袭预告。普通僵尸进屋扣一颗心，钟楼尸王进屋会直接落败。清完所有波次后，剩余爱心就是本关星数。

所有关卡都可直接选。最高星数、当前关卡、队友模式和音量保存在当前浏览器。切到其他标签页会自动暂停对局。

## 让大肥鱼来玩

默认有一名**内置策略队友**，断网也能玩。蓝色传送带显示「AI 已接管」才表示外部程序正在控制。项目不绑定任何特定模型，不需要把密钥填进网页。

- **大肥鱼能在游戏页面执行 JS**　使用 `window.GardenDuo`，网页版和离线版都支持。
- **大肥鱼是独立的本机程序**　下载并解压[完整项目](https://github.com/cyandrop/garden-duo/releases/latest/download/garden-duo.zip)，Windows 双击 `启动AI接口.cmd`。在它打开的页面中游戏。其他系统在项目根目录运行 `python bridge/server.py`。需要 Python 3.9 或以上，无需安装第三方库。
- **先验证通信**　在另一个终端运行 `python examples/dafeiyu.py`。它是可替换的示例队友。将 `decide(state)` 换成大肥鱼的判断逻辑即可。也提供逐行 JSON、HTTP 和异步浏览器适配器。

[把这份接口说明发给大肥鱼 →](docs/AI.md)　[Python 示例](examples/dafeiyu.py)　[浏览器示例](examples/browser.js)　[逐行 JSON](examples/jsonl.py)

外部程序只能用蓝色牌和移除自己的植物。默认 10 秒内没有续期，内置队友就会接替。点大肥鱼头像可改为「只用外部 AI」或「只用内置队友」。公开网页不会开放你电脑上的接口。

## 合作和操作

| 操作 | 鼠标或触屏 | 键盘 |
|---|---|---|
| 种植 | 点牌再点格子，或拖牌到格子 | `1–5` 选牌，方向键移动，`Enter` 种植 |
| 取消选择 | 再点选中的牌或右键 | `Esc` |
| 请求支援 | 未选牌时点空格子，标记保留 6 秒 | 方向键和 `Enter` |
| 清理植物 | 点小铲，再点自己的植物 | `Q` |
| 弃牌补位 | 选牌后点回收按钮，冷却 5 秒 | `D` |
| 双生爆发 | 能量满时点闪电 | `E` |
| 调速 | 点右上角倍速，支持 0.5、1、1.5、2 倍 | `F` |
| 暂停、静音、帮助 | 点右上角相应按钮 | `空格`、`M`、`H` |

**共生**　双方的植物上下左右相邻时，攻击或治疗频率提高 30%，榴莲反伤由 19 提高到 25。多株相邻不会重复叠加。

**双生爆发**　种植和击杀可以充能。满 100 点时，由玩家发动全场击退，为每株植物恢复最多 75 点生命，并使攻击、治疗频率翻倍 8 秒。

## 六座花园

| 关卡 | 波次 | 战术提示 |
|---|---:|---|
| 01 晨光小院 | 3 | 让草莓在后排连续射击，盾放在右边 |
| 02 滑轮果园 | 3 | 冰铃兰减速，闪电竹对付聚在一起的速滑僵尸 |
| 03 暮色篱墙 | 4 | 优先处理鼓手，用蜜桃给前排回血 |
| 04 萤火林地 | 4 | 处理提灯僵尸的召唤物，风车花给整行争取时间 |
| 05 琥珀农场 | 4 | 焰心兰贯穿敌群，警惕巨尸和远程药剂 |
| 06 午夜钟楼 | 5 | 尸王在最后一波从第 3 行出现，留好中路火力与爆发 |

![午夜钟楼的最后一波，钟楼尸王与两侧护卫同时来袭](docs/img/boss.webp)

## 开发与验证

游戏使用原生 JavaScript 与 Canvas 2D，逻辑按每秒 30 步更新。源文件无需编译。浏览器端不依赖外部 CDN。画面、角色与音效为本项目制作，图像使用 OpenAI 图像生成工具，音乐与音效使用 OpenAI Sound 生成并剪辑。项目未使用其他游戏的程序、角色贴图或配乐。

| 路径 | 用途 |
|---|---|
| [src/rules.js](src/rules.js) | 植物和僵尸参数、关卡、发牌和出怪 |
| [src/engine.js](src/engine.js) | 固定步长战斗逻辑和合法操作检查 |
| [src/partner.js](src/partner.js) | 仅使用公开局面信息的内置队友 |
| [src/connection.js](src/connection.js) | 蓝色席位、控制权续期、操作去重 |
| [bridge/](bridge/) | 可选的本机 HTTP 服务与 Python 客户端 |
| [examples/](examples/) | 可直接改写的接入示例 |
| [tools/offline.py](tools/offline.py) | 将网页、图片与音频打包为一个 HTML 文件 |

在根目录运行以下命令。逻辑测试需要 Node.js 18 或以上，接口测试与打包只使用 Python 标准库。

```sh
node --test tests/game.test.cjs
python -B -m unittest discover -s tests -v
python tools/offline.py
```

最后一条命令生成 `dist/garden-duo.html`。只想玩游戏无需安装开发工具。
