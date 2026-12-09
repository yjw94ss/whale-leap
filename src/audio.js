// 声音：全部用 WebAudio 现场合成，没有任何音频文件。
// 环境声（海风/水下）、八音盒式的背景旋律、鲸歌、水花、发现新动物的铃声。

const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99]; // C 大调五声音阶

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.under = 0;
    this.nextNote = 0;
    this.noteIdx = 3;
  }

  /** 必须在用户手势里调用一次（浏览器的自动播放限制） */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    let ctx;
    try {
      ctx = new AC();
    } catch (e) {
      return;
    }
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // 一条回声线，给声音一点空间
    this.bus = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.36;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    this.bus.connect(this.master);
    this.bus.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.master);

    // 白噪声
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;

    // 环境声
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.ambFilter = ctx.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 900;
    this.ambGain = ctx.createGain();
    this.ambGain.gain.value = 0.05;
    src.connect(this.ambFilter);
    this.ambFilter.connect(this.ambGain);
    this.ambGain.connect(this.master);
    src.start();

    // 背景旋律：水下时会被闷住
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 5200;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.5;
    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.master);
    this.musicFilter.connect(delay);

    this.nextNote = ctx.currentTime + 1.5;
    this.timer = setInterval(() => this.schedule(), 200);
    this.setUnder(this.under);
  }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    while (this.nextNote < ctx.currentTime + 0.6) {
      const step = Math.random() < 0.25 ? 0 : Math.random() < 0.5 ? 1 : -1;
      this.noteIdx = Math.max(0, Math.min(SCALE.length - 1, this.noteIdx + step));
      const f = SCALE[this.noteIdx];
      this.pluck(f, this.nextNote, 0.1 + Math.random() * 0.05);
      if (Math.random() < 0.3) this.pluck(f * 0.5, this.nextNote, 0.07);
      this.nextNote += Math.random() < 0.3 ? 0.9 : 0.45;
    }
  }

  pluck(f, t, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 1.9);
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.musicGain);
    o.start(t);
    o2.start(t);
    o.stop(t + 2);
    o2.stop(t + 2);
  }

  /** 0 水上 → 1 水下 */
  setUnder(u) {
    this.under = u;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.ambGain.gain.setTargetAtTime(0.05 + u * 0.15, t, 0.15);
    this.ambFilter.frequency.setTargetAtTime(900 - u * 580, t, 0.15);
    this.musicFilter.frequency.setTargetAtTime(5200 - u * 4400, t, 0.15);
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  setPaused(p) {
    this.paused = p;
    if (!this.ctx) return;
    if (p) this.ctx.suspend();
    else this.ctx.resume();
  }

  /** 鲸歌：一声悠长的滑音，带颤音 */
  song() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const voice = (f0, f1, f2, delay, vol) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t + delay);
      o.frequency.exponentialRampToValueAtTime(f1, t + delay + 0.9);
      o.frequency.exponentialRampToValueAtTime(f2, t + delay + 2.4);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.2;
      const lg = ctx.createGain();
      lg.gain.value = 7;
      lfo.connect(lg);
      lg.connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + delay);
      g.gain.linearRampToValueAtTime(vol, t + delay + 0.35);
      g.gain.setValueAtTime(vol, t + delay + 1.6);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 2.7);
      o.connect(g);
      g.connect(this.bus);
      o.start(t + delay);
      lfo.start(t + delay);
      o.stop(t + delay + 2.8);
      lfo.stop(t + delay + 2.8);
    };
    voice(196, 392, 262, 0, 0.2);
    voice(294, 523, 330, 0.55, 0.1);
  }

  /** 水花声，power 0..1 */
  splash(power = 0.5) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(2200, t);
    bp.frequency.exponentialRampToValueAtTime(450, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22 + power * 0.45, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9 + power * 0.5);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 1.6);

    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.4);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.25 + power * 0.35, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(og);
    og.connect(this.master);
    o.start(t);
    o.stop(t + 0.55);
  }

  /** 发现新动物：三声上行的铃 */
  chime() {
    [659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.11, 0.15));
  }

  /** 蓄满提示 */
  ready() {
    this.bell(880, 0, 0.09);
  }

  bell(f, delay, vol) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.76;
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 1.3);
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.bus);
    o.start(t);
    o2.start(t);
    o.stop(t + 1.4);
    o2.stop(t + 1.4);
  }

  /** 一小串气泡声 */
  bubble() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(320 + Math.random() * 200, t);
    o.frequency.exponentialRampToValueAtTime(900 + Math.random() * 500, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.14);
  }
}
