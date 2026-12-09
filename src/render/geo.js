// 程序化建模的小工具：所有模型都是代码算出来的，没有模型文件。
// 约定：模型朝 +Z（头在 +Z），最大尺寸约 1，渲染时按物种体长缩放。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _col = new THREE.Color();

/** '#rrggbb' → 线性空间的 [r,g,b] */
export function rgb(hex) {
  _col.set(hex);
  return [_col.r, _col.g, _col.b];
}

export function mix(a, b, t) {
  const u = Math.min(1, Math.max(0, t));
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

/** 分段平滑插值：pts = [[t, v], ...] */
export function curve(pts) {
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i][0]) {
        const [t0, v0] = pts[i - 1];
        const [t1, v1] = pts[i];
        const u = (t - t0) / (t1 - t0);
        return v0 + (v1 - v0) * (u * u * (3 - 2 * u));
      }
    }
    return pts[pts.length - 1][1];
  };
}

/**
 * 沿一串点扫出一根管子。points: [[x,y,z], ...]；radius(t) 给出半径，t 从 0 到 1。
 * squash 把截面压成椭圆 [横向, 纵向]。两端自动封口。
 */
export function sweep(points, radius, radial = 8, squash = [1, 1]) {
  const n = points.length;
  const pos = [];
  const idx = [];
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    const tan = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const up = Math.abs(tan.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(up, tan).normalize();
    const v = new THREE.Vector3().crossVectors(tan, u).normalize();
    const r = radius(i / (n - 1));
    for (let j = 0; j < radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const cx = Math.cos(ang) * r * squash[0];
      const cy = Math.sin(ang) * r * squash[1];
      pos.push(p[0] + u.x * cx + v.x * cy, p[1] + u.y * cx + v.y * cy, p[2] + u.z * cx + v.z * cy);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      idx.push(a, b, c, b, d, c);
    }
  }
  // 封口
  const head = pos.length / 3;
  pos.push(points[0][0], points[0][1], points[0][2]);
  const tail = head + 1;
  pos.push(points[n - 1][0], points[n - 1][1], points[n - 1][2]);
  const last = (n - 1) * radial;
  for (let j = 0; j < radial; j++) {
    idx.push(head, j, (j + 1) % radial);
    idx.push(tail, last + ((j + 1) % radial), last + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 沿 Z 轴的车身：头在 +Z。radius(t) 给半径（t=0 头，t=1 尾） */
export function bodyAlongZ({ len = 1, segs = 10, radial = 8, radius, squash = [1, 1], z0 = 0.5 }) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push([0, 0, z0 - t * len]);
  }
  return sweep(pts, radius, radial, squash);
}

/** 平面薄片：outline 是 [[x,y],...]，生成在 XY 平面（法线 +Z），双面可见 */
export function fin(outline) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const front = new THREE.ShapeGeometry(shape);
  const back = front.clone();
  const bi = back.index.array;
  for (let i = 0; i < bi.length; i += 3) {
    const t = bi[i + 1];
    bi[i + 1] = bi[i + 2];
    bi[i + 2] = t;
  }
  const n = back.attributes.normal.array;
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return mergeGeometries([front, back], false);
}

/** 平移 / 旋转 / 缩放 */
export function xform(g, { pos = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = {}) {
  const m = new THREE.Matrix4();
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  m.compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ')),
    new THREE.Vector3(s[0], s[1], s[2])
  );
  g.applyMatrix4(m);
  return g;
}

/** 写入顶点色。color 可以是 [r,g,b] 或 (x,y,z) => [r,g,b] */
export function paint(g, color) {
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = typeof color === 'function' ? color(pos.getX(i), pos.getY(i), pos.getZ(i)) : color;
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** 写入摆动权重。fn 可以是数字或 (x,y,z) => 数字 */
export function setWig(g, fn) {
  const pos = g.attributes.position;
  const w = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    w[i] = typeof fn === 'function' ? fn(pos.getX(i), pos.getY(i), pos.getZ(i)) : fn;
  }
  g.setAttribute('aWig', new THREE.BufferAttribute(w, 1));
  return g;
}

/** 合并若干几何体（统一成非索引，属性必须齐备：position/normal/color/aWig） */
export function merge(list) {
  const flat = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.color) paint(n, [1, 1, 1]);
    if (!n.attributes.aWig) setWig(n, 0);
    // 丢掉 uv 等多余属性，免得合并时属性不一致
    for (const k of Object.keys(n.attributes)) {
      if (!['position', 'normal', 'color', 'aWig'].includes(k)) n.deleteAttribute(k);
    }
    return n;
  });
  return mergeGeometries(flat, false);
}

/** 球 */
export function ball(r, w = 8, h = 6) {
  return new THREE.SphereGeometry(r, w, h);
}

/** 圆锥（尖朝 +Y） */
export function cone(r, h, radial = 6) {
  return new THREE.ConeGeometry(r, h, radial, 1, true);
}
