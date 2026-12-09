// 天空：渐变天穹 + 太阳 + 宫崎骏式的大朵积云。全部跟着相机走（像天空盒）。

import * as THREE from 'three';
import { toonRamp } from './materials.js';
import { mulberry32 } from '../core/rng.js';

export const SUN_DIR = new THREE.Vector3(0.45, 0.72, 0.38).normalize();

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w; // 永远在最远处
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uFog;
uniform float uUnder;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 zenith = vec3(0.16, 0.50, 0.90);
  vec3 mid = vec3(0.42, 0.74, 0.96);
  vec3 horizon = vec3(0.84, 0.95, 0.99);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
  col = mix(col, zenith, smoothstep(0.22, 0.95, h));
  // 海平线以下：淡青，和远处的海面连成一片
  col = mix(col, vec3(0.84, 0.95, 0.99), smoothstep(0.0, -0.12, d.y));
  // 太阳与光晕
  float s = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.93, 0.72) * pow(s, 24.0) * 0.35;
  col += vec3(1.0, 0.97, 0.85) * smoothstep(0.9975, 0.9990, s) * 1.2;
  // 水下：整个天穹变成水的雾色，远处才不会有露白
  col = mix(col, uFog, uUnder);
  // 这里直接写显示色（sRGB），不再做色彩空间转换
  gl_FragColor = vec4(col, 1.0);
}`;

const CLOUDS = 18;
const PUFFS = 9;

export class Sky {
  constructor(scene) {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: {
          uSun: { value: SUN_DIR },
          uFog: { value: new THREE.Color(0.5, 0.8, 0.9) },
          uUnder: { value: 0 },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
      })
    );
    this.dome.scale.setScalar(900);
    this.dome.renderOrder = -100;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // 积云：每朵云是若干个压扁的球，底部被卡通光影压成蓝灰色
    const material = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonRamp, fog: false });
    this.cloudMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 6), material, CLOUDS * PUFFS);
    this.cloudMesh.frustumCulled = false;
    this.cloudMesh.renderOrder = -50;
    scene.add(this.cloudMesh);

    const rnd = mulberry32(977);
    this.puffs = [];
    for (let c = 0; c < CLOUDS; c++) {
      const ang = (c / CLOUDS) * Math.PI * 2 + rnd() * 0.25;
      const dist = 260 + rnd() * 340;
      const baseY = 62 + rnd() * 70;
      const width = 70 + rnd() * 90;
      const n = 5 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1);
        const along = (t - 0.5) * width + (rnd() - 0.5) * 12;
        const r = (16 + rnd() * 14) * (1 - Math.abs(t - 0.5) * 0.9);
        this.puffs.push({
          ang,
          dist,
          along,
          y: baseY + r * 0.42 + rnd() * 6,
          r,
          sq: 0.62,
          rot: rnd() * Math.PI,
        });
      }
      for (let i = n; i < PUFFS; i++) this.puffs.push({ ang, dist, along: 0, y: -9999, r: 0.01, sq: 1, rot: 0 });
    }
    this.angle = 0;
    this.update(new THREE.Vector3(), 0);
  }

  update(camPos, dt, under = false, fogColor = null) {
    this.dome.position.copy(camPos);
    const u = this.dome.material.uniforms;
    u.uUnder.value = under ? 1 : 0;
    if (fogColor) u.uFog.value.copy(fogColor).convertLinearToSRGB();
    // 水下不画云，免得从水里往上看像另一片天空
    this.cloudMesh.visible = !under;
    this.angle += dt * 0.0035;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let i = 0; i < this.puffs.length; i++) {
      const c = this.puffs[i];
      const a = c.ang + this.angle;
      const cx = Math.cos(a) * c.dist;
      const cz = Math.sin(a) * c.dist;
      // 沿切线方向排开
      p.set(camPos.x + cx - Math.sin(a) * c.along, c.y, camPos.z + cz + Math.cos(a) * c.along);
      e.set(0, -a + c.rot, 0);
      q.setFromEuler(e);
      s.set(c.r, c.r * c.sq, c.r * 1.15);
      m.compose(p, q, s);
      this.cloudMesh.setMatrixAt(i, m);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }
}
