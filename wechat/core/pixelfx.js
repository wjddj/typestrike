/**
 * 字弹突击 - Pixelfx 像素特效适配层（v9）
 *
 * 来源：https://github.com/patch-gg/pixelfx （MIT，Copyright 2026 Patch / Hugo Duprez）
 * 审计：D:/AI/测试/wxgame-pipeline-audit/pixelfx-audit/（源码 12MB，纯 JS，无商用限制）
 * 打包：esbuild 0.24.2 将 core + plasma-explosion/hit-spark/crit-hit 三个特效
 *       打成 IIFE 全局 TypeStrikePixelfx（core/pixelfx-bundle.js，50KB）
 *
 * 设计要点：
 * - Pixelfx 每帧用 composite 做逐像素合成（最大 224x200=44800 像素），开销不小
 * - 所以：并发实例上限 6，超出复用最老的；离屏 canvas 复用；无 2D 环境静默禁用
 * - 只在「击杀 / 暴击 / 字弹命中」三个时刻触发，不参与每帧的子弹尾焰
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var PF = (typeof TypeStrikePixelfx !== 'undefined') ? TypeStrikePixelfx :
    (typeof global !== 'undefined' && global.TypeStrikePixelfx) || null;

  var KINDS = {
    explode: { mod: PF && PF.metaExplode, create: PF && PF.createExplode, max: 6, scale: 0.55 },
    spark: { mod: PF && PF.metaSpark, create: PF && PF.createSpark, max: 5, scale: 0.5 },
    crit: { mod: PF && PF.metaCrit, create: PF && PF.createCrit, max: 3, scale: 0.6 }
  };

  function PixelFx() {
    this.enabled = !!PF && typeof document !== 'undefined' && !!document.createElement;
    this.items = [];
    this.canvas = null;
    this.ctx = null;
    this._off = {};
    this.drawn = 0;
  }

  PixelFx.prototype._ensureOffscreen = function (w, h, key) {
    if (this._off[key]) return this._off[key];
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) { this.enabled = false; return null; }
    var slot = { canvas: c, ctx: ctx, img: ctx.createImageData(w, h), frame: PF.createFrame(w, h) };
    this._off[key] = slot;
    return slot;
  };

  // kind: 'explode'|'spark'|'crit'；x/y 为游戏逻辑坐标
  // 经典打飞机的暖色爆炸：覆盖 Pixelfx 默认的蓝紫色阶
  var FIRE_PALETTE = ['#3b0d08', '#7f1d1d', '#dc2626', '#f97316', '#fbbf24', '#fde68a', '#ffffff'];
  var FIRE_ACCENT = ['#2a0a08', '#7f1d1d', '#dc2626', '#f97316', '#fde68a'];

  PixelFx.prototype.spawn = function (kind, x, y, scale) {
    if (!this.enabled) return null;
    var def = KINDS[kind];
    if (!def || !def.mod || !def.create) return null;
    var extra = { palette: FIRE_PALETTE, accent: FIRE_ACCENT };
    var live = this.items.filter(function (it) { return it.kind === kind; });
    if (live.length >= def.max) {
      // 复用最老的实例：重置计时与位置，避免同屏爆炸堆积拖慢帧率
      var oldest = live[0];
      try {
        oldest.fx = PF.createFx({ meta: def.mod, create: def.create }, {
          x: def.mod.size[0] / 2, y: def.mod.size[1] / 2,
          seed: (Math.random() * 1e9) | 0,
          palette: FIRE_PALETTE, accent: FIRE_ACCENT
        });
        oldest.x = x; oldest.y = y;
        oldest.scale = scale || def.scale;
        oldest.slotKey = kind;
      } catch (e) { return null; }
      return oldest;
    }
    var slot = this._ensureOffscreen(def.mod.size[0], def.mod.size[1], kind);
    if (!slot) return null;
    var fx;
    try {
      fx = PF.createFx({ meta: def.mod, create: def.create }, {
        x: def.mod.size[0] / 2, y: def.mod.size[1] / 2,
        seed: (Math.random() * 1e9) | 0,
        palette: FIRE_PALETTE, accent: FIRE_ACCENT
      });
    } catch (e) { return null; }
    var item = { kind: kind, fx: fx, x: x, y: y, scale: scale || def.scale, slotKey: kind };
    this.items.push(item);
    return item;
  };

  PixelFx.prototype.update = function (dt) {
    if (!this.enabled || !this.items.length) return;
    for (var i = this.items.length - 1; i >= 0; i--) {
      var it = this.items[i];
      it.fx.update(dt);
      if (it.fx.done()) this.items.splice(i, 1);
    }
  };

  // 在主 ctx（已处于逻辑坐标系）里绘制；离屏 canvas 的像素图按逻辑尺寸缩放
  PixelFx.prototype.draw = function (ctx) {
    this.drawn = 0;
    if (!this.enabled || !this.items.length) return;
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i];
      var slot = this._off[it.slotKey];
      if (!slot) continue;
      try {
        PF.clearFrame(slot.frame);
        it.fx.draw(slot.frame, 'front');
        PF.composite(slot.frame, slot.img.data, null, 1);
        slot.ctx.putImageData(slot.img, 0, 0);
        var w = slot.canvas.width * it.scale;
        var h = slot.canvas.height * it.scale;
        ctx.drawImage(slot.canvas, it.x - w / 2, it.y - h / 2, w, h);
        this.drawn++;
      } catch (e) {
        // 单个特效失败不能影响战斗渲染
      }
    }
  };

  PixelFx.prototype.reset = function () {
    this.items.length = 0;
    this.drawn = 0;
  };

  TS.PixelFx = PixelFx;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
