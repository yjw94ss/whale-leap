// 输入：键盘 + 触屏（左半屏浮动摇杆、右下三个按钮）。鼠标也能拖摇杆。

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = 56; // 摇杆半径（像素）

const KEYMAP = {
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  ShiftLeft: 'boost', ShiftRight: 'boost',
};

export class Input {
  constructor(els, onKey) {
    this.els = els;
    this.onKey = onKey || (() => {});
    this.keys = new Set();
    this.stick = { id: null, ox: 0, oy: 0, steer: 0, dive: 0 };
    this.touchBoost = false;
    this.leap = false;
    this.song = false;
    this.touchUsed = false;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = KEYMAP[e.code];
      if (k) {
        this.keys.add(k);
        e.preventDefault();
        return;
      }
      if (e.code === 'Space') {
        this.leap = true;
        e.preventDefault();
        return;
      }
      this.onKey(e.code);
    });
    window.addEventListener('keyup', (e) => {
      const k = KEYMAP[e.code];
      if (k) this.keys.delete(k);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchBoost = false;
    });

    this.bindStick(els.stickZone);
    this.bindButton(els.btnLeap, () => { this.leap = true; });
    this.bindButton(els.btnSong, () => { this.song = true; });
    this.bindHold(els.btnBoost, (down) => { this.touchBoost = down; });
  }

  bindStick(zone) {
    const { stick, knob } = this.els;
    const s = this.stick;
    const place = (x, y) => {
      stick.style.left = x + 'px';
      stick.style.top = y + 'px';
    };
    zone.addEventListener('pointerdown', (e) => {
      if (s.id !== null) return;
      this.touchUsed = true;
      s.id = e.pointerId;
      const r = zone.getBoundingClientRect();
      s.ox = e.clientX;
      s.oy = e.clientY;
      place(e.clientX - r.left, e.clientY - r.top);
      stick.classList.add('active');
      knob.style.transform = 'translate(0px,0px)';
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      e.preventDefault();
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== s.id) return;
      let dx = e.clientX - s.ox;
      let dy = e.clientY - s.oy;
      const len = Math.hypot(dx, dy);
      if (len > R) {
        dx = (dx / len) * R;
        dy = (dy / len) * R;
      }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      s.steer = clamp(dx / R, -1, 1);
      s.dive = clamp(dy / R, -1, 1);
      e.preventDefault();
    });
    const end = (e) => {
      if (e.pointerId !== s.id) return;
      s.id = null;
      s.steer = 0;
      s.dive = 0;
      stick.classList.remove('active');
      knob.style.transform = 'translate(0px,0px)';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  bindButton(el, fn) {
    el.addEventListener('pointerdown', (e) => {
      this.touchUsed = true;
      el.classList.add('down');
      fn();
      e.preventDefault();
    });
    const up = () => el.classList.remove('down');
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  bindHold(el, fn) {
    el.addEventListener('pointerdown', (e) => {
      this.touchUsed = true;
      el.classList.add('down');
      fn(true);
      e.preventDefault();
    });
    const up = () => {
      el.classList.remove('down');
      fn(false);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }

  /** 每帧读一次。leap / song 只在按下的那一帧为真。 */
  read() {
    const k = this.keys;
    let steer = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0) + this.stick.steer;
    let dive = (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0) + this.stick.dive;
    const dead = (v) => (Math.abs(v) < 0.12 ? 0 : v);
    const out = {
      steer: clamp(dead(steer), -1, 1),
      dive: clamp(dead(dive), -1, 1),
      boost: k.has('boost') || this.touchBoost,
      leap: this.leap,
      song: this.song,
    };
    this.leap = false;
    this.song = false;
    return out;
  }
}
