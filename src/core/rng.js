// 种子随机与噪声。全部是纯函数，不依赖浏览器，Node 里可以直接测。

/** 整数格点哈希 → [0,1) */
export function hash2(ix, iz, seed) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** 32 位种子随机数发生器，返回 () => [0,1) */
export function mulberry32(a) {
  let s = a | 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** 二维值噪声 → [0,1]，格点之间用五次曲线过渡，连续可导 */
export function valueNoise2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = fade(x - ix), fz = fade(z - iz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** 分形噪声 → 约 [-1,1] */
export function fbm2(x, z, seed, octaves = 4, lacunarity = 2, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0, fx = x, fz = z;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise2(fx, fz, seed + i * 101) * 2 - 1) * amp;
    norm += amp;
    amp *= gain;
    fx *= lacunarity;
    fz *= lacunarity;
  }
  return sum / norm;
}
