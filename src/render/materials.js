// 材质与着色器补丁。全部程序生成，没有任何贴图文件。

import * as THREE from 'three';

/** 全局共享的 uniform，每帧由 main 更新 */
export const uniforms = {
  uTime: { value: 0 },
};

/** 卡通渐变：四段亮度，边缘是硬的 */
function makeRamp(steps) {
  const data = new Uint8Array(steps);
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}
export const toonRamp = makeRamp([120, 175, 225, 255]);

const CAUSTIC_GLSL = /* glsl */ `
float caustic(vec2 p, float t) {
  vec2 q = p * 0.17;
  float a = sin(q.x * 1.7 + t * 0.9 + sin(q.y * 1.3 + t * 0.6) * 1.5);
  float b = sin(q.y * 1.9 - t * 0.7 + sin(q.x * 1.1 - t * 0.5) * 1.5);
  float c = sin((q.x + q.y) * 1.3 + t * 0.5);
  float v = (a + b + c) / 3.0;
  float l = max(0.0, 1.0 - abs(v) * 3.4);
  return l * l;
}
`;

/**
 * 给材质加上水下焦散（海底和装饰上会流动的光斑）。
 * 只在水面以下生效，越深越淡。
 */
export function addCaustics(material, strength = 1) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uCausticStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 cwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        vWPos = (modelMatrix * cwp).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        uniform float uTime;
        uniform float uCausticStrength;
        ${CAUSTIC_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vWPos.y < 0.0) {
          float fade = smoothstep(0.0, -3.0, vWPos.y) * smoothstep(-95.0, -15.0, vWPos.y);
          diffuseColor.rgb *= 1.0 + caustic(vWPos.xz, uTime) * 0.6 * fade * uCausticStrength;
        }`
      );
  };
  material.customProgramCacheKey = () => 'caustic';
  return material;
}

/** 海底地形：顶点色 + 焦散 */
export function terrainMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  return addCaustics(m, 0.7);
}

/**
 * 装饰（珊瑚、海带、岩石……）。sway > 0 时会随水流摆动，aWig 是顶点属性，
 * 数值越大摆得越多（海带是高度，草叶是叶尖）。
 */
export function decorMaterial({ sway = 0, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side });
  const swayAmount = sway;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSway = { value: swayAmount };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWig;\nuniform float uTime;\nuniform float uSway;\nvarying vec3 vWPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 cwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        vWPos = (modelMatrix * cwp).xyz;
        float swayPh = uTime * 0.9 + vWPos.x * 0.15 + vWPos.z * 0.12;
        transformed.x += sin(swayPh + aWig * 3.0) * aWig * uSway;
        transformed.z += cos(swayPh * 0.8 + aWig * 2.0) * aWig * uSway * 0.6;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        uniform float uTime;
        ${CAUSTIC_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vWPos.y < 0.0) {
          float fade = smoothstep(0.0, -3.0, vWPos.y) * smoothstep(-95.0, -15.0, vWPos.y);
          diffuseColor.rgb *= 1.0 + caustic(vWPos.xz, uTime) * 0.5 * fade;
        }`
      );
  };
  m.customProgramCacheKey = () => 'decor' + (swayAmount > 0 ? 'Sway' : '') + (side === THREE.DoubleSide ? 'D' : 'S');
  return m;
}

/**
 * 动物材质。mode 决定身体怎么动：
 *   side  鱼：左右摆尾
 *   up    鲸豚：上下摆尾
 *   flap  鸟、蝠鲼：翅膀上下扇
 *   pulse 水母：伞盖一收一放
 *   none  不变形
 * glow 为真时用自发光（深海发光生物）。
 * 每只动物有自己的相位和幅度（实例属性 aPhase / aAmp）。
 */
export function creatureMaterial(mode = 'side', glow = false, freq = 6) {
  const m = glow
    ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    : new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp });

  const body = {
    side: 'transformed.x += sin(ph) * aAmp * aWig;',
    up: 'transformed.y += sin(ph) * aAmp * aWig;',
    flap: 'transformed.y += sin(ph) * aAmp * aWig;',
    pulse: 'transformed.xz *= 1.0 + sin(ph) * 0.16 * aWig; transformed.y *= 1.0 - sin(ph) * 0.10 * aWig;',
    none: '',
  }[mode];

  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uFreq = { value: freq };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aWig;\nattribute float aPhase;\nattribute float aAmp;\nuniform float uTime;\nuniform float uFreq;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float ph = uTime * uFreq + aPhase - aWig * 3.2;
        ${body}`
      );
  };
  m.customProgramCacheKey = () => 'creature-' + mode + (glow ? '-glow' : '');
  return m;
}

/** 鲸鱼本体：卡通着色，顶点色 */
export function whaleMaterial() {
  return new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp });
}
