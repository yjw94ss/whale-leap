// 追尾相机：跟在鲸鱼身后、略高一点；跃出水面时一起升到空中。

import * as THREE from 'three';

const _t = new THREE.Vector3();
const _l = new THREE.Vector3();

export class ChaseCamera {
  constructor(camera) {
    this.cam = camera;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.ready = false;
    this.fov = camera.fov;
  }

  target(w, out, back, lift) {
    const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw);
    const cp = Math.cos(w.pitch * 0.45);
    const sp = Math.sin(w.pitch * 0.45);
    out.set(w.x - fx * cp * back, w.y + lift - sp * back * 0.6, w.z - fz * cp * back);
    return out;
  }

  update(w, dt, floorAt) {
    const portrait = this.cam.aspect < 1;
    const back = (portrait ? 19 : 16) + Math.min(20, w.speed) * 0.22;
    const lift = 6.5 + (w.airborne ? 1.5 : 0);
    this.target(w, _t, back, lift);
    const floor = floorAt(_t.x, _t.z) + 1.8;
    if (_t.y < floor) _t.y = floor;
    // 相机和鲸鱼之间隔着陆地（小岛）时，把相机抬高到能越过去
    const yw = w.y + 0.5;
    let yc = _t.y;
    for (const k of [0.25, 0.5, 0.7]) {
      const h = floorAt(_t.x + (w.x - _t.x) * k, _t.z + (w.z - _t.z) * k) + 2.0;
      const req = (h - yw * k) / (1 - k);
      if (req > yc) yc = req;
    }
    if (yc > _t.y) _t.y = Math.min(yc, Math.max(_t.y, w.y + 22));
    // 不贴着水面晃（会被波浪切到近裁面）
    if (_t.y > -0.9 && _t.y < 0.9) _t.y = _t.y >= 0 ? 0.9 : -0.9;

    const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw);
    _l.set(w.x + fx * 4, w.y + 0.5, w.z + fz * 4);

    if (!this.ready) {
      this.pos.copy(_t);
      this.look.copy(_l);
      this.ready = true;
    } else {
      this.pos.lerp(_t, 1 - Math.exp(-dt * 3.0));
      this.look.lerp(_l, 1 - Math.exp(-dt * 6.0));
    }
    this.cam.position.copy(this.pos);
    this.cam.lookAt(this.look);

    // 冲刺时视野略微变宽
    const base = portrait ? 74 : 58;
    const want = base + Math.min(1, Math.max(0, (w.speed - 8) / 10)) * 7;
    this.fov += (want - this.fov) * Math.min(1, dt * 2);
    if (Math.abs(this.fov - this.cam.fov) > 0.05) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
  }
}
