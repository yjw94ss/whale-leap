// 鲸鱼的运动：游动、下潜蓄力、跃出水面。纯逻辑，不碰渲染。

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const WHALE = {
  LENGTH: 8,                 // 体长
  RADIUS: 1.7,               // 碰撞半径
  CRUISE: 3,                 // 不推摇杆时的巡航速度
  SWIM: 11,                  // 摇杆推满
  BOOST: 18,                 // 冲刺
  TURN: 1.7,                 // 转向 rad/s
  PITCH_RATE: 1.6,           // 俯仰 rad/s
  PITCH_MAX: (65 * Math.PI) / 180,
  SURFACE_Y: -0.6,           // 水下最高停在这里
  FLOOR_CLEARANCE: 2.2,      // 离海底的最小距离
  SHORE_LIMIT: -3.0,         // 水比这浅就靠不过去（保证离底距离不会把鲸鱼顶出水面）
  CHARGE_DEPTH: 40,          // 蓄力需要的深度
  CHARGE_SPEED: 8,           // 蓄力需要的速度
  CHARGE_TIME: 3,            // 充满要几秒
  DECAY_DEPTH: 8,            // 比这浅就掉蓄力
  DECAY_SPEED: 4,            // 比这慢就掉蓄力
  DECAY_TIME: 2.5,
  LEAP_V0: 12,               // 起跳垂直速度 = V0 + V1 × 蓄力
  LEAP_V1: 20,
  GRAVITY: 22,
  ASCENT_SPEED: 22,          // 冲刺上浮时的速度
  MIN_LEAP_POWER: 0.15,      // 没蓄力也能小跳一下
  SONG_COOLDOWN: 3,
};

export function createWhale() {
  return {
    x: 0, y: -6, z: 0,
    yaw: 0, pitch: 0,
    speed: WHALE.CRUISE,
    vh: 0, vy: 0,             // 空中时的水平/垂直速度
    charge: 0,                // 蓄力 0..1
    leaping: false,           // 正在冲刺上浮
    leapPower: 0,
    airborne: false,
    apex: 0,                  // 本次跃起的最高点
    airTime: 0,
    boost: false,
    songCd: 0,
    tail: 0,                  // 尾巴摆动相位，渲染用
  };
}

/** 蓄力为 power 时能跃多高 */
export function leapHeight(power) {
  const v = WHALE.LEAP_V0 + WHALE.LEAP_V1 * clamp(power, 0, 1);
  return (v * v) / (2 * WHALE.GRAVITY);
}

function turnToward(a, b, maxStep) {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  if (Math.abs(d) <= maxStep) return b;
  return a + Math.sign(d) * maxStep;
}

/**
 * 推进一步。返回这一步发生的事件：
 *   { type: 'song' }
 *   { type: 'leap', power, height }      冲出水面
 *   { type: 'splash', height }           落回水里
 * input: { steer 右正左负, dive 下正上负, leap 按下瞬间, boost 按住, song 按下瞬间 }
 * env:   { terrainHeight(x, z) }
 */
export function stepWhale(w, input, dt, env) {
  const ev = [];
  const steer = clamp(input.steer || 0, -1, 1);
  const dive = clamp(input.dive || 0, -1, 1);
  w.songCd = Math.max(0, w.songCd - dt);
  w.boost = !!input.boost && !w.airborne;

  if (input.song && w.songCd <= 0 && !w.airborne) {
    w.songCd = WHALE.SONG_COOLDOWN;
    ev.push({ type: 'song' });
  }

  // ---------------------------------------------------------------- 空中
  if (w.airborne) {
    w.airTime += dt;
    w.vy -= WHALE.GRAVITY * dt;
    w.y += w.vy * dt;
    w.yaw -= steer * 0.6 * dt;
    const nx = w.x + Math.sin(w.yaw) * w.vh * dt;
    const nz = w.z + Math.cos(w.yaw) * w.vh * dt;
    if (env.terrainHeight(nx, nz) <= WHALE.SHORE_LIMIT) {
      w.x = nx;
      w.z = nz;
    }
    w.apex = Math.max(w.apex, w.y);
    w.pitch = clamp(Math.atan2(w.vy, Math.max(w.vh, 0.5)), -1.2, 1.35);
    w.tail += dt * 3;
    if (w.y <= WHALE.SURFACE_Y && w.vy < 0) {
      w.airborne = false;
      w.y = WHALE.SURFACE_Y;
      w.speed = Math.max(WHALE.CRUISE, w.vh * 0.7);
      w.pitch = -0.35; // 入水后顺势往下扎一下
      ev.push({ type: 'splash', height: w.apex });
    }
    return ev;
  }

  // ---------------------------------------------------------------- 起跳
  if (input.leap && !w.leaping) {
    w.leaping = true;
    w.leapPower = Math.max(w.charge, WHALE.MIN_LEAP_POWER);
  }

  if (w.leaping) {
    // 冲刺上浮：抬头、加速，蓄力冻结
    w.pitch = Math.min(WHALE.PITCH_MAX, w.pitch + 4 * dt);
    const target = Math.max(WHALE.ASCENT_SPEED, w.speed);
    w.speed += (target - w.speed) * Math.min(1, dt * 4);
  } else {
    w.yaw -= steer * WHALE.TURN * dt;
    w.pitch = clamp(w.pitch - dive * WHALE.PITCH_RATE * dt, -WHALE.PITCH_MAX, WHALE.PITCH_MAX);
    // 松开上下输入后慢慢放平，免得入水后一直斜着往下扎
    if (dive === 0 && w.pitch !== 0) {
      const d = 2.0 * dt;
      w.pitch = Math.abs(w.pitch) <= d ? 0 : w.pitch - Math.sign(w.pitch) * d;
    }
    const throttle = Math.min(1, Math.hypot(steer, dive));
    const target = w.boost ? WHALE.BOOST : WHALE.CRUISE + (WHALE.SWIM - WHALE.CRUISE) * throttle;
    w.speed += (target - w.speed) * Math.min(1, dt * 2.5);
  }

  // ---------------------------------------------------------------- 前进
  const cp = Math.cos(w.pitch);
  const nx = w.x + Math.sin(w.yaw) * cp * w.speed * dt;
  const nz = w.z + Math.cos(w.yaw) * cp * w.speed * dt;
  const ny = w.y + Math.sin(w.pitch) * w.speed * dt;

  if (env.terrainHeight(nx, nz) > WHALE.SHORE_LIMIT) {
    // 前面是陆地或浅滩：不前进，转向地势更低的方向
    const gx = env.terrainHeight(w.x + 2, w.z) - env.terrainHeight(w.x - 2, w.z);
    const gz = env.terrainHeight(w.x, w.z + 2) - env.terrainHeight(w.x, w.z - 2);
    if (gx !== 0 || gz !== 0) w.yaw = turnToward(w.yaw, Math.atan2(-gx, -gz), 3 * dt);
    w.speed = Math.max(WHALE.CRUISE, w.speed * 0.9);
  } else {
    w.x = nx;
    w.z = nz;
  }
  w.y = ny;

  // 海底：不穿模，并把低头慢慢放平
  const floor = Math.min(env.terrainHeight(w.x, w.z) + WHALE.FLOOR_CLEARANCE, WHALE.SURFACE_Y);
  if (w.y < floor) {
    w.y = floor;
    if (w.pitch < 0) w.pitch = Math.min(0, w.pitch + 3 * dt);
  }
  // 水面：顶住，并把抬头慢慢放平
  if (w.y > WHALE.SURFACE_Y) {
    w.y = WHALE.SURFACE_Y;
    if (!w.leaping && w.pitch > 0) w.pitch = Math.max(0, w.pitch - 2.5 * dt);
  }

  // ---------------------------------------------------------------- 冲出水面
  if (w.leaping && w.y >= WHALE.SURFACE_Y - 0.05) {
    w.leaping = false;
    w.airborne = true;
    w.leapPower = clamp(w.leapPower, 0, 1);
    w.vy = WHALE.LEAP_V0 + WHALE.LEAP_V1 * w.leapPower;
    w.vh = Math.max(6, w.speed * Math.cos(w.pitch));
    w.apex = w.y;
    w.airTime = 0;
    w.charge = 0;
    ev.push({ type: 'leap', power: w.leapPower, height: leapHeight(w.leapPower) });
    return ev;
  }

  // ---------------------------------------------------------------- 蓄力
  if (!w.leaping) {
    const depth = -w.y;
    if (depth >= WHALE.CHARGE_DEPTH && w.speed >= WHALE.CHARGE_SPEED) {
      w.charge = Math.min(1, w.charge + dt / WHALE.CHARGE_TIME);
    } else if (depth < WHALE.DECAY_DEPTH || w.speed < WHALE.DECAY_SPEED) {
      w.charge = Math.max(0, w.charge - dt / WHALE.DECAY_TIME);
    }
  }

  w.tail += dt * (2 + w.speed * 0.45);
  return ev;
}
