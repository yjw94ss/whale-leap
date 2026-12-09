// 无限海域：地形高度、区域划分、每个区块里的装饰和动物群。
// 全部由种子决定，同一个种子永远得到同一片海。

import { fbm2, valueNoise2, smoothstep, hash2, mulberry32 } from './rng.js';
import { SPECIES_BY_ZONE, spreadOf } from './species.js';

export const CHUNK = 64;            // 区块边长（单位）
export const WATER_Y = 0;           // 水面高度
export const DEFAULT_SEED = 20261208;
export const LOAD_RADIUS = 2;       // 加载半径 2 → 5×5 个区块

const lerp = (a, b, t) => a + (b - a) * t;

/**
 * 采样一个点的地形。返回高度 h（水下为负）和各种区域权重（0..1）。
 * 高度是若干层平滑噪声叠加的结果，处处连续。
 */
export function sample(x, z, seed = DEFAULT_SEED) {
  const shelf = fbm2(x * 0.0025, z * 0.0025, seed + 11, 3);
  const detail = fbm2(x * 0.02, z * 0.02, seed + 23, 4);
  const trenchN = fbm2(x * 0.0016, z * 0.0016, seed + 37, 2);
  const reefN = fbm2(x * 0.006, z * 0.006, seed + 51, 3);
  const islandN = fbm2(x * 0.0035, z * 0.0035, seed + 71, 2);
  const kelpN = valueNoise2(x * 0.009, z * 0.009, seed + 91);

  // 阈值按噪声的实际分布取：礁区约 15%、海沟约 13%、小岛约 5%、海带约 20%、沙地约 18%
  const trench = smoothstep(0.40, 0.52, trenchN);
  const reef = smoothstep(0.26, 0.38, reefN);
  const island = smoothstep(0.42, 0.56, islandN);
  const kelp = smoothstep(0.66, 0.76, kelpN);
  const sand = 1 - smoothstep(0.24, 0.34, kelpN);

  // 常见深度 20~60
  let h = -(18 + Math.min(1, Math.max(0, shelf + 0.45)) * 42) + (detail + 0.05) * 12;
  h += sand * 10;                       // 沙地更浅
  h -= trench * 80;                     // 海沟 90~140
  h = lerp(h, -(6 + (detail + 0.5) * 12), reef);          // 礁区 6~18

  // 小岛：先抬出一圈浅滩，再升起陆地
  const shelfM = smoothstep(0, 0.55, island);
  const landM = smoothstep(0.55, 1, island);
  h = lerp(h, -2.5, shelfM);
  h = lerp(h, 3 + (detail + 0.5) * 9, landM);

  return { h, reef, trench, island, kelp, sand };
}

/** 海底高度（水面是 0，越深越负） */
export function terrainHeight(x, z, seed = DEFAULT_SEED) {
  return sample(x, z, seed).h;
}

/** 区域名：reef 珊瑚礁 / kelp 海带森林 / sand 沙地 / open 开阔海 / deep 深海海沟 / island 小岛 */
export function biomeAt(x, z, seed = DEFAULT_SEED) {
  const s = sample(x, z, seed);
  if (s.h > -1.5) return 'island';
  if (s.reef > 0.5) return 'reef';
  if (s.trench > 0.5) return 'deep';
  if (s.kelp > 0.5) return 'kelp';
  if (s.sand > 0.5) return 'sand';
  return 'open';
}

// 每种区域的装饰密度（每区块候选点数）和类型权重
const DECOR = {
  reef: { density: 1.0, types: { coralBranch: 6, coralBrain: 4, coralFan: 4, anemone: 3, rock: 2, seagrass: 3 } },
  kelp: { density: 0.9, types: { kelp: 8, rock: 1.5, seagrass: 3 } },
  sand: { density: 0.32, types: { seagrass: 4, rock: 2, coralBranch: 0.6 } },
  open: { density: 0.18, types: { rock: 3, seagrass: 2 } },
  deep: { density: 0.18, types: { rock: 3, seagrass: 1 } },
  island: { density: 0.4, types: { shrub: 6, rock: 3 } },
};
const CANDIDATES = 46;
// 每种装饰成簇生长（[最少, 最多] 株），主株大、周围的小
const CLUSTER = {
  coralBranch: [2, 4], coralBrain: [1, 3], coralFan: [2, 4], anemone: [2, 3],
  rock: [1, 3], seagrass: [2, 4], kelp: [2, 4], shrub: [1, 3],
};
const SIZE = {
  coralBranch: 2.4, coralBrain: 2.0, coralFan: 2.2, anemone: 1.8,
  rock: 1.5, seagrass: 1.6, kelp: 1.0, shrub: 1.0,
};

function pickWeighted(entries, r) {
  // entries: [{ weight, ... }]，按权重抽一个
  let total = 0;
  for (const e of entries) total += e.weight;
  let t = r * total;
  for (const e of entries) {
    t -= e.weight;
    if (t <= 0) return e;
  }
  return entries[entries.length - 1];
}

function pickType(types, r) {
  const entries = Object.entries(types).map(([type, weight]) => ({ type, weight }));
  return pickWeighted(entries, r).type;
}

/**
 * 一个区块里的全部内容。纯函数：同样的 (cx, cz, seed) 永远得到同样的结果。
 * 返回 { cx, cz, decorations, groups }
 *   decorations: [{ type, x, y, z, s, r, v }]   s 缩放、r 朝向、v 0..1 变体
 *   groups:      [{ species, x, y, z, count, spread, seed }]
 */
export function chunkContent(cx, cz, seed = DEFAULT_SEED) {
  const rnd = mulberry32(Math.floor(hash2(cx, cz, seed + 101) * 4294967296));
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const decorations = [];
  const groups = [];

  for (let i = 0; i < CANDIDATES; i++) {
    const x = x0 + rnd() * CHUNK;
    const z = z0 + rnd() * CHUNK;
    const pick = rnd(), tr = rnd(), ts = rnd();
    const s = sample(x, z, seed);
    const biome = biomeAt(x, z, seed);
    const plan = DECOR[biome];
    if (pick > plan.density) continue;
    const type = pickType(plan.types, tr);
    // 装饰要长在水下（灌木除外）
    if (type !== 'shrub' && s.h > -1.2) continue;
    if (type === 'shrub' && s.h < 0.6) continue;
    const [lo, hi] = CLUSTER[type] || [1, 1];
    const n = lo + Math.floor(rnd() * (hi - lo + 1));
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      const d = k === 0 ? 0 : 1.4 + rnd() * 3.4;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      const h = k === 0 ? s.h : terrainHeight(px, pz, seed);
      if (type !== 'shrub' && h > -1.2) continue;
      if (type === 'shrub' && h < 0.6) continue;
      const scale = SIZE[type] * (k === 0 ? 0.75 + ts * 0.5 : 0.35 + rnd() * 0.45);
      decorations.push({ type, x: px, y: h, z: pz, s: scale, r: rnd() * Math.PI * 2, v: rnd() });
    }
  }

  // 动物要多：每块尝试 9~12 群，再按区域决定留多少（珊瑚礁、海带森林最密）
  const GROUP_KEEP = { reef: 1, kelp: 0.95, sand: 0.55, open: 0.7, deep: 0.4, island: 0.25 };
  const nGroups = 9 + Math.floor(rnd() * 4);
  for (let i = 0; i < nGroups; i++) {
    const gx = x0 + rnd() * CHUNK;
    const gz = z0 + rnd() * CHUNK;
    const rs = rnd(), rc = rnd(), ry = rnd(), rseed = rnd(), rkeep = rnd();
    const zone = biomeAt(gx, gz, seed);
    if (rkeep > (GROUP_KEEP[zone] ?? 0.5)) continue;
    const pool = SPECIES_BY_ZONE[zone];
    if (!pool || pool.length === 0) continue;
    const sp = pickWeighted(pool, rs).species;
    const h = terrainHeight(gx, gz, seed);

    let y;
    if (sp.above) {
      y = sp.yMin + ry * (sp.yMax - sp.yMin);
    } else if (sp.bottom) {
      if (h > -3) continue;                 // 太浅，贴不住
      y = h + sp.lift;
    } else {
      const lo = Math.max(sp.yMin, h + 2.5);
      const hi = Math.min(sp.yMax, -0.8);
      if (hi <= h + 2.5) continue;          // 这片水太浅，放不下
      y = lo < hi ? lo + ry * (hi - lo) : hi;
    }

    const count = sp.group[0] + Math.floor(rc * (sp.group[1] - sp.group[0] + 1));
    groups.push({
      species: sp.id,
      x: gx, y, z: gz,
      count,
      spread: spreadOf(sp),
      seed: Math.floor(rseed * 4294967296),
    });
  }

  return { cx, cz, decorations, groups };
}

/** 区块里需要的区块键 */
export function chunkKey(cx, cz) {
  return `${cx},${cz}`;
}

/** 世界坐标 → 区块坐标 */
export function chunkOf(x, z) {
  return { cx: Math.floor(x / CHUNK), cz: Math.floor(z / CHUNK) };
}
