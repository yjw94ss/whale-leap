// 特效：水花、气泡、涟漪、墨汁、彩虹、海里飘着的浮游颗粒、水下光柱。

import * as THREE from 'three';
import { uniforms } from './materials.js';
import { mulberry32 } from '../core/rng.js';

const MAX = 900;
const DROP = 0, BUBBLE = 1, PUFF = 2;

const P_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
attribute float aKind;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  vColor = aColor;
  vAlpha = aAlpha;
  vKind = aKind;
}`;

const P_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  float a;
  if (vKind < 0.5) {
    a = smoothstep(1.0, 0.72, r);                                   // 水珠：实心
  } else if (vKind < 1.5) {
    a = smoothstep(1.0, 0.88, r) * (0.28 + 0.72 * smoothstep(0.5, 0.92, r)); // 气泡：亮圈
  } else {
    a = smoothstep(1.0, 0.15, r) * 0.85;                            // 墨汁、水雾：柔边
  }
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}`;

// 彩虹：半个圆环，内紫外红，粉彩一点。band 由片元离圆心的距离算出。
const RB_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RB_FRAG = /* glsl */ `
uniform float uAlpha;
varying vec2 vP;
vec3 hue(float h) {
  return clamp(abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}
void main() {
  float r = length(vP);
  float band = clamp((r - 0.8) / 0.2, 0.0, 1.0);
  float ang = atan(vP.y, vP.x);
  float edge = smoothstep(0.0, 0.14, band) * (1.0 - smoothstep(0.86, 1.0, band));
  float ends = smoothstep(0.0, 0.3, ang) * (1.0 - smoothstep(2.84, 3.14159, ang));
  vec3 c = mix(hue(0.78 - band * 0.72), vec3(1.0), 0.38);
  float a = edge * ends * uAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

const RAY_VERT = /* glsl */ `
attribute float aSeed;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RAY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uAlpha;
varying vec2 vUv;
varying float vSeed;
void main() {
  float x = abs(vUv.x - 0.5) * 2.0;
  float beam = pow(1.0 - x, 2.0);
  float fall = smoothstep(0.0, 0.1, vUv.y) * pow(vUv.y, 1.5);
  float flick = 0.7 + 0.3 * sin(uTime * 0.6 + vSeed * 6.2831);
  float v = beam * fall * flick * uAlpha;
  gl_FragColor = vec4(vec3(0.78, 0.96, 1.0) * v, 1.0);
}`;

export class Fx {
  constructor(scene) {
    this.rnd = mulberry32(4242);
    this.n = 0;
    this.px = new Float32Array(MAX * 3);
    this.pv = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.max = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.grow = new Float32Array(MAX);
    this.base = new Float32Array(MAX);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.px, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uScale: { value: 600 } };
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: P_VERT, fragmentShader: P_FRAG, transparent: true, depthWrite: false })
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);

    // 涟漪
    this.ripples = [];
    const ringGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false;
      m.renderOrder = 3;
      scene.add(m);
      this.ripples.push({ mesh: m, t: 1, dur: 1, size: 1 });
    }

    // 彩虹：高跃落水后在落点升起一道半圆弧，慢慢淡掉
    this.rainbowUniforms = { uAlpha: { value: 0 } };
    this.rainbowMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1, 64, 1, 0, Math.PI),
      new THREE.ShaderMaterial({
        uniforms: this.rainbowUniforms,
        vertexShader: RB_VERT,
        fragmentShader: RB_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    this.rainbowMesh.visible = false;
    this.rainbowMesh.renderOrder = 3;
    this.rainbowMesh.frustumCulled = false;
    scene.add(this.rainbowMesh);
    this.rainbowT = 1;

    // 浮游颗粒：一箱跟着相机走的亮点，位置按相机回绕
    this.snowN = 520;
    this.snowBase = new Float32Array(this.snowN * 3);
    for (let i = 0; i < this.snowN; i++) {
      this.snowBase[i * 3] = this.rnd() * 90;
      this.snowBase[i * 3 + 1] = this.rnd() * 60;
      this.snowBase[i * 3 + 2] = this.rnd() * 90;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.snowN * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xe8fbff, size: 0.22, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false })
    );
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 2;
    scene.add(this.snow);

    // 光柱：每根是两片交叉的竖直面
    this.rays = new THREE.Group();
    this.rayUniforms = { uTime: uniforms.uTime, uAlpha: { value: 0 } };
    const rayMat = new THREE.ShaderMaterial({
      uniforms: this.rayUniforms,
      vertexShader: RAY_VERT,
      fragmentShader: RAY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    for (let i = 0; i < 10; i++) {
      const w = 5 + this.rnd() * 9;
      const len = 60 + this.rnd() * 50;
      const seed = this.rnd();
      const parts = [];
      for (const rot of [0, Math.PI / 2]) {
        const pg = new THREE.PlaneGeometry(1, 1);
        pg.translate(0, -0.5, 0);
        pg.rotateY(rot);
        pg.rotateZ((this.rnd() - 0.5) * 0.35);
        pg.scale(w, len, w);
        pg.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(pg.attributes.position.count).fill(seed), 1));
        parts.push(pg);
      }
      const merged = new THREE.BufferGeometry();
      for (const k of ['position', 'uv', 'aSeed']) {
        const a = parts[0].attributes[k], b = parts[1].attributes[k];
        const arr = new Float32Array(a.array.length * 2);
        arr.set(a.array, 0);
        arr.set(b.array, a.array.length);
        merged.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
      }
      const idx = [];
      for (const p of parts) for (let j = 0; j < p.index.count; j++) idx.push(p.index.array[j]);
      merged.setIndex(idx);
      const m = new THREE.Mesh(merged, rayMat);
      const a = (i / 10) * Math.PI * 2 + this.rnd() * 0.5;
      const r = 14 + this.rnd() * 46;
      m.position.set(Math.cos(a) * r, -0.4, Math.sin(a) * r);
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.rays.add(m);
    }
    scene.add(this.rays);
    this.under = 0;
  }

  setViewport(heightPx, fovDeg) {
    this.uniforms.uScale.value = (heightPx * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
  }

  emit(kind, x, y, z, vx, vy, vz, life, size, r, g, b, grav = 0, drag = 0, grow = 0) {
    let i = this.n;
    if (i >= MAX) i = Math.floor(this.rnd() * MAX); // 满了就覆盖一个旧的
    else this.n++;
    this.px[i * 3] = x;
    this.px[i * 3 + 1] = y;
    this.px[i * 3 + 2] = z;
    this.pv[i * 3] = vx;
    this.pv[i * 3 + 1] = vy;
    this.pv[i * 3 + 2] = vz;
    this.life[i] = life;
    this.max[i] = life;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.grow[i] = grow;
    this.base[i] = size;
    const geo = this.points.geometry;
    geo.attributes.aColor.array.set([r, g, b], i * 3);
    geo.attributes.aKind.array[i] = kind;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aKind.needsUpdate = true;
  }

  /** 跃出/落水的水花。power 0..1 */
  splash(x, z, power) {
    const rnd = this.rnd;
    const n = Math.round(40 + power * 130);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const out = (1.5 + rnd() * 8) * (0.5 + power);
      const up = (5 + rnd() * 12) * (0.45 + power * 0.9);
      const r0 = rnd() * 1.6 * (0.5 + power);
      const c = 0.86 + rnd() * 0.14;
      this.emit(DROP, x + Math.cos(a) * r0, 0.1 + rnd() * 0.6, z + Math.sin(a) * r0, Math.cos(a) * out, up, Math.sin(a) * out, 0.9 + rnd() * 0.9, 0.3 + rnd() * 0.55, c, c * 0.98, 1, -20, 0.5);
    }
    // 水面下的一圈气泡
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const r0 = rnd() * 2.4;
      this.emit(BUBBLE, x + Math.cos(a) * r0, -0.4 - rnd() * 3.5, z + Math.sin(a) * r0, Math.cos(a) * 1.2, 1 + rnd() * 2, Math.sin(a) * 1.2, 1.2 + rnd() * 1.8, 0.16 + rnd() * 0.3, 0.85, 0.97, 1, 1.5, 0.8);
    }
    this.ripple(x, z, 3 + power * 7);
    this.ripple(x, z, 2 + power * 4, 0.35);
  }

  /** 贴着水面游时的尾迹 */
  wake(x, z, speed) {
    const rnd = this.rnd;
    for (let i = 0; i < 2; i++) {
      this.emit(DROP, x + (rnd() - 0.5) * 2.2, 0.15, z + (rnd() - 0.5) * 2.2, (rnd() - 0.5) * 1.5, 1 + rnd() * 2.2, (rnd() - 0.5) * 1.5, 0.5 + rnd() * 0.5, 0.22 + rnd() * 0.25, 0.95, 0.99, 1, -12, 0.6);
    }
    if (speed > 9 && rnd() < 0.25) this.ripple(x, z, 2.4);
  }

  bubbles(x, y, z, n = 3, spread = 0.5) {
    const rnd = this.rnd;
    for (let i = 0; i < n; i++) {
      this.emit(BUBBLE, x + (rnd() - 0.5) * spread, y + (rnd() - 0.5) * spread, z + (rnd() - 0.5) * spread, (rnd() - 0.5) * 0.6, 1.2 + rnd() * 1.8, (rnd() - 0.5) * 0.6, 1.4 + rnd() * 1.8, 0.12 + rnd() * 0.22, 0.85, 0.97, 1, 1.2, 0.6);
    }
  }

  /** 章鱼受惊喷的墨汁 */
  ink(x, y, z) {
    const rnd = this.rnd;
    for (let i = 0; i < 16; i++) {
      this.emit(PUFF, x + (rnd() - 0.5), y + (rnd() - 0.5), z + (rnd() - 0.5), (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 2.4, 2 + rnd() * 1.8, 1.1 + rnd() * 1.2, 0.03, 0.04, 0.1, 0, 1.6, 0.9);
    }
  }

  /** 鲸歌的声波圈 */
  songRing(x, y, z) {
    const rnd = this.rnd;
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      this.emit(BUBBLE, x, y, z, Math.cos(a) * 7, (rnd() - 0.5) * 2, Math.sin(a) * 7, 1.3, 0.22, 0.7, 0.95, 1, 0, 1.2);
    }
  }

  /** 落水后的彩虹：放在相机前方远处，顶端刚好落在画面里。power 0..1 */
  rainbow(x, z, power) {
    const cam = this.camPos;
    if (!cam) return;
    let dx = x - cam.x, dz = z - cam.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d; dz /= d;
    const far = 105;
    this.rainbowT = 0;
    this.rainbowMesh.scale.setScalar(far * (0.13 + power * 0.045));
    this.rainbowMesh.position.set(cam.x + dx * far, -0.8, cam.z + dz * far);
    this.rainbowMesh.visible = false;
  }

  ripple(x, z, size, delay = 0) {
    let slot = this.ripples[0];
    for (const r of this.ripples) if (r.t >= 1) { slot = r; break; }
    slot.t = -delay;
    slot.dur = 1.6 + size * 0.08;
    slot.size = size;
    slot.mesh.position.set(x, 0.28, z);
    slot.mesh.visible = false;
  }

  update(dt, camPos, under) {
    this.camPos = camPos;
    this.under += ((under ? 1 : 0) - this.under) * Math.min(1, dt * 6);

    // 粒子
    const geo = this.points.geometry;
    const size = geo.attributes.aSize.array;
    const alpha = geo.attributes.aAlpha.array;
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // 用最后一个顶替
        const j = --this.n;
        if (i !== j) {
          this.px.copyWithin(i * 3, j * 3, j * 3 + 3);
          this.pv.copyWithin(i * 3, j * 3, j * 3 + 3);
          geo.attributes.aColor.array.copyWithin(i * 3, j * 3, j * 3 + 3);
          geo.attributes.aKind.array[i] = geo.attributes.aKind.array[j];
          this.life[i] = this.life[j];
          this.max[i] = this.max[j];
          this.grav[i] = this.grav[j];
          this.drag[i] = this.drag[j];
          this.grow[i] = this.grow[j];
          this.base[i] = this.base[j];
        }
        continue;
      }
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.pv[i * 3] *= k;
      this.pv[i * 3 + 1] = this.pv[i * 3 + 1] * k + this.grav[i] * dt;
      this.pv[i * 3 + 2] *= k;
      this.px[i * 3] += this.pv[i * 3] * dt;
      this.px[i * 3 + 1] += this.pv[i * 3 + 1] * dt;
      this.px[i * 3 + 2] += this.pv[i * 3 + 2] * dt;
      const kind = geo.attributes.aKind.array[i];
      // 水珠落回水面就消失，气泡升到水面就破
      if ((kind === DROP && this.px[i * 3 + 1] < 0 && this.pv[i * 3 + 1] < 0) || (kind === BUBBLE && this.px[i * 3 + 1] > -0.05)) {
        this.life[i] = 0;
        continue;
      }
      const u = this.life[i] / this.max[i];
      size[i] = this.base[i] * (1 + this.grow[i] * (1 - u));
      alpha[i] = Math.min(1, u * 2.2) * (kind === PUFF ? 0.8 : 0.95);
      i++;
    }
    geo.setDrawRange(0, this.n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aKind.needsUpdate = true;

    // 涟漪
    for (const r of this.ripples) {
      if (r.t >= 1) continue;
      r.t += dt / r.dur;
      if (r.t < 0) continue;
      const t = Math.min(1, r.t);
      const s = r.size * (0.25 + t * 2.4);
      r.mesh.visible = true;
      r.mesh.scale.set(s, 1, s);
      r.mesh.material.opacity = (1 - t) * (1 - t) * 0.75;
      if (r.t >= 1) r.mesh.visible = false;
    }

    // 彩虹：淡入、停留、淡出；相机在水下时不显示，始终正面朝向相机
    if (this.rainbowT < 1) {
      this.rainbowT += dt / 7.5;
      const t = Math.min(1, this.rainbowT);
      const fade = Math.min(1, t / 0.07) * Math.min(1, (1 - t) / 0.5);
      const show = fade > 0.01 && this.under < 0.5;
      this.rainbowMesh.visible = show;
      this.rainbowUniforms.uAlpha.value = fade * 0.6;
      if (show) {
        const p = this.rainbowMesh.position;
        this.rainbowMesh.rotation.y = Math.atan2(camPos.x - p.x, camPos.z - p.z);
      }
    }

    // 浮游颗粒：只在水面下出现
    const sp = this.snow.geometry.attributes.position.array;
    const sb = this.snowBase;
    for (let k = 0; k < this.snowN; k++) {
      for (let c = 0; c < 3; c++) {
        const size3 = c === 1 ? 60 : 90;
        const cam = c === 1 ? camPos.y + 12 : camPos[c === 0 ? 'x' : 'z'];
        let v = sb[k * 3 + c] - cam;
        v = ((((v + size3 / 2) % size3) + size3) % size3) - size3 / 2;
        sp[k * 3 + c] = cam + v;
      }
    }
    this.snow.geometry.attributes.position.needsUpdate = true;
    this.snow.material.opacity = this.under * 0.55;

    // 光柱跟着相机，慢慢转
    this.rays.position.set(camPos.x, 0, camPos.z);
    this.rays.rotation.y += dt * 0.015;
    this.rayUniforms.uAlpha.value = this.under * 0.3;
    this.rays.visible = this.under > 0.02;
  }
}
