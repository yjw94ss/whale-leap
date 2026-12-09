// 舞台：渲染器、灯光、雾。雾随相机在水上/水下切换，水越深越暗越浓。

import * as THREE from 'three';
import { SUN_DIR } from './sky.js';

const FOG_AIR = new THREE.Color('#d6f2fc');
const FOG_SHALLOW = new THREE.Color('#4cc3dd');
const FOG_DEEP = new THREE.Color('#0c2c4e');
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.maxDpr = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 1.5 : 2;
    this.dpr = this.maxDpr;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(FOG_AIR.getHex(), 0.0010);
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.5, 1600);

    // 明亮的卡通光：头顶白光，脚下是海水的蓝
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x7fb8d8, 1.7);
    this.sun = new THREE.DirectionalLight(0xfff3d6, 1.9);
    this.sun.position.copy(SUN_DIR).multiplyScalar(100);
    this.scene.add(this.hemi, this.sun);

    this.under = 0; // 0 水上 → 1 水下
    this.slow = 0;
    this.resize();
  }

  resize() {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 74 : 58;
    this.camera.updateProjectionMatrix();
    this.heightPx = h * this.dpr;
  }

  /** 按相机所在深度调整雾。camY 是相机高度。 */
  atmosphere(camY, dt) {
    const want = camY < 0 ? 1 : 0;
    this.under += (want - this.under) * Math.min(1, dt * 9);
    if (Math.abs(want - this.under) < 0.002) this.under = want;
    const d = smooth(-8, -110, camY);
    _tmp.copy(FOG_SHALLOW).lerp(FOG_DEEP, d);
    this.scene.fog.color.copy(FOG_AIR).lerp(_tmp, this.under);
    const densityUnder = 0.0105 + 0.006 * d;
    this.scene.fog.density = 0.0010 + (densityUnder - 0.0010) * this.under;
    // 水下把头顶的天光调蓝一点
    this.hemi.groundColor.setHex(0x7fb8d8).lerp(_tmp2.setHex(0x4f93b8), this.under);
    return this.under > 0.5;
  }

  /** 帧时间持续过长就降低分辨率（只降不升，避免来回跳） */
  adapt(frameMs) {
    if (frameMs > 22) this.slow++;
    else this.slow = Math.max(0, this.slow - 2);
    if (this.slow > 90 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.25);
      this.slow = 0;
      this.resize();
      return true;
    }
    return false;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

const _tmp = new THREE.Color();
const _tmp2 = new THREE.Color();
