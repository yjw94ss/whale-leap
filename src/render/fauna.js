// 34 种动物的模型。全部用代码拼出来，按物种合并成一个几何体，
// 再用 InstancedMesh 一次画完同种的所有个体。

import * as THREE from 'three';
import { rgb, mix, curve, sweep, bodyAlongZ, fin, xform, paint, setWig, merge, ball, cone } from './geo.js';
import { creatureMaterial } from './materials.js';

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

/** 一对眼睛：黑眼珠加一点高光 */
function addEyes(parts, x, y, z, r, dark = [0.04, 0.04, 0.07]) {
  for (const s of [-1, 1]) {
    parts.push(paint(xform(ball(r, 5, 3), { pos: [s * x, y, z] }), dark));
    parts.push(paint(xform(ball(r * 0.42, 4, 2), { pos: [s * (x + r * 0.5), y + r * 0.35, z + r * 0.55] }), [1, 1, 1]));
  }
}

/** 尾巴的轮廓（x 向后，y 上下，半高为 1） */
const TAILS = {
  fork: [[0, 0.25], [0.7, 1], [1, 1.05], [0.55, 0.2], [0.4, 0], [0.55, -0.2], [1, -1.05], [0.7, -1], [0, -0.25]],
  round: [[0, 0.3], [0.5, 0.9], [0.9, 0.6], [1, 0], [0.9, -0.6], [0.5, -0.9], [0, -0.3]],
  lunate: [[0, 0.2], [0.4, 0.75], [1, 1.1], [0.7, 0.45], [0.45, 0], [0.7, -0.45], [1, -1.1], [0.4, -0.75], [0, -0.2]],
};

/** 把一个 XY 平面的薄片转成「x 向后、y 朝上」的竖直鳍 */
function verticalFin(outline) {
  return fin(outline).rotateY(PI / 2);
}

/** 把一个 XY 平面的薄片转成「x 向后、y 朝两侧」的水平鳍 */
function horizontalFin(outline) {
  return fin(outline).rotateY(PI / 2).rotateZ(-PI / 2);
}

// ------------------------------------------------------------------ 鱼
function buildFish(sp) {
  const L = sp.look;
  const back = rgb(L.colors[0]);
  const belly = rgb(L.colors[1]);
  const stripe = L.stripeColor ? rgb(L.stripeColor) : null;
  const h = L.h;
  const w = L.w;
  const R = h / 2;
  const bodyLen = L.shape === 'tall' ? 0.86 : 0.78;
  const prof = {
    torpedo: [[0, 0.03], [0.06, 0.55], [0.22, 0.92], [0.38, 1], [0.6, 0.82], [0.85, 0.42], [1, 0.12]],
    disc: [[0, 0.06], [0.1, 0.7], [0.3, 1], [0.55, 0.92], [0.8, 0.5], [1, 0.14]],
    long: [[0, 0.04], [0.08, 0.7], [0.25, 1], [0.5, 0.92], [0.75, 0.66], [0.92, 0.34], [1, 0.1]],
    round: [[0, 0.06], [0.12, 0.8], [0.35, 1], [0.6, 0.95], [0.82, 0.55], [1, 0.16]],
    tall: [[0, 0.1], [0.15, 0.85], [0.4, 1], [0.7, 0.95], [0.9, 0.6], [1, 0.22]],
  }[L.shape];
  const pf = curve(prof);
  const parts = [];

  const bodyColor = (x, y, z) => {
    let c = mix(belly, back, smooth(-0.2 * h, 0.25 * h, y));
    if (stripe && L.stripes) {
      const u = (z - (0.5 - bodyLen)) / bodyLen * L.stripes;
      const f = u - Math.floor(u);
      if (f > 0.32 && f < 0.68 && z < 0.42 && z > 0.5 - bodyLen + 0.06) c = stripe;
    }
    if (L.spots && y > 0.02 && hash1(Math.floor(x * 18), Math.floor(z * 18)) > 0.68) c = [0.93, 0.96, 0.98];
    return c;
  };
  const wig = (x, y, z) => {
    const s = clamp(0.5 - z, 0, 1);
    return s * s * 0.13;
  };

  parts.push(setWig(paint(bodyAlongZ({ len: bodyLen, segs: 10, radial: 8, radius: (t) => R * pf(t), squash: [w / h, 1] }), bodyColor), wig));

  // 尾鳍
  if (TAILS[L.tail]) {
    const tailH = clamp(h * 0.85, 0.1, 0.5) * (L.shark ? 1.25 : 1);
    const tailL = L.shark ? 0.24 : 0.2;
    const o = TAILS[L.tail].map(([x, y]) => [x * tailL, y * tailH * (L.shark && y > 0 ? 1.35 : 1)]);
    parts.push(setWig(paint(xform(verticalFin(o), { pos: [0, 0, 0.5 - bodyLen + 0.02] }), mix(back, belly, 0.25)), wig));
  }

  // 背鳍
  if (L.dorsal > 0.05) {
    const dh = L.dorsal * 0.22;
    const o = [[-0.08, 0], [dh * 0.5, dh], [dh * 0.9, dh * 0.9], [dh * 0.55, 0]];
    const z = L.shark ? 0.12 : 0.05;
    parts.push(setWig(paint(xform(verticalFin(o), { pos: [0, R * pf((0.5 - z) / bodyLen) * 0.82, z] }), mix(back, [0, 0, 0], 0.15)), wig));
    if (L.shark) {
      const o2 = [[-0.05, 0], [dh * 0.3, dh * 0.5], [dh * 0.5, 0]];
      parts.push(setWig(paint(xform(verticalFin(o2), { pos: [0, R * 0.35, -0.3] }), back), wig));
    }
  }

  // 胸鳍
  const wing = L.wings ? 0.42 : 0.14;
  const pw = L.wings
    ? [[0, 0], [wing * 0.75, wing * 0.28], [wing, wing * 0.1], [wing * 0.5, -wing * 0.16], [0, -0.05]]
    : [[0, 0], [wing * 0.8, -wing * 0.25], [wing, -wing * 0.7], [wing * 0.35, -wing * 0.45]];
  for (const s of [-1, 1]) {
    const g = L.wings
      ? xform(horizontalFin(pw), { pos: [s * w * 0.45, R * 0.1, 0.22], rot: [0, s > 0 ? 0 : PI, s * -0.25] })
      : xform(horizontalFin(pw), { pos: [s * w * 0.4, -R * 0.25, 0.24], rot: [0, 0, s * -0.5] });
    parts.push(setWig(paint(g, mix(back, belly, L.wings ? 0.6 : 0.35)), wig));
  }

  addEyes(parts, w * 0.42, R * 0.3, 0.5 - bodyLen * 0.13, clamp(h * 0.09, 0.02, 0.05));

  if (L.bill) {
    parts.push(paint(xform(cone(0.014, 0.3, 5), { pos: [0, R * 0.1, 0.5 + 0.13], rot: [PI / 2, 0, 0] }), mix(back, [0, 0, 0], 0.2)));
  }
  if (L.hammer) {
    parts.push(paint(xform(new THREE.BoxGeometry(0.5, 0.05, 0.11), { pos: [0, R * 0.2, 0.44] }), back));
    addEyes(parts, 0.25, R * 0.25, 0.45, 0.03);
  }
  if (L.lure) {
    const pts = [[0, R * 0.9, 0.28], [0, R * 1.6, 0.36], [0, R * 1.9, 0.48], [0, R * 1.6, 0.58]];
    parts.push(paint(sweep(pts, () => 0.012, 5), mix(back, [1, 1, 1], 0.3)));
    parts.push(paint(xform(ball(0.06, 8, 6), { pos: [0, R * 1.55, 0.6] }), [1, 0.95, 0.55]));
  }
  if (L.fangs) {
    for (const s of [-1, 1]) {
      parts.push(paint(xform(cone(0.012, 0.12, 4), { pos: [s * 0.03, -R * 0.2, 0.47] }), [0.95, 0.97, 1]));
      parts.push(paint(xform(cone(0.012, 0.1, 4), { pos: [s * 0.035, R * 0.25, 0.45], rot: [PI, 0, 0] }), [0.95, 0.97, 1]));
    }
  }
  if (L.spikes) {
    for (let i = 0; i < 18; i++) {
      const a = hash1(i, 3) * PI * 2;
      const t = 0.12 + hash1(i, 7) * 0.6;
      const z = 0.5 - t * bodyLen;
      const r = R * pf(t);
      const dir = new THREE.Vector3(Math.cos(a) * (w / h), Math.sin(a), 0).normalize();
      const g = cone(0.02, 0.12, 4);
      g.translate(0, 0.06, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
      g.translate(dir.x * r, dir.y * r, z);
      parts.push(paint(g, mix(back, [1, 1, 1], 0.4)));
    }
  }
  return { parts, mode: 'side', freq: L.shape === 'long' ? 5 : 7.5, glow: !!L.glow };
}

// ------------------------------------------------------------------ 鲸豚
function buildCetacean(sp) {
  const L = sp.look;
  const back = rgb(L.colors[0]);
  const belly = rgb(L.colors[1]);
  const R = L.girth;
  const bodyLen = 0.84;
  const prof = L.melon
    ? [[0, 0.12], [0.04, 0.78], [0.15, 1.05], [0.35, 1], [0.6, 0.74], [0.85, 0.38], [1, 0.13]]
    : [[0, 0.05], [0.08, 0.6], [0.25, 0.95], [0.4, 1], [0.62, 0.78], [0.86, 0.38], [1, 0.12]];
  const pf = curve(prof);
  const parts = [];
  const wig = (x, y, z) => {
    const s = clamp(0.5 - z, 0, 1);
    return s * s * 0.11;
  };
  const bodyColor = (x, y, z) => {
    const t = (0.5 - z) / bodyLen;
    if (L.patch === 'orca') {
      let c = y < -R * 0.3 ? belly : back;
      if (y > R * 0.1 && t > 0.1 && t < 0.22) c = belly;                 // 眼后白斑
      if (y > R * 0.55 && t > 0.42 && t < 0.58) c = mix(back, [0.55, 0.57, 0.62], 0.55); // 灰鞍
      return c;
    }
    if (L.patch === 'humpback') {
      const edge = -R * 0.12 + Math.sin(z * 26) * R * 0.09;
      return y < edge ? belly : back;
    }
    if (L.patch === 'sperm') return mix(back, belly, smooth(-R * 0.6, -R * 0.1, y) * 0.55);
    return mix(belly, back, smooth(-R * 0.4, R * 0.15, y));
  };
  parts.push(setWig(paint(bodyAlongZ({ len: bodyLen, segs: 12, radial: 10, radius: (t) => R * pf(t), squash: [1.05, 1] }), bodyColor), wig));

  // 尾叶（水平）
  const fl = [[0, 0], [0.06, 0.1], [0.15, 0.22], [0.12, 0.09], [0.075, 0], [0.12, -0.09], [0.15, -0.22], [0.06, -0.1]];
  parts.push(setWig(paint(xform(horizontalFin(fl), { pos: [0, 0, 0.5 - bodyLen + 0.03] }), mix(back, belly, 0.15)), wig));

  // 背鳍
  if (L.dorsal > 0.05) {
    const dh = L.dorsal * 0.2;
    const o = [[-0.07, 0], [dh * 0.35, dh], [dh * 0.85, dh * 0.95], [dh * 0.5, 0]];
    const z = L.patch === 'orca' ? 0.0 : -0.1;
    parts.push(setWig(paint(xform(verticalFin(o), { pos: [0, R * pf((0.5 - z) / bodyLen) * 0.8, z] }), back), wig));
  }

  // 胸鳍
  const pl = (L.fin || 0.5) * 0.34;
  const po = [[0, 0], [pl * 0.35, pl * 0.3], [pl, pl * 0.12], [pl * 0.8, -pl * 0.1], [0, -0.05]];
  for (const s of [-1, 1]) {
    const g = xform(horizontalFin(po), { pos: [s * R * 0.85, -R * 0.35, 0.2], rot: [0, s > 0 ? 0 : PI, s * -0.45] });
    parts.push(setWig(paint(g, L.patch === 'humpback' ? belly : mix(back, belly, 0.4)), wig));
  }

  if (L.beak) {
    parts.push(paint(xform(cone(R * 0.22, 0.16, 6), { pos: [0, -R * 0.12, 0.5 + 0.05], rot: [PI / 2, 0, 0] }), mix(back, belly, 0.5)));
  }
  addEyes(parts, R * 0.82, -R * 0.05, 0.5 - bodyLen * 0.15, clamp(R * 0.16, 0.02, 0.04), [0.03, 0.03, 0.05]);
  return { parts, mode: 'up', freq: 3.2 };
}

// ------------------------------------------------------------------ 蝠鲼
function buildRay(sp) {
  const L = sp.look;
  const top = rgb(L.colors[0]);
  const under = rgb(L.colors[1]);
  const nu = 12, nv = 6;
  const pos = [], idx = [];
  const thickAt = (u, v) => 0.075 * (1 - Math.abs(u)) * Math.sin(PI * clamp(v * 1.15 + 0.12, 0, 1));
  const pointAt = (u, v) => {
    const chord = 0.44 * (1 - Math.pow(Math.abs(u), 1.5) * 0.86);
    const zFront = 0.26 - Math.abs(u) * 0.2;
    return [u * 0.5, 0, zFront - v * chord];
  };
  for (let side = 0; side < 2; side++) {
    const base = pos.length / 3;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const u = -1 + (2 * i) / nu, v = j / nv;
        const p = pointAt(u, v);
        const th = thickAt(u, v) * (side === 0 ? 1 : -0.7);
        pos.push(p[0], th, p[2]);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j, b = a + 1, c = a + (nv + 1), d = c + 1;
        if (side === 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const wig = (x) => Math.abs(x) * 0.5;
  const parts = [setWig(paint(g, (x, y) => (y >= 0 ? top : under)), wig)];
  // 头鳍
  for (const s of [-1, 1]) {
    parts.push(paint(xform(cone(0.03, 0.14, 5), { pos: [s * 0.1, -0.01, 0.3], rot: [PI / 2, 0, 0] }), top));
  }
  // 尾巴
  parts.push(setWig(paint(sweep([[0, 0, -0.16], [0, 0, -0.4], [0, 0.01, -0.66]], (t) => 0.014 * (1 - t * 0.8), 4), top), (x, y, z) => (z < -0.2 ? 0.3 : 0)));
  return { parts, mode: 'flap', freq: 2.6 };
}

// ------------------------------------------------------------------ 海龟
function buildTurtle(sp) {
  const L = sp.look;
  const shellA = rgb(L.shell[0]);
  const shellB = rgb(L.shell[1]);
  const skin = rgb(L.skin);
  const parts = [];
  const wig = (x, y, z) => Math.max(0, Math.abs(x) - 0.16) * 1.3;
  const shellColor = (x, y, z) => {
    if (y < -0.02) return mix(shellB, [1, 0.96, 0.8], 0.5);
    const a = Math.atan2(x, z);
    const cell = hash1(Math.floor(a * 2.2), Math.floor(z * 7));
    return mix(shellA, shellB, cell > 0.5 ? 0.75 : 0.15);
  };
  parts.push(setWig(paint(xform(ball(0.32, 10, 8), { scale: [0.85, 0.45, 1.12] }), shellColor), wig));
  // 头和脖子
  parts.push(paint(sweep([[0, 0, 0.3], [0, 0.03, 0.4], [0, 0.05, 0.47]], (t) => 0.07 + t * 0.02, 6), skin));
  parts.push(paint(xform(ball(0.085, 8, 6), { pos: [0, 0.06, 0.5], scale: [1, 0.9, 1.15] }), skin));
  addEyes(parts, 0.06, 0.09, 0.54, 0.022);
  // 四肢
  const fore = [[0, 0], [0.2, 0.1], [0.42, 0.06], [0.36, -0.04], [0.1, -0.07]];
  const hind = [[0, 0], [0.12, 0.07], [0.24, 0.03], [0.18, -0.04], [0.05, -0.05]];
  for (const s of [-1, 1]) {
    const f = xform(horizontalFin(fore), { pos: [s * 0.2, -0.02, 0.22], rot: [0, s > 0 ? 0 : PI, s * -0.25] });
    parts.push(setWig(paint(f, skin), wig));
    const hnd = xform(horizontalFin(hind), { pos: [s * 0.17, -0.03, -0.28], rot: [0, s > 0 ? 0 : PI, s * -0.3] });
    parts.push(setWig(paint(hnd, skin), wig));
  }
  parts.push(paint(xform(cone(0.03, 0.12, 5), { pos: [0, -0.01, -0.4], rot: [-PI / 2, 0, 0] }), skin));
  return { parts, mode: 'flap', freq: 2.4 };
}

// ------------------------------------------------------------------ 水母
function buildJelly(sp) {
  const L = sp.look;
  const base = rgb(L.color);
  const parts = [];
  // 伞盖
  const bell = new THREE.SphereGeometry(0.42, 14, 6, 0, PI * 2, 0, PI / 2);
  const bp = bell.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const a = Math.atan2(z, x);
    if (y < 0.02) bp.setY(i, y + Math.sin(a * 8) * 0.03 - 0.02);
    bp.setY(i, bp.getY(i) * 0.85);
  }
  bell.computeVertexNormals();
  const bellWig = (x, y) => clamp(1 - y / 0.36, 0, 1);
  parts.push(setWig(paint(bell, (x, y) => mix(base, [1, 1, 1], clamp(y * 1.6, 0, 0.75))), bellWig));
  // 口腕
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      pts.push([Math.cos(a) * 0.08 * (1 - t * 0.3), -t * 0.55, Math.sin(a) * 0.08 * (1 - t * 0.3)]);
    }
    parts.push(setWig(paint(sweep(pts, (t) => 0.045 * (1 - t * 0.7), 4, [0.4, 1]), mix(base, [1, 1, 1], 0.55)), (x, y) => 0.4 + clamp(-y, 0, 1) * 0.9));
  }
  // 触手
  const n = L.arms || 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const r = 0.36 - t * 0.1;
      pts.push([Math.cos(a + t * 0.5) * r, -t * 0.75, Math.sin(a + t * 0.5) * r]);
    }
    parts.push(setWig(paint(sweep(pts, (t) => 0.012 * (1 - t * 0.6), 3), mix(base, [1, 1, 1], 0.7)), (x, y) => 0.6 + clamp(-y, 0, 1) * 1.2));
  }
  return { parts, mode: 'pulse', freq: 1.8, glow: true };
}

// ------------------------------------------------------------------ 头足类
function buildCephalopod(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const light = mix(c, [1, 1, 1], 0.45);
  const parts = [];
  if (L.kind === 'octopus') {
    parts.push(paint(xform(ball(0.26, 10, 8), { pos: [0, 0.16, 0], scale: [0.95, 1, 1.15] }), (x, y, z) => (hash1(Math.floor(x * 14), Math.floor(z * 14 + y * 9)) > 0.7 ? light : c)));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        const r = 0.1 + t * 0.42;
        pts.push([Math.cos(a) * r, 0.02 - Math.sin(t * PI) * 0.06 + t * 0.03, Math.sin(a) * r]);
      }
      parts.push(setWig(paint(sweep(pts, (t) => 0.06 * (1 - t * 0.85), 5), (x, y) => mix(c, light, clamp(0.05 - y, 0, 1) * 6)), (x, y, z) => Math.hypot(x, z) * 0.45));
    }
    addEyes(parts, 0.14, 0.24, 0.2, 0.045);
    return { parts, mode: 'side', freq: 3.5 };
  }
  // 鱿鱼：身体是一根尖头朝后的管子，腕足朝前
  const wig = (x, y, z) => {
    const s = clamp(0.5 - z, 0, 1);
    return s * s * 0.1 + (z > 0.3 ? (z - 0.3) * 0.5 : 0);
  };
  const pf = curve([[0, 0.02], [0.1, 0.55], [0.3, 1], [0.55, 0.9], [0.8, 0.55], [1, 0.14]]);
  parts.push(setWig(paint(bodyAlongZ({ len: 0.62, segs: 10, radial: 8, radius: (t) => 0.1 * pf(t) }), (x, y, z) => mix(c, light, smooth(0.06, -0.06, y) * 0.6)), wig));
  // 尾鳍
  const fo = [[0, 0], [0.12, 0.16], [0.2, 0.1], [0.16, 0]];
  for (const s of [-1, 1]) {
    parts.push(setWig(paint(xform(horizontalFin(fo), { pos: [0, 0, -0.08], rot: [0, s > 0 ? 0 : PI, 0] }), light), wig));
  }
  // 头
  parts.push(paint(xform(ball(0.09, 8, 6), { pos: [0, 0, 0.2] }), c));
  addEyes(parts, 0.075, 0.02, 0.22, 0.035);
  // 腕足
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const len = i < 2 ? 0.42 : 0.2;
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      pts.push([Math.cos(a) * 0.05 * (1 - t * 0.5), Math.sin(a) * 0.05 * (1 - t * 0.5), 0.24 + t * len]);
    }
    parts.push(setWig(paint(sweep(pts, (t) => 0.022 * (1 - t * 0.7), 4), light), wig));
  }
  return { parts, mode: 'side', freq: 5 };
}

// ------------------------------------------------------------------ 鳗、带鱼
function buildEel(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const light = mix(c, [1, 1, 1], 0.4);
  const parts = [];
  const ribbon = L.kind === 'ribbon';
  const R = ribbon ? 0.11 : 0.055;
  const wig = (x, y, z) => {
    const s = clamp(0.5 - z, 0, 1);
    return s * s * 0.16;
  };
  const pf = curve([[0, 0.25], [0.04, 0.9], [0.12, 1], [0.4, 0.92], [0.75, 0.66], [0.95, 0.3], [1, 0.06]]);
  const color = (x, y, z) => {
    if (ribbon) return mix(light, c, smooth(-R, R, y) * 0.5);
    return hash1(Math.floor(z * 22), Math.floor(y * 30 + 5)) > 0.72 ? mix(c, [0.2, 0.25, 0.1], 0.5) : mix(c, light, smooth(-R, -R * 0.2, y) * 0.5);
  };
  parts.push(setWig(paint(bodyAlongZ({ len: 1, segs: 14, radial: 8, radius: (t) => R * pf(t), squash: ribbon ? [0.22, 1] : [0.8, 1] }), color), wig));
  if (ribbon) {
    // 头顶的红冠
    const crest = [[0, 0], [0.04, 0.16], [0.1, 0.2], [0.16, 0.08], [0.2, 0]];
    parts.push(setWig(paint(xform(verticalFin(crest), { pos: [0, R * 0.8, 0.46] }), rgb(L.crest)), wig));
    for (const s of [-1, 1]) {
      parts.push(paint(xform(cone(0.012, 0.3, 4), { pos: [s * 0.03, -R - 0.12, 0.36], rot: [0.3, 0, s * 0.25] }), rgb(L.crest)));
    }
  } else {
    // 背鳍
    const o = [[0.1, 0], [0.16, 0.05], [0.5, 0.045], [0.9, 0.02], [0.96, 0]];
    parts.push(setWig(paint(xform(verticalFin(o), { pos: [0, R * 0.7, 0.5] }), mix(c, [0.2, 0.3, 0.1], 0.35)), wig));
  }
  addEyes(parts, R * (ribbon ? 0.3 : 0.7), R * 0.35, 0.45, ribbon ? 0.025 : 0.018);
  return { parts, mode: 'side', freq: ribbon ? 2.2 : 3.6 };
}

// ------------------------------------------------------------------ 海马
function buildSeahorse(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const light = mix(c, [1, 1, 1], 0.45);
  const parts = [];
  const pts = [[0, 0.46, 0.06], [0, 0.36, 0.12], [0, 0.24, 0.04], [0, 0.1, -0.04], [0, -0.06, -0.03], [0, -0.2, 0.03], [0, -0.32, 0.12], [0, -0.4, 0.16], [0, -0.44, 0.1], [0, -0.42, 0.04]];
  const pf = curve([[0, 0.07], [0.12, 0.055], [0.3, 0.1], [0.45, 0.11], [0.65, 0.05], [0.85, 0.03], [1, 0.012]]);
  parts.push(paint(sweep(pts, (t) => pf(t), 7, [0.75, 1]), (x, y, z) => (Math.abs(Math.sin(y * 40)) > 0.8 ? light : c)));
  parts.push(paint(xform(cone(0.03, 0.14, 5), { pos: [0, 0.43, 0.17], rot: [PI / 2 + 0.25, 0, 0] }), c));
  parts.push(paint(xform(cone(0.025, 0.08, 5), { pos: [0, 0.53, 0.05] }), light));
  parts.push(paint(xform(verticalFin([[0, 0], [0.05, 0.09], [0.1, 0.07], [0.09, 0]]), { pos: [0, 0.12, -0.1], rot: [0, 0, -0.2] }), light));
  addEyes(parts, 0.045, 0.44, 0.1, 0.02);
  return { parts, mode: 'none', freq: 1 };
}

// ------------------------------------------------------------------ 海星
function buildStarfish(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const light = mix(c, [1, 1, 1], 0.5);
  const parts = [];
  for (let i = 0; i < 5; i++) {
    const g = cone(0.11, 0.46, 5);
    g.translate(0, 0.23, 0);
    g.rotateX(PI / 2);
    g.scale(1, 0.42, 1);
    g.rotateY((i / 5) * PI * 2);
    parts.push(paint(g, (x, y, z) => (hash1(Math.floor(x * 30), Math.floor(z * 30)) > 0.72 ? light : c)));
  }
  parts.push(paint(xform(ball(0.13, 8, 5), { scale: [1, 0.5, 1] }), c));
  return { parts, mode: 'none', freq: 1 };
}

// ------------------------------------------------------------------ 螃蟹
function buildCrab(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const light = mix(c, [1, 1, 1], 0.4);
  const parts = [];
  parts.push(paint(xform(ball(0.22, 10, 6), { scale: [1.35, 0.5, 0.95] }), (x, y) => mix(c, light, smooth(0.05, -0.08, y))));
  for (const s of [-1, 1]) {
    // 大螯
    parts.push(paint(sweep([[s * 0.2, 0, 0.14], [s * 0.32, 0.03, 0.22], [s * 0.34, 0.04, 0.32]], (t) => 0.04 + t * 0.01, 5), c));
    parts.push(paint(xform(ball(0.075, 7, 5), { pos: [s * 0.34, 0.05, 0.36], scale: [0.8, 0.7, 1.3] }), light));
    parts.push(paint(xform(cone(0.03, 0.12, 4), { pos: [s * 0.3, 0.05, 0.47], rot: [PI / 2, 0, s * 0.2] }), c));
    parts.push(paint(xform(cone(0.03, 0.12, 4), { pos: [s * 0.38, 0.05, 0.47], rot: [PI / 2, 0, s * -0.2] }), c));
    // 腿
    for (let k = 0; k < 3; k++) {
      const z = 0.08 - k * 0.11;
      parts.push(paint(sweep([[s * 0.22, 0, z], [s * 0.38, 0.05, z - 0.02], [s * 0.46, -0.1, z - 0.04]], (t) => 0.028 * (1 - t * 0.6), 4), c));
    }
    // 眼柄
    parts.push(paint(sweep([[s * 0.07, 0.06, 0.16], [s * 0.08, 0.16, 0.18]], () => 0.012, 4), c));
    parts.push(paint(xform(ball(0.028, 6, 5), { pos: [s * 0.08, 0.17, 0.18] }), [0.04, 0.04, 0.06]));
  }
  return { parts, mode: 'none', freq: 1 };
}

// ------------------------------------------------------------------ 海胆
function buildUrchin(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const tip = mix(c, [0.8, 0.7, 0.95], 0.55);
  const parts = [paint(ball(0.14, 8, 6), c)];
  const N = 26;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const g = cone(0.012, 0.3, 4);
    g.translate(0, 0.15, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(dir.x * 0.12, dir.y * 0.12, dir.z * 0.12);
    parts.push(paint(g, (x, yy, z) => (Math.hypot(x, yy, z) > 0.3 ? tip : c)));
  }
  return { parts, mode: 'none', freq: 1 };
}

// ------------------------------------------------------------------ 海豹、海獭
function buildPinniped(sp) {
  const L = sp.look;
  const c = rgb(L.color);
  const belly = rgb(L.belly);
  const parts = [];
  if (L.kind === 'otter') {
    // 仰泳：肚皮朝上
    const pf = curve([[0, 0.1], [0.1, 0.75], [0.3, 1], [0.6, 0.95], [0.85, 0.6], [1, 0.3]]);
    parts.push(paint(bodyAlongZ({ len: 0.8, segs: 10, radial: 8, radius: (t) => 0.12 * pf(t), squash: [1.15, 0.8] }), (x, y, z) => mix(c, belly, smooth(-0.02, 0.06, y))));
    parts.push(paint(xform(ball(0.11, 8, 6), { pos: [0, 0.03, 0.42], scale: [1.05, 0.9, 1.1] }), (x, y, z) => (y > 0.02 ? belly : c)));
    parts.push(paint(xform(ball(0.035, 6, 5), { pos: [0, 0.07, 0.53] }), [0.15, 0.1, 0.08]));
    addEyes(parts, 0.055, 0.09, 0.49, 0.02);
    for (const s of [-1, 1]) {
      parts.push(paint(xform(ball(0.045, 6, 5), { pos: [s * 0.13, 0.08, 0.2], scale: [1, 0.6, 1.4] }), c));
      parts.push(paint(xform(ball(0.05, 6, 5), { pos: [s * 0.14, 0.06, -0.22], scale: [1, 0.6, 1.5] }), c));
    }
    parts.push(paint(sweep([[0, 0, -0.38], [0, -0.02, -0.5], [0, -0.03, -0.6]], (t) => 0.05 * (1 - t * 0.6), 5), c));
    return { parts, mode: 'none', freq: 1 };
  }
  const wig = (x, y, z) => {
    const s = clamp(0.5 - z, 0, 1);
    return s * s * 0.14;
  };
  const pf = curve([[0, 0.2], [0.05, 0.75], [0.14, 1], [0.3, 1.05], [0.55, 0.85], [0.85, 0.42], [1, 0.14]]);
  parts.push(setWig(paint(bodyAlongZ({ len: 0.86, segs: 12, radial: 9, radius: (t) => 0.13 * pf(t), squash: [1.1, 0.95] }), (x, y, z) => (hash1(Math.floor(x * 20), Math.floor(z * 20 + y * 11)) > 0.78 ? mix(c, [0.3, 0.32, 0.36], 0.4) : mix(belly, c, smooth(-0.08, 0.02, y)))), wig));
  parts.push(paint(xform(ball(0.085, 8, 6), { pos: [0, 0.03, 0.42] }), c));
  parts.push(paint(xform(ball(0.04, 6, 5), { pos: [0, 0.0, 0.49] }), mix(c, [0.1, 0.1, 0.12], 0.5)));
  addEyes(parts, 0.05, 0.06, 0.45, 0.022);
  const fore = [[0, 0], [0.12, 0.1], [0.22, 0.06], [0.16, -0.04], [0.04, -0.05]];
  const hind = [[0, 0], [0.1, 0.12], [0.2, 0.14], [0.18, 0.02], [0.06, -0.03]];
  for (const s of [-1, 1]) {
    parts.push(setWig(paint(xform(horizontalFin(fore), { pos: [s * 0.12, -0.05, 0.2], rot: [0, s > 0 ? 0 : PI, s * -0.5] }), mix(c, belly, 0.2)), wig));
    parts.push(setWig(paint(xform(horizontalFin(hind), { pos: [s * 0.04, -0.01, -0.4], rot: [0, s > 0 ? 0.5 : PI - 0.5, 0] }), c), wig));
  }
  return { parts, mode: 'side', freq: 4.2 };
}

// ------------------------------------------------------------------ 海鸥
function buildBird(sp) {
  const L = sp.look;
  const body = rgb(L.body);
  const wing = rgb(L.wing);
  const tipC = rgb(L.tip);
  const beak = rgb(L.beak);
  const parts = [];
  const wig = (x) => Math.abs(x) * 1.5;
  parts.push(paint(xform(ball(0.12, 8, 6), { scale: [0.8, 0.75, 1.6] }), body));
  parts.push(paint(xform(ball(0.075, 7, 6), { pos: [0, 0.05, 0.2] }), body));
  parts.push(paint(xform(cone(0.022, 0.1, 5), { pos: [0, 0.04, 0.3], rot: [PI / 2, 0, 0] }), beak));
  addEyes(parts, 0.05, 0.07, 0.24, 0.016);
  const wo = [[-0.06, 0], [0.02, 0.2], [0.1, 0.48], [0.16, 0.5], [0.14, 0.2], [0.12, 0]];
  for (const s of [-1, 1]) {
    const g = horizontalFin(wo);
    if (s < 0) g.rotateY(PI);
    parts.push(setWig(paint(g, (x) => (Math.abs(x) > 0.36 ? tipC : wing)), wig));
  }
  parts.push(paint(xform(horizontalFin([[0, 0.05], [0.14, 0.09], [0.16, 0], [0.14, -0.09], [0, -0.05]]), { pos: [0, 0, -0.16] }), wing));
  return { parts, mode: 'flap', freq: 5.5 };
}

const BUILDERS = {
  fish: buildFish,
  cetacean: buildCetacean,
  ray: buildRay,
  turtle: buildTurtle,
  jelly: buildJelly,
  cephalopod: buildCephalopod,
  eel: buildEel,
  seahorse: buildSeahorse,
  starfish: buildStarfish,
  crab: buildCrab,
  urchin: buildUrchin,
  pinniped: buildPinniped,
  bird: buildBird,
};

const models = new Map();

/** 取一个物种的模型（几何体 + 材质 + 运动方式），只建一次 */
export function getModel(sp) {
  let m = models.get(sp.id);
  if (m) return m;
  const built = BUILDERS[sp.model](sp);
  const geometry = merge(built.parts);
  const material = creatureMaterial(built.mode, !!built.glow, built.freq || 6);
  m = { geometry, material, mode: built.mode, sp };
  models.set(sp.id, m);
  return m;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** 负责把所有动物画出来：每个物种一个 InstancedMesh */
export class Fauna {
  constructor(scene) {
    this.scene = scene;
    this.meshes = new Map();
  }

  _ensure(sp, need) {
    let e = this.meshes.get(sp.id);
    if (e && e.capacity >= need) return e;
    if (e) {
      this.scene.remove(e.mesh);
      e.mesh.geometry.dispose();
      e.mesh.dispose();
    }
    const model = getModel(sp);
    const capacity = Math.max(8, Math.ceil(need * 1.4));
    const geo = model.geometry.clone();
    const phase = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    const amp = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    phase.setUsage(THREE.DynamicDrawUsage);
    amp.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPhase', phase);
    geo.setAttribute('aAmp', amp);
    const mesh = new THREE.InstancedMesh(geo, model.material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.scene.add(mesh);
    e = { mesh, capacity, phase, amp, model };
    this.meshes.set(sp.id, e);
    return e;
  }

  /** 每帧调用：把当前所有动物写进实例矩阵。eye 是相机位置，远处看不清的小动物直接不画 */
  sync(groups, eye) {
    const need = new Map();
    for (const g of groups) {
      const n = g.members.length;
      need.set(g.sp, (need.get(g.sp) || 0) + n);
    }
    for (const [sp, n] of need) {
      const e = this._ensure(sp, n);
      // 远处的小鱼只剩几个像素，不画；大动物能看远一点。
      // 但区块最远只加载到离相机约 112 单位，所以所有动物都在 112 以内淡出，
      // 否则新加载的区块里会凭空冒出一头鲸鲨。
      const far = Math.min(55 + sp.size * 16, 112);
      const near = far * 0.75;
      const far2 = far * far, near2 = near * near;
      let i = 0;
      for (const g of groups) {
        if (g.sp !== sp) continue;
        for (const m of g.members) {
          let s = m.scale * (1 + 0.65 * m.puff);
          if (eye) {
            const dx = m.x - eye.x, dy = m.y - eye.y, dz = m.z - eye.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= far2) continue;
            if (d2 > near2) {
              // 接近最远距离时逐渐缩小到 0，而不是整群突然消失
              const k = (far - Math.sqrt(d2)) / (far - near);
              s *= k * k * (3 - 2 * k);
            }
          }
          _p.set(m.x, m.y, m.z);
          _e.set(-m.pitch, m.yaw, m.roll || 0, 'YXZ');
          _q.setFromEuler(_e);
          _s.set(s, s, s);
          _m.compose(_p, _q, _s);
          e.mesh.setMatrixAt(i, _m);
          e.phase.array[i] = m.phase;
          e.amp.array[i] = m.amp;
          i++;
        }
      }
      e.mesh.count = i;
      e.mesh.visible = true;
      e.mesh.instanceMatrix.needsUpdate = true;
      e.phase.needsUpdate = true;
      e.amp.needsUpdate = true;
    }
    for (const [id, e] of this.meshes) {
      if (!need.has(e.model.sp)) {
        e.mesh.visible = false;
        e.mesh.count = 0;
      }
    }
  }

  /** 统计当前画了多少只、用了多少个绘制批次 */
  stats() {
    let instances = 0;
    for (const e of this.meshes.values()) instances += e.mesh.count;
    return { species: this.meshes.size, instances };
  }
}
