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

  // v13：山海经异兽敌人。比宠物更凶：尖角、獠牙、张开的爪翼；18x18 网格。
  // 0 鹿蜀(马身虎纹) 1 狸力(猪吻鸟爪) 2 九尾狐 3 毕方(火鸟) 4 饕餮(巨口) 5 烛龙(龙角)
  var BEAST_ROWS = [
    P([
      '..kk..........kk..',
      '.kAAk........kAAk.',
      '.kABkk......kkBAk.',
      '..kABkkkkkkkkBAk..',
      '..kAAAABBBBAAAAk..',
      '.kAmmAAAAAAAAmmAk.',
      '.kAmmAAeAAeAAmmAk.',
      '.kAAAAwAAwAAAAAAk.',
      '..kAAAmAAmAAAAAk..',
      '..kAAAAAAAAAAAAk..',
      '.kAAaAAmmmmAAaAAk.',
      '.kAaAaAmAAAmAaAak.',
      '..kkaaAmmmmAaa kk..'.replace(' ', ''),
      '....kkaAAAAAakk....',
      '......kAAkkAAk......',
      '.....kk....kk.....'.slice(0, 18),
      '..................',
      '..................'
    ], 18),
    P([
      '...kk........kk...',
      '..kAAk......kAAk..',
      '..kABkk....kkBAk..',
      '...kABkkkkkkBAk...',
      '..kAAABBBBBBAAAk..',
      '.kAAmAAAAAAAAmAAk.',
      '.kAAmmAAeAAeAAmmAk'.slice(0, 18),
      '.kAAAmmAAAAmmAAAk.',
      '.kAAAAAmAAAkAAAAk.',
      '..kAAAAAAAAAAAAk..',
      '..kAaAmmmmmmAaAk..',
      '..kkAAmAAAAmAAkk..',
      '....kmm.kk.mm k...'.replace(' ', ''),
      '....kk...mm...kk..',
      '..........mm......',
      '..................',
      '..................',
      '..................'
    ], 18),
    P([
      '..kk............kk..',
      '.kAk............kAk.',
      '.kAAk..........kAAk.',
      '.kaAAk........kAAak.',
      '..kaAAk......kAAak..',
      '...kaAAkkkkkkAAak...',
      '....kAAAAAAAAAAk....',
      '...kAAeAAAAAAeAAk...',
      '..kAAweAAAAAAewAAk..',
      '..kAAAwAAAAAAwAAAk..',
      '...kAAAAAAAAAAAAk...',
      '..kAAaAAAAAAAAaAAk..',
      '.kAAaaAAAAAAAAaaAAk.',
      '.kAaaa..AAAA..aaaAk.',
      '..kkk....kk....kkk..'.slice(0, 18),
      '..................',
      '..................',
      '..................'
    ], 18),
    P([
      '........kk........',
      '.......kAAk.......',
      '......kAyyAk......',
      '.....kAAyyAAk.....',
      '..kkAAeAAAAeAAkk..',
      '.kBBAAAwwAAABBk..',
      'kBBBAAAAAAAAAABBK'.slice(0, 18),
      'kBaaaBBBBBBaaaBBk'.slice(0, 18),
      'kBaaaAAAAAAAAaaBk.',
      '.kBAAaAAAAAAaAAk..',
      '..kAAAmmmmmmAAk...',
      '...kAAAAAAAAAAk...',
      '....kAAAAAAAAk....',
      '.....kAAAAAAk.....',
      '......kAAkAAk.....',
      '......kmm.kk......',
      '..................',
      '..................'
    ], 18),
    P([
      '..kk............kk..',
      '.kAkk..........kkAk.',
      '.kAAkk........kkAAk.',
      '..kAAkkkkkkkkkkAAk..',
      '...kAAAAAAAAAAAAk...',
      '..kAAeAAAAAAAAeAAk..',
      '.kAAweewAAAAeewAAk..',
      '.kAAAwwAAAAAAwwAAAk.',
      '.kAAAAAAAAAAAAAAAAk.',
      '.kAAmmmmmmmmmmmmAAk.',
      '.kAAwwwwwwwwwwwwAAk.',
      '..kAwwAwwAwwAwwAk...',
      '...kk.kk.kk.kk.kk...',
      '..................',
      '..................',
      '..................',
      '..................',
      '..................'
    ], 18),
    P([
      '..kk............kk..',
      '.kAAk..........kAAk.',
      '.kABkk........kkBAk.',
      '..kAAkkkkkkkkkkAAk..',
      '...kAAAAAAAAAAAAk...',
      '..kAAeAAAAAAAAeAAk..',
      '.kAAweewAAAAeewAAk..',
      '.kAAAwwAAAAAAwwAAAk.',
      '..kAAAAAAAAAAAAAAk..',
      '..kAAmmmmmmmmmmAAk..',
      '.kAAAAAAAAAAAAAAAAk.',
      '.kAAaaAAAAAAAAaaAAk.',
      '..kaa..AAAAAAAA..aak',
      '...k....AAAA......k.',
      '........kkkk........',
      '..................',
      '..................',
      '..................'
    ], 18)
  ];
  // 异兽配色：A 主色 / a 暗部 / B 亮部 / e 眼 / m 角爪 / w 牙
  var BEAST_PAL = [
    { A: '#e2e8f0', a: '#64748b', B: '#ffffff', e: '#dc2626', m: '#fbbf24', w: '#fef08a' },
    { A: '#86efac', a: '#166534', B: '#bbf7d0', e: '#f87171', m: '#a16207', w: '#fde68a' },
    { A: '#c084fc', a: '#6b21a8', B: '#e9d5ff', e: '#facc15', m: '#f0abfc', w: '#ffffff' },
    { A: '#fb923c', a: '#9a3412', B: '#fed7aa', e: '#fef08a', m: '#dc2626', w: '#fde047' },
    { A: '#f87171', a: '#7f1d1d', B: '#fca5a5', e: '#facc15', m: '#fbbf24', w: '#ffffff' },
    { A: '#60a5fa', a: '#1e3a8a', B: '#bfdbfe', e: '#fde047', m: '#fbbf24', w: '#ffffff' }
  ];
  var BEAST_NAMES = ['鹿蜀', '狸力', '九尾狐', '毕方', '饕餮', '烛龙'];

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
      : (/^beast\d+$/.test(kind) ? BEAST_ROWS[Math.max(0, Math.min(5, parseInt(kind.slice(5), 10) || 0))]
        : null) || FOE_C;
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

  // v13：异兽绘制。act=0 待机 / 1 蓄力 / 2 攻击，按动作替换色位做「亮起来」的帧。
  // 攻击帧额外画张开的爪翼/獠牙像素，保证每只怪的攻击动作都不一样。
  function drawBeast(ctx, idx, cx, cy, scale, t, opt) {
    opt = opt || {};
    idx = Math.max(0, Math.min(BEAST_ROWS.length - 1, idx | 0));
    var rows = BEAST_ROWS[idx];
    var base = BEAST_PAL[idx];
    var pal = { A: base.A, a: base.a, B: base.B, e: base.e, m: base.m, w: base.w };
    var act = opt.act || 0;
    if (opt.flash) { pal.A = pal.B = pal.w = '#ffffff'; pal.a = '#fecaca'; }
    else if (act === 2) {
      // 攻击瞬间全身提亮一档，眼睛变白，獠牙闪金
      pal.a = base.B; pal.A = base.B; pal.e = '#ffffff'; pal.m = '#fde047';
    } else if (act === 1) {
      pal.a = base.m; pal.e = '#fef08a';
    }
    var breathe = 1 + Math.sin((t || 0) * 3.6 + idx) * 0.045;
    var shakeX = act === 2 ? Math.sin((t || 0) * 55) * 1.6 : 0;
    draw(ctx, 'beast' + idx, cx + shakeX, cy, scale * breathe, {
      alpha: opt.alpha, palette: pal, flash: false
    });
    // 攻击姿态的像素特效：按异兽不同画法（尖角冲撞 / 利爪横扫 / 狐火 / 火焰 / 咬击 / 电光）
    if (act > 0 && !opt.flash) drawBeastAttack(ctx, idx, cx, cy, scale, t, act);
  }

  function drawBeastAttack(ctx, idx, cx, cy, s, t, act) {
    ctx.save();
    var pulse = act === 2 ? 1 : 0.45 + Math.sin(t * 14) * 0.2;
    ctx.globalAlpha = pulse;
    if (idx === 0) { // 鹿蜀：低头冲撞，前方两道白色速度线
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(cx - s * 3, cy - s * 2, s * 2.4, Math.max(1, s * 0.22));
      ctx.fillRect(cx - s * 3.4, cy + s * 1.2, s * 2.2, Math.max(1, s * 0.18));
    } else if (idx === 1) { // 狸力：地面震击，三道土黄弧线
      ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = Math.max(1, s * 0.2);
      for (var i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(cx + i * s * 3, cy + s * 5, s * 1.8, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    } else if (idx === 2) { // 九尾狐：狐火三连星
      ctx.fillStyle = '#e9d5ff';
      for (var f = -1; f <= 1; f++) {
        var fx = cx + f * s * 4, fy = cy + s * 6 + Math.sin(t * 9 + f) * s;
        ctx.fillRect(Math.round(fx - s * 0.5), Math.round(fy - s * 0.5), s, s);
      }
    } else if (idx === 3) { // 毕方：向下喷火柱
      ctx.fillStyle = '#fb923c';
      for (var h = 0; h < 5; h++) {
        ctx.fillRect(Math.round(cx - s * (1.6 - h * 0.25)), Math.round(cy + s * (4 + h)),
          Math.round(s * (3.2 - h * 0.5)), Math.max(1, Math.round(s * 0.7)));
      }
    } else if (idx === 4) { // 饕餮：大嘴咬合，上下獠牙
      ctx.fillStyle = '#fde047';
      ctx.fillRect(Math.round(cx - s * 3), Math.round(cy + s * 3), Math.round(s * 6), Math.max(1, Math.round(s * 0.5)));
      ctx.fillRect(Math.round(cx - s * 2), Math.round(cy + s * 4), Math.round(s), Math.round(s * 1.2));
      ctx.fillRect(Math.round(cx + s), Math.round(cy + s * 4), Math.round(s), Math.round(s * 1.2));
    } else { // 烛龙：雷电弧光
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = Math.max(1, s * 0.22);
      ctx.beginPath();
      ctx.moveTo(cx - s * 4, cy - s * 3); ctx.lineTo(cx - s, cy - s * 5);
      ctx.lineTo(cx + s, cy - s * 2); ctx.lineTo(cx + s * 4, cy - s * 4);
      ctx.stroke();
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

  TS.PixelArt = {
    draw: draw, flame: flame, drawPet: drawPet, petPalette: petPalette,
    drawBeast: drawBeast, beastPalette: function (i) { return BEAST_PAL[i] || BEAST_PAL[0]; },
    beastName: function (i) { return BEAST_NAMES[i] || BEAST_NAMES[0]; },
    PAL: PAL, SHIP: SHIP, FOE_A: FOE_A, FOE_B: FOE_B, FOE_C: FOE_C,
    FOE_SEQ: FOE_SEQ, FOE_BOSS: FOE_BOSS, BEAST_ROWS: BEAST_ROWS,
    BEAST_NAMES: BEAST_NAMES, PET_ROWS: PET_ROWS,
    PET_COLOR: PET_COLOR, PET_DARK: PET_DARK, PET_LIGHT: PET_LIGHT
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
