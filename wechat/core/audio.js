/**
 * 字弹突击 - Web Audio 实时音效合成
 * 零音频文件，全平台通用。设计来源：文档/游戏策划案.md 第五节
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  function AudioEngine() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.35;
    this._noiseBuffer = null;
    // v9：分轨音量 + 节流 + 双段 BGM（设计来源：AirStrike / starfall）
    this.sfxBus = null;
    this.musicBus = null;
    this.musicEnabled = true;
    this._last = {};       // 同名音效上次播放时间，防止同帧爆炸把声道打爆
    this._music = null;     // { mode, timer, nextTime, step }
  }

  AudioEngine.prototype.init = function () {
    if (this.ctx) return;
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) { this.enabled = false; return; }
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      // 音效与音乐分轨：调音量时一起变，静音音乐不影响战斗音效
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicEnabled ? 0.42 : 0;
      this.musicBus.connect(this.master);
      this._buildNoise();
    } catch (e) {
      this.enabled = false;
    }
  };

  // 用户首次交互后恢复音频上下文（移动端限制）
  AudioEngine.prototype.resume = function () {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  };

  AudioEngine.prototype._buildNoise = function () {
    var len = Math.floor(this.ctx.sampleRate * 0.5);
    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuffer = buf;
  };

  AudioEngine.prototype._bus = function (opts) {
    return (opts && opts.bus === 'music') ? (this.musicBus || this.master) : (this.sfxBus || this.master);
  };

  // v9：节流。同名音效在 gap 毫秒内只播一次，避免同帧多次爆炸把声道打爆。
  AudioEngine.prototype._throttled = function (name, gap) {
    var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (this._last[name] !== undefined && now - this._last[name] < gap) return true;
    this._last[name] = now;
    return false;
  };

  AudioEngine.prototype._tone = function (opts) {
    if (!this.enabled || !this.ctx) return;
    var t = this.ctx.currentTime + (opts.delay || 0);
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = opts.type || 'sine';
    var f0 = opts.freq || 440;
    var f1 = opts.freqEnd || f0;
    osc.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + opts.dur);
    var vol = opts.vol === undefined ? 0.3 : opts.vol;
    if (vol <= 0) return;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.008, opts.dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    osc.connect(gain);
    gain.connect(this._bus(opts));
    osc.start(t);
    osc.stop(t + opts.dur + 0.02);
  };

  AudioEngine.prototype._noise = function (opts) {
    if (!this.enabled || !this.ctx || !this._noiseBuffer) return;
    var t = this.ctx.currentTime + (opts.delay || 0);
    var src = this.ctx.createBufferSource();
    var gain = this.ctx.createGain();
    var filter = this.ctx.createBiquadFilter();
    filter.type = opts.filter || 'lowpass';
    filter.frequency.setValueAtTime(opts.cutoff || 2000, t);
    // v9：滤波器随时间下扫，做出「轰」由亮到闷的衰减（AirStrike / starfall 都这么做）
    if (opts.cutoffEnd) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.cutoffEnd), t + opts.dur);
    }
    src.buffer = this._noiseBuffer;
    src.loop = true;
    var vol = opts.vol === undefined ? 0.3 : opts.vol;
    if (vol <= 0) return;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._bus(opts));
    src.start(t);
    src.stop(t + opts.dur + 0.02);
  };

  // 射击：两层方波错开 20ms 叠出「啪」的厚度（AirStrike shoot 双音叠）
  AudioEngine.prototype.shoot = function () {
    if (this._throttled('shoot', 45)) return;
    this._tone({ type: 'square', freq: 900, freqEnd: 240, dur: 0.05, vol: 0.11 });
    this._tone({ type: 'square', freq: 1320, freqEnd: 660, dur: 0.035, vol: 0.05, delay: 0.02 });
  };

  // 命中：三角波下扫 + 一点噪声「嗒」，节流 30ms
  AudioEngine.prototype.hit = function () {
    if (this._throttled('hit', 30)) return;
    this._tone({ type: 'triangle', freq: 420, freqEnd: 120, dur: 0.055, vol: 0.17 });
    this._noise({ dur: 0.04, vol: 0.07, cutoff: 5000, cutoffEnd: 1800 });
  };

  // 字符必杀：上升扫频 + 白噪声爆裂
  AudioEngine.prototype.slash = function (combo) {
    var base = 400 + Math.min(combo || 0, 20) * 25;
    this._tone({ type: 'sawtooth', freq: base, freqEnd: base * 3, dur: 0.16, vol: 0.22 });
    this._noise({ dur: 0.18, vol: 0.25, cutoff: 4000 });
  };

  // 爆炸：噪声 + 低频锯齿 + 正弦三层，滤波器下扫（AirStrike / starfall 的「轰」）
  // size: 'small' | 'med' | 'large'，默认 med。节流 40ms 防止连锁爆炸糊成一片。
  AudioEngine.prototype.explode = function (size) {
    if (this._throttled('explode_' + (size || 'med'), 40)) return;
    var p = { small: { d: 0.2, n: 0.16, f: 2200, lo: 180, v: 0.16 },
              med:   { d: 0.38, n: 0.3, f: 1800, lo: 110, v: 0.26 },
              large: { d: 0.7, n: 0.42, f: 1200, lo: 60, v: 0.36 } }[size || 'med'];
    this._noise({ dur: p.d, vol: p.n, cutoff: p.f, cutoffEnd: p.f * 0.12 });
    this._tone({ type: 'sawtooth', freq: p.lo * 2, freqEnd: p.lo, dur: p.d * 0.85, vol: p.v });
    this._tone({ type: 'sine', freq: p.lo, freqEnd: Math.max(24, p.lo * 0.3), dur: p.d, vol: p.v * 0.8 });
  };

  // 连击升级：音阶递进
  AudioEngine.prototype.combo = function (n) {
    var scale = [523, 587, 659, 784, 880, 1047];
    var f = scale[Math.min(n, scale.length - 1)];
    this._tone({ type: 'sine', freq: f, freqEnd: f * 1.02, dur: 0.12, vol: 0.25 });
  };

  // 暴击：双音叠加高亮和弦
  AudioEngine.prototype.crit = function () {
    this._tone({ type: 'triangle', freq: 1200, freqEnd: 1600, dur: 0.2, vol: 0.28 });
    this._tone({ type: 'sine', freq: 1800, freqEnd: 2400, dur: 0.2, vol: 0.18 });
  };

  // 失败：下降扫频
  AudioEngine.prototype.fail = function () {
    this._tone({ type: 'sawtooth', freq: 440, freqEnd: 80, dur: 0.7, vol: 0.3 });
  };

  // 通关：上行琶音
  AudioEngine.prototype.win = function () {
    var self = this;
    [523, 659, 784, 1047].forEach(function (f, i) {
      setTimeout(function () { self._tone({ type: 'sine', freq: f, dur: 0.18, vol: 0.28 }); }, i * 110);
    });
  };

  // 按钮点击：极短清脆「哒」
  AudioEngine.prototype.click = function () {
    this._tone({ type: 'square', freq: 620, freqEnd: 780, dur: 0.035, vol: 0.09 });
  };

  // 开箱：木头摩擦 + 上升扫频（蓄力感）
  AudioEngine.prototype.open = function () {
    this._noise({ dur: 0.22, vol: 0.16, cutoff: 900, filter: 'bandpass' });
    this._tone({ type: 'sawtooth', freq: 180, freqEnd: 520, dur: 0.42, vol: 0.14 });
    var self = this;
    setTimeout(function () {
      self._tone({ type: 'triangle', freq: 760, freqEnd: 1180, dur: 0.26, vol: 0.2 });
      self._noise({ dur: 0.3, vol: 0.22, cutoff: 5200, filter: 'highpass' });
    }, 260);
  };

  // 中奖：按品质差异化（0 白 → 5 神话），越高音阶越高、和弦越多、尾音越长
  AudioEngine.prototype.prize = function (q) {
    q = Math.max(0, Math.min(5, q | 0));
    var self = this;
    var roots = [392, 440, 523, 587, 659, 784];
    var root = roots[q];
    var chords = [
      [1], [1, 1.25], [1, 1.25, 1.5], [1, 1.25, 1.5, 2],
      [1, 1.25, 1.5, 2, 2.5], [1, 1.25, 1.5, 2, 2.5, 3]
    ][q];
    chords.forEach(function (mul, i) {
      setTimeout(function () {
        self._tone({ type: q >= 4 ? 'triangle' : 'sine', freq: root * mul, dur: 0.34 + q * 0.05, vol: 0.2 });
      }, i * 70);
    });
    if (q >= 3) this._noise({ dur: 0.5, vol: 0.18, cutoff: 6000, filter: 'highpass' });
    if (q >= 5) {
      setTimeout(function () { self._tone({ type: 'sawtooth', freq: root * 4, freqEnd: root * 2, dur: 0.7, vol: 0.16 }); }, 260);
    }
  };

  // v13：装备爆出。和「拾取」分开：先一声低频「嘭」把掉落顶出来，
  // 再叠一段上行闪光音，听感像宝箱崩开掉装备。大掉落更亮更长。
  AudioEngine.prototype.drop = function (big) {
    if (this._throttled('drop', 90)) return;
    this._noise({ dur: big ? 0.26 : 0.18, vol: big ? 0.2 : 0.14,
      cutoff: 2600, cutoffEnd: 420 });
    this._tone({ type: 'triangle', freq: big ? 220 : 180, freqEnd: big ? 90 : 70,
      dur: 0.18, vol: big ? 0.2 : 0.14 });
    var base = big ? 660 : 520;
    this._tone({ type: 'square', freq: base, freqEnd: base * 1.35,
      dur: 0.09, vol: 0.09, delay: 0.06 });
    this._tone({ type: 'sine', freq: base * 2, dur: 0.12, vol: 0.07, delay: 0.1 });
    this._noise({ dur: 0.16, vol: 0.06, cutoff: 6500, filter: 'highpass', delay: 0.08 });
  };

  // v12：装备到手。和连击/金币都不同的「叮叮叮」上行琶音，
  // 大掉落多一级高音 + 高频闪光噪声，听感更像小时候打飞机吃到火力。
  AudioEngine.prototype.pickup = function (big) {
    if (this._throttled('pickup', 70)) return;
    var self = this;
    var notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 880];
    notes.forEach(function (f, i) {
      var d = i * 0.055;
      self._tone({ type: 'square', freq: f, freqEnd: f * 1.01,
        dur: big ? 0.14 : 0.11, vol: big ? 0.13 : 0.11, delay: d });
      self._tone({ type: 'sine', freq: f * 2, dur: 0.08, vol: 0.06, delay: d });
    });
    this._noise({ dur: 0.2, vol: big ? 0.1 : 0.07, cutoff: 6200, filter: 'highpass', delay: 0.03 });
  };

  // 金币入袋
  AudioEngine.prototype.coin = function () {
    this._tone({ type: 'triangle', freq: 1180, freqEnd: 1560, dur: 0.1, vol: 0.16 });
    var self = this;
    setTimeout(function () { self._tone({ type: 'triangle', freq: 1560, dur: 0.1, vol: 0.12 }); }, 70);
  };

  // 孵化完成：破壳「咔」+ 上行三音
  AudioEngine.prototype.hatch = function () {
    this._noise({ dur: 0.12, vol: 0.26, cutoff: 3000, filter: 'highpass' });
    var self = this;
    [523, 659, 880].forEach(function (f, i) {
      setTimeout(function () { self._tone({ type: 'sine', freq: f, dur: 0.2, vol: 0.22 }); }, 90 + i * 90);
    });
  };

  // ---------- v9：16 步双段背景音乐（starfall 设计）----------
  // 零音频文件，WebAudio 实时排程。stage 松弛 / boss 紧凑，节拍用 AudioContext 时钟，
  // setInterval 只做 lookahead，不驱动游戏逻辑，切后台也不会跑飞。
  var BASS_STAGE = [110, 0, 110, 0, 130.8, 0, 110, 0, 98, 0, 98, 0, 110, 0, 164.8, 0];
  var BASS_BOSS  = [110, 110, 0, 110, 130.8, 130.8, 0, 130.8, 98, 98, 0, 98, 164.8, 164.8, 0, 164.8];
  var LEAD_STAGE = [0, 4, 2, 5, 0, 4, 2, 7, 1, 4, 2, 5, 0, 4, 2, 3];
  var LEAD_BOSS  = [7, 5, 4, 7, 5, 4, 2, 4, 7, 5, 4, 7, 2, 4, 5, 7];
  var PENT = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3];

  AudioEngine.prototype._musicNote = function (freq, when, dur, type, vol) {
    if (!this.ctx || !this.musicBus) return;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g); g.connect(this.musicBus);
    o.start(when); o.stop(when + dur + 0.02);
  };

  AudioEngine.prototype._musicStep = function (step, when, mode) {
    var boss = mode === 'boss';
    var bass = boss ? BASS_BOSS : BASS_STAGE;
    var lead = boss ? LEAD_BOSS : LEAD_STAGE;
    if (bass[step]) this._musicNote(bass[step], when, 0.16, 'triangle', 0.16);
    if (step % 2 === 0) {
      this._musicNote(PENT[lead[step]] * (boss ? 1 : 0.5), when, 0.12,
        'square', boss ? 0.05 : 0.03);
    }
    if (boss && step % 2 === 1) {
      // Boss 加密的 hi-hat，用短噪声代替
      var src = this.ctx.createBufferSource();
      var f = this.ctx.createBiquadFilter();
      var g = this.ctx.createGain();
      src.buffer = this._noiseBuffer;
      f.type = 'highpass'; f.frequency.value = 6000;
      g.gain.setValueAtTime(0.03, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
      src.connect(f); f.connect(g); g.connect(this.musicBus);
      src.start(when); src.stop(when + 0.05);
    }
  };

  AudioEngine.prototype.startMusic = function (mode) {
    if (!this.ctx || !this.musicEnabled || !this.enabled) return;
    mode = mode === 'boss' ? 'boss' : 'stage';
    if (this._music && this._music.mode === mode) return;
    this.stopMusic();
    var self = this;
    var m = { mode: mode, timer: null, next: this.ctx.currentTime + 0.06, step: 0 };
    var bpm = mode === 'boss' ? 150 : 128;
    var stepDur = 60 / bpm / 4;
    m.timer = setInterval(function () {
      if (!self.ctx || !self.musicEnabled || !self._music || self._music !== m) return;
      var now = self.ctx.currentTime;
      // lookahead 180ms：预排程，避免 setInterval 抖动导致节奏不稳
      while (m.next < now + 0.18) {
        self._musicStep(m.step % 16, m.next, mode);
        m.next += stepDur;
        m.step++;
      }
    }, 45);
    this._music = m;
  };

  AudioEngine.prototype.stopMusic = function () {
    if (!this._music) return;
    if (this._music.timer) clearInterval(this._music.timer);
    this._music = null;
  };

  AudioEngine.prototype.setMusicEnabled = function (v) {
    this.musicEnabled = !!v;
    if (this.musicBus) this.musicBus.gain.value = this.musicEnabled ? 0.42 : 0;
    if (!this.musicEnabled) this.stopMusic();
  };

  AudioEngine.prototype.setVolume = function (v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  };

  TS.AudioEngine = AudioEngine;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
