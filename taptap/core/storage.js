/**
 * 字弹突击 - 存档抽象层
 * 统一 get/set 接口，自动适配网页 localStorage 与小游戏 wx/tt 存储。
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  function Storage(namespace, platform) {
    this.ns = namespace || 'typestrike_';
    this.pf = platform || {};
    this.mem = {};
    // 判断底层存储
    if (this.pf.getStorageSync) {
      this.backend = 'miniprogram';
    } else if (global.localStorage) {
      this.backend = 'web';
    } else {
      this.backend = 'memory';
    }
  }

  Storage.prototype._key = function (k) { return this.ns + k; };

  Storage.prototype.get = function (k, def) {
    var key = this._key(k);
    try {
      var v;
      if (this.backend === 'miniprogram') v = this.pf.getStorageSync(key);
      else if (this.backend === 'web') v = global.localStorage.getItem(key);
      else v = this.mem[key];
      if (v === undefined || v === null || v === '') return def === undefined ? null : def;
      if (typeof v === 'string') {
        try { return JSON.parse(v); } catch (e) { return v; }
      }
      return v;
    } catch (e) {
      return def === undefined ? null : def;
    }
  };

  Storage.prototype.set = function (k, v) {
    var key = this._key(k);
    var s = typeof v === 'string' ? v : JSON.stringify(v);
    try {
      if (this.backend === 'miniprogram') this.pf.setStorageSync(key, s);
      else if (this.backend === 'web') global.localStorage.setItem(key, s);
      else this.mem[key] = s;
    } catch (e) { /* 存储失败不影响游戏 */ }
  };

  Storage.prototype.remove = function (k) {
    var key = this._key(k);
    try {
      if (this.backend === 'miniprogram') this.pf.removeStorageSync(key);
      else if (this.backend === 'web') global.localStorage.removeItem(key);
      else delete this.mem[key];
    } catch (e) { /* ignore */ }
  };

  // 玩家存档结构
  Storage.prototype.loadProfile = function () {
    var p = this.get('profile', null);
    if (!p || typeof p !== 'object') {
      p = {
        stars: {},          // 关卡星级 { "1-1": 3 }
        coins: 0,
        bestScore: 0,
        bestCombo: 0,
        dailyBest: 0,
        dailyDate: '',
        signinDays: 0,
        lastSignin: '',
        tasks: {},
        achievements: {},
        skin: 'classic',
        totalKills: 0,
        totalGames: 0,
        playDays: []
      };
      this.set('profile', p);
    }
    return p;
  };

  Storage.prototype.saveProfile = function (p) { this.set('profile', p); };

  TS.Storage = Storage;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
