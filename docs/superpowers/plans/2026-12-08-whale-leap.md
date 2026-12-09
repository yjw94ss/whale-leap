# 鲸跃之海 实现计划

> **面向 AI 代理的工作者：** 本计划由主代理（MiniMax M4）内联执行——用户 2026-12-08 明确选定「完全本地从零写、由 M4 直接写」，且本机 workbuddy 低耗子代理当时全部失效。步骤使用复选框（`- [ ]`）跟踪进度。

**目标：** 做出一款单文件离线可玩的 3D 鲸鱼游戏：无限海域、潜深蓄力跃出水面、34 种动物图鉴、宫崎骏式明快画面、手机和平板可玩。

**架构：** `src/core/` 是纯逻辑（噪声、世界生成、鲸鱼运动、物种、图鉴、动物群），可在 Node 里直接测；`src/render/` 只读 core 状态，负责 Three.js 画面；`src/input.js`、`src/ui.js`、`src/audio.js`、`src/main.js` 负责输入、界面、声音和主循环。esbuild 把全部代码和 three.js 内联进 `src/template.html`，产出单文件 `index.html`。

**技术栈：** Three.js r170（0.170.0）、esbuild 0.24.0、自写断言脚本（`node tests/core.test.mjs`，没有用 node:test）、Playwright（`~/venvs/video-pipeline/bin/python`）做截图和触控模拟。

**规格：** `docs/superpowers/specs/2026-12-08-whale-leap-design.md`

## 完成记录（2026-12-09）

十个任务全部完成，全部复选框已勾选。与计划原文有出入的地方：

- **提交**：没有按任务逐个提交，最后一次性提交。
- **测试**：`tests/core.test.mjs` 是自写断言脚本，不是 node:test；共 32 项。
- **截图与触控脚本**：是 `tests/shots.py`、`tests/touch.py`（19 项）、`tests/celebrate.py`，不是 `tests/shots.mjs`。
- **事件名**：`stepWhale` 返回 `leap` / `splash` / `song`，不是 `launch` / `sing`。
- **跃出实现**：按下「跃」后先冻结蓄力并加速上冲，到水面才起跳（规格第 4.3 节已回写）。
- **竖屏**：没有只给一句提示，而是让竖屏也能完整游玩（摇杆、三个键、提示条都适配）。
- **鲸群庆典**：6 头座头鲸在主鲸前方排成人字形，主鲸起跳时错开时间一起跃出；落水后有彩虹。
- **额外加的**：落水彩虹、鲸群一起跃出、发现动物时的提示条在桌面端避让键位条。

## 全局约束

- 不加载任何外部资源：模型、贴图、字体、音频全部程序生成；成品只请求 `index.html` 一个文件。
- 界面中文，使用系统字体；手机横屏，竖屏显示提示。
- 数值以规格第 4、5、6 节为准，改数值要同步改规格。
- 像素比上限：桌面 2，手机 1.5；不用实时阴影；绘制调用 < 150，三角面 < 30 万。
- 同一时间每个文件只有一个写入者（本计划全部由主代理写）。

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `package.json` / `build.mjs` | 依赖与单文件打包（沿用云铃大冒险的做法） |
| `src/template.html` | 页面结构与样式：画布、标题页、HUD、图鉴、设置、触控键 |
| `src/core/rng.js` | 整数哈希、种子随机、值噪声、fbm |
| `src/core/world.js` | `terrainHeight`、`biomeAt`、`chunkContent`（装饰与动物群的确定性生成） |
| `src/core/species.js` | 34 种动物的参数表与查询函数 |
| `src/core/codex.js` | 图鉴解锁、存档序列化 |
| `src/core/whale.js` | 鲸鱼状态、游动、蓄力、跃出状态机、海底碰撞 |
| `src/core/creatures.js` | 动物群的游动与对鲸鱼的反应 |
| `src/render/scene.js` | 渲染器、灯光、雾、水上水下切换、画质档位 |
| `src/render/materials.js` | 卡通材质工厂：分级光照、水下吸收着色、实例摆动变形 |
| `src/render/sky.js` | 渐变天空、太阳、积云 |
| `src/render/water.js` | 海面网格与着色（上方看 / 下方看） |
| `src/render/terrain.js` | 海底区块网格、装饰物实例 |
| `src/render/whaleModel.js` | 程序化鲸鱼模型与摆动动画 |
| `src/render/fauna.js` | 动物模型生成器与实例化渲染 |
| `src/render/fx.js` | 气泡、浮游微粒、水花、声波圈、彩虹、光束 |
| `src/render/camera.js` | 跟随镜头 |
| `src/audio.js` | WebAudio 合成音效与环境声 |
| `src/input.js` | 键盘与触控 |
| `src/ui.js` | 标题、HUD、图鉴、设置、提示卡片 |
| `src/main.js` | 主循环与状态切换 |
| `tests/core.test.mjs` | 逻辑测试 |
| `tests/shots.py` / `tests/touch.py` / `tests/celebrate.py` | 浏览器截图、触控功能验收、鲸群庆典验收 |

---

### 任务 1：工程骨架 + 世界生成

**文件：** `package.json`、`build.mjs`、`src/core/rng.js`、`src/core/world.js`、`tests/core.test.mjs`

- [x] 步骤 1：写失败的测试

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainHeight, biomeAt, chunkContent, CHUNK } from '../src/core/world.js';

test('同一坐标两次生成结果一致', () => {
  const a = chunkContent(3, -2, 20261208), b = chunkContent(3, -2, 20261208);
  assert.deepEqual(a, b);
});

test('相邻区块边界高度连续', () => {
  for (let i = 0; i < 200; i++) {
    const x = i * 7.3, z = -i * 3.1;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const inside = terrainHeight(x, z, 1), across = terrainHeight(x + CHUNK, z, 1);
    assert.ok(Math.abs(inside - across) < 6, `边界落差过大 ${inside} vs ${across}`);
  }
});

test('常见深度在 15 到 70 之间，礁区更浅，海沟更深', () => {
  let deep = 0, shallow = 0, n = 0;
  for (let x = -2000; x <= 2000; x += 50) for (let z = -2000; z <= 2000; z += 50) {
    const h = terrainHeight(x, z, 20261208); n++;
    if (h < -80) deep++; if (h > -20 && h < 0) shallow++;
  }
  assert.ok(shallow / n > 0.05 && shallow / n < 0.6);
  assert.ok(deep / n > 0.01 && deep / n < 0.35);
});

test('区块内容都落在区块范围内且贴着地形', () => {
  const c = chunkContent(0, 0, 20261208);
  for (const d of c.decorations) {
    assert.ok(d.x >= 0 && d.x < CHUNK && d.z >= 0 && d.z < CHUNK);
    assert.ok(Math.abs(d.y - terrainHeight(d.x, d.z, 20261208)) < 3.5);
  }
  for (const g of c.groups) assert.ok(g.species && g.count > 0);
});
```

- [x] 步骤 2：运行 `npm test`，预期 FAIL（模块不存在）
- [x] 步骤 3：实现 `rng.js`（`hash2`、`mulberry32`、`valueNoise2`、`fbm2`、`smoothstep`）和 `world.js`（`CHUNK=64`、`terrainHeight(x,z,seed)`、`biomeAt(x,z,seed)`、`chunkContent(cx,cz,seed)` 返回 `{cx,cz,decorations,groups}`），数值按规格第 5 节
- [x] 步骤 4：运行 `npm test`，预期 PASS
- [x] 步骤 5：`git commit -m "feat: 世界生成与工程骨架"`

### 任务 2：物种表、图鉴、鲸鱼运动

**文件：** `src/core/species.js`、`src/core/codex.js`、`src/core/whale.js`、`tests/core.test.mjs`

- [x] 步骤 1：写失败的测试

```js
test('34 种物种参数合法', () => {
  assert.equal(SPECIES.length, 34);
  for (const s of SPECIES) {
    assert.ok(s.id && s.name && s.desc && s.model && s.reaction);
    assert.ok(s.yMin < s.yMax && s.radius > 0 && s.size > 0);
    assert.ok(s.zones.length > 0);
  }
});

test('蓄满跃起高度大于 18，蓄力为零小于 6', () => {
  const full = leapHeight(1), none = leapHeight(0);
  assert.ok(full > 18 && none < 6);
});

test('鲸鱼不会穿过海底', () => {
  const w = createWhale(); w.y = 5; w.pitch = -1.1;
  const env = { height: () => -20 };
  for (let i = 0; i < 600; i++) stepWhale(w, { turn: 0, pitch: -1, sprint: true, breach: false, sing: false }, 1 / 60, env);
  assert.ok(w.y >= -20 + 1.6);
});

test('水下不能自己游出水面', () => {
  const w = createWhale(); w.y = -10;
  const env = { height: () => -200 };
  for (let i = 0; i < 600; i++) stepWhale(w, { turn: 0, pitch: 1, sprint: true, breach: false, sing: false }, 1 / 60, env);
  assert.ok(w.y <= -0.5);
});

test('图鉴解锁、存档读写、完成后判定', () => {
  const c = createCodex();
  assert.equal(discover(c, 'manta'), true);
  assert.equal(discover(c, 'manta'), false);
  assert.equal(discover(c, '不存在的物种'), false);
  const back = deserialize(serialize(c));
  assert.equal(back.found.manta, true);
  assert.equal(isComplete(back), false);
});
```

- [x] 步骤 2：运行 `npm test`，预期 FAIL
- [x] 步骤 3：实现三个模块，数值按规格第 4、6 节；`stepWhale(w, input, dt, env)` 返回事件数组（`launch`、`splash`、`sing`），`leapHeight(power)` 由起跳速度推出
- [x] 步骤 4：运行 `npm test`，预期 PASS
- [x] 步骤 5：`git commit -m "feat: 物种表、图鉴、鲸鱼运动"`

### 任务 3：动物群行为

**文件：** `src/core/creatures.js`、`tests/core.test.mjs`

- [x] 步骤 1：写失败的测试

```js
test('动物群成员数量与物种一致，位置始终有限', () => {
  const g = createGroup({ species: 'sardine', x: 10, z: 20, y: -20, count: 40, seed: 7 });
  assert.equal(g.members.length, 40);
  for (let i = 0; i < 300; i++) stepGroup(g, 1 / 30, { x: 0, y: -5, z: 0 }, { height: () => -60 });
  for (const m of g.members) assert.ok(Number.isFinite(m.x + m.y + m.z));
});

test('鸣叫后附近的动物会靠近鲸鱼', () => {
  const g = createGroup({ species: 'dolphin', x: 40, z: 0, y: -5, count: 3, seed: 1 });
  const whale = { x: 0, y: -5, z: 0, singing: 3 };
  const before = Math.hypot(g.cx - whale.x, g.cz - whale.z);
  for (let i = 0; i < 120; i++) stepGroup(g, 1 / 30, whale, { height: () => -60 });
  const after = Math.hypot(g.cx - whale.x, g.cz - whale.z);
  assert.ok(after < before);
});
```

- [x] 步骤 2：运行 `npm test`，预期 FAIL
- [x] 步骤 3：实现 `createGroup`、`stepGroup`、`nearestDistance`；反应类型按规格第 6 节（不躲 / 躲开 / 伴游 / 绕圈 / 原地 / 鼓胀 / 喷墨）
- [x] 步骤 4：运行 `npm test`，预期 PASS
- [x] 步骤 5：`git commit -m "feat: 动物群行为"`

### 任务 4：场景骨架——天空、海面、海底

**文件：** `src/render/scene.js`、`materials.js`、`sky.js`、`water.js`、`terrain.js`、`src/main.js`（最小循环）、`src/template.html`、`tests/shots.mjs`

- [x] 步骤 1：实现渲染器、卡通材质工厂、天空与积云、海面着色、海底区块与装饰实例；`main.js` 先只做「相机在固定位置看世界」
- [x] 步骤 2：`npm run build`，用 `tests/shots.mjs` 截水面以上、水下、礁区、深海四张图
- [x] 步骤 3：用看图工具逐张检查：天空渐变和积云是否明快、海面是否有泡沫和波光、水下是否有雾气和光斑、区块接缝是否可见；不达标就改到达标
- [x] 步骤 4：`git commit -m "feat: 天空、海面、海底"`

### 任务 5：鲸鱼、镜头、输入——能游起来

**文件：** `src/render/whaleModel.js`、`camera.js`、`src/input.js`、`src/main.js`

- [x] 步骤 1：程序化鲸鱼模型（身体、尾鳍、胸鳍、背鳍、眼睛、腹部条纹），身体随游动起伏
- [x] 步骤 2：跟随镜头、键盘输入、主循环接上 `stepWhale`
- [x] 步骤 3：截图检查鲸鱼造型（侧、前、后、俯视）和游动；按规格第 7 节调整到圆润友好
- [x] 步骤 4：键盘实测：前进、转向、浮潜、冲刺不会卡死或穿模；`git commit -m "feat: 鲸鱼、镜头、输入"`

### 任务 6：动物渲染与图鉴解锁

**文件：** `src/render/fauna.js`、`src/main.js`、`src/ui.js`（提示卡片）

- [x] 步骤 1：按物种族实现模型生成器（鱼、鲸豚、鳐、龟、水母、头足、鳗带、海马、底栖、鳍足、鸟），每种一个实例化网格
- [x] 步骤 2：每帧从 core 的动物群状态写入实例矩阵；进入发现半径时解锁图鉴并弹提示卡片
- [x] 步骤 3：截图检查每族造型和游动；跑一遍「全物种巡礼」脚本确认 34 种都能生成并解锁
- [x] 步骤 4：`git commit -m "feat: 动物与图鉴解锁"`

### 任务 7：跃出水面、鸣叫、特效

**文件：** `src/render/fx.js`、`src/core/whale.js`（已定）、`src/main.js`

- [x] 步骤 1：水花、落水水花、水面涟漪、彩虹、声波圈、气泡、浮游微粒、光束
- [x] 步骤 2：截图检查跃出瞬间、空中、落水、彩虹四个画面；蓄力环随下潜变满
- [x] 步骤 3：`git commit -m "feat: 跃出水面与特效"`

### 任务 8：界面与声音

**文件：** `src/ui.js`、`src/audio.js`、`src/template.html`、`src/main.js`

- [x] 步骤 1：标题页、HUD（深度、蓄力环、图鉴进度、跃起记录）、图鉴页、暂停与设置、竖屏提示、触控键
- [x] 步骤 2：WebAudio 合成：水下与海面环境声、鲸歌、水花、发现铃音、背景音乐、静音
- [x] 步骤 3：手机尺寸（844×390）和桌面尺寸截图检查排版，不遮挡鲸鱼
- [x] 步骤 4：`git commit -m "feat: 界面与声音"`

### 任务 9：鲸群庆典、画质自适应、收尾

**文件：** `src/main.js`、`src/render/scene.js`、`src/render/fauna.js`、`README.md`

- [x] 步骤 1：图鉴集齐后 6 头座头鲸伴游并一起跃出，横幅提示
- [x] 步骤 2：帧时间超过 22 毫秒自动降档；页面切后台自动暂停
- [x] 步骤 3：完整回归：逻辑测试、桌面与手机截图、控制台零报错、无外部请求
- [x] 步骤 4：写 README（玩法、目录、构建与测试、实测记录、未验证部分）
- [x] 步骤 5：`git commit -m "feat: 鲸群庆典、画质自适应、文档"`

### 任务 10：交付

- [x] 步骤 1：起本机局域网服务，生成二维码，手机和平板扫码即玩
- [x] 步骤 2：`present` 交付 `index.html` 和 `README.md`，说明已验证范围与已知限制
