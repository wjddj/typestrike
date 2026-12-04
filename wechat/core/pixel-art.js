/**
 * 字弹突击 - 程序化像素美术（v9）
 *
 * 设计来源：
 * - https://github.com/avinash-as/AirStrike （竖版打飞机的像素战机/敌机分层）
 * - https://github.com/patch-gg/pixelfx （逐像素绘制思路，MIT）
 *
 * 零图片资源：所有图案用字符串网格表示，每格一个色号，画到小尺寸离屏 canvas 后
 * 用 imageSmoothingEnabled=false 放大，得到硬边像素风。四端通用（小游戏端无 DOM 时
 * 用 path 直画降级）。
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  // 色号 -> 颜色。'.' 表示透明。
  var PAL = {
    '.': null,
    'w': '#f8fafc', 'W': '#ffffff',
    's': '#94a3b8', 'S': '#cbd5e1',
    'b': '#0ea5e9', 'B': '#38bdf8', 'd': '#0369a1',
    'r': '#ef4444', 'R': '#f87171', 'm': '#7f1d1d',
    'y': '#fbbf24', 'Y': '#fde047',
    'g': '#22c55e', 'G': '#4ade80',
    'p': '#a855f7', 'P': '#c084fc',
    'k': '#0f172a', 'K': '#1e293b'
  };

  // 玩家战机 11x13，机头朝上。经典红白机打飞机造型。
  var SHIP = [
    '.....w.....',
    '....www....',
    '....wbw....',
    '...wwbww...',
    '...wbbbw...',
    '..wwbbbww..',
    '.wwbbbbbww.',
    'w.bbbbbbb.w',
    'r..bwwwb..r',
    '....w.w....',
    '...y...y...',
    '..yy...yy..',
    '...........'
  ];

  // 敌机三种：小型侦察机 / 中型轰炸机 / 大型母机（8x8 / 10x9 / 12x10）
  var FOE_A = [
    '..r..r..',
    '.rrr.rrr',
    '..rrrrr..',
    '.rrkkkrr.',
    'rrryyyrrr',
    '.rryyyrr.',
    '..r...r..',
    '.r.....r.'
  ];
  var FOE_B = [
    '...ppp...',
    '..ppppp..',
    '.ppkkkpp.',
    'pppkkkppp',
    'pppyyyypp',
    '.ppyyyyp.',
    '.p.....p.',
    'p.......p',
    '.........'
  ];
  var FOE_C = [
    '....rrrr....',
    '..rrrrrrrr..',
    '.rrkrrrrkrr.',
    'rrrrkkkkrrrr',
    'rrryyyyyyrrr',
    '.rryyyyyyrr.',
    '..rr....rr..',
    '.rr......rr.',
    'r..........r',
    '............'
  ];

  var cache = {};

  // 把网格画成离屏 canvas，缓存复用
  function gridCanvas(rows, scale) {
    var key = rows.join('|') + '@' + scale;
    if (cache[key]) return cache[key];
    if (typeof document === 'undefined' || !document.createElement) return null;
    var h = rows.length, w = rows[0].length;
    var c = document.createElement('canvas');
    c.width = w * scale; c.height = h * scale;
    var ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var col = PAL[rows[y].charAt(x)];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    cache[key] = c;
    return c;
  }

  // 无 DOM 降级：直接用 path 画方块（小游戏端）
  function gridPath(ctx, rows, scale, cx, cy) {
    var h = rows.length, w = rows[0].length;
    var x0 = cx - (w * scale) / 2, y0 = cy - (h * scale) / 2;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var col = PAL[rows[y].charAt(x)];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x0 + x * scale, y0 + y * scale, scale, scale);
      }
    }
  }

  // 在 (cx,cy) 画图案，scale 是每像素格的实际像素数
  function draw(ctx, kind, cx, cy, scale, opt) {
    opt = opt || {};
    var rows = kind === 'ship' ? SHIP : kind === 'foeA' ? FOE_A : kind === 'foeB' ? FOE_B : FOE_C;
    ctx.save();
    if (opt.alpha) ctx.globalAlpha = opt.alpha;
    if (opt.flash) {
      // 受击闪白：整图用 source-atop 覆盖白色，靠离屏合成
      gridPath(ctx, rows, scale, cx, cy);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = '#fff';
      ctx.fillRect(cx - rows[0].length * scale / 2, cy - rows.length * scale / 2,
        rows[0].length * scale, rows.length * scale);
    } else {
      var c = gridCanvas(rows, 2);
      if (c) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, cx - c.width / 2, cy - c.height / 2, rows[0].length * scale, rows.length * scale);
      } else {
        gridPath(ctx, rows, scale, cx, cy);
      }
    }
    ctx.restore();
  }

  // 像素尾焰：随帧数变化的 3 帧动画，画在战机下方
  function flame(ctx, cx, cy, t, color) {
    var f = Math.floor(t * 18) % 3;
    var len = [7, 11, 9][f];
    ctx.save();
    ctx.fillStyle = color || '#fb923c';
    ctx.fillRect(cx - 3, cy, 6, len);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(cx - 1, cy, 2, len - 3);
    ctx.restore();
  }

  TS.PixelArt = { draw: draw, flame: flame, PAL: PAL, SHIP: SHIP, FOE_A: FOE_A, FOE_B: FOE_B, FOE_C: FOE_C };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
