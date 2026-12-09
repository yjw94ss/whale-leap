// 海底地形与装饰。按区块生成、回收：鲸鱼每跨过一个区块，就换掉最远的那一圈。

import * as THREE from 'three';
import { CHUNK, LOAD_RADIUS, sample, terrainHeight, chunkContent, chunkKey, chunkOf } from '../core/world.js';
import { hash2, mulberry32 } from '../core/rng.js';
import { terrainMaterial, decorMaterial } from './materials.js';
import { rgb, mix, sweep, ball, fin, xform, paint, setWig, merge } from './geo.js';

const GRID = 21;                      // 每区块 21×21 个顶点
const STEP = CHUNK / (GRID - 1);
const MAX_CHUNKS = (LOAD_RADIUS * 2 + 1) ** 2;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// 地形配色：明亮通透，海底越深越蓝
const C_OPEN = rgb('#3f8fa3');
const C_SAND = rgb('#e8d9a8');
const C_KELP = rgb('#8a9c5c');
const C_DEEP = rgb('#1f4468');
const C_REEF = rgb('#f4e0c8');
const C_SHALLOW = rgb('#8fe0d4');
const C_BEACH = rgb('#f8e9bd');
const C_GRASS = rgb('#8fcb68');
const C_ROCK = rgb('#b9ae9d');
const C_ABYSS = rgb('#14304f');

function terrainColor(x, z, s) {
  const h = s.h;
  let c = C_OPEN;
  c = mix(c, C_SAND, s.sand * 0.9);
  c = mix(c, C_KELP, s.kelp * 0.75);
  c = mix(c, C_DEEP, s.trench * 0.9);
  c = mix(c, C_REEF, s.reef * 0.9);
  if (h > -4) c = mix(c, C_SHALLOW, smooth(-4, -0.8, h));
  if (h > -0.6) c = mix(c, C_BEACH, smooth(-0.6, 0.5, h));
  if (h > 1.6) c = mix(c, C_GRASS, smooth(1.6, 3.2, h));
  if (h > 6.5) c = mix(c, C_ROCK, smooth(6.5, 9, h) * 0.7);
  c = mix(c, C_ABYSS, smooth(-25, -130, h) * 0.85);
  const k = 0.92 + hash2(Math.floor(x / STEP), Math.floor(z / STEP), 7) * 0.16;
  return [c[0] * k, c[1] * k, c[2] * k];
}

// ───────────────────────── 装饰模型 ─────────────────────────
// 除棕榈外，模型都画成「下暗上亮」的白模，颜色由实例色决定，这样一种模型能有好几种颜色。

const tube = (pts, r0, r1, radial = 4) => sweep(pts, (t) => r0 + (r1 - r0) * t, radial);
const shade = (y0, y1) => (x, y) => {
  const k = 0.62 + 0.38 * smooth(y0, y1, y);
  return [k, k, k];
};

function coralBranchGeo() {
  const rnd = mulberry32(11);
  const parts = [];
  const grow = (from, dir, len, rad, depth) => {
    const to = [from[0] + dir[0] * len, from[1] + dir[1] * len, from[2] + dir[2] * len];
    parts.push(tube([from, to], rad, rad * 0.6));
    if (depth <= 0) return;
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2;
      const d = [Math.cos(a) * 0.75, 0.8, Math.sin(a) * 0.75];
      const l = Math.hypot(d[0], d[1], d[2]);
      grow(to, [d[0] / l, d[1] / l, d[2] / l], len * 0.74, rad * 0.66, depth - 1);
    }
  };
  grow([0, -0.05, 0], [0, 1, 0], 0.5, 0.17, 2);
  return paint(merge(parts), shade(-0.05, 1.0));
}

function coralBrainGeo() {
  const g = xform(ball(0.55, 9, 6), { scale: [1, 0.72, 1] });
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + Math.sin(x * 9) * Math.sin(z * 9) * 0.07;
    pos.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  return paint(g, shade(-0.2, 0.4));
}

function coralFanGeo() {
  const pts = [[0, 0]];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const a = -1.15 + (i / n) * 2.3;
    const r = i % 2 === 0 ? 1.0 : 0.84;
    pts.push([Math.sin(a) * r, Math.cos(a) * r]);
  }
  const g = xform(fin(pts), { pos: [0, 0, 0] });
  return paint(g, (x, y) => {
    const d = Math.hypot(x, y);
    const k = 0.6 + 0.4 * smooth(0.1, 1.0, d);
    return [k, k, k];
  });
}

function anemoneGeo() {
  const parts = [tube([[0, -0.05, 0], [0, 0.28, 0]], 0.24, 0.27, 6)];
  const rnd = mulberry32(23);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rnd() * 0.3;
    const lean = 0.22 + rnd() * 0.2;
    const h = 0.55 + rnd() * 0.3;
    const c = Math.cos(a), s = Math.sin(a);
    parts.push(tube([[c * 0.14, 0.26, s * 0.14], [c * (0.14 + lean * 0.5), 0.26 + h * 0.6, s * (0.14 + lean * 0.5)], [c * (0.14 + lean), 0.26 + h, s * (0.14 + lean)]], 0.055, 0.02, 3));
  }
  const g = merge(parts);
  paint(g, shade(0, 0.9));
  return setWig(g, (x, y) => Math.max(0, y - 0.26) * 0.35);
}

function rockGeo() {
  const g = ball(0.6, 7, 5);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + (hash2(Math.round(x * 50), Math.round(y * 50 + z * 37), 3) - 0.5) * 0.34;
    pos.setXYZ(i, x * k, y * k * 0.7, z * k);
  }
  g.computeVertexNormals();
  return paint(g, shade(-0.3, 0.4));
}

function seagrassGeo() {
  const parts = [];
  const rnd = mulberry32(31);
  const blade = [[-0.06, 0], [0.06, 0], [0.035, 0.75], [0, 1.0], [-0.035, 0.75]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
    const h = 0.8 + rnd() * 0.6;
    parts.push(xform(fin(blade), { rot: [0.22, a, 0], pos: [Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12], scale: [1, h, 1] }));
  }
  const g = merge(parts);
  paint(g, shade(0, 1.0));
  return setWig(g, (x, y) => y * 0.45);
}

function kelpGeo() {
  const parts = [];
  const H = 10;
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([Math.sin(t * 5.2) * 0.35 * t, t * H, Math.cos(t * 3.7) * 0.25 * t]);
  }
  parts.push(tube(pts, 0.13, 0.06));
  const leaf = [[0, 0], [0.34, 0.26], [1.1, 0.32], [1.35, 0.16], [0.6, -0.06]];
  const rnd = mulberry32(41);
  for (let i = 0; i < 12; i++) {
    const t = 0.1 + (i / 12) * 0.86;
    const p = pts[Math.round(t * 8)];
    const a = i * 2.4 + rnd() * 0.6;
    parts.push(xform(fin(leaf), { rot: [0, a, 0.35], pos: [p[0], p[1], p[2]], scale: 0.8 + rnd() * 0.5 }));
  }
  const g = merge(parts);
  paint(g, (x, y) => {
    const k = 0.6 + 0.4 * smooth(0, H, y);
    return [k, k, k];
  });
  return setWig(g, (x, y) => (y / H) * 1.6);
}

function bushGeo() {
  const parts = [
    xform(ball(0.5, 6, 4), { pos: [0, 0.32, 0] }),
    xform(ball(0.36, 6, 4), { pos: [0.4, 0.24, 0.1] }),
    xform(ball(0.34, 6, 4), { pos: [-0.35, 0.22, -0.2] }),
  ];
  return paint(merge(parts), shade(0, 0.75));
}

function palmGeo() {
  const parts = [];
  const trunk = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    trunk.push([t * t * 0.9, t * 3.4, 0]);
  }
  parts.push(paint(tube(trunk, 0.2, 0.12, 5), (x, y) => mix(rgb('#8f6d45'), rgb('#c09a62'), y / 3.4)));
  const frond = [[0, 0], [0.34, 0.5], [0.2, 1.7], [-0.2, 1.7], [-0.34, 0.5]];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push(paint(xform(fin(frond), { rot: [1.15, a, 0], pos: [0.9, 3.4, 0], scale: 1.15 }), (x, y, z) => mix(rgb('#4fa257'), rgb('#9ad86b'), smooth(0, 1.7, Math.hypot(x - 0.9, z)))));
  }
  return merge(parts);
}

const PALETTE = {
  coralBranch: ['#ff7a6b', '#ff9f5a', '#f6c85f', '#c86bd6', '#ff8fb1'],
  coralBrain: ['#f2a65a', '#e8747c', '#9bcf8a', '#d6b45a'],
  coralFan: ['#ff6f91', '#b06fd6', '#ff9f5a', '#5ac8d6'],
  anemone: ['#ff8fb1', '#b98cf0', '#ffb36b', '#7fe0c8'],
  kelp: ['#6fae4a', '#8cc152', '#5c9a52'],
  seagrass: ['#7fc96b', '#5fb37a', '#a5d86a'],
  rock: ['#9a9388', '#8b93a0', '#a39a86'],
  bush: ['#6fbf5f', '#8fd16a', '#5aa860'],
  palm: ['#ffffff'],
};

// 类型 → 模型与材质
const TYPES = [
  { name: 'coralBranch', geo: coralBranchGeo, sway: 0 },
  { name: 'coralBrain', geo: coralBrainGeo, sway: 0 },
  { name: 'coralFan', geo: coralFanGeo, sway: 0 },
  { name: 'rock', geo: rockGeo, sway: 0 },
  { name: 'bush', geo: bushGeo, sway: 0 },
  { name: 'palm', geo: palmGeo, sway: 0 },
  { name: 'anemone', geo: anemoneGeo, sway: 1 },
  { name: 'seagrass', geo: seagrassGeo, sway: 1 },
  { name: 'kelp', geo: kelpGeo, sway: 1 },
];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

export class Terrain {
  constructor(scene, seed) {
    this.seed = seed;
    this.chunks = new Map();
    this.center = { cx: 1e9, cz: 1e9 };

    // 地形网格池：数量固定，内容随区块改写
    const material = terrainMaterial();
    this.meshes = [];
    for (let i = 0; i < MAX_CHUNKS; i++) {
      const g = new THREE.BufferGeometry();
      const count = GRID * GRID;
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const idx = [];
      for (let j = 0; j < GRID - 1; j++) {
        for (let i = 0; i < GRID - 1; i++) {
          const a = j * GRID + i;
          const b = a + 1;
          const c = a + GRID;
          const d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      g.setIndex(idx);
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
      const mesh = new THREE.Mesh(g, material);
      mesh.visible = false;
      scene.add(mesh);
      this.meshes.push(mesh);
    }

    // 装饰：每种类型一个 InstancedMesh
    const staticMat = decorMaterial({ sway: 0, side: THREE.DoubleSide });
    const swayMat = decorMaterial({ sway: 1, side: THREE.DoubleSide });
    this.decor = {};
    for (const t of TYPES) {
      this.decor[t.name] = {
        sway: t.sway,
        geo: t.geo(),
        material: t.sway ? swayMat : staticMat,
        mesh: null,
        cap: 0,
        count: 0,
      };
    }
    this.scene = scene;
    this.decorMaterial = decorMaterial;
  }

  /** 每帧调用。区块集合变了才重建。返回 true 表示有变化。 */
  update(wx, wz) {
    const { cx, cz } = chunkOf(wx, wz);
    if (cx === this.center.cx && cz === this.center.cz) return false;
    this.center = { cx, cz };

    const want = new Set();
    for (let dz = -LOAD_RADIUS; dz <= LOAD_RADIUS; dz++) {
      for (let dx = -LOAD_RADIUS; dx <= LOAD_RADIUS; dx++) want.add(chunkKey(cx + dx, cz + dz));
    }
    for (const k of [...this.chunks.keys()]) if (!want.has(k)) this.chunks.delete(k);
    for (const k of want) {
      if (this.chunks.has(k)) continue;
      const [kx, kz] = k.split(',').map(Number);
      this.chunks.set(k, chunkContent(kx, kz, this.seed));
    }

    // 地形网格
    let i = 0;
    for (const content of this.chunks.values()) {
      this.buildMesh(this.meshes[i++], content);
    }
    for (; i < this.meshes.length; i++) this.meshes[i].visible = false;

    this.buildDecor();
    return true;
  }

  buildMesh(mesh, content) {
    const pos = mesh.geometry.attributes.position.array;
    const nor = mesh.geometry.attributes.normal.array;
    const col = mesh.geometry.attributes.color.array;
    const x0 = content.cx * CHUNK;
    const z0 = content.cz * CHUNK;
    const e = 1.2;
    let k = 0;
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const x = x0 + i * STEP;
        const z = z0 + j * STEP;
        const s = sample(x, z, this.seed);
        pos[k] = x;
        pos[k + 1] = s.h;
        pos[k + 2] = z;
        // 用解析高度求法线，区块边界才能接上
        const hx = terrainHeight(x + e, z, this.seed) - terrainHeight(x - e, z, this.seed);
        const hz = terrainHeight(x, z + e, this.seed) - terrainHeight(x, z - e, this.seed);
        const nx = -hx, ny = 2 * e, nz = -hz;
        const l = Math.hypot(nx, ny, nz);
        nor[k] = nx / l;
        nor[k + 1] = ny / l;
        nor[k + 2] = nz / l;
        const c = terrainColor(x, z, s);
        col[k] = c[0];
        col[k + 1] = c[1];
        col[k + 2] = c[2];
        k += 3;
      }
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.attributes.normal.needsUpdate = true;
    mesh.geometry.attributes.color.needsUpdate = true;
    let minY = 0, maxY = 0;
    for (let n = 1; n < pos.length; n += 3) {
      if (pos[n] < minY) minY = pos[n];
      if (pos[n] > maxY) maxY = pos[n];
    }
    mesh.geometry.boundingSphere.center.set(x0 + CHUNK / 2, (minY + maxY) / 2, z0 + CHUNK / 2);
    mesh.geometry.boundingSphere.radius = Math.hypot(CHUNK * 0.71, (maxY - minY) / 2) + 2;
    mesh.visible = true;
  }

  buildDecor() {
    const lists = {};
    for (const t of TYPES) lists[t.name] = [];
    for (const content of this.chunks.values()) {
      for (const d of content.decorations) {
        const name = d.type === 'shrub' ? (d.v < 0.45 ? 'palm' : 'bush') : d.type;
        (lists[name] || lists.rock).push(d);
      }
    }
    for (const t of TYPES) {
      const slot = this.decor[t.name];
      const list = lists[t.name];
      if (list.length > slot.cap) {
        if (slot.mesh) {
          this.scene.remove(slot.mesh);
          slot.mesh.dispose();
        }
        slot.cap = Math.ceil(list.length * 1.4);
        slot.mesh = new THREE.InstancedMesh(slot.geo, slot.material, slot.cap);
        slot.mesh.frustumCulled = false;
        this.scene.add(slot.mesh);
      }
      const mesh = slot.mesh;
      if (!mesh) continue;
      const palette = PALETTE[t.name].map(rgb);
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        const v = d.v;
        _e.set(0, d.r, 0);
        _q.setFromEuler(_e);
        _p.set(d.x, d.y, d.z);
        // 海带高矮不一，其余在竖直方向略有压扁
        const sy = t.name === 'kelp' ? d.s * (0.7 + v * 0.8) : d.s * (0.85 + v * 0.3);
        _s.set(d.s, sy, d.s);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
        const c = palette[Math.floor(v * palette.length) % palette.length];
        mesh.setColorAt(i, _c.setRGB(c[0], c[1], c[2]));
      }
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** 统计绘制对象（验收用） */
  stats() {
    let decor = 0;
    for (const t of TYPES) decor += this.decor[t.name].count;
    return { chunks: this.chunks.size, decor };
  }
}
