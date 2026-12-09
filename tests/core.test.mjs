// 核心逻辑测试：node tests/core.test.mjs
// 只测 src/core 里的纯逻辑，不碰渲染。

import assert from 'node:assert/strict';
import { hash2, mulberry32, valueNoise2, fbm2 } from '../src/core/rng.js';
import { SPECIES, SPECIES_BY_ZONE, SPECIES_BY_ID } from '../src/core/species.js';
import { CHUNK, DEFAULT_SEED, terrainHeight, biomeAt, chunkContent } from '../src/core/world.js';
import { WHALE, createWhale, stepWhale, leapHeight } from '../src/core/whale.js';
import { createGroup, stepGroup, nearestDistance } from '../src/core/creatures.js';
import { createCodex, discover, count, isComplete, serialize, deserialize } from '../src/core/codex.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('FAIL  ' + name);
    console.error(e);
    process.exitCode = 1;
  }
}

console.log('rng');
test('hash2 落在 [0,1) 且确定', () => {
  for (let i = 0; i < 200; i++) {
    const v = hash2(i * 7 - 300, i * 13 + 40, DEFAULT_SEED);
    assert.ok(v >= 0 && v < 1);
    assert.equal(v, hash2(i * 7 - 300, i * 13 + 40, DEFAULT_SEED));
  }
});
test('mulberry32 落在 [0,1)', () => {
  const r = mulberry32(12345);
  for (let i = 0; i < 1000; i++) {
    const v = r();
    assert.ok(v >= 0 && v < 1);
  }
});
test('valueNoise2 连续', () => {
  let prev = valueNoise2(0, 0, 1);
  for (let i = 1; i <= 400; i++) {
    const v = valueNoise2(i * 0.01, 0, 1);
    assert.ok(Math.abs(v - prev) < 0.05, `第 ${i} 步跳变 ${Math.abs(v - prev)}`);
    prev = v;
  }
});
test('fbm2 大致落在 [-1,1]', () => {
  for (let i = 0; i < 500; i++) {
    const v = fbm2(i * 0.37, i * 0.11, 7, 4);
    assert.ok(v >= -1 && v <= 1);
  }
});

console.log('species');
test('共 34 种，id 不重复', () => {
  assert.equal(SPECIES.length, 34);
  assert.equal(new Set(SPECIES.map((s) => s.id)).size, 34);
});
test('每种参数合法', () => {
  for (const s of SPECIES) {
    assert.ok(s.name && s.desc, `${s.id} 缺名称或介绍`);
    assert.ok(s.zones.length > 0, `${s.id} 没有区域`);
    assert.ok(s.yMin < s.yMax, `${s.id} 水层颠倒`);
    assert.ok(s.size > 0 && s.speed >= 0 && s.radius > 0, `${s.id} 数值非法`);
    assert.ok(s.group[0] >= 1 && s.group[1] >= s.group[0], `${s.id} 群体数量非法`);
    assert.ok(SPECIES_BY_ID[s.id] === s);
    assert.ok(typeof s.model === 'string' && typeof s.look === 'object', `${s.id} 缺模型定义`);
  }
});
test('每个区域都有物种', () => {
  for (const z of ['reef', 'kelp', 'sand', 'open', 'deep', 'island']) {
    assert.ok(SPECIES_BY_ZONE[z].length > 0, `${z} 没有物种`);
  }
});

console.log('world');
test('地形高度处处连续', () => {
  for (let i = -20; i < 20; i++) {
    for (let j = -20; j < 20; j++) {
      const x = i * 3.7 + 0.5, z = j * 2.9 + 0.5;
      const a = terrainHeight(x, z);
      const b = terrainHeight(x + 0.5, z + 0.5);
      assert.ok(Math.abs(a - b) < 3, `(${x},${z}) 处跳变 ${Math.abs(a - b)}`);
    }
  }
});
test('深度范围合理：最浅不超过 +16，最深不浅于 -150', () => {
  let max = -Infinity, min = Infinity;
  for (let i = 0; i < 20000; i++) {
    const x = (i * 37.3) % 5000 - 2500, z = (i * 91.7) % 5000 - 2500;
    const h = terrainHeight(x, z);
    if (h > max) max = h;
    if (h < min) min = h;
  }
  assert.ok(max <= 16, `最高 ${max}`);
  assert.ok(min >= -150, `最深 ${min}`);
});
test('六种区域都能出现', () => {
  const seen = new Set();
  for (let i = 0; i < 40000 && seen.size < 6; i++) {
    const x = (i * 53.1) % 8000 - 4000, z = (i * 97.3) % 8000 - 4000;
    seen.add(biomeAt(x, z));
  }
  for (const z of ['reef', 'kelp', 'sand', 'open', 'deep', 'island']) {
    assert.ok(seen.has(z), `没找到 ${z}`);
  }
});
test('区块内容确定，且只依赖本区块', () => {
  const a = chunkContent(3, -2);
  const b = chunkContent(3, -2);
  assert.deepEqual(a, b);
  const c = chunkContent(4, -2);
  assert.notDeepEqual(a.groups, c.groups);
});
test('区块里的动物群都合法', () => {
  for (let cx = -3; cx <= 3; cx++) {
    for (let cz = -3; cz <= 3; cz++) {
      const { groups, decorations } = chunkContent(cx, cz);
      assert.ok(groups.length <= 12, `区块 ${cx},${cz} 有 ${groups.length} 群`);
      for (const g of groups) {
        assert.ok(SPECIES_BY_ID[g.species], `未知物种 ${g.species}`);
        assert.ok(g.count >= 1 && g.count <= 60);
        assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z));
        assert.ok(g.x >= cx * CHUNK && g.x < (cx + 1) * CHUNK);
        assert.ok(g.z >= cz * CHUNK && g.z < (cz + 1) * CHUNK);
        const sp = SPECIES_BY_ID[g.species];
        if (!sp.above) assert.ok(g.y < 0, `${g.species} 在水面以上`);
      }
      for (const d of decorations) {
        assert.ok(Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.z) && d.s > 0);
      }
    }
  }
});
test('相邻区块的物种加起来能覆盖 30 种以上', () => {
  const seen = new Set();
  for (let cx = -12; cx <= 12; cx++) {
    for (let cz = -12; cz <= 12; cz++) {
      for (const g of chunkContent(cx, cz).groups) seen.add(g.species);
    }
  }
  assert.ok(seen.size >= 30, `25×25 个区块只出现 ${seen.size} 种`);
});

console.log('whale');
const flat = { terrainHeight: () => -60 };
const DT = 1 / 60;
test('蓄满能跃 23 单位左右', () => {
  assert.ok(Math.abs(leapHeight(1) - 23.27) < 0.2, `实际 ${leapHeight(1)}`);
  assert.ok(leapHeight(0) < leapHeight(0.5) && leapHeight(0.5) < leapHeight(1));
});
test('深而快时约 3 秒蓄满', () => {
  const w = createWhale();
  w.y = -45;
  let t = 0;
  while (w.charge < 1 && t < 10) {
    stepWhale(w, { boost: true }, DT, flat);
    t += DT;
  }
  assert.ok(t > 2.5 && t < 4.5, `用了 ${t.toFixed(2)} 秒`);
});
test('浅而慢时约 2.5 秒掉光', () => {
  const w = createWhale();
  w.y = -5;
  w.charge = 1;
  let t = 0;
  while (w.charge > 0 && t < 10) {
    stepWhale(w, {}, DT, flat);
    t += DT;
  }
  assert.ok(t > 2 && t < 3, `用了 ${t.toFixed(2)} 秒`);
});
test('中间水层保持蓄力不变', () => {
  const w = createWhale();
  w.y = -20;
  w.speed = 10;
  w.charge = 0.5;
  for (let i = 0; i < 120; i++) stepWhale(w, { boost: true }, DT, flat);
  assert.ok(Math.abs(w.charge - 0.5) < 1e-9);
});
test('按跃起后冲出水面再落回水里', () => {
  const w = createWhale();
  w.y = -45;
  w.charge = 1;
  let leap = null, splash = null, apex = -Infinity;
  for (let i = 0; i < 60 * 12 && !splash; i++) {
    const ev = stepWhale(w, { boost: true, leap: i === 0 }, DT, flat);
    for (const e of ev) {
      if (e.type === 'leap') leap = e;
      if (e.type === 'splash') splash = e;
    }
    if (w.airborne) apex = Math.max(apex, w.y);
  }
  assert.ok(leap, '没有 leap 事件');
  assert.equal(leap.power, 1);
  assert.ok(splash, '没有 splash 事件');
  assert.ok(Math.abs(apex - 23.27) < 1.5, `最高点 ${apex.toFixed(2)}`);
  assert.ok(!w.airborne);
});
test('没蓄力也能小跳', () => {
  const w = createWhale();
  w.y = -3;
  let leap = null;
  for (let i = 0; i < 240 && !leap; i++) {
    for (const e of stepWhale(w, { leap: i === 0 }, DT, flat)) if (e.type === 'leap') leap = e;
  }
  assert.ok(leap && leap.height > 2 && leap.height < 8, `高度 ${leap && leap.height}`);
});
test('随机乱按 120 秒不出 NaN、不出水面、不穿海底', () => {
  const env = { terrainHeight: (x, z) => terrainHeight(x, z) };
  const w = createWhale();
  w.x = 300; w.z = -200;
  const r = mulberry32(99);
  const input = { steer: 0, dive: 0, leap: false, boost: false, song: false };
  for (let i = 0; i < 60 * 120; i++) {
    if (i % 30 === 0) {
      input.steer = r() * 2 - 1;
      input.dive = r() * 2 - 1;
      input.boost = r() < 0.4;
    }
    input.leap = r() < 0.02;
    input.song = r() < 0.01;
    const ev = stepWhale(w, input, DT, env);
    for (const e of ev) assert.ok(['song', 'leap', 'splash'].includes(e.type));
    assert.ok(Number.isFinite(w.x) && Number.isFinite(w.y) && Number.isFinite(w.z));
    assert.ok(Number.isFinite(w.yaw) && Number.isFinite(w.pitch) && Number.isFinite(w.speed));
    if (!w.airborne) {
      assert.ok(w.y <= WHALE.SURFACE_Y + 1e-6, `第 ${i} 步浮出水面 y=${w.y}`);
      assert.ok(w.y >= env.terrainHeight(w.x, w.z) + WHALE.FLOOR_CLEARANCE - 1e-6, `第 ${i} 步穿底`);
    }
    assert.ok(w.charge >= 0 && w.charge <= 1);
    assert.ok(Math.abs(w.pitch) <= 1.36);
  }
});
test('撞到小岛会转向而不是爬上岸', () => {
  // 找一个岛的中心
  let ix = 0, iz = 0;
  for (let i = 0; i < 40000; i++) {
    const x = (i * 53.1) % 8000 - 4000, z = (i * 97.3) % 8000 - 4000;
    if (terrainHeight(x, z) > 6) { ix = x; iz = z; break; }
  }
  assert.ok(ix !== 0 || iz !== 0, '没找到岛');
  const env = { terrainHeight: (x, z) => terrainHeight(x, z) };
  const w = createWhale();
  w.x = ix - 60; w.z = iz; w.y = -8;
  w.yaw = Math.atan2(60, 0); // 朝岛游
  for (let i = 0; i < 60 * 40; i++) {
    stepWhale(w, { steer: 0, dive: 0, boost: true }, DT, env);
    assert.ok(!w.airborne);
    assert.ok(terrainHeight(w.x, w.z) <= WHALE.SHORE_LIMIT + 1e-6, '爬上岸了');
  }
});

console.log('creatures');
test('群体的成员数等于定义', () => {
  const { groups } = chunkContent(1, 1);
  for (const def of groups) {
    const g = createGroup(def);
    assert.equal(g.members.length, def.count);
    assert.equal(g.sp, SPECIES_BY_ID[def.species]);
    for (const m of g.members) {
      assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.z));
      assert.ok(m.scale > 0);
    }
  }
});
test('nearestDistance 找得到最近的成员', () => {
  const g = createGroup({ species: 'sardine', x: 0, y: -10, z: 0, count: 20, spread: 4, seed: 5 });
  const m = g.members[3];
  assert.ok(nearestDistance(g, m.x, m.y, m.z) < 1e-6);
  assert.equal(nearestDistance(g, 500, -10, 500), Infinity);
});
test('各种反应推 60 秒都不出 NaN', () => {
  const env = { terrainHeight: (x, z) => terrainHeight(x, z) };
  const w = createWhale();
  w.y = -12;
  for (const sp of SPECIES) {
    const g = createGroup({ species: sp.id, x: 40, y: sp.bottom ? -20 : sp.above ? 8 : -10, z: 0, count: sp.group[1], spread: 4, seed: 11 });
    const ctx = { whale: w, events: [], terrainHeight: env.terrainHeight, song: false };
    for (let i = 0; i < 60 * 60; i++) {
      ctx.song = i === 100;
      w.x = Math.sin(i * 0.01) * 30;
      w.z = Math.cos(i * 0.013) * 30;
      stepGroup(g, DT, ctx);
    }
    for (const m of g.members) {
      assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y) && Number.isFinite(m.z), `${sp.id} 位置 NaN`);
      assert.ok(Number.isFinite(m.yaw) && Number.isFinite(m.pitch) && Number.isFinite(m.amp), `${sp.id} 朝向 NaN`);
      if (!sp.above) assert.ok(m.y < 0.5, `${sp.id} 成员跑到水面以上 y=${m.y}`);
    }
  }
});
test('会躲的动物在鲸鱼靠近时确实远离', () => {
  const w = createWhale();
  w.y = -10;
  const g = createGroup({ species: 'sardine', x: 0, y: -10, z: 0, count: 30, spread: 4, seed: 3 });
  const ctx = { whale: w, events: [], terrainHeight: () => -60, song: false };
  for (let i = 0; i < 120; i++) stepGroup(g, DT, ctx);
  const before = Math.hypot(g.cx - w.x, g.cz - w.z);
  w.x = 2; w.z = 0; // 鲸鱼闯进鱼群
  for (let i = 0; i < 180; i++) stepGroup(g, DT, ctx);
  const after = Math.hypot(g.cx - w.x, g.cz - w.z);
  assert.ok(after > before + 5, `只从 ${before.toFixed(1)} 躲到 ${after.toFixed(1)}`);
});
test('伴游的动物会靠到鲸鱼身边', () => {
  const w = createWhale();
  w.y = -8;
  const g = createGroup({ species: 'dolphin', x: 0, y: -8, z: 0, count: 3, spread: 3, seed: 8 });
  const ctx = { whale: w, events: [], terrainHeight: () => -60, song: false };
  w.x = 18; w.z = 0;
  for (let i = 0; i < 60 * 8; i++) stepGroup(g, DT, ctx);
  const d = Math.hypot(g.cx - w.x, g.cz - w.z);
  assert.ok(d < 14, `伴游距离 ${d.toFixed(1)}`);
});

console.log('庆典鲸群');
test('主鲸起跳后，鲸群成员错开时间一起跃出水面并落回', () => {
  const g = Object.assign(createGroup({ species: 'humpback', x: 0, z: 0, y: -3, count: 3, spread: 2, seed: 5 }), { pod: true });
  const w = createWhale();
  w.x = 0; w.y = -3; w.z = 0;
  const ctx = { whale: w, events: [], terrainHeight: () => -60, song: false, podLeap: 0 };
  for (let i = 0; i < 30; i++) stepGroup(g, DT, ctx); // 还没起跳：没有人在空中
  assert.ok(g.members.every((m) => m.leap === 0));
  ctx.podLeap = 1;
  let maxY = -Infinity;
  const ripples = [];
  for (let i = 0; i < 60 * 6; i++) {
    ctx.events = [];
    stepGroup(g, DT, ctx);
    for (const e of ctx.events) if (e.type === 'ripple') ripples.push(e);
    for (const m of g.members) maxY = Math.max(maxY, m.y);
  }
  assert.ok(maxY > 1, `最高只到 ${maxY.toFixed(2)}，没跃出水面`);
  assert.ok(ripples.length >= 6, `落水涟漪 ${ripples.length} 次（起跳+落水各 3 次）`);
  assert.ok(g.members.every((m) => m.leap === 0 && m.y <= -0.4), '落水后应回到水面下');
});
test('主鲸游远后，庆典鲸群仍会跟上队形位置', () => {
  const g = Object.assign(createGroup({ species: 'humpback', x: 0, z: 0, y: -3, count: 1, spread: 2, seed: 5 }), { pod: true, slot: { lat: 10, fwd: 13 } });
  const w = createWhale();
  w.x = 0; w.y = -4; w.z = 0; w.yaw = 0;
  const ctx = { whale: w, events: [], terrainHeight: () => -60, song: false };
  w.z = 80; // 主鲸一下子到了 80 单位外（跃出水面后会这样）
  for (let i = 0; i < 60 * 12; i++) stepGroup(g, DT, ctx);
  // yaw = 0 时前方是 +z、右方是 -x，所以队形位置是 (-10, +13)
  const off = Math.hypot(g.cx - w.x + 10, g.cz - w.z - 13);
  assert.ok(off < 3, `离队形位置还差 ${off.toFixed(1)}`);
});
test('不是庆典鲸群不会跟着起跳', () => {  const g = createGroup({ species: 'humpback', x: 0, z: 0, y: -3, count: 2, spread: 2, seed: 5 });
  const w = createWhale();
  w.x = 0; w.y = -3; w.z = 0;
  const ctx = { whale: w, events: [], terrainHeight: () => -60, song: false, podLeap: 1 };
  let maxY = -Infinity;
  for (let i = 0; i < 60 * 6; i++) {
    stepGroup(g, DT, ctx);
    for (const m of g.members) maxY = Math.max(maxY, m.y);
  }
  assert.ok(maxY <= -0.4, `不该跃出水面，实际最高 ${maxY.toFixed(2)}`);
});
test('飞鱼靠近鲸鱼时会跃出水面', () => {
  const g = createGroup({ species: 'flyingfish', x: 0, z: 0, y: -1.5, count: 8, spread: 1, seed: 3 });
  const w = createWhale();
  w.x = 0; w.y = -1.5; w.z = 0;
  const ctx = { whale: w, events: [], terrainHeight: () => -60, song: false };
  let maxY = -Infinity;
  for (let i = 0; i < 60 * 20; i++) {
    stepGroup(g, DT, ctx);
    for (const m of g.members) maxY = Math.max(maxY, m.y);
  }
  assert.ok(maxY > 0.5, `飞鱼最高只到 ${maxY.toFixed(2)}`);
});

console.log('codex');test('发现、计数、完成、存档', () => {
  const c = createCodex();
  assert.equal(count(c), 0);
  assert.equal(discover(c, 'gull'), true);
  assert.equal(discover(c, 'gull'), false);
  assert.equal(count(c), 1);
  assert.equal(isComplete(c, 34), false);
  const back = deserialize(serialize(c));
  assert.deepEqual(back, c);
  for (const s of SPECIES) discover(c, s.id);
  assert.equal(count(c), 34);
  assert.equal(isComplete(c, 34), true);
});
test('坏存档不影响游戏', () => {
  assert.deepEqual(deserialize('不是 JSON'), createCodex());
  assert.deepEqual(deserialize(null), createCodex());
  assert.deepEqual(deserialize('[1,2]'), createCodex());
  assert.deepEqual(deserialize('{"gull":"yes","seal":true}'), { found: { seal: true } });
});

console.log(`\n${passed} 项通过`);
if (process.exitCode) console.error('有测试失败');
