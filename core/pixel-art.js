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
    'k': '#0f172a', 'K': '#1e293b',
    // v12：可替换色位。A=主色 a=暗部 B=亮部，e=眼睛，m=角质/木质
    'A': '#60a5fa', 'a': '#1e40af', 'B': '#bfdbfe',
    'e': '#080c1c', 'm': '#8a5c2c'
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

  // v12：连续数字怪 / Boss 的像素机身，盖掉原来只有线框的观感。
  // A/a/B 是可替换色位：精英用金色，Boss 用红色。
  function P(rows, w) {
    return rows.map(function (r) {
      if (r.length > w) return r.slice(0, w);
      return r + new Array(w - r.length + 1).join('.');
    });
  }
  var FOE_SEQ = P([
    '....kkkkkkkk....',
    '..kkAAAAAAAAkk..',
    '.kBBaaaaaaaaBBk.',
    'kBBaaaaaaaaaaBBk',
    'kBaaaAAAAAAaaaBk',
    'kBaAaaaaaaaaAaBk',
    'kBaAaAAAAAAaAaBk',
    'kBaAaAyyyyAaAaBk',
    'kBaAaAyyyyAaAaBk',
    'kBaAaAAAAAAaAaBk',
    'kBaAaaaaaaaaAaBk',
    'kBaaaAAAAAAaaaBk',
    'kBBaaaaaaaaaaBBk',
    '.kBBaaaaaaaaBBk.',
    '..kkBBkkkkBBkk..',
    '....kk....kk....'
  ], 16);
  var FOE_BOSS = P([
    '......kkkkkkkk......',
    '..kkAAAAAAAAAAAAkk..',
    '.kBBaaaaaaaaaaaaBBk.',
    'kBBaaaaaaaaaaaaaaBBk',
    'kBaaaAAAAAAAAAAAAaBk',
    'kBaAaaaaaaaaaaaaAaBk',
    'kBaAaAAAAAAAAAAaAaBk',
    'kBaAaAAyyyyyyyAaAaBk',
    'kBaAaAAywwAwwyAaAaBk',
    'kBaAaAAyyyyyyyAaAaBk',
    'kBaAaAAAAAAAAAAaAaBk',
    'kBaAaAAAAAAAAAAaAaBk',
    'kBaAaaaaaaaaaaaaAaBk',
    'kBaaaAAAAAAAAAAAAaBk',
    'kBBaaaaaaaaaaaaaaBBk',
    '.kBBaaaaaaaaaaaaBBk.',
    '..kkBBkkkkkkkkBBkk..',
    '....kk..kkkk..kk....'
  ], 20);

  // v12：六品质山海经出战宠物，16x16 像素造型。
  // 比旧版矢量圆脸更有细节：暗轮廓 + 三段明暗 + 高光眼 + 角/耳/尾。
  var PET_ROWS = [
    P([ // 0 鹿蜀：白首马身虎纹
      '..kk........kk..',
      '.kAAk......kAAk.',
      '.kABk......kBAk.',
      '.kABkkkkkkkkBAk.',
      '.kAAAABBBBAAAAk.',
      '.kaAAAAAAAAAAak.',
      '.kAaaAAAAAAaaAk.',
      '.kAmmyyAAyymmAk.',
      '.kAAeewweewwAAk.',
      '.kAAAwAAAAwAAAk.',
      '.kAAAAAAAAAAAAk.',
      '.kaAAaAAAAaAAak.',
      '.kkAAaAAAAaAAkk.',
      '..kkaak..kaakk..',
      '....kk....kk....',
      '................'
    ], 16),
    P([ // 1 狸力：猪吻鸟足
      '...kk......kk...',
      '..kAAk....kAAk..',
      '..kABkkkkkkBAk..',
      '...kABBBBBBAk...',
      '..kAAAAAAAAAAk..',
      '.kAAaAAAAAAaAAk.',
      '.kAAmmAAAAmmaAk.',
      '.kAAmmyyAAymmAk.',
      '.kAAAeewweewAAk.',
      '.kAAAwwAAAAwwAk.',
      '..kAAAAAAAAAAk..',
      '..kaAAaAAaAAak..',
      '..kkAAaAAaAAkk..',
      '....kk.mm.kk....',
      '.......mm.......',
      '................'
    ], 16),
    P([ // 2 九尾狐：尖耳九尾
      '..kk........kk..',
      '.kAk........kAk.',
      '.kAAk......kAAk.',
      '.kaAAk....kAAak.',
      '..kaAAk..kAAak..',
      '...kaAAkkAAak...',
      '....kAAAAAAk....',
      '...kAAeAAeAAk...',
      '..kAAweAAewAAk..',
      '..kAAwAwwAwAAk..',
      '...kAAAAAAAAk...',
      '..kAAaAAAAaAAk..',
      '.kAAaaAAAAaaAAk.',
      '.kAaa..AA..aaAk.',
      '..kk........kk..',
      '................'
    ], 16),
    P([ // 3 毕方：一足火鸟
      '.......kk.......',
      '......kAAk......',
      '.....kAyyAk.....',
      '....kAAyyAAk....',
      '..kkAAeAAeAAkk..',
      '.kBBAAAwwAAABBk.',
      'kBBAAAAAAAAAABBk',
      'kBaaaaaaBBaaaaBk',
      'kBaaaAAAAAAAAaBk',
      '.kBAAaAAAAaAAk..',
      '..kAAAmmAAAAk...',
      '...kAAAAAAAAk...',
      '....kAAAAAAk....',
      '......kAAk......',
      '......kmmk......',
      '.......kk.......'
    ], 16),
    P([ // 4 饕餮：巨口獠牙
      '..kk........kk..',
      '.kAkk......kkAk.',
      '.kAAkk....kkAAk.',
      '..kAAkkkkkkAAk..',
      '...kAAAAAAAAk...',
      '..kAAeAAAAeAAk..',
      '.kAAweewweewAAk.',
      '.kAAAwwAAwwAAAk.',
      '.kAAAAAAAAAAAAk.',
      '.kAAmmmmmmmmAAk.',
      '.kAAwwwwwwwwAAk.',
      '..kAwwAwwAwwAk..',
      '...kk.kk.kk.k...',
      '................',
      '................',
      '................'
    ], 16),
    P([ // 5 烛龙：龙角 + 长须
      '..kk........kk..',
      '.kAAk......kAAk.',
      '.kABk......kBAk.',
      '..kAAkkkkkkAAk..',
      '...kAAAAAAAAk...',
      '..kAAeAAAAeAAk..',
      '.kAAweewweewAAk.',
      '.kAAAwwAAwwAAAk.',
      '..kAAAAAAAAAAk..',
      '..kAAmmmmmmAAk..',
      '.kAAAAAAAAAAAAk.',
      '.kAAaaAAAAaaAAk.',
      '..kaa..AA..aak..',
      '...k...AA...k...',
      '.......kk.......',
      '................'
    ], 16)
  ];

  var PET_COLOR = ['#c3cbd8', '#4ade80', '#60a5fa', '#c084fc', '#fbbf24', '#ff5a5a'];
  var PET_DARK  = ['#4b5563', '#166534', '#1e40af', '#6b21a8', '#92400e', '#991b1b'];
  var PET_LIGHT = ['#f1f5f9', '#bbf7d0', '#bfdbfe', '#e9d5ff', '#fef08a', '#fecaca'];

  function petPalette(q) {
    q = Math.max(0, Math.min(PET_COLOR.length - 1, q | 0));
    return { A: PET_COLOR[q], a: PET_DARK[q], B: PET_LIGHT[q] };
  }

  var cache = {};

  function colorOf(ch, palette) {
    if (palette && palette[ch]) return palette[ch];
    return PAL[ch];
  }

  // 把网格画成离屏 canvas，缓存复用
  function gridCanvas(rows, scale, palette) {
    var key = rows.join('|') + '@' + scale + '@' + (palette ? JSON.stringify(palette) : '');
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
        var col = colorOf(rows[y].charAt(x), palette);
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
    cache[key] = c;
    return c;
  }

  // 无 DOM 降级：直接用 path 画方块（小游戏端）
  function gridPath(ctx, rows, scale, cx, cy, palette) {
    var h = rows.length, w = rows[0].length;
    var x0 = cx - (w * scale) / 2, y0 = cy - (h * scale) / 2;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var col = colorOf(rows[y].charAt(x), palette);
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x0 + x * scale, y0 + y * scale, scale, scale);
      }
    }
  }

  // 在 (cx,cy) 画图案，scale 是每像素格的实际像素数
  function draw(ctx, kind, cx, cy, scale, opt) {
    opt = opt || {};
    var rows = kind === 'ship' ? SHIP
      : kind === 'foeA' ? FOE_A
      : kind === 'foeB' ? FOE_B
      : kind === 'foeC' ? FOE_C
      : kind === 'foeSeq' ? FOE_SEQ
      : kind === 'foeBoss' ? FOE_BOSS
      : kind === 'pet' ? PET_ROWS[Math.max(0, Math.min(5, (opt.q || 0) | 0))]
      : FOE_C;
    ctx.save();
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;
    if (opt.flash) {
      // 受击闪白：整图用 source-atop 覆盖白色，靠离屏合成
      gridPath(ctx, rows, scale, cx, cy, opt.palette);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = '#fff';
      ctx.fillRect(cx - rows[0].length * scale / 2, cy - rows.length * scale / 2,
        rows[0].length * scale, rows.length * scale);
    } else {
      var c = gridCanvas(rows, 2, opt.palette);
      if (c) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, cx - c.width / 2, cy - c.height / 2, rows[0].length * scale, rows.length * scale);
      } else {
        gridPath(ctx, rows, scale, cx, cy, opt.palette);
      }
    }
    ctx.restore();
  }

  // v12：出战宠物统一入口。t 用来做轻微的呼吸缩放，颜色随品质。
  function drawPet(ctx, q, cx, cy, scale, t, opt) {
    opt = opt || {};
    var breathe = 1 + Math.sin((t || 0) * 3.2 + (q || 0)) * 0.035;
    draw(ctx, 'pet', cx, cy, scale * breathe, {
      q: q, alpha: opt.alpha, palette: petPalette(q), flash: opt.flash
    });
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

  TS.PixelArt = {
    draw: draw, flame: flame, drawPet: drawPet, petPalette: petPalette,
    PAL: PAL, SHIP: SHIP, FOE_A: FOE_A, FOE_B: FOE_B, FOE_C: FOE_C,
    FOE_SEQ: FOE_SEQ, FOE_BOSS: FOE_BOSS, PET_ROWS: PET_ROWS,
    PET_COLOR: PET_COLOR, PET_DARK: PET_DARK, PET_LIGHT: PET_LIGHT
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
