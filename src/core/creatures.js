// 动物群的行为。纯逻辑：每个成员只有位置、朝向、缩放和几个动画参数，
// 渲染层每帧把它们写进实例矩阵。

import { mulberry32 } from './rng.js';
import { SPECIES_BY_ID } from './species.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function turnToward(a, b, maxStep) {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  if (Math.abs(d) <= maxStep) return b;
  return a + Math.sign(d) * maxStep;
}

/**
 * 由 chunkContent 给出的群定义创建一群动物。
 * def: { species, x, y, z, count, spread, seed }
 */
export function createGroup(def) {
  const sp = SPECIES_BY_ID[def.species];
  const rnd = mulberry32(def.seed);
  const members = [];
  const flat = sp.bottom ? 0 : 1;
  for (let i = 0; i < def.count; i++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * def.spread;
    const ox = Math.cos(a) * r;
    const oz = Math.sin(a) * r;
    const oy = (rnd() - 0.5) * def.spread * 0.5 * flat;
    const phase = rnd() * TAU;
    members.push({
      x: def.x + ox, y: def.y + oy, z: def.z + oz,
      ox, oy, oz,
      yaw: rnd() * TAU, pitch: 0, roll: 0,
      scale: sp.size * (0.85 + rnd() * 0.3),
      phase,
      agile: 2.5 + rnd() * 2.5,
      t: rnd() * 20,
      amp: 1,          // 尾巴摆动幅度
      puff: 0,         // 河豚鼓胀 0..1
      leap: 0,         // 跃出计时，>0 表示在空中
      leapVy: 0,
      leapFwd: 9,      // 空中前进速度
      leapSize: 0.6,   // 落水涟漪大小
      podSeen: -1,     // 庆典：已经响应过第几次主鲸起跳
      podAt: 0,        // 庆典：自己该起跳的时刻
      ang: a,          // 盘旋角度
      r: 4 + (phase / TAU) * 6,
    });
  }
  return {
    sp, id: sp.id,
    home: { x: def.x, y: def.y, z: def.z },
    cx: def.x, cy: def.y, cz: def.z,
    spread: def.spread,
    members,
    t: rnd() * 100,
    ph: rnd() * TAU,
    ang: rnd() * TAU,
    side: rnd() < 0.5 ? -1 : 1,
    wanderR: Math.min(12, def.spread + 4),
    scatter: 1,
    inkCd: 0,
    dartT: 0,
    calm: 0,
  };
}

/**
 * 推进一步。
 * ctx: { whale, events, terrainHeight(x,z), song }
 * 鲸歌（ctx.song 为真）会让附近的动物安静下来。
 */
export function stepGroup(g, dt, ctx) {
  const sp = g.sp;
  const w = ctx.whale;
  g.t += dt;
  g.inkCd = Math.max(0, g.inkCd - dt);
  g.dartT = Math.max(0, g.dartT - dt);
  g.calm = Math.max(0, g.calm - dt);
  if (ctx.song) g.calm = 6;

  const dx = w.x - g.cx, dy = w.y - g.cy, dz = w.z - g.cz;
  const dist = Math.hypot(dx, dy, dz);
  const reach = sp.radius * (g.calm > 0 ? 1.5 : 1);
  const near = dist < reach * 2.5;
  const veryNear = dist < reach;

  // 群体中心的默认目标：在出生点附近慢慢游荡
  let tx = g.home.x + Math.sin(g.t * 0.13 + g.ph) * g.wanderR;
  let ty = g.home.y + Math.sin(g.t * 0.09 + g.ph * 2) * Math.min(2, g.spread * 0.2);
  let tz = g.home.z + Math.cos(g.t * 0.11 + g.ph) * g.wanderR;
  let rate = 0.8;
  let scatter = 1;

  if (g.slot) {
    // 庆典鲸群：始终游向主鲸前方的队形位置（g.slot = {lat, fwd}），不回落出生点
    const dirX = Math.sin(w.yaw), dirZ = Math.cos(w.yaw);
    tx = w.x - Math.cos(w.yaw) * g.slot.lat + dirX * g.slot.fwd;
    tz = w.z + Math.sin(w.yaw) * g.slot.lat + dirZ * g.slot.fwd;
    ty = Math.min(-2.5, w.y + 0.5);
    rate = 3;
  } else if (sp.reaction === 'ink' && veryNear && g.inkCd <= 0 && g.calm <= 0) {
    g.inkCd = 8;
    g.dartT = 3;
    if (ctx.events) ctx.events.push({ type: 'ink', x: g.cx, y: g.cy, z: g.cz });
  }

  const fleeing = (sp.reaction === 'flee' && veryNear && g.calm <= 0) || g.dartT > 0;

  if (fleeing) {
    const inv = 1 / Math.max(dist, 0.001);
    tx = g.cx - dx * inv * 14;
    ty = g.cy - dy * inv * 6;
    tz = g.cz - dz * inv * 14;
    rate = 3;
    scatter = 1.8;
  } else if (sp.reaction === 'follow' && near && !w.airborne) {
    const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw);
    // 庆典鲸群按队形（g.slot = {lat, fwd}）游在主鲸前方；普通伴游在主鲸两侧
    const side = g.slot ? g.slot.lat : g.side * (sp.size * 1.2 + 5);
    const ahead = g.slot ? g.slot.fwd : -2;
    tx = w.x - Math.cos(w.yaw) * side + fx * ahead;
    tz = w.z + Math.sin(w.yaw) * side + fz * ahead;
    ty = w.y + 0.5;
    rate = 1.6;
  } else if (sp.reaction === 'circle' && near) {
    g.ang += (sp.speed / (sp.radius * 0.9)) * dt;
    tx = w.x + Math.cos(g.ang) * sp.radius * 0.9;
    tz = w.z + Math.sin(g.ang) * sp.radius * 0.9;
    ty = w.y;
    rate = 1.6;
  }

  g.scatter += (scatter - g.scatter) * Math.min(1, dt * 3);

  // 中心移动，限制最大速度
  let mx = tx - g.cx, my = ty - g.cy, mz = tz - g.cz;
  const md = Math.hypot(mx, my, mz);
  const maxStep = sp.speed * rate * 1.2 * dt;
  if (md > maxStep && md > 0) {
    const s = maxStep / md;
    mx *= s; my *= s; mz *= s;
  }
  g.cx += mx; g.cy += my; g.cz += mz;

  const still = sp.reaction === 'still' || sp.speed === 0;
  const clear = sp.bottom ? sp.lift : Math.max(0.8, sp.size * 0.5);
  const sc = g.scatter;
  const wob = Math.min(1.2, g.spread * 0.25);

  for (const m of g.members) {
    m.t += dt;
    if (still) {
      m.amp += (0.15 - m.amp) * Math.min(1, dt * 3);
      if (sp.reaction === 'puff') m.puff += ((veryNear ? 1 : 0) - m.puff) * Math.min(1, dt * 4);
      continue;
    }

    let px = m.x, py = m.y, pz = m.z;
    let tx2, ty2, tz2;

    // 空中：飞鱼跃出，或庆典里鲸群跟着主鲸一起跃出
    if (m.leap > 0) {
      m.leap += dt;
      m.leapVy -= 18 * dt;
      m.y += m.leapVy * dt;
      m.x += Math.sin(m.yaw) * m.leapFwd * dt;
      m.z += Math.cos(m.yaw) * m.leapFwd * dt;
      m.pitch = clamp(Math.atan2(m.leapVy, m.leapFwd), -0.9, 0.9);
      if (m.y < -0.8 && m.leapVy < 0) {
        m.leap = 0;
        m.y = -0.8;
        if (ctx.events) ctx.events.push({ type: 'ripple', x: m.x, y: 0, z: m.z, size: m.leapSize });
      }
      m.amp = 2.2;
      continue;
    }

    if (sp.reaction === 'soar') {
      // 海鸥：绕着群体中心盘旋
      m.ang += (sp.speed / m.r) * dt;
      tx2 = g.cx + Math.cos(m.ang) * m.r;
      tz2 = g.cz + Math.sin(m.ang) * m.r;
      ty2 = g.cy + Math.sin(m.t * 0.6) * 1.2;
      m.yaw = turnToward(m.yaw, Math.atan2(-Math.sin(m.ang), Math.cos(m.ang)), 6 * dt);
      m.roll = 0.25;
      m.amp = 1;
      m.x = tx2; m.y = ty2; m.z = tz2;
      continue;
    }

    tx2 = g.cx + m.ox * sc + Math.sin(m.t * 0.7 + m.phase) * wob;
    ty2 = g.cy + m.oy * sc + Math.sin(m.t * 0.5 + m.phase * 2) * wob * 0.6;
    tz2 = g.cz + m.oz * sc + Math.cos(m.t * 0.6 + m.phase) * wob;

    if (ctx.terrainHeight) {
      const h = ctx.terrainHeight(tx2, tz2);
      if (sp.bottom) ty2 = h + sp.lift;
      else if (ty2 < h + clear) ty2 = h + clear;
    }
    if (!sp.above && ty2 > -0.4) ty2 = -0.4;

    // 飞鱼：鲸鱼靠近时跃出水面
    if (sp.reaction === 'leap') {
      if (veryNear && m.y > -2.5 && Math.sin(m.t * 3.1 + m.phase) > 0.985) {
        m.leap = 0.001;
        m.leapVy = 6 + (m.phase / TAU) * 3;
        m.leapFwd = 9;
        m.leapSize = 0.8;
        if (ctx.events) ctx.events.push({ type: 'ripple', x: m.x, y: 0, z: m.z, size: 0.8 });
        continue;
      }
    }

    // 庆典：鲸群跟着主鲸一起跃出（g.pod 为真，ctx.podLeap 每次主鲸起跳加 1）
    if (g.pod && ctx.podLeap !== undefined) {
      if (m.podSeen !== ctx.podLeap) {
        m.podSeen = ctx.podLeap;
        m.podAt = m.t + (m.phase / TAU) * 0.9; // 错开起跳
      }
      if (m.t >= m.podAt && m.y > -9) {
        m.podAt = Infinity; // 这次起跳只响应一回
        m.leap = 0.001;
        m.leapVy = 15 + (m.phase / TAU) * 4;
        m.leapFwd = Math.max(3, sp.speed);
        m.leapSize = 2.5;
        if (ctx.events) ctx.events.push({ type: 'ripple', x: m.x, y: 0, z: m.z, size: 2.5 });
        continue;
      }
    }

    const k = 1 - Math.exp(-dt * m.agile * (fleeing ? 2 : 1));
    m.x += (tx2 - m.x) * k;
    m.y += (ty2 - m.y) * k;
    m.z += (tz2 - m.z) * k;

    const mvx = m.x - px, mvy = m.y - py, mvz = m.z - pz;
    const d = Math.hypot(mvx, mvz);
    if (d > 1e-5) m.yaw = turnToward(m.yaw, Math.atan2(mvx, mvz), 8 * dt);
    const wantPitch = d > 1e-5 ? clamp(Math.atan2(mvy, d), -0.6, 0.6) : 0;
    m.pitch += (wantPitch - m.pitch) * Math.min(1, dt * 4);
    const wantAmp = clamp((Math.hypot(d, mvy) / Math.max(dt, 1e-4)) / Math.max(sp.speed, 0.5), 0.35, 2.2);
    m.amp += (wantAmp - m.amp) * Math.min(1, dt * 3);

    if (sp.reaction === 'puff') m.puff += ((veryNear ? 1 : 0) - m.puff) * Math.min(1, dt * 4);
  }
}

/** 群里离某点最近的成员有多远。离得远时直接返回 Infinity，省掉逐成员计算。 */
export function nearestDistance(g, x, y, z) {
  const d = Math.hypot(g.cx - x, g.cy - y, g.cz - z);
  if (d > g.spread * 2 + 30) return Infinity;
  let best = Infinity;
  for (const m of g.members) {
    const dd = Math.hypot(m.x - x, m.y - y, m.z - z);
    if (dd < best) best = dd;
  }
  return best;
}
