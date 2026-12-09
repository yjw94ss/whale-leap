// 界面：HUD、提示、图鉴、开始/暂停/庆典面板。只操作 DOM，不碰游戏状态。

import * as THREE from 'three';
import { SPECIES } from './core/species.js';
import { getModel } from './render/fauna.js';

export const ZONE_NAME = {
  reef: '珊瑚礁', kelp: '海带森林', sand: '沙地', open: '开阔海', deep: '深海海沟', island: '小岛',
};

const $ = (id) => document.getElementById(id);

/** 启动时把 34 个动物模型各渲染一张小图，图鉴里用 */
export function makeThumbs(renderer, size = 200) {
  const out = {};
  try {
    const rt = new THREE.WebGLRenderTarget(size, size);
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9fc8dc, 1.8));
    const sun = new THREE.DirectionalLight(0xfff3d6, 1.8);
    sun.position.set(1, 2, 2);
    scene.add(sun);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    // 鱼和鲸豚从侧面看最好认；扁平的（蝠鲼、海星、蟹、海胆、海龟）从斜上方看
    const TOP = new Set(['ray', 'starfish', 'crab', 'urchin', 'turtle']);
    const mesh = new THREE.Mesh();
    scene.add(mesh);

    const buf = new Uint8Array(size * size * 4);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g2 = cv.getContext('2d');
    const prevTarget = renderer.getRenderTarget();
    const prevColor = new THREE.Color();
    renderer.getClearColor(prevColor);
    const prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);

    for (const sp of SPECIES) {
      const m = getModel(sp);
      mesh.geometry = m.geometry;
      mesh.material = m.material;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const bs = m.geometry.boundingSphere;
      const s = 0.6 / bs.radius;
      mesh.scale.setScalar(s);
      mesh.position.copy(bs.center).multiplyScalar(-s);
      mesh.rotation.set(0, TOP.has(sp.model) ? 0.5 : 1.15, 0);
      if (TOP.has(sp.model)) cam.position.set(0, 2.1, 1.9);
      else cam.position.set(0, 0.95, 2.6);
      cam.lookAt(0, 0, 0);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      const img = g2.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        img.data.set(buf.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
      }
      g2.putImageData(img, 0, 0);
      out[sp.id] = cv.toDataURL('image/png');
    }
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevColor, prevAlpha);
    rt.dispose();
  } catch (e) {
    console.warn('缩略图生成失败', e);
  }
  return out;
}

export class UI {
  constructor(handlers) {
    this.h = handlers;
    this.coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    document.body.classList.toggle('desktop', !this.coarse);

    $('howto').innerHTML = this.coarse
      ? '<b>左半屏拖动</b>　左右转向、上下浮潜<br><b>跃</b>　潜深蓄力后跃出水面　<b>冲</b>　加速　<b>鸣</b>　唱鲸歌'
      : '<b>WASD / 方向键</b>　转向与浮潜　<b>空格</b>　跃出水面<br><b>Shift</b>　冲刺　<b>E</b>　鲸歌　<b>C</b>　图鉴　<b>Esc</b>　暂停';

    const on = (id, fn) => $(id).addEventListener('click', (e) => {
      e.preventDefault();
      fn();
    });
    on('btnStart', () => this.h.start());
    on('btnResume', () => this.h.resume());
    on('btnRestart', () => this.h.restart());
    on('btnAgain', () => this.h.restart());
    on('btnKeep', () => this.h.keep());
    on('btnPause', () => this.h.pause());
    on('btnCodex', () => this.h.codex(true));
    on('codexClose', () => this.h.codex(false));
    on('btnMute', () => this.h.mute());
    // 点面板的暗色背景也能关掉图鉴
    $('codex').addEventListener('click', (e) => {
      if (e.target === $('codex')) this.h.codex(false);
    });

    this.toastQueue = [];
    this.toastT = 0;
    this.bannerT = 0;
    this.cells = {};
    this.thumbs = {};
    this.sel = null;
  }

  setThumbs(thumbs) {
    this.thumbs = thumbs;
  }

  showHud(v) {
    $('hud').classList.toggle('hidden', !v);
  }

  panel(name) {
    for (const id of ['title', 'pause', 'codex', 'celebrate']) $(id).classList.toggle('hidden', id !== name);
  }

  setCodex(n, total) {
    $('codexCount').textContent = n;
    $('codexSum').textContent = `${n} / ${total}`;
  }

  setZone(name) {
    $('zone').textContent = ZONE_NAME[name] || name;
  }

  setDepth(m) {
    const t = String(Math.max(0, Math.round(m)));
    if (t !== this._depth) {
      this._depth = t;
      $('depthNum').textContent = t;
    }
  }

  /** c 蓄力 0..1；state: idle / charging / ready / leap / air */
  setCharge(c, state) {
    $('chargeFill').style.width = Math.round(Math.min(1, Math.max(0, c)) * 100) + '%';
    const ready = state === 'ready';
    $('charge').classList.toggle('ready', ready);
    $('btnLeap').classList.toggle('ready', ready);
    const text = {
      idle: this.coarse ? '潜深一些，再按「跃」' : '潜深一些，再按空格',
      charging: '蓄力中…',
      ready: '蓄满了！按「跃」',
      leap: '上浮！',
      air: '跃出水面！',
    }[state];
    if (text !== this._chargeText) {
      this._chargeText = text;
      $('chargeText').textContent = text;
    }
  }

  banner(text) {
    const el = $('banner');
    el.textContent = text;
    el.classList.add('show');
    this.bannerT = 2.4;
  }

  toast(species) {
    this.toastQueue.push(species);
  }

  /** 暂停面板里的最高跃起纪录 */
  setBest(m) {
    const el = $('bestLine');
    if (el) el.textContent = m > 0 ? `最高跃起：${m} 米` : '还没有跃出过水面。';
  }

  setMuted(m) {
    $('btnMute').classList.toggle('off', m);
  }

  update(dt) {
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) $('banner').classList.remove('show');
    }
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) $('toast').classList.remove('show');
    } else if (this.toastQueue.length && this.toastT <= -0.4) {
      const sp = this.toastQueue.shift();
      $('toastImg').src = this.thumbs[sp.id] || '';
      $('toastTitle').textContent = sp.name;
      $('toastBody').textContent = sp.desc;
      $('toast').classList.add('show');
      this.toastT = 3.4;
    } else {
      this.toastT -= dt;
    }
  }

  /** 打开图鉴：found 是 id → true 的对象 */
  openCodex(found) {
    const grid = $('grid');
    if (!grid.childElementCount) {
      for (const sp of SPECIES) {
        const cell = document.createElement('button');
        cell.className = 'cell locked';
        const img = document.createElement('img');
        img.alt = '';
        img.src = this.thumbs[sp.id] || '';
        const name = document.createElement('div');
        name.textContent = '？？？';
        cell.append(img, name);
        cell.addEventListener('click', () => this.select(sp.id));
        grid.appendChild(cell);
        this.cells[sp.id] = { cell, name };
      }
    }
    for (const sp of SPECIES) {
      const c = this.cells[sp.id];
      const got = !!found[sp.id];
      c.cell.classList.toggle('locked', !got);
      c.name.textContent = got ? sp.name : '？？？';
    }
    this.select(this.sel && found[this.sel] ? this.sel : null);
    this.panel('codex');
  }

  select(id) {
    this.sel = id;
    for (const k of Object.keys(this.cells)) this.cells[k].cell.classList.toggle('sel', k === id);
    if (!id) {
      $('detailName').textContent = '点一下已发现的动物';
      $('detailZone').textContent = '';
      $('detailBody').textContent = '靠近动物就能把它记进图鉴；唱一声鲸歌，它们会更容易被发现。';
      return;
    }
    const sp = SPECIES.find((s) => s.id === id);
    $('detailName').textContent = sp.name;
    $('detailZone').textContent = ZONE_NAME[sp.zones[0]] || '';
    $('detailBody').textContent = sp.desc;
  }
}
