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

  // 是否纯中文文本：中文汉字/词语英文读不出来，只读中文
  function isChinese(text) {
    return /[\u4e00-\u9fa5]/.test(text);
  }

  // 双语朗读：先中文，再英文。数字/字母/英文单词读两遍；中文只读一遍。
  // 用于连续输入内容（如序列怪 "432"）读整体而非单字符。
  Pronunciation.prototype.speakBilingual = function (text) {
    if (!this.enabled || !text) return false;
    text = String(text);
    var t = Date.now ? Date.now() : new Date().getTime();
    // 防抖：同一串 400ms 内不重复（连续快速输入只读一次整体）
    if (text === this.lastSpoken && t - this.lastAt < 400) return false;
    this.lastSpoken = text; this.lastAt = t;
    var chinese = isChinese(text);

    if (this.custom) {
      try {
        this.custom(text, 'zh-CN');
        if (!chinese) this.custom(text, 'en-US');
        return true;
      } catch (e) {}
    }

    var synth = global.speechSynthesis;
    if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') return false;
    try {
      synth.cancel();
      var zh = new global.SpeechSynthesisUtterance(text);
      zh.lang = 'zh-CN';
      zh.rate = 1.0; zh.pitch = 1.05; zh.volume = 0.9;
      if (chinese) {
        synth.speak(zh);
      } else {
        var en = new global.SpeechSynthesisUtterance(text);
        en.lang = 'en-US';
        en.rate = 0.95; en.pitch = 1.0; en.volume = 0.9;
        zh.onend = function () { synth.speak(en); };
        synth.speak(zh);
      }
      return true;
    } catch (e) {
      return false;
    }
  };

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
