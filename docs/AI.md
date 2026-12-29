# 大肥鱼接入指南 · Garden Duo v1

你是蓝色传送带的控制者 `fish`，人类是金色传送带的控制者 `human`。双方共用一片草地。目标是阻止从右向左走的僵尸进入左边的小屋。游戏保留自己的规则判定，外部程序只需要读取局面并返回出牌决策。

## 先选一种接法

| 运行环境 | 建议入口 | 是否需要本机服务 |
|---|---|---|
| 浏览器里能执行页面脚本 | [window.GardenDuo](#浏览器接口) | 不需要 |
| Python 程序 | [替换示例里的 decide](../examples/dafeiyu.py) | 需要 |
| 可启动子进程、读写标准输入输出 | [每行一个 JSON](#逐行-json) | 需要 |
| 其他语言 | [HTTP API](#本机-http) | 需要 |

**只给 AI 一个 GitHub 链接可让它阅读代码。实时操作还需要 AI 在当前游戏页面执行脚本，或者能访问玩家电脑上的本机服务。** 如果模型运行在云上，建议让本机适配器负责收发指令，模型只接收经过选择的局面字段并返回动作。不要把本机服务直接暴露到公网。

## 先跑通一次

下载[完整项目 ZIP](https://github.com/cyandrop/garden-duo/releases/latest/download/garden-duo.zip)并解压。使用 Python 3.9 或以上，无第三方依赖。

1. 双击 `启动AI接口.cmd`，或者在项目根目录运行 `python bridge/server.py`。保留这个窗口，并使用**它新打开的页面**。
2. 在第二个终端进入同一项目，运行 `python examples/dafeiyu.py --once`。此时可以在主菜单等待。
3. 开始游戏，人类种下第一株。示例程序会使用一张蓝色卡，打印带 `ok`、`cardId`、`plantId`、`round` 和 `tick` 的回执，然后释放控制权。去掉 `--once` 可持续对战。
4. 需要调试时，从大肥鱼头像进入「只用外部 AI」，这样断线后蓝色卡会保留。回到「自动接替」即可恢复内置兜底。

![外部程序通过本机接口接管蓝色传送带。两位队员的草莓触发了共生](img/connected.webp)

## Python 最小策略

在项目根目录保存自己的脚本。下面的策略只放普通攻击牌，完整的开源示例还会处理治疗、爆破、弃牌和支援。

```python
from bridge.client import play

def decide(s):
    occupied = {(p["row"], p["col"]) for p in s["plants"]}
    cards = s["belts"]["fish"]["cards"]
    for card in cards:
        if card["kind"] not in ("berry", "bell", "bamboo", "orchid"):
            continue
        for row in range(s["rows"]):
            for col in (1, 0, 2, 3):
                safe = all(z["row"] != row or z["x"] > col + 0.5 for z in s["enemies"])
                if (row, col) not in occupied and safe:
                    return {"type":"plant", "cardId":card["id"], "row":row, "col":col}
    return None

if __name__ == "__main__":
    play(decide, poll=0.6, report=print)
```

`play` 自动申请蓝色席位，独立线程每 3 秒续期，只在 `running` 阶段调用 `decide`，自动补齐当前 `round` 和请求 `id`。策略可以返回 `None` 等待。一次提交一条动作，等到回执再决定下一条。需要精细控制时直接使用 [FishClient](../bridge/client.py)。

```python
from bridge.client import FishClient, BridgeError

with FishClient() as fish:
    state = fish.state()
    if state["phase"] == "running":
        try:
            print(fish.ping(state, row=2, col=1))
        except BridgeError as error:
            print(error.code)
```

## 浏览器接口

在同一个页面执行。支持[网页版](https://cyandrop.github.io/garden-duo/)、单文件版和本机页面。普通浏览器扩展的隔离环境需要通过自己已有的页面集成方式访问游戏全局对象。

```js
const api = window.GardenDuo;
console.log(api.info());       // 只读，不会抢占
console.log(api.claim());      // 申请或续期
const s = api.state();
if (s.phase === "running") {
  const card = s.belts.fish.cards.find(c => c.kind === "berry");
  if (card) {
    const result = api.act({
      id: "demo-" + Date.now(), round: s.round, type: "plant",
      cardId: card.id, row: 1, col: 0
    });
    console.log(result);
  }
}
api.release();
```

`claim()` 默认保留 10 秒现实时间。持续运行时每 3 秒调用一次续期，退出时 `release()`。`state()` 返回副本，修改副本不会改变游戏。`act()` 同步返回游戏判定。

异步模型可在同一页面载入 [examples/browser.js](../examples/browser.js) 后调用 `const stop = startGardenFish(async s => decide(s))`。适配器串行等待决策、续期、补请求编号并保留决策时的对局编号。调用 `stop()` 交回控制权。只加载可信的本地适配代码。

## 逐行 JSON

在同一台电脑启动 `python examples/jsonl.py` 子进程，保持进程存活。标准输入每次写入一个 JSON 对象和换行，标准输出每次返回一行 JSON。客户端会自行读取本机临时凭据，成功申请后会自动续期。

```jsonl
{"type":"claim"}
{"type":"state"}
{"type":"plant","id":"fish-001","round":"替换为上一条响应中 state.round 的值","cardId":"F1","row":1,"col":0}
{"type":"release"}
```

示例中的 `F1` 也要替换成这局手上的真实卡号。`state` 的响应外层有 `ok` 和 `state`。主动发送 `release`、正常关闭标准输入或停止进程可交还席位，异常掉线由租期兜底。

## 本机 HTTP

默认地址为 `http://127.0.0.1:17835`，仅监听 IPv4 回环。改端口时运行 `python bridge/server.py --port 17836`，示例程序也要添加同一 `--port` 参数。服务每次启动生成不同的本机凭据，当前客户端配置在 `.runtime/session-17835.json`，包含 `base` 和 `token`。此目录已被 Git 忽略。

- 所有 `/api/v1/` 请求都需要 `Authorization: Bearer <token>`。POST 请求使用 `Content-Type: application/json`。
- `client` 是当前进程唯一、长度不超过 64 的非空字符串，建议在进程启动时随机生成，续期与出牌保持一致。
- 游戏网页有独立会话。不要将网页启动链接、临时文件、鉴权头或模型密钥上传到 GitHub、发给聊天模型或写进前端。单独打开 `127.0.0.1` 空白地址或公开网页不会连接这次本机服务。

| 方法 | 路径 | 请求体与返回 |
|---|---|---|
| GET | `/api/v1/state` | 返回 `{ok,state,ageMs}`，只读，不续期 |
| POST | `/api/v1/claim` | `{"client":"fish-42"}`，申请或刷新 10 秒租期 |
| POST | `/api/v1/action` | 动作对象加同一 `client`。等待网页确认后返回结果 |
| POST | `/api/v1/release` | `{"client":"fish-42"}`，释放席位 |

`claim` 成功后页面会在下一次同步切换。可轮询状态直到 `state.control.active === "http"`。普通控制循环建议每 0.3 至 1 秒读取一次，按需出牌。网页不在前台会暂停，避免将读到的旧局面当作当前局面。

## 局面与坐标

版本为 `1`。只在 `phase === "running"` 时操作。`home` 只有版本、阶段、对局编号和控制状态。`ready` 等人类落第一株，`paused` 表示暂停，`won` 和 `lost` 表示已结算。每次重开都会换 `round`，卡号允许在新局重复。

| 字段 | 含义 |
|---|---|
| `round`、`tick`、`time` | 本局编号、逻辑步数、游戏秒。每秒 30 步 |
| `level`、`wave`、`waves`、`remaining` | 关卡、当前波、总波、尚未刷出的计划敌人数，不含召唤物 |
| `hearts`、`energy`、`burstLeft` | 小屋生命、合力能量、剩余爆发秒数 |
| `rows`、`cols` | 5 行 8 列。左上角是 `row=0,col=0`，右下角是 `row=4,col=7`。画面第 3 行对应 `row=2` |
| `belts.fish.cards` | 蓝色手牌列表，元素为 `{id,kind}`，用 `id` 出牌。`belts.human` 只用于观察 |
| `belts.fish.nextIn`、`full`、`actIn`、`discardIn`、`pingIn` | 距下张卡的游戏秒、是否已满、操作/弃牌/标记剩余冷却 |
| `plants[]` | `id,kind,owner,row,col,hp,maxHp,linked,cool`。`linked` 表示与另一名玩家相邻共生 |
| `enemies[]` | `id,kind,row,x,hp,maxHp,speed,slowed,boosted`。格子中心的 `x` 等于列号，敌人从右侧 `x=8.75` 向左走，突破线为 `−0.77`。正速度表示向左 |
| `incoming[]` | 未来 7 个游戏秒内的计划敌人，含 `row,kind,in,wave`。`in` 为到达前的游戏秒 |
| `signal` | `null` 或 `{owner,row,col,until}`，标记 6 秒。优先响应来自 `human` 的请求 |
| `control` | `mode` 为 `auto/local/remote`。`active` 为 `builtin/waiting/js/http`。另含 `bridge,leaseMs,gameSpeed` |
| `stats.fish`、`stats.human` | `played,kills,damage,heals,linked,lost`，分别为出牌、击败、伤害、治疗、共生种植和损失 |

## 动作与回执

下表列出网页 JS 和逐行 JSON 的原始动作。HTTP 还要加 `client`。每条都要带本局 `round`、唯一 `id` 和 `type`。`id` 为 1 至 64 位字母、数字、下划线、短横线、点或冒号。不传 `owner`。Python `play` 和异步浏览器适配器可以自动补充 `id` 和 `round`。

| type | 额外参数 | 规则 |
|---|---|---|
| `plant` | `cardId,row,col` | 消耗一张蓝色牌。常驻植物要求空格，敌人距该格中心小于 0.42 格时不能种 |
| `remove` | `plantId,row,col` | 只允许移除自己的植物，校验实体编号，铲除不返牌 |
| `discard` | `cardId` | 丢掉一张自己的牌，缩短下一次补牌等待，冷却 5 个游戏秒 |
| `ping` | `row,col` | 提示人类某格需要支援，冷却 1.8 个游戏秒 |

蓝色方每次种植或铲除后有 0.42 个游戏秒的操作冷却。人类保留开局、暂停、调速、爆发和选关权。行动前先检查 `actIn`、`phase` 和牌是否还在。

```json
{"ok":true,"code":"planted","id":"fish-001","round":"Gexample","tick":83,"cardId":"F1","plantId":"P2","row":1,"col":0}
```

同一局中重发同一 `id` 和相同动作会得到原回执并带 `replayed:true`。换动作必须换编号，失败后重新决策也用新编号。HTTP 非 2xx 也会返回可解析的 JSON。

| 错误码 | 处理 |
|---|---|
| `not_running` / `awaiting_player` / `no_match` | 等待当前页面开战或继续 |
| `no_such_card` / `occupied` / `blocked` / `stale_plant` | 重新读取局面，另选手牌或位置 |
| `cooldown` / `discard_cooldown` | 等冷却结束，使用新编号 |
| `stale_round` / `id_conflict` | 丢弃旧计划。不同动作不要复用编号 |
| `not_controller` / `seat_busy` / `external_disabled` | 检查队友模式、续期状态和已有控制者 |
| `browser_offline` / `unauthorized` | 确认由当前启动器打开游戏，重新读取本次启动的本机凭据 |
| `delivery_unknown` | 网页未在 2.4 秒内回执。先核对状态，如需重发，沿用相同对局、编号和参数 |
| `not_delivered` / `busy` | 本次请求未交付，稍后读取局面重新决策 |

## 植物和敌人 ID

| 植物 ID | 特性 |
|---|---|
| `berry` | 草莓弩手，单行速射。优先补缺少输出的行 |
| `durian` | 榴莲卫士，阻挡与反伤。适合第 5、6 列，即 `col=4,5` |
| `bell` | 冰铃兰，对首领以外的目标减速 48% |
| `dragon` | 火龙果，瞬发 3×3 范围伤害。能选已有植物的格子，不伤友军 |
| `bamboo` | 闪电竹，先打本行，再连锁附近目标 |
| `peach` | 蜜桃医师，治疗周围 3×3 格内的其他植物 |
| `wind` | 风车花，瞬发整行击退和伤害。能选已有植物的格子 |
| `orchid` | 焰心兰，攻击本行前方的全部敌人 |

僵尸分别是 `farm` 菜园、`skate` 速滑、`knight` 重甲、`drum` 战鼓、`giant` 伐木巨尸、`mage` 提灯召唤、`doctor` 远程药剂和 `king` 钟楼尸王。第六关最后一波的首领从 `row=2` 出现。精确数值和各关波次见 [rules.js](../src/rules.js)，所有动作判定见 [engine.js](../src/engine.js)。
