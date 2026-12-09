// 主角鲸鱼的模型。身体是一根沿脊柱扫出来的管子，每帧在 CPU 上按脊柱弯曲，
// 尾巴上下摆动（鲸豚是上下摆尾，不是左右摆）。

import * as THREE from 'three';
import { rgb, mix, curve, bodyAlongZ, fin, xform, paint, merge, ball, sweep } from './geo.js';
import { whaleMaterial } from './materials.js';
import { WHALE } from '../core/whale.js';

const PI = Math.PI;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash1 = (a, b) => {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const Z0 = 4;                 // 鼻尖
const BODY_LEN = 7.2;         // 身体长度（尾叶另外算）
const R = 1.25;               // 最大半径
const PROF = curve([[0, 0.05], [0.03, 0.42], [0.1, 0.78], [0.22, 0.97], [0.34, 1], [0.5, 0.9], [0.68, 0.66], [0.85, 0.38], [1, 0.14]]);
const SQUASH_X = 1.08;
const SQUASH_Y = 0.95;

/** 身体表面在 (z, y) 处的半宽 */
function halfWidth(z, y) {
  const t = clamp((Z0 - z) / BODY_LEN, 0, 1);
  const r = R * PROF(t);
  const k = clamp(y / (r * SQUASH_Y), -1, 1);
  return r * SQUASH_X * Math.sqrt(1 - k * k);
}

function buildBody() {
  const back = rgb('#4f86c9');
  const backLight = rgb('#7fb0e6');
  const belly = rgb('#fdf8ea');
  const bellyShade = rgb('#eadfc4');
  const dark = rgb('#2b3a55');
  const parts = [];

  const bodyColor = (x, y, z) => {
    const t = clamp((Z0 - z) / BODY_LEN, 0, 1);
    const r = Math.max(R * PROF(t), 0.25);
    const ny = y / r; // -1 腹 → 1 背
    let c;
    if (ny > 0.08) c = mix(backLight, back, smooth(0.08, 0.55, ny));
    else if (ny > -0.28) c = mix(belly, backLight, smooth(-0.28, 0.08, ny));
    else c = mix(bellyShade, belly, smooth(-1, -0.28, ny));
    if (ny > 0.3 && hash1(Math.floor(x * 2.4), Math.floor(z * 2.4)) > 0.8) c = mix(c, [1, 1, 1], 0.22);
    return c;
  };
  parts.push(paint(bodyAlongZ({ len: BODY_LEN, segs: 22, radial: 16, radius: (t) => R * PROF(t), squash: [SQUASH_X, SQUASH_Y], z0: Z0 }), bodyColor));

  // 尾叶
  const fl = [[0, 0.12], [0.5, 0.6], [1.0, 1.2], [1.15, 1.25], [0.8, 0.5], [0.6, 0], [0.8, -0.5], [1.15, -1.25], [1.0, -1.2], [0.5, -0.6], [0, -0.12]];
  parts.push(paint(xform(fin(fl).rotateY(PI / 2).rotateZ(-PI / 2), { pos: [0, 0, Z0 - BODY_LEN + 0.15] }), (x) => mix(back, backLight, clamp(Math.abs(x) * 0.5, 0, 1))));

  // 背鳍
  const dz = Z0 - 0.7 * BODY_LEN;
  parts.push(paint(xform(fin([[-0.35, 0], [0.1, 0.5], [0.45, 0.4], [0.4, 0]]).rotateY(PI / 2), { pos: [0, R * PROF(0.7) * SQUASH_Y * 0.85, dz] }), back));

  // 眼睛：大而圆，带高光
  const ez = Z0 - 0.11 * BODY_LEN;
  const ex = halfWidth(ez, -0.12) * 0.98;
  for (const s of [-1, 1]) {
    parts.push(paint(xform(ball(0.21, 10, 8), { pos: [s * ex, -0.12, ez], scale: [0.55, 1, 1] }), dark));
    parts.push(paint(xform(ball(0.085, 8, 6), { pos: [s * (ex + 0.09), -0.04, ez + 0.08] }), [1, 1, 1]));
  }

  // 嘴角：一条微微上扬的弧线
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const z = Z0 - 0.04 - u * 1.35;
      const y = -0.46 + u * u * 0.3;
      pts.push([s * (halfWidth(z, y) + 0.01), y, z]);
    }
    parts.push(paint(sweep(pts, () => 0.035, 5), dark));
  }

  // 喷气孔
  parts.push(paint(xform(ball(0.16, 8, 5), { pos: [0, R * PROF(0.13) * SQUASH_Y * 0.98, Z0 - 0.13 * BODY_LEN], scale: [1, 0.25, 1.3] }), dark));

  return merge(parts);
}

function buildFlipper(side) {
  const back = rgb('#4f86c9');
  const belly = rgb('#fdf8ea');
  const pts = [[0, 0, 0], [0.55, -0.2, -0.5], [1.2, -0.35, -1.05], [1.7, -0.4, -1.55]];
  const pf = curve([[0, 0.36], [0.3, 0.44], [0.7, 0.34], [1, 0.08]]);
  const g = sweep(pts, (t) => pf(t), 8, [1, 0.2]);
  if (side < 0) {
    g.scale(-1, 1, 1);
    // 镜像后翻转绕向
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    g.computeVertexNormals();
  }
  return paint(g, (x, y) => (y > -0.35 ? back : belly));
}

export class WhaleModel {
  constructor() {
    this.group = new THREE.Group();
    const material = whaleMaterial();
    const body = buildBody();
    this.mesh = new THREE.Mesh(body, material);
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    this.pos0 = body.attributes.position.array.slice();
    this.nor0 = body.attributes.normal.array.slice();
    body.attributes.position.setUsage(THREE.DynamicDrawUsage);
    body.attributes.normal.setUsage(THREE.DynamicDrawUsage);

    const attachZ = Z0 - 0.27 * BODY_LEN;
    this.flippers = [];
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * halfWidth(attachZ, -0.4) * 0.9, -0.4, attachZ);
      const m = new THREE.Mesh(buildFlipper(s), material);
      m.frustumCulled = false;
      pivot.add(m);
      this.group.add(pivot);
      this.flippers.push({ pivot, side: s });
    }
    this.amp = 0.5;
  }

  /** 每帧：把鲸鱼状态写进模型，并弯曲身体 */
  update(w, dt) {
    const g = this.group;
    g.position.set(w.x, w.y, w.z);
    g.rotation.set(-w.pitch, w.yaw, 0, 'YXZ');

    const phase = w.tail;
    const wantAmp = w.airborne ? 0.95 : 0.42 + Math.min(1, w.speed / 18) * 0.5;
    this.amp += (wantAmp - this.amp) * Math.min(1, dt * 3);
    const amp = this.amp;

    const pos = this.mesh.geometry.attributes.position.array;
    const nor = this.mesh.geometry.attributes.normal.array;
    const p0 = this.pos0, n0 = this.nor0;
    for (let i = 0; i < pos.length; i += 3) {
      const ox = p0[i], oy = p0[i + 1], oz = p0[i + 2];
      const s = clamp((Z0 - oz) / BODY_LEN, 0, 1.25);
      const k = s * s;
      const sn = Math.sin(phase - s * 2.6);
      const cs = Math.cos(phase - s * 2.6);
      const off = amp * k * sn;
      const dOffDs = amp * (2 * s * sn - k * 2.6 * cs);
      const slope = -dOffDs / BODY_LEN;
      const cosA = 1 / Math.sqrt(1 + slope * slope);
      const sinA = slope * cosA;
      pos[i] = ox;
      pos[i + 1] = off + oy * cosA;
      pos[i + 2] = oz - oy * sinA;
      const ny0 = n0[i + 1], nz0 = n0[i + 2];
      nor[i] = n0[i];
      nor[i + 1] = ny0 * cosA + nz0 * sinA;
      nor[i + 2] = -ny0 * sinA + nz0 * cosA;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;

    // 胸鳍慢慢划水；跃出水面时张开
    const spread = w.airborne ? 0.5 : 0.12 + Math.sin(phase * 0.5) * 0.22;
    for (const f of this.flippers) {
      f.pivot.rotation.z = f.side * (0.15 - spread * 0.6);
      f.pivot.rotation.x = Math.sin(phase * 0.5 + 1) * 0.12;
    }
  }

  /** 喷气孔的世界坐标（冒泡泡用） */
  blowhole(w, out) {
    const lz = Z0 - 0.13 * BODY_LEN;
    const ly = R * PROF(0.13) * SQUASH_Y;
    const cp = Math.cos(w.pitch), sp = Math.sin(w.pitch);
    out.set(w.x + Math.sin(w.yaw) * cp * lz, w.y + sp * lz + ly * cp, w.z + Math.cos(w.yaw) * cp * lz);
    return out;
  }
}
