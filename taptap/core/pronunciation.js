/**
 * 字弹突击 - 读音模块
 * 网页端用 Web Speech API 朗读命中的字符；小游戏端无 TTS，降级为可注入的自定义朗读者。
 * 设计来源：文档/扩展策划案与数值设计.md 第十节
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  function Pronunciation() {
    this.enabled = true;
    this.custom = null;          // 平台可注入 speak(text) 函数
    this.lastSpoken = '';
    this.lastAt = 0;
  }

  Pronunciation.prototype.setCustom = function (fn) { this.custom = fn; };
  Pronunciation.prototype.setEnabled = function (v) { this.enabled = !!v; };

  // 判断字符语种：中文/词语用 zh-CN，英文单词/字母用 en-US，数字用中文
  function langOf(text) {
    if (/[\u4e00-\u9fa5]/.test(text)) return 'zh-CN';
    return 'en-US';
  }

  Pronunciation.prototype.speak = function (text) {
    if (!this.enabled || !text) return false;
    text = String(text);
    // 防抖：同一字符 120ms 内不重复念，避免连锁击杀时刷屏
    var t = Date.now ? Date.now() : new Date().getTime();
    if (text === this.lastSpoken && t - this.lastAt < 120) return false;
    this.lastSpoken = text; this.lastAt = t;

    if (this.custom) { try { this.custom(text, langOf(text)); return true; } catch (e) {} }

    var synth = global.speechSynthesis;
    if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') return false;
    try {
      synth.cancel();
      var u = new global.SpeechSynthesisUtterance(text);
      u.lang = langOf(text);
      u.rate = 1.15;
      u.pitch = 1.05;
      u.volume = 0.9;
      synth.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  };

  TS.Pronunciation = Pronunciation;
  TS.pronunciationLangOf = langOf;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
