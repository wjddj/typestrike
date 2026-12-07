/**
 * 字弹突击 - 程序化视觉资源（零外部图片，全部内联 SVG）
 * 宠物按《山海经》取材：鹿蜀 / 狸力 / 九尾狐 / 毕方 / 饕餮 / 烛龙
 * 来源：用户 2026-12-03 需求「宠物蛋图、宠物图、食物技能小图标」
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  // 品质色，与 data.js QUALITY 顺序一致
  var QC = ['#c3cbd8', '#4ade80', '#60a5fa', '#c084fc', '#fbbf24', '#ff5a5a'];
  // 品质暗色（身体填充）
  var QD = ['#2a3145', '#123a26', '#122c4a', '#2c1642', '#3a2a08', '#3a1010'];

  function wrap(inner, cls) {
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" class="ts-svg ' +
      (cls || '') + '" aria-hidden="true">' + inner + '</svg>';
  }

  // ---------- 宠物蛋 ----------
  function eggSvg(q) {
    q = Math.max(0, Math.min(5, q | 0));
    var c = QC[q];
    var crack = q >= 2
      ? '<path d="M41 40 l7 9 -6 6 8 8" stroke="' + c + '" stroke-width="2.2" fill="none" stroke-linejoin="round" opacity=".9"/>'
      : '';
    var spots = '<circle cx="58" cy="54" r="4" fill="' + c + '" opacity=".5"/>' +
      '<circle cx="45" cy="70" r="3" fill="' + c + '" opacity=".4"/>' +
      '<circle cx="60" cy="73" r="2" fill="' + c + '" opacity=".35"/>';
    var rune = q >= 4 ? '<path d="M50 30 l4 8 8 1 -6 6 2 8 -8 -4 -8 4 2 -8 -6 -6 8 -1z" fill="' + c + '" opacity=".55"/>' : '';
    return wrap(
      '<circle cx="50" cy="56" r="44" fill="' + c + '" opacity=".13"/>' +
      '<ellipse cx="50" cy="57" rx="29" ry="37" fill="' + D(QD[q]) + '" stroke="' + c + '" stroke-width="2.5"/>' +
      '<ellipse cx="50" cy="57" rx="23" ry="30" fill="' + c + '" opacity=".28"/>' +
      spots + crack + rune +
      '<ellipse cx="41" cy="39" rx="7" ry="11" fill="#fff" opacity=".35" transform="rotate(-20 41 39)"/>' +
      '<path d="M50 20 q11 6 15 17" stroke="#fff" stroke-width="1.4" fill="none" opacity=".3"/>' +
      '<ellipse cx="50" cy="95" rx="22" ry="4" fill="' + c + '" opacity=".22"/>'
    , 'ts-svg-egg');
  }

  function D(hex) { return hex; }

  // ---------- 山海经宠物 ----------
  // 通用：底座光晕 + 眼睛
  function base(c) {
    return '<ellipse cx="50" cy="90" rx="30" ry="5" fill="' + c + '" opacity=".22"/>' +
      '<circle cx="50" cy="52" r="40" fill="' + c + '" opacity=".08"/>';
  }

  function eye(x, y, r) {
    r = r || 2;
    return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="#0a0e27"/>' +
      '<circle cx="' + (x - 0.6) + '" cy="' + (y - 0.8) + '" r="' + (r * 0.45) + '" fill="#fff"/>';
  }

  // 0 鹿蜀：马身虎纹，白首（《南山经》）
  function lushu(c) {
    return base(c) +
      '<rect x="34" y="70" width="7" height="16" rx="3.5" fill="#8f9bb0"/>' +
      '<rect x="56" y="70" width="7" height="16" rx="3.5" fill="#8f9bb0"/>' +
      '<path d="M26 58 q-13 1 -13 13 q0 6 5 8" stroke="' + c + '" stroke-width="4" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="49" cy="60" rx="26" ry="15" fill="#e7edf7" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M64 56 q10 -11 6 -22" stroke="#e7edf7" stroke-width="11" fill="none" stroke-linecap="round"/>' +
      '<path d="M64 56 q10 -11 6 -22" stroke="' + c + '" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>' +
      '<circle cx="70" cy="31" r="10" fill="#f6f9ff" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M66 23 l-3 -9 8 5z" fill="' + c + '"/><path d="M74 23 l4 -8 3 9z" fill="' + c + '"/>' +
      '<path d="M62 22 q4 -6 10 -5" stroke="' + c + '" stroke-width="2.4" fill="none" opacity=".8"/>' +
      eye(74, 30, 2.2) +
      '<path d="M32 52 q4 -4 8 0" stroke="' + c + '" stroke-width="2" fill="none" opacity=".55"/>' +
      '<path d="M40 56 q4 -4 8 0" stroke="' + c + '" stroke-width="2" fill="none" opacity=".55"/>' +
      '<path d="M48 60 q4 -4 8 0" stroke="' + c + '" stroke-width="2" fill="none" opacity=".55"/>';
  }

  // 1 狸力：猪形鸟足，其音如吠（《南山经》）
  function lili(c) {
    return base(c) +
      '<path d="M32 74 l-4 12 M40 74 l2 12 M58 74 l-2 12 M66 74 l4 12" stroke="#cbe8b0" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M24 62 q-6 6 -2 12" stroke="' + c + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="50" cy="60" rx="27" ry="17" fill="#cde9b4" stroke="' + c + '" stroke-width="2"/>' +
      '<circle cx="50" cy="42" r="17" fill="#dbf2c6" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M36 28 l-5 -9 11 4z" fill="' + c + '"/><path d="M64 28 l5 -9 -11 4z" fill="' + c + '"/>' +
      '<ellipse cx="50" cy="49" rx="10" ry="7" fill="' + c + '" opacity=".28"/>' +
      '<circle cx="46" cy="48" r="2" fill="' + c + '"/><circle cx="54" cy="48" r="2" fill="' + c + '"/>' +
      eye(43, 39, 2.2) + eye(57, 39, 2.2) +
      '<path d="M36 52 l-5 5 M64 52 l5 5" stroke="#fff" stroke-width="3" stroke-linecap="round"/>';
  }

  // 2 九尾狐：青丘之山，其状如狐而九尾（《南山经》）
  function jiuwei(c) {
    var tails = '';
    for (var i = 0; i < 4; i++) {
      var a = -30 + i * 22;
      tails += '<path d="M32 58 q-20 ' + (-6 + i * 6) + ' -24 ' + (-18 + i * 9) + '" stroke="' + c +
        '" stroke-width="' + (7 - i * 0.6) + '" fill="none" stroke-linecap="round" opacity="' + (0.85 - i * 0.12) + '"/>';
    }
    return base(c) + tails +
      '<rect x="38" y="70" width="6" height="15" rx="3" fill="#16324f"/>' +
      '<rect x="56" y="70" width="6" height="15" rx="3" fill="#16324f"/>' +
      '<ellipse cx="52" cy="61" rx="23" ry="14" fill="#bfe0ff" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M62 54 q9 -8 7 -18" stroke="#bfe0ff" stroke-width="10" fill="none" stroke-linecap="round"/>' +
      '<circle cx="71" cy="30" r="10" fill="#d6ecff" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M64 23 l-4 -10 9 6z" fill="' + c + '"/><path d="M78 23 l4 -10 -9 6z" fill="' + c + '"/>' +
      '<path d="M66 36 q5 3 10 0" stroke="' + c + '" stroke-width="1.8" fill="none"/>' +
      eye(67, 29, 2.2) + eye(75, 29, 2.2) +
      '<path d="M69 33 l1.5 2 1.5 -2" fill="' + c + '"/>';
  }

  // 3 毕方：一足鸟，赤文青质（《西山经》）
  function bifang(c) {
    return base(c) +
      '<path d="M46 76 l-2 12 M46 76 l6 10" stroke="#f0a35e" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M60 52 q22 -16 32 2 q-16 14 -32 6z" fill="' + c + '" opacity=".85"/>' +
      '<path d="M62 54 q18 -10 26 2" stroke="#fff" stroke-width="1.4" fill="none" opacity=".6"/>' +
      '<ellipse cx="48" cy="60" rx="20" ry="15" fill="#7c5cf0" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M40 60 q-16 -4 -22 -14 q14 0 24 8z" fill="#f0a35e" opacity=".9"/>' +
      '<circle cx="58" cy="38" r="11" fill="#9b7cf7" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M66 34 l14 4 -14 5z" fill="#fbbf24"/>' +
      '<path d="M56 27 q4 -10 10 -6 q-2 6 -6 8z" fill="#f0a35e"/>' +
      eye(61, 36, 2.2) +
      '<path d="M52 68 q6 4 12 0" stroke="#f0a35e" stroke-width="2" fill="none" opacity=".8"/>';
  }

  // 4 饕餮：有首无身，食人未咽（《北山经》）
  function taotie(c) {
    return base(c) +
      '<path d="M30 34 q-8 -14 2 -18 q6 4 8 12z" fill="' + c + '"/>' +
      '<path d="M70 34 q8 -14 -2 -18 q-6 4 -8 12z" fill="' + c + '"/>' +
      '<circle cx="50" cy="52" r="29" fill="#4a2a08" stroke="' + c + '" stroke-width="2.5"/>' +
      '<path d="M31 42 q19 -12 38 0" stroke="' + c + '" stroke-width="2" fill="none" opacity=".7"/>' +
      '<circle cx="39" cy="49" r="7" fill="#fff" opacity=".92"/><circle cx="61" cy="49" r="7" fill="#fff" opacity=".92"/>' +
      '<circle cx="40" cy="50" r="3.4" fill="#0a0e27"/><circle cx="60" cy="50" r="3.4" fill="#0a0e27"/>' +
      '<path d="M30 66 q20 16 40 0 q-20 22 -40 0z" fill="#1a0d02" stroke="' + c + '" stroke-width="2"/>' +
      '<path d="M35 68 l4 8 3 -8 M46 71 l4 8 4 -8 M58 71 l3 8 4 -8" fill="#fff" opacity=".9"/>' +
      '<path d="M40 36 q10 -5 20 0" stroke="' + c + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
  }

  // 5 烛龙：人面龙身，视为昼瞑为夜（《大荒北经》）
  function zhulong(c) {
    return base(c) +
      '<path d="M26 84 q4 -26 24 -24 q22 2 20 -16" stroke="#7f1d1d" stroke-width="13" fill="none" stroke-linecap="round"/>' +
      '<path d="M26 84 q4 -26 24 -24 q22 2 20 -16" stroke="' + c + '" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85" stroke-dasharray="3 6"/>' +
      '<path d="M18 78 q-10 -4 -12 -14 q12 2 16 10z" fill="' + c + '" opacity=".7"/>' +
      '<circle cx="58" cy="30" r="19" fill="#f0d6c0" stroke="' + c + '" stroke-width="2.5"/>' +
      '<path d="M44 16 q-4 -14 6 -14 q4 6 2 14z" fill="' + c + '"/>' +
      '<path d="M72 16 q4 -14 -6 -14 q-4 6 -2 14z" fill="' + c + '"/>' +
      '<path d="M43 26 q7 -4 14 0" stroke="#7f1d1d" stroke-width="2.4" fill="none"/>' +
      eye(51, 29, 2.6) + eye(65, 29, 2.6) +
      '<path d="M55 39 q4 4 8 0" stroke="#7f1d1d" stroke-width="2" fill="none" stroke-linecap="round"/>' +
      '<path d="M46 44 q-6 8 -14 10 M70 44 q6 8 14 10" stroke="' + c + '" stroke-width="1.6" fill="none" opacity=".7"/>';
  }

  var PET_NAME = ['鹿蜀', '狸力', '九尾狐', '毕方', '饕餮', '烛龙'];
  var PET_DESC = [
    '白首虎纹，佩之宜子孙',
    '猪形鸟足，其音如吠',
    '青丘之狐，其尾有九',
    '一足赤文，见则其邑有火',
    '有首无身，食人未咽',
    '人面龙身，视为昼瞑为夜'
  ];

  // v12：宠物页图标也换成像素风。与战斗场景共用 PixelArt 的 16x16 网格，
  // 每格渲染成一个 crispEdges 的 rect，避免矢量圆脸和战斗里像素宠对不上。
  function pixelPetSvg(q) {
    var PA = TS.PixelArt;
    if (!PA || !PA.PET_ROWS || !PA.PET_ROWS[q]) return null;
    var pal = PA.petPalette(q);
    var cell = 6, off = 2;
    var rects = '';
    PA.PET_ROWS[q].forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        var col = pal[row.charAt(x)] || PA.PAL[row.charAt(x)];
        if (!col) continue;
        rects += '<rect x="' + (off + x * cell) + '" y="' + (off + y * cell) +
          '" width="' + cell + '" height="' + cell + '" fill="' + col + '"/>';
      }
    });
    return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" ' +
      'class="ts-svg ts-svg-pet ts-pixel-pet" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="0" y="0" width="100" height="100" fill="' + pal.a + '" opacity=".14"/>' + rects + '</svg>';
  }

  function petSvg(q) {
    q = Math.max(0, Math.min(5, q | 0));
    var pixel = pixelPetSvg(q);
    if (pixel) return pixel;
    // 老环境（未加载 pixel-art.js）回退到原来的矢量造型
    var c = QC[q];
    var inner = [lushu, lili, jiuwei, bifang, taotie, zhulong][q](c);
    return wrap(inner, 'ts-svg-pet');
  }

  // ---------- 小图标（24x24） ----------
  var ICON = {
    food: '<path d="M7 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm10 8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="#f87171"/><path d="M9 9l6 6" stroke="#fda4af" stroke-width="3" stroke-linecap="round"/>',
    herb: '<path d="M12 21V9" stroke="#4ade80" stroke-width="2" stroke-linecap="round"/><path d="M12 11c-5 0-7-3-7-7 5 0 7 3 7 7z" fill="#22c55e"/><path d="M12 14c4 0 6-3 6-6-4 0-6 3-6 6z" fill="#4ade80"/>',
    book: '<rect x="4" y="4" width="16" height="16" rx="2" fill="#60a5fa"/><path d="M8 9h8M8 13h8M8 17h5" stroke="#0a0e27" stroke-width="1.8" stroke-linecap="round"/>',
    coin: '<circle cx="12" cy="12" r="9" fill="#fbbf24"/><circle cx="12" cy="12" r="9" fill="none" stroke="#b45309" stroke-width="1.4"/><text x="12" y="16" font-size="9" text-anchor="middle" fill="#7c2d12" font-weight="700">¥</text>',
    stamina: '<path d="M13 2L5 13h6l-1 9 8-11h-6z" fill="#22d3ee"/>',
    card: '<rect x="3" y="6" width="18" height="12" rx="2.5" fill="#e879f9"/><text x="12" y="15" font-size="8" text-anchor="middle" fill="#2e1065" font-weight="800">x2</text>',
    sword: '<path d="M4 20l9-9 4 4-9 9z" fill="#94a3b8"/><path d="M14 4l6 6-4 1-3-3z" fill="#cbd5e1"/>',
    armor: '<path d="M12 3l8 3v7c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="#60a5fa" stroke="#1e3a8a" stroke-width="1.2"/>',
    ring: '<circle cx="12" cy="14" r="6" fill="none" stroke="#fbbf24" stroke-width="3"/><circle cx="12" cy="6" r="2.4" fill="#fde68a"/>',
    fire: '<path d="M12 22c4 0 7-3 7-7 0-5-5-7-4-13-4 2-5 6-5 8-1-1-2-3-2-4-2 2-3 5-3 9 0 4 3 7 7 7z" fill="#f97316"/><path d="M12 20c1.8 0 3-1.4 3-3 0-2-2-3-2-6-2 2-4 4-4 6 0 1.6 1.2 3 3 3z" fill="#fde047"/>',
    ice: '<g stroke="#7dd3fc" stroke-width="2" stroke-linecap="round"><path d="M12 3v18M4 7l16 10M20 7L4 17"/></g><circle cx="12" cy="12" r="2.6" fill="#e0f2fe"/>',
    thunder: '<path d="M14 2L5 13h6l-2 9 10-12h-6z" fill="#facc15" stroke="#a16207" stroke-width="1"/>',
    wind: '<g stroke="#5eead4" stroke-width="2.2" fill="none" stroke-linecap="round"><path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 13h14a3 3 0 1 1-3 3"/><path d="M3 18h8"/></g>',
    heal: '<rect x="9" y="3" width="6" height="18" rx="1.5" fill="#4ade80"/><rect x="3" y="9" width="18" height="6" rx="1.5" fill="#4ade80"/>',
    shield: '<path d="M12 2l8 3v7c0 5.5-4 8.5-8 10-4-1.5-8-4.5-8-10V5z" fill="#38bdf8" opacity=".85"/><path d="M8 12l3 3 5-6" stroke="#0a0e27" stroke-width="2" fill="none" stroke-linecap="round"/>',
    crit: '<path d="M12 2l2.8 6.2 6.7.7-5 4.5 1.4 6.6L12 16.8 6.1 20l1.4-6.6-5-4.5 6.7-.7z" fill="#fbbf24"/>',
    combo: '<path d="M4 14l6-6 4 4 6-6" stroke="#fb923c" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 6h5v5" stroke="#fb923c" stroke-width="2.4" fill="none" stroke-linecap="round"/>',
    egg: '<ellipse cx="12" cy="13" rx="7" ry="9" fill="#4ade80" opacity=".85"/><ellipse cx="9.5" cy="9" rx="2" ry="3" fill="#fff" opacity=".4"/>',
    chest: '<rect x="3" y="9" width="18" height="11" rx="2" fill="#a16207"/><path d="M3 10c0-3 3-6 9-6s9 3 9 6z" fill="#fbbf24"/><rect x="10.5" y="12" width="3" height="5" rx="1" fill="#fde68a"/>',
    pet: '<circle cx="12" cy="14" r="6" fill="#c084fc"/><path d="M7 8l-2-4 5 2M17 8l2-4-5 2" fill="#c084fc"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2" fill="#94a3b8"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="#cbd5e1" stroke-width="2" fill="none"/>'
  };

  // 技能 id → 图标名
  var SKILL_ICON = {
    fire: 'fire', flame: 'fire', ice: 'ice', frost: 'ice',
    thunder: 'thunder', chain: 'thunder', wind: 'wind', heal: 'heal',
    shield: 'shield', thorn: 'shield', crit: 'crit', combo: 'combo',
    pierce: 'sword', seek: 'crit', poison: 'herb', vamp: 'heal',
    gold: 'coin', power: 'sword', guard: 'shield', swift: 'wind'
  };

  function iconSvg(name, cls) {
    var body = ICON[name] || ICON.crit;
    return '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" class="ts-ico ' +
      (cls || '') + '" aria-hidden="true">' + body + '</svg>';
  }

  function skillIcon(skillId) {
    var raw = String(skillId || '');
    var key = raw.split('_').pop();
    var n = SKILL_ICON[key] || SKILL_ICON[raw] || 'crit';
    return iconSvg(n);
  }

  // 装备图标：按部位
  function gearIcon(partKey) {
    if (partKey === 'armor') return iconSvg('armor');
    if (partKey === 'trinket') return iconSvg('ring');
    return iconSvg('sword');
  }

  // 宝箱：闭合 / 打开
  function chestSvg(open) {
    var lid = open
      ? '<g transform="rotate(-32 50 46)"><path d="M22 46 q0 -18 28 -18 q28 0 28 18z" fill="#fbbf24" stroke="#92400e" stroke-width="2"/><rect x="46" y="30" width="8" height="10" rx="2" fill="#fde68a"/></g>'
      : '<path d="M22 46 q0 -18 28 -18 q28 0 28 18z" fill="#fbbf24" stroke="#92400e" stroke-width="2"/>' +
        '<rect x="46" y="32" width="8" height="12" rx="2" fill="#fde68a"/>';
    var glow = open
      ? '<path d="M32 48 q18 -74 36 0z" fill="#fde047" opacity=".55"/>' +
        '<circle cx="50" cy="16" r="7" fill="#fff" opacity=".8"/>'
      : '';
    return wrap(
      glow +
      '<path d="M20 46h60v36a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4z" fill="#a16207" stroke="#78350f" stroke-width="2"/>' +
      '<rect x="20" y="52" width="60" height="7" fill="#fbbf24" opacity=".9"/>' +
      '<rect x="44" y="56" width="12" height="14" rx="2" fill="#fde68a" stroke="#92400e" stroke-width="1.5"/>' +
      '<circle cx="50" cy="63" r="2.4" fill="#78350f"/>' +
      lid, 'ts-svg-chest');
  }

  // ---------- 关卡卡片场景图（v6，用「章节色调 + 地形剪影」区分关卡）----------
  // 用户要求：关卡选择做成图册式卡片，且「界面颜色不都一个色调」，
  // 所以每章一套天空/地形配色，每关再叠一点色相偏移，一屏看过去不会一片蓝。
  var STAGE_SCENE = {
    1: { sky: ['#071a33', '#0e3a5c'], land: ['#16405e', '#0a1c2e'], accent: '#22d3ee', kind: 'mountain' },
    2: { sky: ['#2a0b33', '#5b1550'], land: ['#6d1f5c', '#2a0a26'], accent: '#e879f9', kind: 'hill' },
    3: { sky: ['#1a0b38', '#3b1570'], land: ['#4a1d84', '#1c0a34'], accent: '#c084fc', kind: 'spire' },
    4: { sky: ['#061b2e', '#0f3b52'], land: ['#14506b', '#06202e'], accent: '#60a5fa', kind: 'city' },
    5: { sky: ['#2b1a05', '#6b3a0a'], land: ['#8a4a0d', '#301a04'], accent: '#fbbf24', kind: 'pagoda' },
    6: { sky: ['#2d1205', '#7a2f0a'], land: ['#9a4409', '#331405'], accent: '#fb923c', kind: 'dune' },
    7: { sky: ['#06210f', '#0e4a24'], land: ['#12603a', '#052312'], accent: '#4ade80', kind: 'forest' }
  };

  function stageShapes(kind, land, accent) {
    var a = land[0], b = land[1];
    if (kind === 'mountain') {
      return '<path d="M0 100 L26 52 L44 78 L64 40 L100 92 L100 130 L0 130Z" fill="' + a + '"/>' +
        '<path d="M0 112 L30 76 L52 100 L74 72 L100 104 L100 130 L0 130Z" fill="' + b + '"/>' +
        '<path d="M60 40 l4 -8 4 8z" fill="' + accent + '" opacity=".85"/>';
    }
    if (kind === 'hill') {
      return '<path d="M0 104 q22 -26 46 -4 q26 24 54 -6 v36 H0z" fill="' + a + '"/>' +
        '<path d="M0 118 q30 -18 58 2 q24 16 42 2 v10 H0z" fill="' + b + '"/>' +
        '<circle cx="24" cy="92" r="3" fill="' + accent + '" opacity=".7"/>';
    }
    if (kind === 'spire') {
      return '<path d="M8 130 L20 54 L32 130Z" fill="' + a + '"/>' +
        '<path d="M40 130 L52 34 L64 130Z" fill="' + b + '"/>' +
        '<path d="M70 130 L82 62 L94 130Z" fill="' + a + '"/>' +
        '<path d="M52 34 l-5 74 5 22 5 -22z" fill="' + accent + '" opacity=".35"/>' +
        '<circle cx="52" cy="26" r="4" fill="' + accent + '"/>';
    }
    if (kind === 'city') {
      return '<rect x="4" y="82" width="18" height="48" fill="' + a + '"/>' +
        '<rect x="26" y="62" width="16" height="68" fill="' + b + '"/>' +
        '<rect x="46" y="92" width="22" height="38" fill="' + a + '"/>' +
        '<rect x="72" y="70" width="16" height="60" fill="' + b + '"/>' +
        '<rect x="88" y="96" width="12" height="34" fill="' + a + '"/>' +
        '<g fill="' + accent + '" opacity=".7"><rect x="30" y="70" width="3" height="4"/><rect x="36" y="70" width="3" height="4"/>' +
        '<rect x="30" y="80" width="3" height="4"/><rect x="76" y="78" width="3" height="4"/><rect x="82" y="78" width="3" height="4"/></g>';
    }
    if (kind === 'pagoda') {
      return '<g fill="' + a + '"><path d="M20 130 h60 v-30 H20z"/><path d="M14 100 h72 l-10 -12 H24z"/></g>' +
        '<g fill="' + b + '"><path d="M28 88 h44 v-18 H28z"/><path d="M22 70 h56 l-9 -12 H31z"/></g>' +
        '<g fill="' + a + '"><path d="M36 58 h28 v-14 H36z"/><path d="M30 44 h40 l-8 -12 H38z"/></g>' +
        '<path d="M50 32 v-12" stroke="' + accent + '" stroke-width="2"/>' +
        '<circle cx="50" cy="18" r="3.4" fill="' + accent + '"/>';
    }
    if (kind === 'dune') {
      return '<path d="M0 96 q30 -18 58 4 q22 12 42 -2 v32 H0z" fill="' + a + '"/>' +
        '<path d="M0 114 q34 -14 62 6 q20 10 38 0 v10 H0z" fill="' + b + '"/>' +
        '<circle cx="72" cy="52" r="12" fill="' + accent + '" opacity=".28"/>' +
        '<circle cx="72" cy="52" r="7" fill="' + accent + '" opacity=".7"/>';
    }
    // forest
    return '<g fill="' + a + '"><path d="M10 130 l8 -34 8 34z"/><path d="M34 130 l10 -44 10 44z"/><path d="M62 130 l9 -30 9 30z"/></g>' +
      '<g fill="' + b + '"><path d="M0 130 l12 -22 12 22z"/><path d="M46 130 l11 -26 11 26z"/><path d="M78 130 l10 -24 10 24z"/></g>' +
      '<circle cx="78" cy="34" r="9" fill="' + accent + '" opacity=".55"/>';
  }

  // chId 章节、lv 关卡序号(0 起)、opt.gray 未解锁时压灰
  function stageSvg(chId, lv, opt) {
    opt = opt || {};
    var sc = STAGE_SCENE[chId] || STAGE_SCENE[1];
    var shift = ((lv || 0) * 16) - 32; // 同章节内每关错开一点色相
    var stars = '';
    for (var i = 0; i < 5; i++) {
      var sx = 8 + i * 19, sy = 10 + (i % 3) * 9;
      stars += '<circle cx="' + sx + '" cy="' + sy + '" r="' + (i % 2 ? 1 : 1.5) + '" fill="#dbeafe" opacity="' + (i % 2 ? 0.5 : 0.8) + '"/>';
    }
    var moon = '<circle cx="74" cy="26" r="13" fill="' + sc.accent + '" opacity=".18"/>' +
      '<circle cx="74" cy="26" r="8" fill="' + sc.accent + '" opacity=".85"/>';
    var inner =
      '<defs><linearGradient id="sg' + chId + lv + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="' + sc.sky[0] + '"/><stop offset="1" stop-color="' + sc.sky[1] + '"/>' +
      '</linearGradient></defs>' +
      '<rect width="100" height="130" fill="url(#sg' + chId + lv + ')"/>' +
      '<g style="filter:hue-rotate(' + shift + 'deg)">' + stars + moon +
      stageShapes(sc.kind, sc.land, sc.accent) + '</g>';
    return '<svg viewBox="0 0 100 130" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ' +
      'class="ts-stage-svg" aria-hidden="true">' + inner + '</svg>';
  }

  TS.Assets = {
    QCOLOR: QC,
    PET_NAME: PET_NAME,
    PET_DESC: PET_DESC,
    eggSvg: eggSvg,
    petSvg: petSvg,
    petName: function (q) { return PET_NAME[q] || PET_NAME[0]; },
    petDesc: function (q) { return PET_DESC[q] || ''; },
    iconSvg: iconSvg,
    skillIcon: skillIcon,
    gearIcon: gearIcon,
    chestSvg: chestSvg,
    stageSvg: stageSvg,
    STAGE_SCENE: STAGE_SCENE
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
