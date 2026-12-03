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

  AudioEngine.prototype._tone = function (opts) {
    if (!this.enabled || !this.ctx) return;
    var t = this.ctx.currentTime;
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = opts.type || 'sine';
    var f0 = opts.freq || 440;
    var f1 = opts.freqEnd || f0;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + opts.dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(opts.vol || 0.3, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + opts.dur + 0.02);
  };

  AudioEngine.prototype._noise = function (opts) {
    if (!this.enabled || !this.ctx || !this._noiseBuffer) return;
    var t = this.ctx.currentTime;
    var src = this.ctx.createBufferSource();
    var gain = this.ctx.createGain();
    var filter = this.ctx.createBiquadFilter();
    filter.type = opts.filter || 'lowpass';
    filter.frequency.value = opts.cutoff || 2000;
    src.buffer = this._noiseBuffer;
    gain.gain.setValueAtTime(opts.vol || 0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t);
    src.stop(t + opts.dur);
  };

  // 射击：短促方波 + 高频衰减
  AudioEngine.prototype.shoot = function () {
    this._tone({ type: 'square', freq: 880, freqEnd: 220, dur: 0.06, vol: 0.12 });
  };

  // 命中：三角波短音
  AudioEngine.prototype.hit = function () {
    this._tone({ type: 'triangle', freq: 520, freqEnd: 300, dur: 0.08, vol: 0.2 });
  };

  // 字符必杀：上升扫频 + 白噪声爆裂
  AudioEngine.prototype.slash = function (combo) {
    var base = 400 + Math.min(combo || 0, 20) * 25;
    this._tone({ type: 'sawtooth', freq: base, freqEnd: base * 3, dur: 0.16, vol: 0.22 });
    this._noise({ dur: 0.18, vol: 0.25, cutoff: 4000 });
  };

  // 爆炸：低频噪声 + 指数衰减
  AudioEngine.prototype.explode = function () {
    this._noise({ dur: 0.28, vol: 0.35, cutoff: 900 });
    this._tone({ type: 'sine', freq: 140, freqEnd: 40, dur: 0.25, vol: 0.3 });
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

  AudioEngine.prototype.setVolume = function (v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  };

  TS.AudioEngine = AudioEngine;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
