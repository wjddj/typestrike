/**
 * 字弹突击 - 核心游戏引擎
 * 纯 Canvas + JS，零依赖。包含实体系统、碰撞、打击感特效、渲染循环。
 * 设计来源：文档/游戏策划案.md 第五节（打击感）与第四节（关卡难度）
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var CFG = TS.config;
  var T = CFG.TUNING;
  var B = CFG.BALANCE;

  // ---------- 工具函数 ----------
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)] || ''; }

  // ---------- 粒子 ----------
  function Particle(x, y, vx, vy, color, size, life) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.color = color; this.size = size; this.life = life; this.maxLife = life;
  }
  Particle.prototype.update = function (dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += 180 * dt; // 重力
    this.vx *= 0.98;
    this.life -= dt;
  };
  Particle.prototype.draw = function (ctx) {
    var a = clamp(this.life / this.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size * a, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  // ---------- 飘字 ----------
  function FloatText(x, y, text, color, size) {
    this.x = x; this.y = y; this.text = text;
    this.color = color || '#fff'; this.size = size || 18;
    this.life = 0.9; this.maxLife = 0.9;
    this.vy = -60;
  }
  FloatText.prototype.update = function (dt) {
    this.y += this.vy * dt;
    this.life -= dt;
  };
  FloatText.prototype.draw = function (ctx) {
    var a = clamp(this.life / this.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = this.color;
    ctx.font = 'bold ' + this.size + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 8;
    ctx.fillText(this.text, this.x, this.y);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };

  // ---------- 子弹（v15：开局直线慢弹，解锁后追踪快弹） ----------
  function Bullet(x, y, target, spread, homing, speed) {
    this.x = x; this.y = y;
    this.target = target || null;
    this.spread = spread || 0;    // v9：齐射侧翼偏移，让多发子弹散开
    this.dead = false;
    this.ang = -Math.PI / 2;      // 初始朝上
    this.homing = homing !== false; // v15：由玩家能力决定，默认保留旧语义
    this.speed = speed || T.bulletSpeed;
    this.trail = [];
  }
  Bullet.prototype.update = function (dt) {
    var sp = this.speed || T.bulletSpeed;
    var wantAng;
    if (this.homing && this.target && !this.target.dead) {
      var tx = this.target.x + this.spread;
      wantAng = Math.atan2(this.target.y - this.y, tx - this.x);
    } else {
      wantAng = -Math.PI / 2;
    }
    // 限制转向速率 → 形成弧线而不是瞬移对准
    var maxTurn = T.bulletTurnRate * dt;
    var diff = wantAng - this.ang;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (diff > maxTurn) diff = maxTurn;
    if (diff < -maxTurn) diff = -maxTurn;
    this.ang += diff;
    this.x += Math.cos(this.ang) * sp * dt;
    this.y += Math.sin(this.ang) * sp * dt;
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 5) this.trail.shift();
    if (this.y < -40 || this.x < -80 || this.x > 4000) this.dead = true;
  };
  Bullet.prototype.draw = function (ctx) {
    var c = Math.cos(this.ang), s = Math.sin(this.ang);
    // v15：直线弹是暗青细线，追踪弹是金色带弧线拖尾，一眼看出能力状态
    var trailCol = this.homing ? 'rgba(251,191,36,0.5)' : 'rgba(103,232,249,0.22)';
    var coreCol = this.homing ? '#fde68a' : '#a5f3fc';
    var glowCol = this.homing ? '#fbbf24' : '#22d3ee';
    // 拖尾（曲线轨迹）
    if (this.trail.length > 1) {
      ctx.save();
      ctx.strokeStyle = trailCol;
      ctx.lineWidth = this.homing ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(this.trail[0].x, this.trail[0].y);
      for (var i = 1; i < this.trail.length; i++) ctx.lineTo(this.trail[i].x, this.trail[i].y);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.strokeStyle = coreCol;
    ctx.lineWidth = this.homing ? 4 : 3;
    ctx.lineCap = 'round';
    ctx.shadowColor = glowCol;
    ctx.shadowBlur = this.homing ? 12 : 6;
    ctx.beginPath();
    ctx.moveTo(this.x - c * 8, this.y - s * 8);
    ctx.lineTo(this.x + c * 8, this.y + s * 8);
    ctx.stroke();
    ctx.restore();
  };

  // ---------- 字弹（输入模式：带字符，飞向匹配目标） ----------
  function CharBullet(text, x, y, target) {
    this.text = text; this.x = x; this.y = y;
    this.target = target || null;
    this.dead = false;
    this.life = 1.4;
    this.color = '#f0abfc';
  }
  CharBullet.prototype.update = function (dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }
    // 有目标则追踪，无目标则直飞向上
    var tx, ty;
    if (this.target && !this.target.dead) {
      tx = this.target.x; ty = this.target.y;
    } else {
      tx = this.x; ty = this.y - 200;
    }
    var dx = tx - this.x, dy = ty - this.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var sp = T.charBulletSpeed;
    this.x += (dx / d) * sp * dt;
    this.y += (dy / d) * sp * dt;
    if (this.y < -20) this.dead = true;
  };
  CharBullet.prototype.draw = function (ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(240,171,252,0.22)';
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(this.x, this.y, 13, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.text, this.x, this.y + 1);
    ctx.restore();
  };

  // ---------- 敌人（带字符的怪） ----------
  function Enemy(text, x, y, speed, color, shield, scale, opts) {
    opts = opts || {};
    this.text = text; this.x = x; this.y = y;
    this.speed = speed; this.color = color;
    this.baseSpeed = speed; this.baseX = x; this.moveT = 0; this.time = 0;
    this.shield = shield || 0; // 护盾层数，需打多次字符
    this.maxShield = shield || 0;
    this.scale = scale || 1;
    this.dead = false;
    this.flash = 0;       // 受击闪白
    this.knock = 0;       // 击退位移
    this.phase = Math.random() * Math.PI * 2;
    this.bulletHits = 0;
    this.uid = ++Enemy._uid;   // v10：目标栏排序用的稳定 id
    this.muzzle = 0;           // v10：开火枪口闪光计时
    this.kind = opts.kind || 'normal';       // normal / elite / boss
    // v13：山海经异兽。普通怪按 uid 轮换，精英/序列用九尾狐/毕方，Boss 固定烛龙。
    this.beast = opts.beast === undefined
      ? (this.kind === 'boss' ? 5 : (this.kind === 'elite' || this.kind === 'sequence'
        ? (this.uid % 2 ? 2 : 3) : (this.uid - 1) % 4))
      : opts.beast;
    this.act = 0;              // 攻击动作帧：0 待机 / 1 蓄力 / 2 攻击
    this.actT = 0;             // 动作计时（用于各自的位移）
    this.sequence = opts.sequence || null;   // 序列怪：字符数组
    this.seqIndex = 0;                        // 当前要求输入的序列位置
    this.wrongShield = 0;                     // 错序叠加的护盾
    this.chars = opts.chars || null;          // 堆叠怪：显示的字符块（含 boss）
    this.hitsToKill = opts.hitsToKill || T.normalHitsToKill;
    // v8：血量 / 防御 / 每发实际伤害（防御只减自动子弹，字弹无视）
    this.hp = opts.hp || this.hitsToKill * 10;
    this.maxHp = this.hp;
    this.def = opts.def || 0;
    this.damagePerShot = opts.damagePerShot || 10;
    this.damageTaken = 0;
    // 交战线字段保留兼容（调试/存档不再使用），v8 起敌人一出现即可被击中
    this.armY = (opts.armY === undefined ? undefined : opts.armY);
  }
  Enemy._uid = 0;

  // v13：每只异兽有自己的移动与攻击动作。
  // 0 鹿蜀冲撞（横向疾冲） 1 狸力踏地（下压） 2 九尾狐飘忽（蛇形）
  // 3 毕方悬停（上下浮） 4 饕餮横扑（大幅横移） 5 烛龙蜿蜒（S 形）
  var BEAST_MOTION = [
    function (e, dt) { e.x += Math.sin(e.moveT * 5) * 46 * dt; },
    function (e, dt) { e.y += (e.act === 2 ? 60 : Math.sin(e.moveT * 7) * 12) * dt; },
    function (e, dt) { e.x += Math.sin(e.moveT * 3.2) * 62 * dt; },
    function (e, dt) { e.y += Math.sin(e.moveT * 4.5) * 22 * dt; },
    function (e, dt) { e.x += Math.sin(e.moveT * 2.1) * 78 * dt; },
    function (e, dt) { e.x += Math.sin(e.moveT * 2.6) * 68 * dt; }
  ];
  Enemy.prototype.update = function (dt, time) {
    this.time = time;
    this.moveT += dt;
    var motion = BEAST_MOTION[this.beast] || BEAST_MOTION[0];
    motion(this, dt);
    if (this.x < 18) this.x = 18;
    if (this.x > 462) this.x = 462;
    // 攻击前摇：开火倒计时进入 0.45s 就抬爪/张口，给玩家可读的预警
    if (this.muzzle > 0) {
      this.act = 2;
      this.actT = 0.22;
      this.muzzle -= dt;
    } else if (this.actT > 0) {
      this.actT -= dt;
      if (this.actT <= 0) this.act = 0;
    } else if (this.fireTimer !== undefined && this.fireTimer < 0.45 && this.fireTimer > 0) {
      this.act = 1;
    } else {
      this.act = 0;
    }
    this.y += this.speed * dt;
    this.flash -= dt;
    this.knock *= 0.9;
    this.phase += dt * 3;
  };
  Enemy.prototype.draw = function (ctx) {
    // v11：怪身上不再画任何数字/字母。所有读数集中在机下目标栏，
    // 机身只靠像素外形 + 颜色 + 血条/护盾环区分，画面更像经典打飞机。
    var x = this.x;
    var y = this.y - this.knock;
    var bob = Math.sin(this.phase) * 2;
    y += bob;
    var flash = this.flash > 0;
    // v8：取消交战线，敌人一出现即可击中；用头顶血条显示「血 / 防」的消耗
    ctx.save();

    // 堆叠怪 / Boss：字符块拼成身体轮廓
    if (this.chars && this.chars.length > 1) {
      var cols = this.kind === 'boss' ? 4 : 3;
      var cell = (this.kind === 'boss' ? 30 : 24) * this.scale;
      var rows = Math.ceil(this.chars.length / cols);
      var startX = x - (cols * cell) / 2 + cell / 2;
      var startY = y - (rows * cell) / 2 + cell / 2;
      // v14：连续数字怪 / Boss 只画像素机身，不再在怪身上画任何黄色格位框
      var half = cell * 0.42;
      var fy = startY - half - 8;
      var fw = cols * cell + 16 - cell * 0.16;
      if (TS.PixelArt && TS.PixelArt.drawBeast && !flash) {
        // v13：Boss 用烛龙，序列精英用九尾狐/毕方；原来的方形机身退成装甲板
        TS.PixelArt.drawBeast(ctx, this.beast, x, y, (cols * cell) / 18, this.time || 0,
          { act: this.act });
      } else if (TS.PixelArt && !flash) {
        var isBoss = this.kind === 'boss';
        var spriteScale = (cols * cell) / (isBoss ? 20 : 16);
        TS.PixelArt.draw(ctx, isBoss ? 'foeBoss' : 'foeSeq', x, y, spriteScale, {
          palette: isBoss
            ? { A: '#ef4444', a: '#7f1d1d', B: '#fca5a5' }
            : { A: '#fbbf24', a: '#92400e', B: '#fde68a' },
          alpha: 0.98
        });
      } else {
        // v14：无像素模块时也只用暗底轮廓，不再画黄框
        ctx.fillStyle = flash ? 'rgba(255,255,255,0.85)' : 'rgba(10,15,35,0.62)';
        ctx.beginPath();
        ctx.ellipse(x, y, cols * cell * 0.42, rows * cell * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Boss 外层光环保留，像素机身外面再多一层压迫感
      if (this.kind === 'boss') {
        ctx.strokeStyle = flash ? '#fff' : 'rgba(255,90,90,0.55)';
        ctx.lineWidth = 3;
        ctx.shadowColor = '#ff5a5a'; ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(cols, rows) * cell * 0.62, 0, Math.PI * 2);
        ctx.stroke(); ctx.shadowBlur = 0;
      }
      // v14：删掉原来的整组格位框 / 当前输入位黄点，进度只在机下目标栏显示
      this._drawHpBar(ctx, x, fy - 10, fw, flash);
      ctx.restore();
      return;
    }

    // 普通怪：像素敌机机身 + 中央字符（v9）
    var r = (16 + this.text.length * 4) * this.scale;
    // 先画暗底小圆（只垫在字符下方，不盖住机翼），再画像素机身，最后画字
    if (TS.PixelArt && !flash) {
      ctx.fillStyle = 'rgba(8,12,28,0.72)';
      ctx.beginPath(); ctx.arc(x, y, r * 0.52, 0, Math.PI * 2); ctx.fill();
    }
    if (this.shield > 0 || this.wrongShield > 0) {
      ctx.strokeStyle = 'rgba(248,113,113,0.8)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#f87171';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y, r + 8 + this.wrongShield * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // v13：山海经异兽像素机身；闪白时恢复原来的发光球
    if (TS.PixelArt && TS.PixelArt.drawBeast && !flash) {
      var artScale = this.scale * (this.kind === 'boss' ? 2.6 : 2.0);
      TS.PixelArt.drawBeast(ctx, this.beast, x, y, artScale, this.time || 0,
        { act: this.act, alpha: 0.98 });
    } else if (TS.PixelArt && !flash) {
      var foe = this.kind === 'boss' ? 'foeC' : (this.kind === 'sequence' || this.kind === 'elite') ? 'foeB' : 'foeA';
      var oldScale = this.scale * (this.kind === 'boss' ? 2.2 : 2.6);
      TS.PixelArt.draw(ctx, foe, x, y, oldScale, { alpha: 0.95 });
    } else {
      ctx.fillStyle = flash ? '#fff' : 'rgba(10,15,35,0.9)';
      ctx.strokeStyle = flash ? '#fff' : this.color;
      ctx.lineWidth = 2;
      ctx.shadowColor = this.color;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    // v11：普通怪机身中央留空，数字只在机下目标栏显示。
    // v10：开火枪口闪光（先亮一下再出弹，给玩家反应时间）
    if (this.muzzle > 0 && !flash) {
      ctx.globalAlpha = clamp(this.muzzle / 0.18, 0, 1);
      ctx.fillStyle = '#fca5a5';
      ctx.shadowColor = '#f87171'; ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y + r * 0.5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    // v13：攻击前摇的红色警示弧，提示这只异兽要开火了
    if (this.act === 1 && !flash) {
      ctx.strokeStyle = 'rgba(248,113,113,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r + 13 + Math.sin(this.time * 18) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    this._drawHpBar(ctx, x, y - r - 10, r * 2, flash);
    ctx.restore();
  };

  // 血条：只有掉过血或血量较低时才画，避免满屏红条干扰字符识别
  Enemy.prototype._drawHpBar = function (ctx, x, y, w, flash) {
    if (!this.maxHp || this.damageTaken <= 0) return;
    var ratio = Math.max(0, 1 - this.damageTaken / this.maxHp);
    if (ratio > 0.995) return;
    var bw = Math.max(22, Math.min(54, w));
    ctx.save();
    ctx.fillStyle = 'rgba(2,6,23,0.82)';
    ctx.fillRect(x - bw / 2, y, bw, 4);
    ctx.fillStyle = flash ? '#fff' : (ratio > 0.5 ? '#4ade80' : ratio > 0.25 ? '#fbbf24' : '#f87171');
    ctx.fillRect(x - bw / 2, y, bw * ratio, 4);
    if (this.def > 0) {
      ctx.fillStyle = 'rgba(125,211,252,0.9)';
      ctx.fillRect(x - bw / 2 - 7, y, 3, 4);
    }
    ctx.restore();
  };

  // ---------- 雷电链 ----------
  function Lightning(x1, y1, x2, y2) {
    this.x1 = x1; this.y1 = y1; this.x2 = x2; this.y2 = y2;
    this.life = 0.22; this.maxLife = 0.22;
    this.segments = [];
    var n = 8;
    for (var i = 0; i <= n; i++) {
      var t = i / n;
      var bx = x1 + (x2 - x1) * t;
      var by = y1 + (y2 - y1) * t;
      if (i > 0 && i < n) { bx += rand(-14, 14); by += rand(-14, 14); }
      this.segments.push({ x: bx, y: by });
    }
  }
  Lightning.prototype.update = function (dt) { this.life -= dt; };
  Lightning.prototype.draw = function (ctx) {
    var a = clamp(this.life / this.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(this.segments[0].x, this.segments[0].y);
    for (var i = 1; i < this.segments.length; i++) {
      ctx.lineTo(this.segments[i].x, this.segments[i].y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  };

  // ---------- 引擎 ----------
  function Engine(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.platform = opts.platform || {};
    this.audio = new TS.AudioEngine();
    this.random = Math.random;
    this.W = 480;  // 逻辑宽
    this.H = 800;  // 逻辑高
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.running = false;
    this.state = 'idle';
    this.listeners = opts.listeners || {};

    // 游戏状态
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.kills = 0;
    this.missed = 0;
    this.maxMiss = 5;
    this.lives = 3;
    this.time = 0;
    this.elapsed = 0;
    this.difficulty = CFG.DIFFICULTY.easy;
    this.charPool = CFG.CHAR_SETS.digit;
    this.spawnTimer = 0;
    // 交战线 / 生成节奏（start() 里会按难度与字符池重算）
    this.engageY = Math.max(this.H * T.engageRatio, T.minEngageY);
    this.spawnInterval = this.difficulty.spawnInterval;
    this.maxOnScreen = this.difficulty.maxOnScreen || 8;
    this._gateHintCd = 0;

    // v6 平衡：射速与怪血量都随等级增长，TTK 保持稳定（见 config.BALANCE）
    this.chapterId = 1;
    this.autoRate = CFG.autoFireRate(1);
    // v15：攻击能力状态。初始慢速直线，装备/道具逐步解锁追踪与射速
    this.gearHoming = false;
    this.gearRateMul = 1;
    this.fireRateMul = T.baseShotRateMul;
    this.bulletHoming = false;
    this.bulletSpeed = T.straightBulletSpeed;
    this.fireInterval = 1 / this.autoRate;
    this.enemyHpHits = CFG.enemyHits(0, 1, 1);
    this.enemyHpPoints = CFG.enemyHp(1, 1);
    this.enemyDefPoints = CFG.enemyDef(1, 1);
    this.damagePerShot = CFG.bulletDamage(this.enemyDefPoints);
    this.metrics = {
      fallSpeed: 0, fireRate: this.autoRate, hits: this.enemyHpHits,
      hp: this.enemyHpPoints, def: this.enemyDefPoints, damage: this.damagePerShot,
      ttk: 0, level: 1
    };
    this._recalcFirePower();

    // 实体
    // v10：战机基准位置上移，给机下「目标输入栏」留出位置
    this.baseY = this.H - T.playerBaseY;
    this.player = {
      x: this.W / 2, y: this.baseY, w: 34, h: 34, invincible: 0,
      tilt: 0,          // 侧倾角（左右移动时压机身）
      enter: 1,         // 0→1 飞入进度
      exitT: null       // 胜利飞出计时（null 表示不飞出）
    };
    // v10：字符显隐 + 机下目标栏
    this.showChar = true;
    this.targets = [];
    this._targetSig = '';
    this._dockRects = [];
    this._prevPX = null;
    // v8：出战宠物（跟随玩家显示在两侧），元素 { q, level, atk, name }
    this.battlePets = [];
    this.bullets = [];
    this.enemies = [];
    this.particles = [];
    this.floats = [];
    this.lightnings = [];
    this.stars = [];

    // 特效状态
    this.hitstop = 0;
    this.shake = 0;
    this.flash = 0;
    this.bgPhase = 0;
    // v9：Pixelfx 像素爆炸 + 冲击波环（AirStrike 的 ring 设计）
    this.pixelFx = TS.PixelFx ? new TS.PixelFx() : null;
    this.rings = [];
    // v9 玩法：炸弹 / 火力道具 / 敌弹
    this.bombs = T.bombCount;
    this.bombCd = 0;
    this.powerLevel = 0;
    this.powerTimer = 0;
    this.powerups = [];
    this.itemFlys = [];   // v11：拾取后飞向 HUD 的装备图标
    this.enemyBullets = [];
    // v9：视差卷轴的三层背景数据（远星 / 中云 / 近地形）
    this.clouds = [];
    this.terrain = [];
    for (var cli = 0; cli < 7; cli++) {
      this.clouds.push({ x: rand(0, this.W), y: rand(0, this.H), v: rand(8, 16), s: rand(18, 42), a: rand(0.05, 0.12) });
    }
    for (var tli = 0; tli < 5; tli++) {
      this.terrain.push({ x: rand(-30, this.W), v: rand(26, 44), w: rand(50, 120), h: rand(16, 40) });
    }

    // v2：发射模式与养成接线
    this.fireMode = 'auto';                       // auto / input
    this.pronunciation = TS.Pronunciation ? new TS.Pronunciation()
      : { speak: function () { return false; }, setEnabled: function () {}, setCustom: function () {} };
    this.charBullets = [];                        // 输入模式的字弹
    this.spawnCount = 0;                          // 已生成怪数（用于序列精英/Boss 节奏）
    this.charStats = null;                        // 由外部注入的角色最终属性 {atk,def,hp,crit,skill,coin}
    this.weaponEffect = null;                     // 由装备注入的攻击特效 {effect,color}
    this.skillBooks = 0;

    this._lastTime = 0;
    this._shootTimer = 0;
    this._candCache = '';
    this._loop = this._loop.bind(this);
    this._buildStars();
    this._bindInput();
    this.resize();
  }

  Engine.prototype._buildStars = function () {
    this.stars = [];
    for (var i = 0; i < 60; i++) {
      this.stars.push({
        x: Math.random() * this.W,
        y: Math.random() * this.H,
        s: rand(0.5, 2),
        v: rand(10, 45)
      });
    }
  };

  Engine.prototype.resize = function () {
    var rect = this.canvas.getBoundingClientRect();
    var dpr = global.devicePixelRatio || 1;
    var cssW = rect.width || this.W;
    var cssH = rect.height || this.H;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    // 逻辑坐标 480x800 等比缩放到 css 尺寸
    var s = Math.min(cssW / this.W, cssH / this.H);
    this.scale = s * dpr;
    this.offsetX = (cssW * dpr - this.W * this.scale) / 2;
    this.offsetY = (cssH * dpr - this.H * this.scale) / 2;
  };

  Engine.prototype._emit = function (name, data) {
    if (this.listeners[name]) this.listeners[name](data);
  };

  Engine.prototype._bindInput = function () {
    var self = this;
    this._keys = {};
    // 小游戏环境（wx/tt）没有 DOM 事件，输入由 MiniApp 层通过 api.onTouchStart 接管。
    // 这里只在浏览器 DOM 环境绑定键盘/鼠标，保证一份核心代码全平台通用。
    var hasWinEvent = typeof global.addEventListener === 'function';
    var hasCanvasEvent = this.canvas && typeof this.canvas.addEventListener === 'function';

    if (hasWinEvent) {
      // 键盘移动 + 打字必杀
      global.addEventListener('keydown', function (e) {
        if (self.state !== 'playing') return;
        var k = e.key;
        self._keys[k] = true;
        if (k === ' ' || k === 'Spacebar') { e.preventDefault(); self.useBomb(); return; }
        if (k.length === 1 && /[0-9a-zA-Z]/.test(k)) {
          e.preventDefault();
          self.typeChar(k);
        }
      });
      global.addEventListener('keyup', function (e) { self._keys[e.key] = false; });
    }

    if (hasCanvasEvent) {
      var dragging = false;
      var dpr = global.devicePixelRatio || 1;
      // CSS 像素 -> 画布逻辑坐标（与 _draw 的 setTransform 一致）
      function toLogical(clientX, clientY) {
        var rect = self.canvas.getBoundingClientRect();
        return {
          x: ((clientX - rect.left) * dpr - self.offsetX) / self.scale,
          y: ((clientY - rect.top) * dpr - self.offsetY) / self.scale
        };
      }
      // v11：鼠标/触摸整屏跟随（含少量出屏），不再只跟横向
      function moveTo(clientX, clientY) {
        var p = toLogical(clientX, clientY);
        self.player.x = clamp(p.x, -40, self.W + 40);
        self.player.y = clamp(p.y, -40, self.H + 40);
      }
      // v10：点目标栏 = 输入该字符
      function dockHit(px, py) {
        var rs = self._dockRects || [];
        for (var i = 0; i < rs.length; i++) {
          var r = rs[i];
          if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r;
        }
        return null;
      }
      // 电脑端鼠标：移动即跟随（不用按住），点击命中字符怪即发射对应字符
      this.canvas.addEventListener('mousemove', function (e) {
        if (self.state !== 'playing') return;
        moveTo(e.clientX, e.clientY);
      });
      this.canvas.addEventListener('mousedown', function (e) {
        dragging = true;
        if (self.state !== 'playing') return;
        var p = toLogical(e.clientX, e.clientY);
        // 先判目标栏，命中就输入，不移动飞机
        var dr = dockHit(p.x, p.y);
        if (dr) { self.typeChar(dr.key, dr.uid); return; }
        moveTo(e.clientX, e.clientY);
        // 点到怪直接发字弹（序列怪发射它当前要求的字符）
        var hit = self.hitTestAt(p.x, p.y);
        if (hit) {
          var ch = hit.sequence ? hit.sequence[hit.seqIndex] : hit.text;
          self.typeChar(ch);
        }
      });
      if (hasWinEvent) global.addEventListener('mouseup', function () { dragging = false; });
      this.canvas.addEventListener('touchstart', function (e) {
        if (e.touches.length) {
          var t = e.touches[0];
          var p = toLogical(t.clientX, t.clientY);
          var dr = dockHit(p.x, p.y);
          if (dr) { self.typeChar(dr.key, dr.uid); e.preventDefault(); return; }
          moveTo(t.clientX, t.clientY);
          var hit = self.hitTestAt(p.x, p.y);
          if (hit) self.typeChar(hit.sequence ? hit.sequence[hit.seqIndex] : hit.text);
        }
        e.preventDefault();
      }, { passive: false });
      this.canvas.addEventListener('touchmove', function (e) {
        if (e.touches.length) moveTo(e.touches[0].clientX, e.touches[0].clientY);
        e.preventDefault();
      }, { passive: false });
    }
  };

  // 命中检测：给定逻辑坐标，返回被点中的字符怪（取最近的一个），否则 null
  // v8：取消交战线，画面上出现的怪都能点/打
  Engine.prototype.hitTestAt = function (lx, ly) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead || !this._canHit(e)) continue;
      var r = (20 + e.text.length * 4) * (e.scale || 1) + 10; // 命中半径略大于绘制半径，好点
      var dx = lx - e.x, dy = ly - (e.y - (e.knock || 0));
      var d2 = dx * dx + dy * dy;
      if (d2 <= r * r && d2 < bestD) { bestD = d2; best = e; }
    }
    return best;
  };

  // ---------- 游戏控制 ----------

  // 能否被击中：v8 起只看是否存活（交战线已取消）
  // 保留这个函数作为统一收口，未来加无敌帧/护盾也只改这一处
  Engine.prototype._canHit = function (e) {
    return !!e && !e.dead;
  };

  // 章节按键成本：平均每只怪要按几下（单词章节会放大生成间隔，保持按键压力一致）
  Engine.prototype._keyCost = function (pool) {
    if (!pool || !pool.length) return 1;
    var sum = 0;
    for (var i = 0; i < pool.length; i++) sum += String(pool[i]).length;
    var avg = sum / pool.length;
    return Math.min(T.maxKeyCost, Math.max(1, avg));
  };

  // v15：把「初始慢速直线」与装备/成长/道具加成统一折算成本局射击参数。
  // 后续任何能力变化（拾取火力、道具到期、换装备）都走这里，避免各处各算一套。
  Engine.prototype._recalcFirePower = function () {
    var atk = (this.charStats && this.charStats.atk) || 0;
    var atkMul = 1 + Math.min(T.maxAtkRateBonus, Math.max(0, atk) * T.ratePerAtk);
    var powerMul = 1 + this.powerLevel * T.ratePerPower;
    this.fireRateMul = T.baseShotRateMul * this.gearRateMul * atkMul * powerMul;
    this.bulletHoming = !!this.gearHoming || this.powerLevel >= T.homingPowerLevel;
    this.bulletSpeed = this.bulletHoming ? T.homingBulletSpeed : T.straightBulletSpeed;
    this.fireInterval = 1 / Math.max(0.35, this.autoRate * this.fireRateMul);
    if (this.metrics) {
      this.metrics.fireRate = +(1 / this.fireInterval).toFixed(2);
      this.metrics.homing = this.bulletHoming;
      this.metrics.fireRateMul = +this.fireRateMul.toFixed(2);
      this.metrics.ttk = +(this.enemyHpHits / this.metrics.fireRate).toFixed(1);
    }
  };

  Engine.prototype.start = function (cfg) {
    cfg = cfg || {};
    this.audio.resume();
    // 难度允许传对象或 'easy'/'normal'/'hard' 字符串，统一归一化，避免 scoreMul 取不到导致分数 NaN
    var diff = cfg.difficulty;
    if (typeof diff === 'string') diff = CFG.DIFFICULTY[diff];
    this.difficulty = (diff && diff.scoreMul !== undefined) ? diff : CFG.DIFFICULTY.easy;
    this.charPool = cfg.charPool || CFG.CHAR_SETS.digit;
    // 交战线与生成节奏：按当前难度和字符池重算（单词章节间隔更长，保持按键压力一致）
    this.engageY = Math.max(this.H * T.engageRatio, T.minEngageY);
    this.spawnInterval = this.difficulty.spawnInterval * this._keyCost(this.charPool);
    this.maxOnScreen = this.difficulty.maxOnScreen || 8;
    // v6 平衡：射速按等级涨，怪血量按等级+章节涨，TTK 恒定
    // 关掉等级信息时（每日挑战/无尽）按 Lv.1 处理，避免出现无法计算的 undefined
    this.chapterId = cfg.chapterId || 1;
    var lv = (cfg.charStats && cfg.charStats.level) || 1;
    this.autoRate = CFG.autoFireRate(lv);
    this.fireInterval = 1 / this.autoRate;
    this.enemyHpHits = CFG.enemyHits(0, lv, this.chapterId);
    // v8：HUD 与敌人生成共用同一组血/防/伤害，避免显示和实际不一致
    this.enemyHpPoints = CFG.enemyHp(lv, this.chapterId);
    this.enemyDefPoints = CFG.enemyDef(lv, this.chapterId);
    this.damagePerShot = CFG.bulletDamage(this.enemyDefPoints);
    this.metrics = {
      level: lv,
      fallSpeed: Math.round(T.baseFallSpeed * this.difficulty.fallSpeed),
      fireRate: +this.autoRate.toFixed(1),
      hp: this.enemyHpPoints,
      def: this.enemyDefPoints,
      damage: this.damagePerShot,
      hits: this.enemyHpHits,
      ttk: +(this.enemyHpHits / this.autoRate).toFixed(1),
      intervalMs: Math.round(this.spawnInterval)
    };
    this._gateHintCd = 0;
    this.random = cfg.seed ? CFG.seededRandom(cfg.seed) : Math.random;
    this.mode = cfg.mode || 'level';
    // v13：关卡有限怪数。cfg.enemyQuota 由 App 层按章节/关卡传入；
    // 未传时按章节估算，让「剩余怪数」在任何入口都有值。
    // 只有 App 层显式传入配额才启用有限关卡；直接 start() 的测试/工具调用保持无限刷怪。
    this.enemyQuota = Math.max(0, (cfg.enemyQuota || 0) | 0);
    this.levelResolved = 0;   // 已结算（击杀 + 漏掉）
    this.levelWon = false;
    this.fireMode = cfg.fireMode || this.fireMode || 'auto';
    if (cfg.showChar !== undefined) this.showChar = !!cfg.showChar;
    if (cfg.charStats) this.charStats = cfg.charStats;
    if (cfg.weaponEffect) this.weaponEffect = cfg.weaponEffect;
    if (cfg.speakEnabled !== undefined) this.pronunciation.setEnabled(cfg.speakEnabled);
    this.battlePets = (cfg.battlePets || []).slice(0, 2);
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.kills = 0; this.missed = 0;
    this.maxMiss = this.difficulty.maxMiss;
    this.lives = 3;
    this.elapsed = 0;
    this.spawnTimer = 0;
    this.spawnCount = 0;
    this.bullets = []; this.enemies = []; this.particles = [];
    this.floats = []; this.lightnings = []; this.charBullets = [];
    this.hitstop = 0; this.shake = 0; this.flash = 0;
    this.rings = [];
    this.bombs = T.bombCount;
    this.bombCd = 0;
    this.powerLevel = 0;
    this.powerTimer = 0;
    this.powerups = [];
    this.itemFlys = [];
    this.enemyBullets = [];
    // v15：装备决定初始能力。追踪弹解锁索敌，疾风弹加速，其余攻击特效给小额加速。
    var fx = cfg.weaponEffect || this.weaponEffect || null;
    var eff = fx && fx.effect;
    this.gearHoming = eff === 'seek';
    this.gearRateMul = eff === 'rapid' ? 1.35 : (eff && eff !== 'seek' ? 1.12 : 1);
    this._recalcFirePower();
    if (this.pixelFx) this.pixelFx.reset();
    if (this.audio.startMusic) this.audio.startMusic(this.chapterId >= 4 ? 'boss' : 'stage');
    // v10：战机从屏幕下方飞入；目标栏清空
    this.targets = []; this._targetSig = ''; this._dockRects = [];
    this.player.x = this.W / 2;
    this.player.y = this.baseY;
    this.player.tilt = 0;
    this.player.enter = 0;
    this.player.exitT = null;
    this.player.invincible = 1.4;
    this._prevPX = this.player.x;
    this.state = 'playing';
    this.running = true;
    if (!this._rafStarted) {
      this._rafStarted = true;
      this._lastTime = performance.now();
      requestAnimationFrame(this._loop);
    }
    // 开局预热：v8 取消交战线后，先放 2 只在可见区上方（不是屏幕外），
    // 让玩家一进关就有字可打；血量足够高，自动射击不会瞬间清屏
    var pre = Math.min(2, Math.max(0, this.maxOnScreen - 2));
    for (var pi = 0; pi < pre; pi++) {
      this._spawnEnemy();
      var last = this.enemies[this.enemies.length - 1];
      if (last) last.y = 40 + pi * 100;
    }
    this.spawnTimer = this.spawnInterval * 0.5;
    this._emit('state', { state: 'playing' });
    this._updateCandidates();
  };

  // 切换发射模式（关卡内随时可切）
  Engine.prototype.setFireMode = function (mode) {
    if (mode !== 'auto' && mode !== 'input') return false;
    this.fireMode = mode;
    this._emit('firemode', { mode: mode });
    return true;
  };

  Engine.prototype.pause = function () {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this._emit('state', { state: 'paused' });
  };
  Engine.prototype.resume = function () {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this._emit('state', { state: 'playing' });
  };
  Engine.prototype.stop = function () {
    this.state = 'idle';
    this._emit('state', { state: 'idle' });
  };

  // ---------- 主循环 ----------
  Engine.prototype._loop = function (now) {
    if (!this.running) return;
    var dt = (now - this._lastTime) / 1000;
    this._lastTime = now;
    // v10 修复：start() 里用 performance.now() 对齐时，首帧 rAF 时间戳可能更早，
    // 会算出负 dt，导致冲击波环半径变负、Canvas arc 抛 IndexSizeError。
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05; // 防止切后台后跳帧
    this.time += dt;

    if (this.state === 'playing') {
      if (this.hitstop > 0) {
        this.hitstop -= dt;
      } else {
        this._update(dt);
      }
    } else if (this.state === 'result' && this.player && this.player.exitT !== null) {
      // v10：胜利后战机加速向上飞出画面
      this.player.exitT += dt;
      this.player.y -= (90 + this.player.exitT * 520) * dt;
      this.player.tilt = clamp(this.player.tilt + dt * 0.9, -0.42, 0.42);
    }
    // externalRender=true 时由外部 UI 层统一调度绘制，避免单 canvas 冲突
    if (!this.externalRender) this._draw();
    requestAnimationFrame(this._loop);
  };

  Engine.prototype._update = function (dt) {
    var self = this;
    this.elapsed += dt;
    this.bgPhase += dt;

    // v11：全屏飞行。键盘/鼠标/触摸都能跑到画面任意位置，并允许机身 40px 出屏。
    var dir = 0;
    if (this._keys['a'] || this._keys['A'] || this._keys['ArrowLeft']) dir -= 1;
    if (this._keys['d'] || this._keys['D'] || this._keys['ArrowRight']) dir += 1;
    this.player.x = clamp(this.player.x + dir * T.playerSpeed * dt, -40, this.W + 40);
    var vdir = 0;
    if (this._keys['ArrowUp'] || this._keys['w'] || this._keys['W']) vdir -= 1;
    if (this._keys['ArrowDown'] || this._keys['s'] || this._keys['S']) vdir += 1;
    if (vdir) {
      this.player.y = clamp(this.player.y + vdir * T.playerSpeed * 0.82 * dt, -40, this.H + 40);
    }
    // 飞入进度：0→1（约 0.7 秒），期间无敌
    if (this.player.enter < 1) this.player.enter = Math.min(1, this.player.enter + dt / 0.7);
    // 侧倾：按每帧横向位移平滑压机身
    var dxp = this.player.x - (this._prevPX === null ? this.player.x : this._prevPX);
    this._prevPX = this.player.x;
    this.player.tilt = clamp(this.player.tilt * 0.82 + dxp * 0.05, -0.26, 0.26);
    if (this.player.invincible > 0) this.player.invincible -= dt;
    if (this.bombCd > 0) this.bombCd -= dt;
    // v9：火力道具到期自动降级
    if (this.powerTimer > 0) {
      this.powerTimer -= dt;
      if (this.powerTimer <= 0) { this.powerLevel = 0; this._recalcFirePower(); }
    }

    // 自动开火：仅 auto 模式。input 模式改由 typeChar 发字弹
    // 目标优先锁定「距离最近」的敌人，子弹带转向形成曲线追踪
    // 只打已经越过交战线的敌人，没有可打目标就不空放（避免子弹飞向干净的天空）
    if (this.fireMode === 'auto') {
      this._shootTimer -= dt;
      if (this._shootTimer <= 0) {
        var aim = this._nearestEnemy(this.player.x, this.player.y - 18,
          function (en) { return self._canHit(en); });
        if (aim) {
          this._shootTimer = this.fireInterval;
          // v15：未解锁追踪时打直线弹，多发放按出膛位置并排；解锁后走曲线索敌
          var shots = 1 + this.powerLevel;
          for (var si = 0; si < shots; si++) {
            var off = (si - (shots - 1) / 2) * 9;
            var bx = this.player.x + (this.bulletHoming ? 0 : off);
            this.bullets.push(new Bullet(bx, this.player.y - 18,
              this.bulletHoming ? aim : null,
              this.bulletHoming ? off : 0,
              this.bulletHoming, this.bulletSpeed));
          }
          this.audio.shoot();
        } else {
          this._shootTimer = T.idleFireRetry;
        }
      }
    }

    // 生成敌人：同屏数量到上限就先不生成，给玩家喘口气
    this.spawnTimer -= dt * 1000;
    if (this.spawnTimer <= 0) {
      var onScreen = 0;
      for (var sci = 0; sci < this.enemies.length; sci++) {
        var se0 = this.enemies[sci];
        if (!se0.dead && se0.y > -20) onScreen++;
      }
      // v13：关卡怪数用完就不再生成，等玩家清完最后一只即通关
      if (this.enemyQuota > 0 && this.spawnCount >= this.enemyQuota) {
        this.spawnTimer = 999;
      } else if (onScreen >= this.maxOnScreen) {
        this.spawnTimer = T.spawnRetryMs;
      } else {
        this.spawnTimer = this.spawnInterval * rand(0.9, 1.1);
        this._spawnEnemy();
      }
    }

    // 更新子弹：目标失效的子弹重新锁定最近的已进入射程的敌人
    this.bullets.forEach(function (b) {
      // v15：只有解锁追踪的子弹才重新索敌；直线弹始终保持无目标
      if (b.homing && (!b.target || b.target.dead)) {
        b.target = self._nearestEnemy(b.x, b.y, function (en) { return self._canHit(en); });
      }
      b.update(dt);
    });
    this.bullets = this.bullets.filter(function (b) { return !b.dead; });

    // 更新字弹：命中目标或同字符怪即秒杀（输入发射模式）
    this.charBullets.forEach(function (cb) { cb.update(dt); });
    var aliveCB = [];
    for (var ci = 0; ci < this.charBullets.length; ci++) {
      var cb = this.charBullets[ci];
      if (cb.dead) continue;
      var target = null;
      if (cb.target && !cb.target.dead) target = cb.target;
      else {
        for (var cei = 0; cei < this.enemies.length; cei++) {
          var ce = this.enemies[cei];
          if (ce.dead || ce.sequence || !this._canHit(ce)) continue;
          if (ce.text === cb.text || (/[a-zA-Z]/.test(cb.text) && ce.text.toLowerCase() === cb.text.toLowerCase())) {
            target = ce; break;
          }
        }
      }
      if (target && !this._canHit(target)) target = null;
      if (target) {
        var cdx = cb.x - target.x, cdy = cb.y - target.y;
        var crr = (20 + target.text.length * 4) * target.scale;
        if (cdx * cdx + cdy * cdy < crr * crr) {
          cb.dead = true;
          if (target.shield > 0) {
            target.shield--;
            target.flash = 0.12;
            self.audio.hit();
            self._float(target.x, target.y - 20, '破盾', '#f87171', 15);
          } else {
            self._killEnemy(target, true);
            // 读音已在 typeChar 触发（双语），此处不重复
            self._afterKill(1, false, cb.text);
          }
          continue;
        }
      }
      aliveCB.push(cb);
    }
    this.charBullets = aliveCB;

    // 更新敌人 + 漏怪判定
    var killY = this.H * T.killZoneRatio;
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      e.update(dt, this.time);
      if (e.y > killY && !e.dead) {
        e.dead = true;
        this.levelResolved++;
        this.missed++;
        this.combo = 0;
        this._emit('miss', { missed: this.missed, maxMiss: this.maxMiss });
        this._shake(T.shakeLight);
        if (this.missed >= this.maxMiss) {
          this._gameOver(false);
          return;
        }
      }
    }
    this.enemies = this.enemies.filter(function (e) { return !e.dead; });

    // 子弹碰撞：普通射击只能磨血，字符必杀才是主力
    // 只有越过交战线的敌人才吃伤害
    for (var bi = 0; bi < this.bullets.length; bi++) {
      var b = this.bullets[bi];
      for (var ei = 0; ei < this.enemies.length; ei++) {
        var en = this.enemies[ei];
        if (b.dead || en.dead || !this._canHit(en)) continue;
        var dx = b.x - en.x;
        var dy = b.y - en.y;
        var rr = 18 * en.scale;
        if (dx * dx + dy * dy < rr * rr) {
          b.dead = true;
          en.bulletHits++;
          en.flash = 0.08;
          en.knock = 8;
          this.audio.hit();
          this._burst(b.x, b.y, en.color, 4, 0.4);
          // v8：按「血 − 防御减免后的单发伤害」扣血；防御只在自动子弹生效，
          // 输入发射走 typeChar 的秒杀路径，不受防御影响。
          if (en.maxHp) {
            en.damageTaken = (en.damageTaken || 0) + (en.damagePerShot || 10);
          }
          // 普通子弹需要多发才能打掉，序列/Boss 怪更耐打，鼓励用字符必杀
          var need = en.hitsToKill + (en.wrongShield || 0) * 2;
          var broke = en.maxHp ? (en.damageTaken >= en.maxHp) : (en.bulletHits >= need);
          if (broke) {
            this._killEnemy(en, false);
          }
        }
      }
    }
    this.bullets = this.bullets.filter(function (b) { return !b.dead; });

    // v10：敌机开火。精英/Boss 周期连发；普通怪也偶尔来一发（难度越高越密），
    // 但全屏敌弹设上限，保证「紧张」而不是「满屏弹幕没法打字」。
    var aggr = this.difficulty.key === 'hard' ? 0.72 : (this.difficulty.key === 'normal' ? 0.88 : 1);
    for (var efi = 0; efi < this.enemies.length; efi++) {
      var fe = this.enemies[efi];
      if (fe.dead) continue;
      var heavy = fe.kind === 'sequence' || fe.kind === 'elite' || fe.kind === 'boss';
      if (!heavy) {
        // 普通怪落到画面 18% 以下才开火，避免刚冒头就偷袭
        if (fe.y < this.H * 0.18) continue;
        if (fe.fireTimer === undefined) fe.fireTimer = T.normalFireMin + Math.random() * 3.5;
        fe.fireTimer -= dt;
        if (fe.fireTimer <= 0) {
          fe.fireTimer = T.normalFireGap * aggr * rand(0.8, 1.35);
          if (this.enemyBullets.length < T.enemyBulletMax) {
            fe.muzzle = 0.18;
            this._spawnEnemyBullet(fe, T.normalBulletMul);
          }
        }
        continue;
      }
      if (fe.fireTimer === undefined) fe.fireTimer = T.enemyFireMin + Math.random() * 2;
      fe.fireTimer -= dt;
      if (fe.fireTimer <= 0) {
        if (this.enemyBullets.length >= T.enemyBulletMax) { fe.fireTimer = 0.5; continue; }
        fe.fireTimer = T.enemyFireGap * aggr;
        fe.muzzle = 0.18;
        this._spawnEnemyBullet(fe);
        if (fe.kind === 'boss') { this._spawnEnemyBullet(fe, 1.08); }
      }
    }
    // 敌弹更新：命中玩家（非无敌）扣一次容错，否则越过底线消失
    var ebKillY = this.H * T.killZoneRatio + 40;
    for (var ebi = this.enemyBullets.length - 1; ebi >= 0; ebi--) {
      var eb = this.enemyBullets[ebi];
      eb.x += eb.vx * dt; eb.y += eb.vy * dt; eb.life -= dt;
      var pdx = eb.x - this.player.x, pdy = eb.y - this.player.y;
      var pr = (eb.r + 12);
      if (this.player.invincible <= 0 && pdx * pdx + pdy * pdy < pr * pr) {
        this.enemyBullets.splice(ebi, 1);
        this.missed++;
        this.levelResolved++;
        this.combo = 0;
        this.player.invincible = 1.2;
        this._shake(T.shakeHeavy);
        this.audio.fail();
        this._float(this.player.x, this.player.y - 50, '中弹!', '#f87171', 20);
        this._emit('miss', { missed: this.missed, maxMiss: this.maxMiss });
        if (this.missed >= this.maxMiss) { this._gameOver(false); return; }
        continue;
      }
      if (eb.life <= 0 || eb.y > ebKillY || eb.x < -40 || eb.x > this.W + 40) this.enemyBullets.splice(ebi, 1);
    }
    // v11：战斗效果式装备掉落 —— 先向上爆出，再重力落地反弹，落地后闪星光
    for (var pui = this.powerups.length - 1; pui >= 0; pui--) {
      var pu = this.powerups[pui];
      pu.t += dt;
      // 兼容旧存档/测试里手塞的简版道具
      if (pu.landed === undefined) {
        pu.landed = false; pu.bounces = 0;
        pu.vx = pu.vx || 0;
        pu.landY = pu.landY || clamp(pu.y + 90, this.H * 0.42, this.H - 120);
        pu.life = pu.life || 3.4;
        pu.rarity = pu.rarity === undefined ? (pu.big ? 4 : 0) : pu.rarity;
        pu.kind = pu.kind || (pu.big ? 'staff' : 'sword');
      }
      var udx = pu.x - this.player.x, udy = pu.y - this.player.y;
      var ud2 = udx * udx + udy * udy;
      // 直接撞到就入手（空中也能接），落地后给一小段磁吸range
      if (ud2 < 32 * 32) {
        this.powerups.splice(pui, 1);
        this._pickupPowerup(pu);
        continue;
      }
      if (!pu.landed) {
        pu.vy += 1150 * dt;
        pu.y += pu.vy * dt;
        pu.x = clamp(pu.x + pu.vx * dt, 12, this.W - 12);
        if (pu.y >= pu.landY && pu.vy > 0) {
          pu.y = pu.landY;
          if (pu.bounces === 0 && pu.vy > 260) {
            pu.vy *= -0.32; pu.bounces++;
          } else {
            pu.landed = true; pu.vy = 0; pu.rot = -0.5 + rand(-0.15, 0.15);
          }
        }
      } else {
        pu.life -= dt;
        if (pu.life <= 0) { this.powerups.splice(pui, 1); continue; }
        var pcol = pu.big || pu.rarity >= 4 ? '#fde047' : '#fbbf24';
        if (Math.random() < dt * (pu.rarity >= 4 ? 6 : 2.5)) {
          this.particles.push(new Particle(pu.x + rand(-10, 10), pu.y - 8 + rand(-8, 8),
            rand(-12, 12), rand(-34, -10), pcol, rand(1, 2.2), rand(0.35, 0.7)));
        }
        if (ud2 < 76 * 76) {
          var pull = (1 - Math.sqrt(ud2) / 76) * 6 * dt;
          pu.x -= udx * pull; pu.y -= udy * pull;
        }
      }
      if (pu.y > ebKillY + 60) this.powerups.splice(pui, 1);
    }
    // 拾取后装备图标飞向左上角火力 HUD
    for (var fi = this.itemFlys.length - 1; fi >= 0; fi--) {
      var fly = this.itemFlys[fi];
      fly.t += dt;
      var ek = Math.min(1, fly.t * 2.2);
      var wobbleX = fly.tx + Math.sin(fly.t * 9) * 8;
      var wobbleY = fly.ty + Math.cos(fly.t * 7) * 5;
      fly.x += (wobbleX - fly.x) * ek * 0.18;
      fly.y += (wobbleY - fly.y) * ek * 0.18;
      if (fly.t > 0.9) this.itemFlys.splice(fi, 1);
    }

    // 更新特效
    this.particles.forEach(function (p) { p.update(dt); });
    this.particles = this.particles.filter(function (p) { return p.life > 0; });
    // v9：冲击波环（放大 + 淡出）+ Pixelfx 像素爆炸
    for (var ri = this.rings.length - 1; ri >= 0; ri--) {
      var ring = this.rings[ri];
      ring.life -= dt;
      if (ring.life <= 0) { this.rings.splice(ri, 1); continue; }
      var k = 1 - ring.life / ring.max;
      ring.r = ring.r0 + (ring.r1 - ring.r0) * (1 - Math.pow(1 - k, 3));
    }
    if (this.pixelFx) this.pixelFx.update(dt);
    this.floats.forEach(function (f) { f.update(dt); });
    this.floats = this.floats.filter(function (f) { return f.life > 0; });
    this.lightnings.forEach(function (l) { l.update(dt); });
    this.lightnings = this.lightnings.filter(function (l) { return l.life > 0; });
    if (this.shake > 0) this.shake -= dt * 26;
    if (this.flash > 0) this.flash -= dt * 4;
    if (this._gateHintCd > 0) this._gateHintCd -= dt;

    this._updateCandidates();
    // v13：关卡怪数结算完且场上清空 → 自动通关（每日/无尽模式 quota=0 不受影响）
    if (this.enemyQuota > 0 && this.state === 'playing' &&
        this.levelResolved >= this.enemyQuota && this.enemies.length === 0) {
      this.levelWon = true;
      this._gameOver(true);
      return;
    }
    this._emit('tick', {
      score: this.score, combo: this.combo, kills: this.kills,
      missed: this.missed, maxMiss: this.maxMiss, elapsed: this.elapsed,
      bombs: this.bombs, bombCd: Math.max(0, this.bombCd), power: this.powerLevel,
      homing: this.bulletHoming, fireRate: +(1 / this.fireInterval).toFixed(2),
      remaining: Math.max(0, this.enemyQuota - this.levelResolved), quota: this.enemyQuota
    });
  };

  // 取距离 (x,y) 最近的敌人；距离并列时取更靠下（更危险）的那个，保证顺序唯一
  Engine.prototype._nearestEnemy = function (x, y, filter) {
    var best = null, bestD = Infinity;
    for (var i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (e.dead) continue;
      if (filter && !filter(e)) continue;
      var dx = e.x - x, dy = e.y - y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestD - T.sameDistEps) {
        bestD = d; best = e;
      } else if (best && Math.abs(d - bestD) <= T.sameDistEps && e.y > best.y) {
        best = e; bestD = d;
      }
    }
    return best;
  };

  // 生成横向位置：与现有敌人保持最小间距，避免出现「距离完全相同」的两只怪
  // 先用均匀网格取样（保证一定能找到可行位），带轻微抖动避免总在同一列
  Engine.prototype._uniqueX = function (from, to) {
    var gap = T.minSpawnGap;
    var span = to - from;
    var n = 26;
    var step = span / n;
    var bestX = from + span / 2, bestNearest = -1;
    for (var i = 0; i <= n; i++) {
      var x = from + step * i + (this.random() - 0.5) * step * 0.7;
      if (x < from) x = from;
      if (x > to) x = to;
      var nearest = Infinity;
      for (var j = 0; j < this.enemies.length; j++) {
        var en0 = this.enemies[j];
        // 序列/Boss 带外框，实际比单字符宽一圈，按外框收窄可用间距，避免框被别的字压边
        var pad = (en0.chars && en0.chars.length > 1) ? 30 : 0;
        var d = Math.abs(en0.x - x) - pad;
        if (d < nearest) nearest = d;
      }
      if (nearest >= gap) return x;
      if (nearest > bestNearest) { bestNearest = nearest; bestX = x; }
    }
    return bestX;
  };

  Engine.prototype._spawnEnemy = function () {
    this.spawnCount++;
    var x = this._uniqueX(60, this.W - 60);
    var speed = T.baseFallSpeed * this.difficulty.fallSpeed * rand(0.9, 1.15);

    // Boss：按节奏出现，用章节主题字符堆叠成巨兽，带完整序列
    if (this.spawnCount % T.bossEvery === 0) {
      var bossSet = this._bossChars();
      this.enemies.push(new Enemy(bossSet[0], x, -60, speed * 0.55, '#ff5a5a', 1, 1.0, {
        kind: 'boss',
        chars: bossSet.slice(),
        sequence: bossSet.slice(),
        hitsToKill: Math.round(this.enemyHpHits * (B.eliteHpMul || 2) * (B.bossHpMul || 3)),
        hp: Math.round(this.enemyHpPoints * (B.eliteHpMul || 2) * (B.bossHpMul || 3)),
        def: this.enemyDefPoints + 2, damagePerShot: this.damagePerShot,
        armY: this.engageY
      }));
      this._emit('boss', { chars: bossSet });
      return;
    }

    // 序列精英：按节奏出现，2-3 字符带顺序，需按顺序输入
    if (this.spawnCount % T.sequenceEliteEvery === 0) {
      var seq = [pick(this.charPool), pick(this.charPool), pick(this.charPool)];
      // 去重保证序列可辨
      var seen = {};
      seq = seq.filter(function (c) { if (seen[c]) return false; seen[c] = 1; return true; });
      if (seq.length < 2) seq.push(pick(this.charPool));
      this.enemies.push(new Enemy(seq[0], x, -40, speed * 0.8, '#fbbf24', 0, 1.1, {
        kind: 'elite', chars: seq.slice(), sequence: seq.slice(),
        hitsToKill: Math.round(this.enemyHpHits * (B.eliteHpMul || 2)),
        hp: Math.round(this.enemyHpPoints * (B.eliteHpMul || 2)),
        def: this.enemyDefPoints + 1, damagePerShot: this.damagePerShot,
        armY: this.engageY
      }));
      return;
    }

    // 普通怪
    var text = pick(this.charPool);
    var isShield = this.random() < this.difficulty.shieldChance;
    var scale = text.length > 2 ? 1.15 : 1;
    var color = this._colorFor(text);
    this.enemies.push(new Enemy(text, x, -30, speed, color, isShield ? 1 : 0, scale, {
      kind: 'normal', hitsToKill: this.enemyHpHits,
      hp: this.enemyHpPoints, def: this.enemyDefPoints,
      damagePerShot: this.damagePerShot, armY: this.engageY
    }));
  };

  // 取当前字符池对应的 Boss 堆叠字符
  Engine.prototype._bossChars = function () {
    var forDigit = this.charPool.every(function (c) { return /^[0-9]+$/.test(c); });
    var set;
    if (forDigit) set = CFG.BOSS_SETS.digit;
    else if (this.charPool.some(function (c) { return /[\u4e00-\u9fa5]/.test(c); })) set = CFG.BOSS_SETS.hanzi;
    else if (this.charPool.some(function (c) { return /^[A-Z]+$/.test(c); })) set = CFG.BOSS_SETS.upper;
    else if (this.charPool.some(function (c) { return /^[a-z]+$/.test(c); })) set = CFG.BOSS_SETS.lower;
    else set = CFG.BOSS_SETS.mix1;
    // 打乱后取一段，增加变化
    var arr = set.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(this.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr.slice(0, Math.min(8, arr.length));
  };

  Engine.prototype._colorFor = function (text) {
    if (/^[0-9]+$/.test(text)) return '#22d3ee';
    if (/^[a-z]+$/.test(text)) return '#e879f9';
    if (/^[A-Z]+$/.test(text)) return '#c084fc';
    if (/[\u4e00-\u9fa5]/.test(text)) return '#fbbf24';
    return '#4ade80';
  };

  // 推进序列怪一格（键盘与目标栏点击共用）
  Engine.prototype._advanceSequence = function (se, ch) {
    se.seqIndex++;
    se.flash = 0.1;
    se.knock = 6;
    // 序列怪不在推进时读单字符，等完成时整体朗读（见 _perfectKill）
    this.lightnings.push(new Lightning(this.player.x, this.player.y - 20, se.x, se.y));
    if (this.fireMode === 'input') this.charBullets.push(new CharBullet(ch, this.player.x, this.player.y - 18, se));
    this.audio.hit();
    this._float(se.x, se.y - 26, ch + ' ✓', '#4ade80', 16);
    // 序列完成：完美击杀
    if (se.seqIndex >= se.sequence.length) {
      this._perfectKill(se);
      this._afterKill(1, true, ch);
    } else {
      this._emit('sequence', { progress: se.seqIndex, total: se.sequence.length, kind: se.kind });
    }
    this._updateCandidates();
  };

  // ---------- 字符输入（核心玩法） ----------
  // targetUid：机下目标栏点击时传入，精确命中该目标，不会被序列怪抢走输入
  Engine.prototype.typeChar = function (ch, targetUid) {
    if (this.state !== 'playing' || !ch) return;
    ch = String(ch);

    var self = this;

    if (targetUid !== undefined && targetUid !== null) {
      var fe = null;
      for (var fi = 0; fi < this.enemies.length; fi++) {
        if (this.enemies[fi].uid === targetUid) { fe = this.enemies[fi]; break; }
      }
      if (!fe || fe.dead) return;
      if (fe.sequence) {
        var fwant = String(fe.sequence[fe.seqIndex] || '');
        var fhit = (fwant === ch) || (/[a-zA-Z]/.test(fwant) && fwant.toLowerCase() === ch.toLowerCase());
        if (fhit) this._advanceSequence(fe, ch);
        return;
      }
      var fok = (fe.text === ch) ||
        (/[a-zA-Z]/.test(ch) && String(fe.text).toLowerCase() === ch.toLowerCase());
      if (!fok) return;
      this.pronunciation.speakBilingual(fe.text);
      this.lightnings.push(new Lightning(this.player.x, this.player.y - 20, fe.x, fe.y));
      if (fe.shield > 0) {
        fe.shield--;
        fe.flash = 0.12;
        this.audio.hit();
        this._float(fe.x, fe.y - 20, '破盾', '#f87171', 15);
        this._burst(fe.x, fe.y, '#f87171', 8, 0.6);
      } else {
        this._killEnemy(fe, true);
        this._afterKill(1, false, ch);
      }
      this._updateCandidates();
      return;
    }

    // 序列怪优先：若当前要求字符与输入一致，推进序列；否则重置并加护盾
    var seqEnemies = this.enemies.filter(function (e) {
      return e.sequence && !e.dead && self._canHit(e);
    });
    for (var si = 0; si < seqEnemies.length; si++) {
      var se = seqEnemies[si];
      var want = se.sequence[se.seqIndex];
      var hit = (want === ch) || (/[a-zA-Z]/.test(want) && want.toLowerCase() === ch.toLowerCase());
      if (!hit) continue;
      this._advanceSequence(se, ch);
      return;
    }

    // 普通怪匹配：只匹配已经进入射程的，按距离由近到远排序，先打最近的
    var matches = this.enemies.filter(function (e) {
      return e.text === ch && !e.sequence && self._canHit(e);
    });
    if (!matches.length && /[a-zA-Z]/.test(ch)) {
      matches = this.enemies.filter(function (e) {
        return !e.sequence && self._canHit(e) && e.text.toLowerCase() === ch.toLowerCase();
      });
    }
    if (!matches.length) {
      // v10：只有「这个字谁都打不到」时才判序列输错。以前先惩罚序列怪，
      // 导致打普通怪的字也会把精英进度清零，机下目标栏混排时体验很糟。
      if (seqEnemies.length) {
        var nearestSeq = this._nearestEnemy(this.player.x, this.player.y,
          function (e) { return !!e.sequence && !e.dead && self._canHit(e); });
        if (nearestSeq) {
          nearestSeq.seqIndex = 0;
          nearestSeq.wrongShield = (nearestSeq.wrongShield || 0) + 1;
          this._float(nearestSeq.x, nearestSeq.y - 26, '顺序错!', '#f87171', 15);
        }
      }
      if (this.combo > 0) {
        this.combo = 0;
        this._float(this.player.x, this.player.y - 40, 'MISS', '#f87171', 16);
        this._emit('combo', { combo: 0 });
      }
      return;
    }
    var px = this.player.x, py = this.player.y;
    function distOf(e) {
      var dx = e.x - px, dy = e.y - py;
      return dx * dx + dy * dy;
    }
    matches.sort(function (a, b) { return distOf(a) - distOf(b); });

    // 读音：一次输入只读一遍，内容取最近那只怪的字符（同字符时靠最近的先响）
    this.pronunciation.speakBilingual(matches[0].text);

    var killed = 0;
    matches.forEach(function (e) {
      // 读音已在上面按「最近一只」读一遍，这里不再逐只重复
      if (self.fireMode === 'input') {
        self.charBullets.push(new CharBullet(ch, self.player.x, self.player.y - 18, e));
      }
      if (e.shield > 0) {
        e.shield--;
        e.flash = 0.12;
        self.audio.hit();
        self._float(e.x, e.y - 20, '破盾', '#f87171', 15);
        self._burst(e.x, e.y, '#f87171', 8, 0.6);
      } else {
        // 输入正确直接秒杀；自动模式下 typeChar 也是字符必杀，同样秒杀
        self._killEnemy(e, true);
        killed++;
      }
      self.lightnings.push(new Lightning(self.player.x, self.player.y - 20, e.x, e.y));
    });

    if (killed > 0) this._afterKill(killed, this._checkCrit(matches), ch);
  };

  // 完美序列击杀：雷电链 + 大量金币 + 3 倍分
  Engine.prototype._perfectKill = function (e) {
    e.dead = true;
    if (!e._counted) { e._counted = true; this.levelResolved++; }
    this._burst(e.x, e.y, '#fde047', T.particleCount * 2, 1.6);
    this.audio.crit();
    this.audio.explode();
    this.flash = 1.0;
    this._shake(T.shakeHeavy * 1.6);
    // 多条雷电链
    for (var i = 0; i < 4; i++) {
      var tx = e.x + rand(-60, 60), ty = e.y + rand(-40, 40);
      this.lightnings.push(new Lightning(this.player.x, this.player.y - 20, tx, ty));
    }
    this._float(e.x, e.y - 40, '完美击杀!', '#fde047', 24);
    // 序列怪：整体朗读连续内容（如 "432"），先中文后英文，不逐字符读
    if (e.sequence && e.sequence.length) {
      this.pronunciation.speakBilingual(e.sequence.join(''));
    }
    this._emit('perfect', { kind: e.kind, chars: e.sequence });
  };

  // 击杀后的统一结算：连击、分数、音效、飘字
  Engine.prototype._afterKill = function (count, crit, ch) {
    this.combo += count;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    var mul = 1 + Math.floor(this.combo / 5) * 0.5;
    var modeMul = this.fireMode === 'input' ? T.inputScoreMul : 1;
    var gained = Math.round(50 * count * this.difficulty.scoreMul * mul * modeMul * (crit ? 2 : 1));
    this.score += gained;
    this.kills += count;

    this.audio.slash(this.combo);
    if (crit) this.audio.crit();
    // v9：每 3 连递进一个音阶，连得越久音越高（打飞机的「连锁爽感」）
    if (this.combo > 0 && this.combo % 3 === 0) this.audio.combo(this.combo / 3);

    this.flash = Math.max(this.flash, 0.6);
    this._shake(count > 1 ? T.shakeHeavy : T.shakeLight);
    this.hitstop = T.hitstopMs / 1000;
    this._float(this.player.x, this.player.y - 60,
      '+' + gained + (crit ? ' 暴击!' : ''), crit ? '#fde047' : '#a5f3fc', crit ? 22 : 18);
    if (this.combo >= T.comboThreshold) {
      this._float(this.player.x, this.player.y - 90, 'COMBO x' + this.combo, '#fb923c', 16);
    }
    this._emit('combo', { combo: this.combo, multiplier: mul });
    this._emit('score', { score: this.score, gained: gained, crit: crit });
  };

  Engine.prototype._checkCrit = function (matches) {
    var killY = this.H * T.killZoneRatio;
    return matches.some(function (e) { return e.y > killY * 0.78; });
  };

  Engine.prototype._killEnemy = function (e, byChar) {
    e.dead = true;
    if (!e._counted) { e._counted = true; this.levelResolved++; }
    // v9：分级表现。Boss 用大爆炸 + 大冲击波，精英中爆炸，普通小爆炸。
    var big = e.kind === 'boss';
    var mid = e.kind === 'sequence' || e.kind === 'elite';
    var size = big ? 'large' : (mid ? 'med' : 'small');
    this._burst(e.x, e.y, e.color, big ? T.particleCount * 2 : T.particleCount, big ? 1.4 : 1);
    this._ring(e.x, e.y, big ? 110 : (mid ? 70 : 46), e.color);
    if (this.pixelFx) this.pixelFx.spawn(big ? 'crit' : 'explode', e.x, e.y);
    this.audio.explode(size);
    if (!byChar) {
      this.score += Math.round(20 * this.difficulty.scoreMul);
      this._float(e.x, e.y, '+' + Math.round(20 * this.difficulty.scoreMul), '#94a3b8', 14);
    }
    // v11：战斗效果式掉落表 —— 普通怪按概率，精英/Boss 必掉，Boss 掉两件。
    // 打字秒杀也会掉，才看得到「爆装备」；火力加成仍有时限，不会架空核心玩法。
    var dropChance = (mid || big) ? 1 : T.powerDropRate;
    if (Math.random() < dropChance) {
      var count = big ? 2 : 1;
      for (var di = 0; di < count; di++) {
        this._spawnPowerup(e.x + (di ? 18 : 0), e.y, {
          big: big || (mid && Math.random() < 0.35),
          kind: big ? (di ? 'shield' : 'staff') : undefined
        });
      }
    }
  };

  Engine.prototype._burst = function (x, y, color, count, power) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = rand(60, 220) * (power || 1);
      // v9：粒子带重力与阻尼，白色高光先消失露出本色（AirStrike 的做法）
      this.particles.push(new Particle(x, y, Math.cos(a) * sp, Math.sin(a) * sp,
        color, rand(2, 5), rand(0.3, 0.7)));
    }
  };

  // v9：冲击波环。从 r0 扩到 r1，白色起手后转本色，配合爆炸音的「轰」
  Engine.prototype._ring = function (x, y, r1, color) {
    this.rings.push({ x: x, y: y, r: 3, r0: 3, r1: r1, life: 0.32, max: 0.32, color: color || '#fde047' });
  };

  // v9：炸弹清屏。特效华丽但不改变打字核心：只清场，不扣连击、不直接通关。
  Engine.prototype.useBomb = function () {
    if (this.state !== 'playing' || this.bombs <= 0 || this.bombCd > 0) return false;
    this.bombs--;
    this.bombCd = T.bombCooldown;
    var self = this;
    var cleared = 0;
    this.enemies.slice().forEach(function (e) {
      if (e.dead) return;
      var dx = e.x - self.player.x, dy = e.y - self.player.y;
      if (dx * dx + dy * dy <= T.bombRadius * T.bombRadius) {
        self._killEnemy(e, true);
        self._afterKill(1, false, e.text);
        cleared++;
      }
    });
    // 清掉所有敌弹，给玩家喘息
    this.enemyBullets.length = 0;
    this._ring(this.player.x, this.player.y, T.bombRadius * 1.2, '#fff');
    this._ring(this.player.x, this.player.y, T.bombRadius * 0.8, '#fbbf24');
    if (this.pixelFx) this.pixelFx.spawn('crit', this.player.x, this.player.y);
    this.audio.explode('large');
    this.flash = Math.max(this.flash, 0.9);
    this._shake(T.shakeHeavy * 2);
    this._float(this.player.x, this.player.y - 70, 'BOMB! ×' + cleared, '#fde047', 24);
    this._emit('bomb', { left: this.bombs, cleared: cleared });
    return true;
  };

  // v11：战斗效果式掉落。爆出时带上抛速度与旋转，重力落地反弹一次，
  // 大掉落是金色法杖（+2），普通是橙色剑/盾/血包（+1）。
  Engine.prototype._spawnPowerup = function (x, y, opts) {
    opts = opts || {};
    var big = opts.big === undefined ? (Math.random() < 0.12) : !!opts.big;
    var rarity = opts.rarity === undefined ? (big ? 4 : 0) : opts.rarity;
    var kinds = ['sword', 'shield', 'med'];
    var kind = opts.kind || (big ? 'staff' : kinds[Math.floor(Math.random() * kinds.length)]);
    var landY = clamp(y + rand(60, 140), this.H * 0.42, this.H - 120);
    this.powerups.push({
      x: clamp(x + rand(-8, 8), 14, this.W - 14), y: y,
      vx: rand(-90, 90), vy: rand(-300, -180),
      landY: landY, bounces: 0, landed: false,
      rot: rand(-1, 1), t: 0, ph: rand(0, 6.28), life: 3.4,
      big: big, rarity: rarity, kind: kind, seed: rand(0, 6.28)
    });
    var col = big ? '#fde047' : '#fbbf24';
    this._ring(x, y, big ? 34 : 24, col);
    this._burst(x, y, col, big ? 16 : 9, 0.7);
    // v13：爆出瞬间的专属音效（与拾取音分开），一次爆两件也只响一声
    if (this.audio.drop) this.audio.drop(big);
  };

  // 拾取：冲击环 + 火花 + 图标飞入 HUD，做出「装备入袋」的反馈
  Engine.prototype._pickupPowerup = function (pu) {
    var gain = pu.big ? 2 : 1;
    var hadHoming = this.bulletHoming;
    this.powerLevel = Math.min(T.powerMax, this.powerLevel + gain);
    this.powerTimer = T.powerDuration;
    this._recalcFirePower();
    // v15：火力升到 2 级解锁追踪打击，给一次明确的能力播报
    if (!hadHoming && this.bulletHoming && !this.gearHoming) {
      this._float(this.player.x, this.player.y - 92, '解锁追踪打击！', '#fde047', 19);
      if (this.audio.combo) this.audio.combo(3);
    }
    // v12：独立的「装备到手」音效，大掉落用更高更长的版本
    if (this.audio.pickup) this.audio.pickup(pu.big || (pu.rarity || 0) >= 4);
    else if (this.audio.coin) this.audio.coin();
    else this.audio.combo(2);
    var col = pu.big || pu.rarity >= 4 ? '#fde047' : '#fbbf24';
    this._ring(this.player.x, this.player.y, pu.big ? 92 : 68, col);
    this._burst(this.player.x, this.player.y, col, pu.big ? 22 : 14, 1.15);
    if (this.pixelFx) this.pixelFx.spawn('spark', this.player.x, this.player.y - 6);
    this.itemFlys.push({
      x: pu.x, y: pu.y, tx: 34, ty: 76, t: 0,
      color: col, kind: pu.kind || (pu.big ? 'staff' : 'sword')
    });
    this._float(this.player.x, this.player.y - 62,
      (pu.big ? '火力 +2' : '火力 +1') + '  Lv' + this.powerLevel, col, pu.big ? 20 : 18);
    this.flash = Math.max(this.flash, pu.big ? 0.34 : 0.18);
    this._shake(T.shakeLight);
  };

  // v13：异兽各自的攻击弹幕。依旧受全屏弹数上限约束，慢速可读。
  // 0 鹿蜀：直线冲撞弹；1 狸力：三发扇形踏地弹；2 九尾狐：三发狐火；
  // 3 毕方：两发上下火焰；4 饕餮：一枚大咬弹；5 烛龙：双发 S 形电弹。
  var BEAST_SHOTS = [
    function (sp) { return [[0, 1.1, 5]]; },
    function (sp) { return [[-0.28, 0.9, 4], [0, 0.95, 5], [0.28, 0.9, 4]]; },
    function (sp) { return [[-0.34, 0.95, 4], [0, 1.05, 5], [0.34, 0.95, 4]]; },
    function (sp) { return [[-0.12, 1.3, 4], [0.12, 1.3, 4]]; },
    function (sp) { return [[0, 0.75, 8]]; },
    function (sp) { return [[-0.18, 1.05, 6], [0.18, 1.05, 6]]; }
  ];
  Engine.prototype._spawnEnemyBullet = function (e, mul) {
    var dx = this.player.x - e.x, dy = this.player.y - e.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var base = Math.atan2(dy, dx);
    var sp = T.enemyBulletSpeed * (mul || 1);
    var heavy = e.kind === 'boss' || e.kind === 'elite' || e.kind === 'sequence';
    // 精英/Boss 用专属双发，普通怪按异兽图纸发弹
    var shots = heavy ? [[-0.16, 1, e.kind === 'boss' ? 6 : 5], [0.16, 1, e.kind === 'boss' ? 6 : 5]]
      : BEAST_SHOTS[e.beast || 0](sp);
    var colors = ['#fca5a5', '#fbbf24', '#c084fc', '#fb923c', '#f87171', '#60a5fa'];
    var col = colors[e.beast || 0];
    for (var si = 0; si < shots.length; si++) {
      if (this.enemyBullets.length >= T.enemyBulletMax) break;
      var sh = shots[si];
      var ang = base + sh[0];
      this.enemyBullets.push({
        x: e.x, y: e.y + 12,
        vx: Math.cos(ang) * sp * sh[1], vy: Math.sin(ang) * sp * sh[1],
        r: sh[2], life: 8, kind: e.kind || 'normal', color: col, beast: e.beast || 0
      });
    }
  };

  Engine.prototype._float = function (x, y, text, color, size) {
    // v9：同帧多个浮字自动错开，避免「BOMB! / +150 / 火力+1」叠成一团
    var now = this.time;
    if (this._lastFloatAt === now) {
      this._floatStack = (this._floatStack || 0) + 1;
      y -= (this._floatStack % 4) * 20;
    } else {
      this._lastFloatAt = now;
      this._floatStack = 0;
    }
    this.floats.push(new FloatText(x, y, text, color, size));
  };

  Engine.prototype._shake = function (v) {
    this.shake = Math.max(this.shake, v);
  };

  // ---------- 候选字符（移动端用） ----------
  Engine.prototype._updateCandidates = function () {
    var self = this;
    var set = {};
    var need = [];
    this.enemies.forEach(function (e) {
      if (e.dead || !self._canHit(e)) return; // 未进入射程的不进候选，避免点了没反应
      if (e.sequence) {
        // 序列怪：只提示当前要求输入的字符（最高优先级）
        if (e.seqIndex < e.sequence.length) need.push(e.sequence[e.seqIndex]);
      } else if (e.shield <= 0) {
        set[e.text] = 1;
      }
    });
    var others = Object.keys(set).sort();
    // 优先序列字符，其余补齐，最多 8 个
    var list = need.concat(others.filter(function (c) { return need.indexOf(c) < 0; })).slice(0, 8);
    var key = list.join('|');
    if (key !== this._candCache) {
      this._candCache = key;
      this._emit('candidates', { candidates: list, sequenceMode: need.length > 0 });
    }
    // v10：目标栏数据与候选同步刷新
    this._updateTargets();
  };

  // v10：字符显隐开关（隐藏后仍可在机下目标栏看到并输入）
  Engine.prototype.setCharVisible = function (v) {
    this.showChar = !!v;
    return this.showChar;
  };

  // v10：机下目标栏数据。序列/Boss 显示整串与进度，小怪显示字符；
  // 按「Boss > 序列精英 > 普通怪」排序，同档按生成顺序稳定排列，避免打字时乱跳。
  Engine.prototype._buildTargets = function () {
    var self = this;
    var rows = [];
    this.enemies.forEach(function (e) {
      if (!e || e.dead || !self._canHit(e)) return;
      var t = {
        uid: e.uid || 0, kind: e.kind || 'normal', color: e.color || '#4ade80', shield: e.shield || 0,
        text: '', done: 0, next: '', input: ''
      };
      if (e.sequence && e.chars && e.chars.length) {
        t.text = e.chars.join('');
        // done 按「已完成元素的字符数」累加，兼容整词元素
        var d = 0;
        for (var i = 0; i < e.seqIndex && i < e.chars.length; i++) d += String(e.chars[i]).length;
        t.done = d;
        t.next = String(e.sequence[e.seqIndex] || '');
        t.input = t.next;
      } else {
        t.text = String(e.text || '');
        t.done = 0;
        t.next = t.text;
        // 单字符怪点一下等于敲这个字；多字符（单词章节）整串发送
        t.input = t.text.length > 1 ? t.text : t.text.charAt(0);
      }
      if (t.text) rows.push(t);
    });
    var rank = function (k) { return k === 'boss' ? 0 : (k === 'elite' || k === 'sequence') ? 1 : 2; };
    rows.sort(function (a, b) {
      var r = rank(a.kind) - rank(b.kind);
      return r !== 0 ? r : (a.uid - b.uid);
    });
    return rows.slice(0, 10);
  };

  Engine.prototype._updateTargets = function () {
    var list = this._buildTargets();
    this.targets = list;
    var sig = '';
    for (var i = 0; i < list.length; i++) {
      sig += String(list[i].kind).charAt(0) + list[i].text + ':' + list[i].done + ':' + list[i].input + '|';
    }
    if (sig !== this._targetSig) {
      this._targetSig = sig;
      this._emit('targets', { targets: list });
    }
  };

  // ---------- 结算 ----------
  Engine.prototype._gameOver = function (win) {
    this.state = 'result';
    this.player.exitT = win ? 0 : null;   // v10：胜利才飞出
    this.audio[win ? 'win' : 'fail']();
    var self = this;
    // 结算前最后一批粒子
    this.enemies.forEach(function (e) { self._burst(e.x, e.y, e.color, 8, 0.6); });
    this._emit('result', {
      win: win,
      score: this.score, maxCombo: this.maxCombo, kills: this.kills,
      missed: this.missed, elapsed: this.elapsed,
      difficulty: this.difficulty.key, mode: this.mode
    });
  };

  Engine.prototype.forceEnd = function (win) { this._gameOver(!!win); };

  // 看广告复活：清空当前敌人，恢复血量，继续本局
  Engine.prototype.revive = function () {
    if (this.state !== 'result') return;
    this.enemies = [];
    this.bullets = [];
    this.missed = 0;
    this.combo = 0;
    this.player.invincible = 2;
    this.state = 'playing';
    this._emit('state', { state: 'playing', revived: true });
  };

  // ---------- 渲染 ----------
  Engine.prototype._draw = function () {
    var ctx = this.ctx;
    var self = this;
    var dpr = global.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 背景
    var grad = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    grad.addColorStop(0, '#0a0e27');
    grad.addColorStop(0.6, '#111435');
    grad.addColorStop(1, '#1a1040');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // 逻辑坐标系 + 震屏
    var sx = this.shake ? rand(-this.shake, this.shake) : 0;
    var sy = this.shake ? rand(-this.shake, this.shake) : 0;
    ctx.setTransform(this.scale, 0, 0, this.scale,
      this.offsetX + sx * this.scale * dpr, this.offsetY + sy * this.scale * dpr);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.W, this.H);
    ctx.clip();

    // 星空背景
    this._drawStars(ctx);
    // v10：掉落装备光柱画在实体后面，形成「从天而降」的纵深
    this.powerups.forEach(function (pu) { self._drawPowerupBeam(ctx, pu); });

    // 实体
    this.bullets.forEach(function (b) { b.draw(ctx); });
    this.charBullets.forEach(function (b) { b.draw(ctx); });
    // v9：敌弹（红色，必须最醒目）+ 火力道具（金色 P）
    this.enemyBullets.forEach(function (eb) {
      ctx.save();
      ctx.fillStyle = eb.color || '#ef4444';
      ctx.shadowColor = eb.color || '#f87171'; ctx.shadowBlur = 10;
      // 饕餮大咬弹画成方形，烛龙电弹画成菱形，其余圆弹
      if (eb.beast === 4) {
        ctx.fillRect(eb.x - eb.r, eb.y - eb.r, eb.r * 2, eb.r * 2);
      } else if (eb.beast === 5) {
        ctx.beginPath();
        ctx.moveTo(eb.x, eb.y - eb.r); ctx.lineTo(eb.x + eb.r, eb.y);
        ctx.lineTo(eb.x, eb.y + eb.r); ctx.lineTo(eb.x - eb.r, eb.y);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(eb.x - 1, eb.y - 1, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
    this.powerups.forEach(function (pu) { self._drawPowerupItem(ctx, pu); });
    this.enemies.forEach(function (e) { e.draw(ctx); });
    this.lightnings.forEach(function (l) { l.draw(ctx); });
    this.particles.forEach(function (p) { p.draw(ctx); });
    // v9：冲击波环 + Pixelfx 像素爆炸（画在粒子之上、玩家之下，不遮字）
    for (var rdi = 0; rdi < this.rings.length; rdi++) {
      var rr = this.rings[rdi];
      var a = clamp(rr.life / rr.max, 0, 1);
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = a > 0.5 ? '#fff' : rr.color;
      ctx.lineWidth = 1 + a * 2.5;
      ctx.beginPath(); ctx.arc(rr.x, rr.y, Math.max(0, rr.r), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (this.pixelFx) this.pixelFx.draw(ctx);
    this._drawPlayer(ctx);
    this._drawBattlePets(ctx);
    this.floats.forEach(function (f) { f.draw(ctx); });
    // v11：拾取的装备飞向左上角 HUD
    this.itemFlys.forEach(function (fly) { self._drawItemFly(ctx, fly); });
    // v10：机下目标输入栏（1-2 行，画在最上层，不遮战机）
    this._drawDock(ctx);

    // v13：底部虚线已移除（用户要求不显示），漏怪判定仍按 killZoneRatio 生效
    ctx.restore();

    // 全屏闪光
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.flash > 0) {
      ctx.globalAlpha = clamp(this.flash, 0, 1) * 0.55;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    // v9：CRT 扫描线，给像素画面加街机质感（很淡，不影响字符识别）
    if (this.scanlines !== false) {
      ctx.globalAlpha = 0.035;
      ctx.fillStyle = '#000';
      for (var sy0 = 0; sy0 < this.canvas.height; sy0 += 3) ctx.fillRect(0, sy0, this.canvas.width, 1);
    }
    ctx.globalAlpha = 1;
  };

  // v11：落地阴影 + 稀有度光柱（借鉴 战斗效果.html 的 drawDrops）
  Engine.prototype._drawPowerupBeam = function (ctx, pu) {
    var landY = pu.landY === undefined ? pu.y : pu.landY;
    var dh = clamp(1 - (landY - pu.y) / 140, 0.12, 1);
    ctx.save();
    ctx.globalAlpha = 0.12 + 0.3 * dh;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(pu.x + 2, landY + 10, 6 + 9 * dh, 2 + 3.5 * dh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (!(pu.big || (pu.rarity || 0) >= 4)) return;
    var col = pu.big ? '253,224,71' : '251,191,36';
    var top = Math.max(0, pu.y - 76);
    var h = Math.max(12, pu.y - top + 12);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createLinearGradient(0, pu.y + 10, 0, top);
    g.addColorStop(0, 'rgba(' + col + ',0.24)');
    g.addColorStop(1, 'rgba(' + col + ',0)');
    ctx.fillStyle = g;
    ctx.fillRect(pu.x - 3, top, 6, h);
    ctx.restore();
  };

  // v11：掉落物本体 —— 稀有度光晕 + 橙色菱形框 + 剑/盾/杖/血包外形
  Engine.prototype._drawPowerupItem = function (ctx, pu) {
    var bob = pu.landed ? Math.sin(pu.t * 2.6 + pu.ph) * 2.2 : 0;
    var rare = pu.big || (pu.rarity || 0) >= 4;
    var main = rare ? '#fde047' : '#fb923c';
    var glow = rare ? '#fde047' : '#fbbf24';
    var pulse = 0.72 + Math.sin(pu.t * 6 + pu.seed) * 0.28;
    ctx.save();
    ctx.translate(pu.x, pu.y + bob);
    // 外光晕
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var halo = ctx.createRadialGradient(0, 0, 1, 0, 0, rare ? 30 : 24);
    halo.addColorStop(0, 'rgba(' + (rare ? '253,224,71' : '251,146,60') + ',' + (0.5 * pulse).toFixed(3) + ')');
    halo.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, rare ? 30 : 24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // v12：去掉最外层菱形/方形框，只留一团柔和暗底把装备从背景里托出来
    var pad = ctx.createRadialGradient(0, 0, 1, 0, 0, 15);
    pad.addColorStop(0, 'rgba(8,6,18,0.66)');
    pad.addColorStop(1, 'rgba(8,6,18,0)');
    ctx.fillStyle = pad;
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    // 落地躺平 / 空中旋转；本体放大一圈，去掉框后依然看得清
    ctx.rotate(pu.landed ? (pu.rot || -0.5) * 0.55 : (pu.rot || 0) * 0.5);
    ctx.scale(1.22, 1.22);
    // 装备外形
    var kind = pu.kind || (rare ? 'staff' : 'sword');
    if (kind === 'sword') {
      ctx.fillStyle = main; ctx.fillRect(-1.5, -10, 3, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(-5, -2, 10, 2.5);
      ctx.fillStyle = '#8a5c2c'; ctx.fillRect(-2, 4, 4, 6);
    } else if (kind === 'shield') {
      ctx.fillStyle = main;
      ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, -8); ctx.lineTo(7, 1);
      ctx.quadraticCurveTo(7, 8, 0, 11); ctx.quadraticCurveTo(-7, 8, -7, 1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(0, 7); ctx.moveTo(-4, -1); ctx.lineTo(4, -1); ctx.stroke();
    } else if (kind === 'staff') {
      ctx.strokeStyle = '#a3713f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-4, 9); ctx.lineTo(3, -5); ctx.stroke();
      var orb = ctx.createRadialGradient(4, -9, 0, 4, -9, 7);
      orb.addColorStop(0, '#fff'); orb.addColorStop(0.4, glow); orb.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.arc(4, -9, 7, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#f4f6fb';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-8, -6, 16, 12, 3); else ctx.rect(-8, -6, 16, 12);
      ctx.fill();
      ctx.fillStyle = '#ff4d5e';
      ctx.fillRect(-1.6, -4.5, 3.2, 9); ctx.fillRect(-4.5, -1.6, 9, 3.2);
      ctx.strokeStyle = glow; ctx.lineWidth = 1.2; ctx.stroke();
    }
    // 环绕火花
    for (var i = 0; i < 3; i++) {
      var a = pu.t * 2.6 + i * Math.PI * 2 / 3;
      var rr = 16 + Math.sin(pu.t * 5 + i) * 2;
      ctx.globalAlpha = 0.5 + Math.sin(pu.t * 7 + i) * 0.3;
      ctx.fillStyle = '#fff7cc';
      ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr * 0.7, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  };

  // v11：拾取后的装备图标飞向左上角火力 HUD
  Engine.prototype._drawItemFly = function (ctx, fly) {
    var a = clamp(1 - fly.t / 0.9, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(fly.x, fly.y);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 13);
    g.addColorStop(0, fly.color); g.addColorStop(1, 'rgba(251,191,36,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fly.kind === 'shield' ? '盾' : fly.kind === 'staff' ? '杖' : fly.kind === 'med' ? '血' : '剑', 0, 1);
    ctx.restore();
  };

  // v10：机下目标输入栏。1-2 行字符块，已输入变绿划线、下一个金色高亮；
  // 点击/触摸字符块等价于输入，Web 与三端共用同一套绘制。
  Engine.prototype._drawDock = function (ctx) {
    var list = this.targets || [];
    this._dockRects = [];
    // v11：怪身上不再有数字，显隐开关现在收口为「机下目标栏」显隐
    if (!this.showChar || !list.length || this.state !== 'playing') return;
    var W = this.W, H = this.H;
    var chipH = 27, gap = 6, rowGap = 4;
    var font = 'bold 15px "SF Mono", Consolas, "Courier New", monospace';
    var self = this;

    function rr(x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
      else ctx.rect(x, y, w, h);
    }

    ctx.save();
    ctx.font = font;
    var unit = Math.max(8, ctx.measureText('0').width);
    var maxW = W - 20;
    var chips = [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      var badge = t.kind === 'boss' ? 'BOSS' : (t.kind === 'elite' || t.kind === 'sequence') ? 'SEQ' : '';
      var badgeW = badge ? 26 : 0;
      var cw = Math.min(12 + badgeW + t.text.length * unit + 6, maxW);
      chips.push({ t: t, w: cw, badge: badge, badgeW: badgeW });
    }
    // 贪心分两行，放不下就丢弃多余目标（最多 10 个，实际很少溢）
    var rows = [[], []];
    var rowW = [0, 0];
    var r = 0;
    for (var ci = 0; ci < chips.length; ci++) {
      var need = chips[ci].w + (rowW[r] > 0 ? gap : 0);
      if (rowW[r] + need > maxW) {
        if (r === 0) { r = 1; need = chips[ci].w; }
        else break;
      }
      rows[r].push(chips[ci]);
      rowW[r] += need;
    }

    // 底部渐变（不是模糊框，只是让字符在云层上更清楚）
    var bg = ctx.createLinearGradient(0, H - 92, 0, H);
    bg.addColorStop(0, 'rgba(4,6,18,0)');
    bg.addColorStop(1, 'rgba(4,6,18,0.6)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, H - 92, W, 92);

    var totalRows = rows[1].length ? 2 : 1;
    var totalH = totalRows * chipH + (totalRows - 1) * rowGap;
    var startY = H - 10 - totalH;

    for (var ri = 0; ri < totalRows; ri++) {
      var row = rows[ri];
      if (!row.length) continue;
      var rw = 0;
      for (var k = 0; k < row.length; k++) rw += row[k].w + (k ? gap : 0);
      var x = (W - rw) / 2;
      var y = startY + ri * (chipH + rowGap);
      for (var j = 0; j < row.length; j++) {
        var chip = row[j], tt = chip.t;
        var boss = tt.kind === 'boss';
        // 底 + 边框
        ctx.fillStyle = 'rgba(6,10,24,0.84)';
        ctx.strokeStyle = boss ? '#ff5a5a' : tt.color;
        ctx.lineWidth = boss ? 1.6 : 1.1;
        if (boss) { ctx.shadowColor = '#ff5a5a'; ctx.shadowBlur = 10; }
        rr(x, y, chip.w, chipH, 6);
        ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;

        var cx = x + 7;
        var cy = y + chipH / 2;
        if (chip.badge) {
          ctx.fillStyle = boss ? '#ff5a5a' : '#fbbf24';
          ctx.font = 'bold 8px system-ui, sans-serif';
          ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(chip.badge, cx, cy + 0.5);
          cx += chip.badgeW;
        }
        var text = tt.text;
        var doneEnd = Math.min(text.length, tt.done);
        var nextEnd = Math.min(text.length, tt.done + Math.max(1, (tt.next || '').length));
        if (doneEnd >= text.length) nextEnd = doneEnd;

        // 高亮框：下一个要输入的字符（可能是一整词）
        if (nextEnd > doneEnd) {
          var bx = cx + doneEnd * unit - 2;
          var bw2 = (nextEnd - doneEnd) * unit + 4;
          var pulse = 0.16 + (Math.sin(self.time * 6 + j) * 0.5 + 0.5) * 0.14;
          ctx.fillStyle = 'rgba(253,224,71,' + pulse.toFixed(3) + ')';
          ctx.strokeStyle = 'rgba(253,224,71,0.85)';
          ctx.lineWidth = 1;
          rr(bx, y + 4, bw2, chipH - 8, 4);
          ctx.fill(); ctx.stroke();
        }
        // 字符
        ctx.font = font;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        for (var si = 0; si < text.length; si++) {
          var chx = cx + si * unit;
          if (si < doneEnd) {
            ctx.fillStyle = 'rgba(74,222,128,0.55)';
            ctx.fillText(text.charAt(si), chx, cy + 1);
            ctx.strokeStyle = 'rgba(74,222,128,0.55)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(chx, cy + 1); ctx.lineTo(chx + unit * 0.9, cy + 1); ctx.stroke();
          } else if (si < nextEnd) {
            ctx.fillStyle = '#fde047';
            ctx.fillText(text.charAt(si), chx, cy + 1);
          } else {
            ctx.fillStyle = '#e2e8f0';
            ctx.fillText(text.charAt(si), chx, cy + 1);
          }
        }
        this._dockRects.push({ x: x, y: y, w: chip.w, h: chipH, key: tt.input, uid: tt.uid });
        x += chip.w + gap;
      }
    }
    ctx.restore();
  };

  // v9：三层视差卷轴。远星最慢、中云次之、近地形最快，营造经典打飞机的纵深。
  Engine.prototype._drawStars = function (ctx) {
    var self = this;
    // 远景星：保留原来的星，但部分做成 2px 像素方块（不是圆），更街机
    this.stars.forEach(function (s) {
      var y = (s.y + self.bgPhase * s.v) % self.H;
      ctx.globalAlpha = 0.3 + s.s * 0.25;
      ctx.fillStyle = s.s > 1.6 ? '#fff' : '#cbd5e1';
      if (s.s > 1.6) ctx.fillRect(Math.round(s.x), Math.round(y), 2, 2);
      else { ctx.beginPath(); ctx.arc(s.x, y, s.s, 0, Math.PI * 2); ctx.fill(); }
    });
    // 中景：像素云带，缓慢向下卷动（用矩形拼出阶梯状边缘）
    this.clouds.forEach(function (c) {
      var cy = (c.y + self.bgPhase * c.v) % (self.H + 80) - 40;
      ctx.globalAlpha = c.a;
      ctx.fillStyle = '#7dd3fc';
      var px = Math.round(c.x), py = Math.round(cy);
      ctx.fillRect(px, py, Math.round(c.s), 5);
      ctx.fillRect(px + 6, py - 5, Math.round(c.s * 0.5), 5);
      ctx.fillRect(px - 4, py + 5, Math.round(c.s * 0.7), 4);
    });
    // 近景：底部地形剪影，快速掠过，给「在飞」的强暗示
    this.terrain.forEach(function (t) {
      var ty = (t.y + self.bgPhase * t.v) % (self.H + 120) - 60;
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#1e3a5f';
      var px = Math.round(t.x), py = Math.round(ty);
      ctx.fillRect(px, py, Math.round(t.w), Math.round(t.h));
      ctx.fillRect(px + 8, py - 6, Math.round(t.w * 0.6), 6);
      ctx.fillRect(px - 6, py + 4, Math.round(t.w * 0.45), 5);
    });
    ctx.globalAlpha = 1;
  };

  Engine.prototype._drawPlayer = function (ctx) {
    var p = this.player;
    // v10：飞入偏移（开局从屏幕下方升上来）
    var off = 0;
    if (p.enter < 1) {
      var k = 1 - Math.pow(1 - p.enter, 3);
      off = (1 - k) * (this.H - this.baseY + 110);
    }
    var py = p.y + off;
    ctx.save();
    if (p.invincible > 0 && Math.floor(this.time * 12) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.translate(p.x, py);
    ctx.rotate(p.tilt || 0);
    // v9：像素战机 + 像素尾焰；v10 加侧倾与飞出姿态
    if (TS.PixelArt) {
      var boost = p.exitT !== null ? Math.min(3, 1 + p.exitT * 2) : 1;
      TS.PixelArt.flame(ctx, 0, 10, this.time * boost, '#fb923c');
      TS.PixelArt.draw(ctx, 'ship', 0, 0, 2.1);
    } else {
      var flame = 10 + Math.sin(this.time * 20) * 4;
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-8, 12); ctx.lineTo(0, 12 + flame); ctx.lineTo(8, 12); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e2e8f0'; ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(16, 14); ctx.lineTo(0, 8); ctx.lineTo(-16, 14);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };

  // v8：出战宠物显示在玩家两侧，随玩家移动、上下浮动，带品质色光环与能量粒子
  // 纯表现层：宠物的属性加成已在 Growth 里算进 charStats，这里不重复加伤害。
  var PET_COLOR = ['#c3cbd8', '#4ade80', '#60a5fa', '#c084fc', '#fbbf24', '#ff5a5a'];
  Engine.prototype._drawBattlePets = function (ctx) {
    var pets = this.battlePets || [];
    if (!pets.length) return;
    var self = this;
    pets.forEach(function (pet, i) {
      var side = i === 0 ? -1 : 1;
      var px = self.player.x + side * 34;
      var py = self.player.y + 6 + Math.sin(self.time * 3 + i * 1.7) * 5;
      var q = Math.max(0, Math.min(5, pet.q || 0));
      var c = PET_COLOR[q];
      ctx.save();
      ctx.translate(px, py);
      if (self.player.invincible > 0 && Math.floor(self.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
      // v12：能量光环退到身后，宠物本体换成 16x16 像素山海经灵兽
      var pulse = 0.7 + Math.sin(self.time * 5 + i) * 0.16;
      ctx.globalAlpha *= pulse;
      ctx.strokeStyle = c; ctx.lineWidth = 1.2; ctx.shadowColor = c; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(0, 2, 17, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      if (TS.PixelArt && TS.PixelArt.drawPet) {
        TS.PixelArt.drawPet(ctx, q, 0, 2, 1.55, self.time + i);
      } else {
        // 老浏览器兜底：仍用原来的圆形轮廓
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(0, 3, 10, 0, Math.PI * 2); ctx.fill();
      }
      // 像素光点：贴身两颗，跟随呼吸闪烁
      ctx.fillStyle = '#fff7cc';
      for (var pi = 0; pi < 2; pi++) {
        var pa = self.time * 2.2 + pi * 2.4 + i;
        ctx.globalAlpha = 0.35 + Math.sin(pa * 2) * 0.25;
        ctx.fillRect(Math.cos(pa) * 17 - 1, 2 + Math.sin(pa) * 15 - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
      // 与玩家的连携线
      ctx.globalAlpha = 0.22 + Math.sin(self.time * 4 + i) * 0.08;
      ctx.strokeStyle = c; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-side * 16, -6); ctx.lineTo(-side * 34, -4); ctx.stroke();
      ctx.restore();
    });
  };

  TS.Engine = Engine;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
