// 水面：一整片跟着相机走的平面，上面看是通透的青蓝海面，下面看是头顶一片天光。

import * as THREE from 'three';
import { uniforms } from './materials.js';
import { SUN_DIR } from './sky.js';

const SIZE = 3000;
const SEG = 60;

const VERT = /* glsl */ `
uniform float uTime;
varying vec3 vW;
#include <fog_pars_vertex>
float wave(vec2 p, float t) {
  return 0.32 * sin(p.x * 0.09 + t * 0.8) + 0.18 * sin(p.y * 0.21 - t * 1.1) + 0.10 * sin((p.x + p.y) * 0.33 + t * 1.4);
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += wave(wp.xz, uTime);
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uUnder;
uniform vec3 uCam;
uniform vec3 uSun;
uniform vec3 cDeep;
uniform vec3 cShallow;
uniform vec3 cSky;
uniform vec3 cFoam;
uniform vec3 cUnderBright;
uniform vec3 cUnderEdge;
varying vec3 vW;
#include <fog_pars_fragment>

float caustic(vec2 p, float t) {
  vec2 q = p * 0.32;
  float a = sin(q.x * 1.7 + t * 0.9 + sin(q.y * 1.3 + t * 0.6) * 1.5);
  float b = sin(q.y * 1.9 - t * 0.7 + sin(q.x * 1.1 - t * 0.5) * 1.5);
  float c = sin((q.x + q.y) * 1.3 + t * 0.5);
  float v = (a + b + c) / 3.0;
  return pow(max(0.0, 1.0 - abs(v) * 2.4), 3.0);
}

void main() {
  vec2 p = vW.xz;
  float t = uTime;
  // 细波的坡度
  float a = 0.0288 * cos(p.x * 0.09 + t * 0.8) + 0.0378 * cos(p.y * 0.21 - t * 1.1) + 0.033 * cos((p.x + p.y) * 0.33 + t * 1.4);
  float b = 0.0378 * cos(p.y * 0.21 - t * 1.1) + 0.033 * cos((p.x + p.y) * 0.33 + t * 1.4);
  a += 0.05 * sin(p.x * 1.3 + t * 2.1) * cos(p.y * 1.1 - t * 1.7);
  b += 0.05 * cos(p.y * 1.4 - t * 1.9) * sin(p.x * 1.2 + t * 2.3);
  vec3 N = normalize(vec3(-a, 1.0, -b));
  vec3 toCam = uCam - vW;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec3 col;
  float alpha;
  if (uUnder < 0.5) {
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    // 大片的明暗变化，像手绘的海面
    float blotch = 0.5 + 0.5 * sin(p.x * 0.021 + sin(p.y * 0.017) * 2.0) * cos(p.y * 0.019 + 1.3);
    col = mix(cShallow, cDeep, 0.3 + 0.45 * blotch);
    col = mix(col, cSky, fres * 0.6);
    // 稀疏柔和的长条浪纹：像手绘海面上的几笔白色，远处淡出免得闪
    vec2 w = vec2(p.x * 0.55 + p.y * 0.25, p.y * 0.16 - p.x * 0.07);
    float warp = sin(w.y * 3.1 + t * 0.5) * 0.55 + sin(w.y * 7.3 - t * 0.8) * 0.2;
    float crest = sin(w.x * 1.6 + warp * 2.2 + t * 0.9);
    float line = smoothstep(0.955, 1.0, crest);
    float gap = smoothstep(0.35, 0.9, 0.5 + 0.5 * sin(w.y * 5.3 + sin(w.x * 0.7) * 1.2 + t * 0.25));
    float near = 1.0 - smoothstep(55.0, 210.0, dist);
    col = mix(col, cFoam, line * gap * 0.5 * near);
    col += vec3(0.05, 0.06, 0.06) * smoothstep(0.5, 1.0, crest) * near;
    vec3 H = normalize(V + uSun);
    col += vec3(1.0, 0.96, 0.82) * pow(max(dot(N, H), 0.0), 120.0) * 1.4;
    // 近处的水更透，能看见水下的鲸鱼；远处渐渐不透明
    alpha = mix(0.38, 0.95, smoothstep(8.0, 80.0, dist));
    alpha = mix(alpha, 0.97, fres * smoothstep(20.0, 90.0, dist));
  } else {
    float up = max(dot(-N, V), 0.0);
    float fres = pow(1.0 - up, 2.0);
    col = mix(cUnderBright, cUnderEdge, fres);
    col += caustic(p * 1.2, t) * 0.22;
    // 潜得越深，头顶的天光越暗
    col *= mix(1.0, 0.5, smoothstep(-15.0, -110.0, uCam.y));
    alpha = 0.92;
  }
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Water {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uUnder: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uSun: { value: SUN_DIR.clone() },
        cDeep: { value: new THREE.Color('#1b78b8') },
        cShallow: { value: new THREE.Color('#4fc6dc') },
        cSky: { value: new THREE.Color('#cfeeff') },
        cFoam: { value: new THREE.Color('#ffffff') },
        cUnderBright: { value: new THREE.Color("#7fe3e6") },
        cUnderEdge: { value: new THREE.Color('#2f8fc0') },
      },
    ]);
    this.uniforms.uTime = uniforms.uTime; // 共享全局时间
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  update(camPos, under) {
    this.mesh.position.set(Math.round(camPos.x / 20) * 20, 0, Math.round(camPos.z / 20) * 20);
    this.uniforms.uCam.value.copy(camPos);
    this.uniforms.uUnder.value = under ? 1 : 0;
  }
}
