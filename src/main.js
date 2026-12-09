// 主循环：把核心逻辑、渲染、声音和界面接起来。

import * as THREE from 'three';
import { Stage } from './render/scene.js';
import { Sky } from './render/sky.js';
import { Water } from './render/water.js';
import { Terrain } from './render/terrain.js';
import { Fauna } from './render/fauna.js';
import { Fx } from './render/fx.js';
import { WhaleModel } from './render/whaleModel.js';
import { ChaseCamera } from './render/camera.js';
import { uniforms } from './render/materials.js';
import { DEFAULT_SEED, biomeAt, terrainHeight } from './core/world.js';
import { createWhale, stepWhale } from './core/whale.js';
import { createGroup, stepGroup, nearestDistance } from './core/creatures.js';
import { createCodex, discover, count, isComplete, serialize, deserialize } from './core/codex.js';
import { SPECIES } from './core/species.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { UI, makeThumbs, ZONE_NAME } from './ui.js';

const SAVE_KEY = 'whale-leap-save-v1';
const BEST_KEY = 'whale-leap-best';
const TOTAL = SPECIES.length;
const KNOWN = new Set(SPECIES.map((s) => s.id));
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const stage = new Stage($('stage'));
const sky = new Sky(stage.scene);
const water = new Water(stage.scene);
const terrain = new Terrain(stage.scene, DEFAULT_SEED);
const fauna = new Fauna(stage.scene);
const fx = new Fx(stage.scene);
const whaleModel = new WhaleModel();
stage.scene.add(whaleModel.group);
const chase = new ChaseCamera(stage.camera);
const sound = new Sound();

const floorAt = (x, z) => terrainHeight(x, z, DEFAULT_SEED);
const env = { terrainHeight: floorAt };
const _blow = new THREE.Vector3();
const _look = new THREE.Vector3();

const spawn = findSpawn();
let w = createWhale();
w.x = spawn.x;
w.z = spawn.z;
w.y = -8;
let codex = loadCodex();
let bestLeap = loadBest(); // 最高跃起高度（米），存在本地
let groups = [];
const chunkGroups = new Map(); // 区块 key → 该区块的动物群，区块卸载时才删
let pod = [];
let podLeap = 0; // 庆典里主鲸每起跳一次加 1，鲸群跟着跃出
let mode = 'title'; // title | play | pause | codex | celebrate
let prevMode = 'play';
let muted = false;
let songT = 0;
let zone = '';
let zoneCand = '';
let zoneT = 0;
let celebrateT = -1;
let completed = false;
let bubbleT = 0;
let wakeT = 0;
let wasUnder = false;
let wasReady = false;
let wasRising = false;
let last = performance.now();
let fps = 60;
let frames = 0;
let titleAngle = 0.6;
let titleT = 4; // 开场几秒后第一次跃起

/** 找一个水够深的开阔海当出发点 */
function findSpawn() {
  for (let r = 0; r < 480; r += 16) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (terrainHeight(x, z, DEFAULT_SEED) < -32 && biomeAt(x, z, DEFAULT_SEED) === 'open') return { x, z };
    }
  }
  return { x: 0, z: 0 };
}

function loadCodex() {
  try {
    const s = localStorage.getItem(SAVE_KEY);
    if (s) {
      const c = deserialize(s);
      for (const id of Object.keys(c.found)) if (!KNOWN.has(id)) delete c.found[id];
      return c;
    }
  } catch { /* 读不到存档就从头开始 */ }
  return createCodex();
}

function saveCodex() {
  try {
    localStorage.setItem(SAVE_KEY, serialize(codex));
  } catch { /* 存不了不影响游玩 */ }
}

function loadBest() {
  try {
    const n = Math.round(Number(localStorage.getItem(BEST_KEY)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch { return 0; }
}
const ui = new UI({
  start,
  pause,
  resume,
  restart,
  keep: () => {
    if (mode !== 'celebrate') return;
    mode = 'play';
    ui.panel(null);
  },
  codex: toggleCodex,
  mute: toggleMute,
});
ui.setThumbs(makeThumbs(stage.renderer));
ui.setCodex(count(codex), TOTAL);
ui.setBest(bestLeap);

const input = new Input({
  stickZone: $('stickZone'),
  stick: $('stick'),
  knob: $('knob'),
  btnLeap: $('btnLeap'),
  btnBoost: $('btnBoost'),
  btnSong: $('btnSong'),
}, onKey);

function onKey(code) {
  if (code === 'KeyM') {
    toggleMute();
    return;
  }
  if (mode === 'title') {
    if (code === 'Enter' || code === 'Space') start();
    return;
  }
  if (mode === 'celebrate') {
    if (code === 'Enter') ui.h.keep();
    return;
  }
  if (code === 'KeyC') {
    toggleCodex(mode !== 'codex');
    return;
  }
  if (code === 'Escape' || code === 'KeyP') {
    if (mode === 'codex') toggleCodex(false);
    else if (mode === 'play') pause();
    else if (mode === 'pause') resume();
  }
}

function start() {
  if (mode !== 'title') return;
  sound.unlock();
  sound.setPaused(false);
  mode = 'play';
  ui.panel(null);
  ui.showHud(true);
  ui.banner('潜下去，再跃出水面');
}

function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  ui.panel('pause');
  sound.setPaused(true);
}

function resume() {
  if (mode !== 'pause') return;
  mode = 'play';
  ui.panel(null);
  sound.setPaused(false);
}

function toggleCodex(open) {
  if (open) {
    if (mode !== 'play' && mode !== 'pause') return;
    prevMode = mode;
    mode = 'codex';
    ui.openCodex(codex.found);
    sound.setPaused(true);
  } else {
    if (mode !== 'codex') return;
    mode = prevMode;
    ui.panel(mode === 'pause' ? 'pause' : null);
    sound.setPaused(mode === 'pause');
  }
}

function toggleMute() {
  muted = !muted;
  sound.setMuted(muted);
  ui.setMuted(muted);
}

function restart() {
  codex = createCodex();
  saveCodex();
  w = createWhale();
  w.x = spawn.x;
  w.z = spawn.z;
  w.y = -8;
  chase.ready = false;
  pod = [];
  groups = [];
  chunkGroups.clear();
  completed = false;
  celebrateT = -1;
  songT = 0;
  zone = '';
  terrain.update(w.x, w.z);
  rebuildGroups();
  mode = 'play';
  ui.panel(null);
  ui.showHud(true);
  ui.setCodex(0, TOTAL);
  sound.setPaused(false);
  ui.banner('新的旅程，从这片海开始');
}

function rebuildGroups() {
  // 只给新加载的区块建群；已经加载的区块保留原来的群（位置和行为状态都不重置）。
  // 之前每次区块集合一变就把所有群重建一遍，结果每跨过一个区块边界，
  // 视野里的鱼都会跳回出生点。
  for (const [key, c] of terrain.chunks) {
    if (!chunkGroups.has(key)) chunkGroups.set(key, c.groups.map(createGroup));
  }
  for (const key of [...chunkGroups.keys()]) {
    if (!terrain.chunks.has(key)) chunkGroups.delete(key);
  }
  const all = [];
  for (const arr of chunkGroups.values()) for (const g of arr) all.push(g);
  groups = all.concat(pod);
}

/** 标题画面和庆典时的自动驾驶：慢慢转圈，贴着水面下，每隔一阵跃出水面 */
function autopilot(dt) {
  titleT += dt;
  const leap = titleT > 10.5;
  if (leap) {
    titleT = 0;
    w.charge = 1;
  }
  return {
    steer: 0.14,
    dive: clamp((w.y + 3) * 0.35, -1, 1),
    boost: false,
    leap,
    song: false,
  };
}

/** 标题画面：相机在水面上方绕着鲸鱼慢慢转 */
function titleCamera(dt) {
  titleAngle += dt * 0.05;
  const cam = stage.camera;
  const portrait = cam.aspect < 1;
  const r = portrait ? 25 : 21;
  const y = Math.max(4.2, w.y + 4.2);
  cam.position.set(w.x + Math.sin(titleAngle) * r, y, w.z + Math.cos(titleAngle) * r);
  // 标题卡片在正中：横屏把视线目标右移，让鲸鱼落在卡片左边；竖屏卡片在上半屏，视线抬高，让鲸鱼落在卡片下方
  const side = portrait ? 0 : 14;
  const drop = portrait ? -6 : 0;
  _look.set(
    w.x + Math.cos(titleAngle) * side,
    Math.max(w.y, -1) * 0.6 + 1.2 - drop,
    w.z - Math.sin(titleAngle) * side
  );
  cam.lookAt(_look);
  const fov = portrait ? 74 : 58;
  if (Math.abs(cam.fov - fov) > 0.05) {
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
  // 开始游戏时从当前机位平滑过渡到追尾机位
  chase.ready = true;
  chase.pos.copy(cam.position);
  chase.look.copy(_look);
  chase.fov = fov;
}

function handleWhaleEvent(e) {
  if (e.type === 'song') {
    sound.song();
    fx.songRing(w.x, w.y, w.z);
    songT = 6;
  } else if (e.type === 'leap') {
    fx.splash(w.x, w.z, 0.25 + e.power * 0.5);
    sound.splash(0.3 + e.power * 0.5);
    wasRising = true;
    if (mode === 'celebrate') podLeap += 1; // 鲸群跟着一起跃出
  } else if (e.type === 'splash') {
    const p = clamp(e.height / 23, 0.2, 1);
    fx.splash(w.x, w.z, p);
    sound.splash(p);
    if (p >= 0.45) fx.rainbow(w.x, w.z, p);
    // 记录最高跃起高度（标题画面的自动跃出不计）
    const h = Math.round(e.height);
    if (mode !== 'title') {
      if (h > bestLeap) {
        bestLeap = h;
        try { localStorage.setItem(BEST_KEY, String(h)); } catch { /* 存不了不影响游玩 */ }
        ui.setBest(h);
        ui.banner(`跃出 ${h} 米！新纪录`);
      } else {
        ui.banner(`跃出 ${h} 米`);
      }
    }
    wasRising = false;
  }
}

/** 气泡、尾迹和跃到最高点时的喷气 */
function trail(dt) {
  whaleModel.blowhole(w, _blow);
  if (w.y < -1.5) {
    bubbleT -= dt;
    if (bubbleT <= 0) {
      bubbleT = 0.1 + Math.random() * 0.12;
      fx.bubbles(_blow.x, _blow.y, _blow.z, w.speed > 9 ? 2 : 1, 0.4);
      if (Math.random() < 0.25) sound.bubble();
    }
  } else if (!w.airborne && w.speed > 5) {
    wakeT -= dt;
    if (wakeT <= 0) {
      wakeT = 0.05;
      fx.wake(w.x - Math.sin(w.yaw) * 3.5, w.z - Math.cos(w.yaw) * 3.5, w.speed);
    }
  }
  // 跃到最高点、开始下落时喷一股水雾
  if (w.airborne && wasRising && w.vy < 0) {
    wasRising = false;
    fx.splash(_blow.x, _blow.z, 0.12);
    sound.splash(0.2);
  }
}

function checkDiscoveries() {
  const boost = songT > 0 ? 1.5 : 1;
  for (const g of groups) {
    const sp = g.sp;
    if (codex.found[sp.id]) continue;
    if (nearestDistance(g, w.x, w.y, w.z) < sp.radius * boost) {
      discover(codex, sp.id);
      saveCodex();
      ui.toast(sp);
      sound.chime();
      ui.setCodex(count(codex), TOTAL);
      if (!completed && isComplete(codex, TOTAL)) celebrateT = 3.6;
    }
  }
}

function celebrate() {
  completed = true;
  mode = 'celebrate';
  titleT = 4.5; // 让鲸群先排好队形，6 秒后再一起跃出
  ui.panel('celebrate');
  sound.song();
  // 鲸群从主鲸前方两侧游来，排成人字形
  pod = [];
  const SLOTS = [[-10, 13], [10, 13], [-19, 23], [19, 23], [-7, 32], [7, 32]]; // [横向, 前方]
  const dirX = Math.sin(w.yaw), dirZ = Math.cos(w.yaw);
  for (let i = 0; i < 6; i++) {
    const lat = SLOTS[i][0] * 1.5, fwd = SLOTS[i][1] + 7;
    const def = {
      species: 'humpback',
      x: w.x - Math.cos(w.yaw) * lat + dirX * fwd,
      y: -7,
      z: w.z + Math.sin(w.yaw) * lat + dirZ * fwd,
      count: 1,
      spread: 2,
      seed: 9000 + i,
    };
    pod.push(Object.assign(createGroup(def), { pod: true, slot: { lat: SLOTS[i][0], fwd: SLOTS[i][1] } }));
  }
  rebuildGroups();
  fx.songRing(w.x, w.y, w.z);
}

function updateZone(dt) {
  const z = biomeAt(w.x, w.z, DEFAULT_SEED);
  if (z === zoneCand) {
    zoneT += dt;
    if (zoneT > 1.2 && z !== zone) {
      const first = zone === '';
      zone = z;
      ui.setZone(zone);
      if (!first) ui.banner(ZONE_NAME[zone] || zone);
    }
  } else {
    zoneCand = z;
    zoneT = 0;
  }
}

function updateHud() {
  ui.setDepth(-w.y);
  let state = 'idle';
  if (w.airborne) state = 'air';
  else if (w.leaping) state = 'leap';
  else if (w.charge >= 1) state = 'ready';
  else if (w.charge > 0.02) state = 'charging';
  ui.setCharge(w.charge, state);
  const ready = state === 'ready';
  if (ready && !wasReady) sound.ready();
  wasReady = ready;
}

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.max(0, (now - last) / 1000);
  last = now;
  const dt = Math.min(0.05, rawDt);
  const live = mode === 'play' || mode === 'title' || mode === 'celebrate';
  const simDt = live ? dt : 0;
  const cam = stage.camera;

  if (live) {
    uniforms.uTime.value += dt;
    const inp = mode === 'play' ? input.read() : autopilot(dt);
    const ev = stepWhale(w, inp, simDt, env);
    for (const e of ev) handleWhaleEvent(e);
    if (songT > 0) songT -= dt;

    if (terrain.update(w.x, w.z)) rebuildGroups();

    const cev = [];
    const ctx = { whale: w, events: cev, terrainHeight: floorAt, song: songT > 0, podLeap };
    // 离得很远的动物群不用每帧算行为，等靠近了再动
    for (const g of groups) {
      const m0 = g.members[0];
      const dx = m0.x - w.x, dy = m0.y - w.y, dz = m0.z - w.z;
      if (dx * dx + dy * dy + dz * dz > 150 * 150) continue;
      stepGroup(g, simDt, ctx);
    }
    for (const e of cev) {
      if (e.type === 'ink') fx.ink(e.x, e.y, e.z);
      else if (e.type === 'ripple') fx.ripple(e.x, e.z, e.size);
    }

    trail(simDt);
    updateZone(dt);
    if (mode === 'play') {
      checkDiscoveries();
      if (celebrateT > 0) {
        celebrateT -= dt;
        if (celebrateT <= 0) celebrate();
      }
    }
    updateHud();
  }

  if (mode === 'title') titleCamera(dt);
  else chase.update(w, simDt, floorAt);
  const under = stage.atmosphere(cam.position.y, dt);
  water.update(cam.position, under);
  sky.update(cam.position, dt, under, stage.scene.fog.color);
  fx.setViewport(stage.renderer.domElement.clientHeight, cam.fov);
  fx.update(simDt, cam.position, under);
  if (live) {
    whaleModel.update(w, simDt);
    fauna.sync(groups, cam.position);
  }
  if (under !== wasUnder) {
    wasUnder = under;
    sound.setUnder(under ? 1 : 0);
  }
  ui.update(dt);
  stage.render();

  frames++;
  fps += (1 / Math.max(rawDt, 0.001) - fps) * 0.05;
  stage.adapt(rawDt * 1000);
}

window.addEventListener('resize', () => stage.resize());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

// 调试与验收用：浏览器控制台里可以摆位、读状态
window.__whale = {
  get w() { return w; },
  get mode() { return mode; },
  get groups() { return groups; },
  get chunkGroups() { return chunkGroups; },
  get fps() { return fps; },
  get frames() { return frames; },
  stage, terrain, fauna, fx, ui, sound, codex: () => codex,
  start, pause, resume, restart, toggleCodex, celebrate,
  teleport(x, y, z, yaw = 0) {
    w.x = x; w.y = y; w.z = z; w.yaw = yaw; w.vy = 0; w.vh = 0; w.speed = 0;
    w.leaping = false; w.airborne = false;
    chase.ready = false;
    terrain.update(x, z);
    rebuildGroups();
  },
  setY(y) { w.y = y; },
  /** 找一处指定区域（水深在 [hMin, hMax] 之间），验收截图用 */
  findBiome(name, hMin = -200, hMax = 0, x0 = 0, z0 = 0) {
    for (let r = 0; r < 3000; r += 24) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = x0 + Math.cos(a) * r;
        const z = z0 + Math.sin(a) * r;
        const h = terrainHeight(x, z, DEFAULT_SEED);
        if (h >= hMin && h <= hMax && biomeAt(x, z, DEFAULT_SEED) === name) return { x, z, h };
      }
    }
    return null;
  },
  stats() {
    const r = stage.renderer.info.render;
    return { calls: r.calls, triangles: r.triangles, fps: Math.round(fps), chunks: terrain.chunks.size, groups: groups.length, ...fauna.stats() };
  },
  discoverAll() {
    for (const sp of SPECIES) discover(codex, sp.id);
    ui.setCodex(count(codex), TOTAL);
    celebrateT = 0.5;
  },
};

requestAnimationFrame(frame);
