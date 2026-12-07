/**
 * 字弹突击 - 小游戏通用 Canvas UI 层
 * 微信/抖音/TapTap 小游戏没有 DOM，这里用纯 canvas 绘制菜单并处理触摸，
 * 复用同一个 Engine 核心。三端共用此文件。
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike;
  var CFG = TS.config;

  function MiniApp(canvas, platform, api) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.platform = platform;
    this.api = api || {};
    this.storage = new TS.Storage('typestrike_', platform.storage);
    this.profile = this.storage.loadProfile();
    // v2：初始化经济/成长/宠物存档并恢复体力
    if (TS.Economy) { TS.Economy.ensure(this.profile); TS.Growth.ensure(this.profile); TS.Pet.ensure(this.profile); TS.Economy.recover(this.profile); }
    // v7：读音默认关闭，玩家可在每张关卡卡片右上角点开
    if (this.profile.speakEnabled === undefined) this.profile.speakEnabled = false;
    this.fireMode = 'auto';
    this.engine = new TS.Engine(canvas, { platform: platform });
    this.engine.pronunciation.setEnabled(this.profile.speakEnabled);
    // 小游戏无 TTS：读音降级为显示大字提示（引擎会 emit，这里简单 toast）
    if (TS.Pronunciation) {
      this.engine.pronunciation.setCustom(function (text) { /* 小游戏无语音，视觉提示已在粒子/飘字体现 */ });
    }
    this.engine.externalRender = true; // 由 MiniApp 统一调度绘制
    this.W = canvas.width;
    this.H = canvas.height;
    this.screen = 'menu';
    this.levelsScroll = 0;
    this.pendingResult = null;
    this.lastDiff = CFG.DIFFICULTY.easy;
    this.selChapter = 1;
    this.selLevel = 0;
    this.buttons = [];
    this.lastResult = null;
    // v3：转盘动画状态（角度缓动逼近目标）
    this.wheelAngle = 0;
    this.wheelTarget = 0;
    this.wheelSpinUntil = 0;
    this._bindEngine();
    this._bindTouch();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  MiniApp.prototype._bindEngine = function () {
    var self = this;
    this.engine.listeners = {
      state: function (d) {
        if (d.state === 'playing') self.screen = 'game';
      },
      tick: function () {},
      combo: function () {},
      score: function () {},
      miss: function () {},
      candidates: function (d) { self.candidates = d.candidates; },
      perfect: function () { self._toast('完美击杀！'); },
      boss: function () { self._toast('BOSS 来袭！按顺序击中字符'); },
      result: function (d) { self._onResult(d); }
    };
  };

  MiniApp.prototype._onResult = function (d) {
    this.pendingResult = d;
    var p = this.profile;
    p.totalGames++; p.totalKills += d.kills;
    if (d.score > p.bestScore) p.bestScore = d.score;
    if (d.maxCombo > p.bestCombo) p.bestCombo = d.maxCombo;
    if (d.win && this.engine.mode === 'level') {
      // 星星由外部选择关卡时记录，这里简化
    }
    // v2：结算金币 + 经验
    if (TS.Economy && TS.Growth) {
      var coinReward = d.win ? ({ easy: 30, normal: 60, hard: 120 }[d.difficulty] || 30) + d.kills * 2 : Math.floor(d.kills / 2);
      if (d.win && p.doubleCards > 0) { coinReward *= 2; p.doubleCards--; }
      TS.Economy.addCoins(p, coinReward);
      var exp = d.win ? (TS.data.GROWTH.expReward[d.difficulty] || 20) + d.kills : Math.floor(d.kills / 2);
      TS.Growth.gainExp(p, exp);
    }
    this.storage.saveProfile(p);
    this.screen = 'result';
    this.lastResult = d;
    this._resultT0 = Date.now();
  };

  MiniApp.prototype._bindTouch = function () {
    var self = this;
    var api = this.api;
    function pos(e) {
      var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!t) return null;
      return { x: t.clientX, y: t.clientY };
    }
    function onStart(e) {
      var p = pos(e);
      if (!p) return;
      self.engine.audio.resume();
      if (self.screen === 'game') {
        // 游戏中：点候选字符按钮或移动飞机
        var hit = self._hitCandidate(p.x, p.y);
        if (hit) { self.engine.typeChar(hit.key, hit.uid); return; }
        self._movePlane(p.x);
      } else {
        self._clickButton(p.x, p.y);
      }
    }
    function onMove(e) {
      if (self.screen !== 'game') return;
      var p = pos(e);
      if (p) self._movePlane(p.x);
    }
    if (api.onTouchStart) {
      api.onTouchStart(onStart);
      api.onTouchMove(onMove);
    } else {
      this.canvas.addEventListener('touchstart', onStart, { passive: false });
      this.canvas.addEventListener('touchmove', onMove, { passive: false });
    }
  };

  MiniApp.prototype._movePlane = function (cssX) {
    // canvas 逻辑坐标换算：小游戏 canvas 用物理像素，简单按宽度比例
    var lx = cssX * (this.engine.W / this.canvas.width);
    this.engine.player.x = Math.max(24, Math.min(this.engine.W - 24, lx));
  };

  // v10：机下目标栏由引擎绘制，这里把触摸坐标换算成逻辑坐标后命中字符块
  MiniApp.prototype._hitCandidate = function (x, y) {
    var e = this.engine;
    if (!e || !e._dockRects || !e._dockRects.length) return null;
    var lx = x * (e.W / this.canvas.width);
    var ly = y * (e.H / this.canvas.height);
    for (var i = 0; i < e._dockRects.length; i++) {
      var r = e._dockRects[i];
      if (lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h) return r;
    }
    return null;
  };

  // ---------- 按钮系统 ----------
  MiniApp.prototype._button = function (label, x, y, w, h, action, style) {
    this.buttons.push({ label: label, x: x, y: y, w: w, h: h, action: action, style: style || 'normal' });
  };

  MiniApp.prototype._clickButton = function (x, y) {
    // 开箱结果弹窗：点击任意处关闭
    if (this._modal) { this._modal = null; return; }
    for (var i = 0; i < this.buttons.length; i++) {
      var b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.platform.vibrate && this.platform.vibrate(8);
        b.action();
        return;
      }
    }
  };

  MiniApp.prototype._loop = function () {
    requestAnimationFrame(this._loop);
    this.buttons = [];
    var ctx = this.ctx;
    var W = this.canvas.width, H = this.canvas.height;
    if (this.screen === 'game') {
      // 游戏画面：引擎绘制 + 自绘 HUD + 候选字符
      this.engine._draw();
      this._drawGameHUD(ctx, W, H);
    } else {
      ctx.fillStyle = '#0a0e27';
      ctx.fillRect(0, 0, W, H);
      // 转盘缓动：目标角度逐步逼近，制造旋转动画
      if (this.screen === 'spin' && this.wheelAngle < this.wheelTarget) {
        this.wheelAngle += Math.max(2, (this.wheelTarget - this.wheelAngle) * 0.045);
        if (this.wheelTarget - this.wheelAngle < 1) this.wheelAngle = this.wheelTarget;
      }
      if (this.screen === 'menu') this._drawMenu(ctx, W, H);
      else if (this.screen === 'levels') this._drawLevels(ctx, W, H);
      else if (this.screen === 'daily') this._drawDaily(ctx, W, H);
      else if (this.screen === 'difficulty') this._drawDiff(ctx, W, H);
      else if (this.screen === 'pets') this._drawPets(ctx, W, H);
      else if (this.screen === 'spin') this._drawSpin(ctx, W, H);
      else if (this.screen === 'gear') this._drawGear(ctx, W, H);
      else if (this.screen === 'growth') this._drawGrowth(ctx, W, H);
      else if (this.screen === 'debug') this._drawDebug(ctx, W, H);
      else if (this.screen === 'result') this._drawResult(ctx, W, H);
    }
  };

  MiniApp.prototype._drawButton = function (ctx, b) {
    var g = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
    if (b.style === 'primary') { g.addColorStop(0, '#0891b2'); g.addColorStop(1, '#7c3aed'); }
    else if (b.style === 'gold') { g.addColorStop(0, '#3f2f0a'); g.addColorStop(1, '#1e1b34'); }
    else { g.addColorStop(0, '#1e2950'); g.addColorStop(1, '#161a38'); }
    ctx.fillStyle = g;
    ctx.strokeStyle = b.style === 'gold' ? '#fbbf24' : 'rgba(56,189,248,0.35)';
    ctx.lineWidth = 1.5;
    var r = 12;
    ctx.beginPath();
    ctx.moveTo(b.x + r, b.y);
    ctx.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, r);
    ctx.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, r);
    ctx.arcTo(b.x, b.y + b.h, b.x, b.y, r);
    ctx.arcTo(b.x, b.y, b.x + b.w, b.y, r);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = b.style === 'gold' ? '#fbbf24' : '#fff';
    // 文字自适应：超出按钮内宽时按比例缩字号，避免长标签溢出
    var fs = 17;
    ctx.font = 'bold ' + fs + 'px system-ui, sans-serif';
    var maxW = b.w - 16;
    var tw = ctx.measureText ? ctx.measureText(b.label).width : 0;
    if (tw > maxW && tw > 0) {
      fs = Math.max(11, Math.floor(fs * maxW / tw));
      ctx.font = 'bold ' + fs + 'px system-ui, sans-serif';
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
  };

  MiniApp.prototype._drawMenu = function (ctx, W, H) {
    var self = this;
    var cx = W / 2;
    ctx.textAlign = 'center';
    ctx.font = 'bold 38px system-ui, sans-serif';
    var g = ctx.createLinearGradient(cx - 100, 0, cx + 100, 0);
    g.addColorStop(0, '#22d3ee'); g.addColorStop(0.5, '#e879f9'); g.addColorStop(1, '#fbbf24');
    ctx.fillStyle = g;
    ctx.fillText('字弹突击', cx, H * 0.13);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('TYPE STRIKE', cx, H * 0.13 + 28);

    if (TS.Economy) TS.Economy.recover(this.profile);
    var stam = this.profile.stamina || 0;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('金币 ' + (this.profile.coins || 0) + '   ·   体力 ' + stam + '/' + (TS.Economy ? TS.Economy.staminaMax(this.profile) : 20)
      + '   ·   Lv.' + ((this.profile.playerStats && this.profile.playerStats.level) || 1), cx, H * 0.21);
    // 发射模式切换按钮
    this._button('发射：' + (this.fireMode === 'input' ? '输入·秒杀×1.5' : '自动射击') + ' ⇄',
      (W - Math.min(W - 60, 340)) / 2, H * 0.245, Math.min(W - 60, 340), 40,
      function () { self._toggleFireMode(); }, 'gold');

    var bw = Math.min(W - 60, 340), bx = (W - bw) / 2;
    var y0 = H * 0.315, gap = 10, bh = 46;
    var i = 0;
    this._button('▶  开始闯关', bx, y0 + (gap + bh) * i++, bw, bh, function () { self.screen = 'levels'; }, 'primary');
    this._button('◷  每日挑战', bx, y0 + (gap + bh) * i++, bw, bh, function () { self.screen = 'daily'; });
    this._button('∞  无尽模式', bx, y0 + (gap + bh) * i++, bw, bh, function () { self._startEndless(); });
    this._button('✦  宠物养成', bx, y0 + (gap + bh) * i++, bw, bh, function () { self.screen = 'pets'; });
    this._button('◎  幸运转盘', bx, y0 + (gap + bh) * i++, bw, bh, function () { self.screen = 'spin'; }, 'gold');
    this._button('⚔ 装备  ▲ 成长  + 体力', bx, y0 + (gap + bh) * i++, bw, bh, function () { self.screen = 'gear'; });
    // v8：调试入口（用户要求所有项目都要有可改数值的调试按钮）
    this._button('⚙ 数值调试', bx, y0 + (gap + bh) * i++, bw, 38, function () { self.screen = 'debug'; });
    // 候选区清掉
    this.candidates = null;
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  // v6：关卡卡片（与网页端同一套「点亮才连下一关」规则）
  MiniApp.prototype._levelCleared = function (ch, lv) {
    return ((this.profile.stars || {})[ch + '-' + lv] || 0) > 0;
  };
  MiniApp.prototype._levelUnlocked = function (ch, lv) {
    if (lv > 0) return this._levelCleared(ch, lv - 1);
    if (ch <= 1) return true;
    return this._levelCleared(ch - 1, CFG.LEVELS_PER_CHAPTER - 1);
  };
  MiniApp.prototype._chapterUnlocked = function (id) {
    return this._levelUnlocked(id, 0);
  };
  MiniApp.prototype._chapterStars = function (id) {
    var s = this.profile.stars || {}, sum = 0;
    for (var i = 0; i < CFG.LEVELS_PER_CHAPTER; i++) sum += (s[id + '-' + i] || 0);
    return sum;
  };

  // 卡片里的场景缩略图：天空渐变 + 星/月 + 两层地形剪影（纯 Canvas，无图片）
  MiniApp.prototype._drawStageArt = function (ctx, x, y, w, h, chId, lv) {
    var sc = (TS.Assets && TS.Assets.STAGE_SCENE && TS.Assets.STAGE_SCENE[chId]) ||
      { sky: ['#071a33', '#0e3a5c'], land: ['#16405e', '#0a1c2e'], accent: '#22d3ee', kind: 'mountain' };
    ctx.save();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 11); else ctx.rect(x, y, w, h);
    ctx.clip();
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, sc.sky[0]); g.addColorStop(1, sc.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // 星
    ctx.fillStyle = 'rgba(219,234,254,0.75)';
    for (var i = 0; i < 7; i++) {
      var sx = x + ((i * 37 + lv * 13) % Math.max(1, w - 10)) + 5;
      var sy = y + ((i * 23 + 7) % Math.max(1, h * 0.45));
      ctx.beginPath(); ctx.arc(sx, sy, i % 2 ? 0.9 : 1.4, 0, Math.PI * 2); ctx.fill();
    }
    // 月亮
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = sc.accent;
    ctx.beginPath(); ctx.arc(x + w * 0.72, y + h * 0.2, w * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(x + w * 0.72, y + h * 0.2, w * 0.10, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // 地形两层：按 kind 给不同峰高，颜色差异已经足够区分章节
    var kinds = { mountain: [0.42, 0.28], hill: [0.30, 0.20], spire: [0.55, 0.35], city: [0.40, 0.26], pagoda: [0.45, 0.30], dune: [0.26, 0.18], forest: [0.38, 0.24] };
    var kk = kinds[sc.kind] || kinds.mountain;
    for (var L = 0; L < 2; L++) {
      var peak = kk[L];
      var baseY = y + h * (0.62 + L * 0.14);
      ctx.fillStyle = sc.land[L];
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, baseY);
      var steps = 5;
      for (var s = 0; s <= steps; s++) {
        var px = x + (w * s) / steps;
        var py = baseY - (s % 2 === 0 ? h * peak * (0.7 + (s % 3) * 0.15) : h * peak * 0.28);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

  MiniApp.prototype._drawLevels = function (ctx, W, H) {
    var self = this;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('选择关卡', W / 2, 44);

    var chId = Math.min(CFG.CHAPTERS.length, Math.max(1, this.selChapter || 1));
    var ch = CFG.CHAPTERS[chId - 1];
    var n = CFG.LEVELS_PER_CHAPTER;

    // 章节切换
    this._button('‹', 14, 62, 40, 40, function () { self.selChapter = Math.max(1, chId - 1); });
    this._button('›', W - 54, 62, 40, 40, function () { self.selChapter = Math.min(CFG.CHAPTERS.length, chId + 1); });
    ctx.textAlign = 'center';
    ctx.fillStyle = ch.color; ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('第' + ch.id + '章 · ' + ch.name, W / 2, 80);
    ctx.fillStyle = '#94a3b8'; ctx.font = '11px system-ui, sans-serif';
    var desc = ch.desc.length > 18 ? ch.desc.slice(0, 18) + '…' : ch.desc;
    ctx.fillText(this._chapterStars(ch.id) + '/' + (n * 3) + ' ★ · ' + desc, W / 2, 97);

    // 卡片排布：5 张 + 4 个连接箭头
    var margin = 14, gap = 5, arrowW = 13;
    var usable = W - margin * 2 - (n - 1) * (gap * 2 + arrowW);
    var cardW = Math.max(52, usable / n);
    var cardH = cardW * 1.34;
    var cardY = 118;
    for (var i = 0; i < n; i++) {
      (function (idx) {
        var x = margin + idx * (cardW + gap * 2 + arrowW);
        var key = ch.id + '-' + idx;
        var st = (self.profile.stars || {})[key] || 0;
        var unlocked = self._levelUnlocked(ch.id, idx);
        var cleared = st > 0;
        var isCur = unlocked && !cleared;

        self._drawStageArt(ctx, x, cardY, cardW, cardH, ch.id, idx);
        // 未解锁压暗
        if (!unlocked) {
          ctx.fillStyle = 'rgba(4,8,20,0.68)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, cardY, cardW, cardH, 11); else ctx.rect(x, cardY, cardW, cardH);
          ctx.fill();
        }
        // 边框
        ctx.lineWidth = cleared || isCur ? 2 : 1;
        ctx.strokeStyle = (cleared || isCur) ? ch.color : 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, cardY, cardW, cardH, 11); else ctx.rect(x, cardY, cardW, cardH);
        ctx.stroke();
        // 奖牌（左移，给右上角读音开关让位）
        var mw = Math.min(9, cardW / 6);
        for (var m = 0; m < 3; m++) {
          var mx = x + cardW / 2 - 8 + (m - 1) * (mw + 2);
          ctx.beginPath(); ctx.arc(mx, cardY + 10, mw / 2, 0, Math.PI * 2);
          ctx.fillStyle = m < st ? '#fbbf24' : 'rgba(8,14,30,0.75)';
          ctx.fill();
          if (m < st) { ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 1; ctx.stroke(); }
        }
        // 读音开关（每张卡右上角，默认🔇，点一下开）
        var speakOn = !!self.profile.speakEnabled;
        var sx = x + cardW - 10, sy = cardY + 10;
        ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.fillStyle = speakOn ? 'rgba(8,47,73,0.95)' : 'rgba(2,6,18,0.9)'; ctx.fill();
        ctx.strokeStyle = speakOn ? '#22d3ee' : 'rgba(148,163,184,0.45)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = speakOn ? '#67e8f9' : '#94a3b8';
        ctx.font = '10px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(speakOn ? '🔊' : '🔇', sx, sy + 3);
        self.buttons.push({
          label: '', x: sx - 9, y: sy - 9, w: 18, h: 18, style: 'normal',
          action: function () { self._toggleSpeak(); }
        });
        // 名牌
        ctx.fillStyle = 'rgba(4,8,20,0.9)';
        ctx.fillRect(x, cardY + cardH - 26, cardW, 26);
        ctx.fillStyle = '#e8eefc'; ctx.font = 'bold ' + Math.max(9, Math.min(12, cardW / 8)) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('第 ' + (idx + 1) + ' 关', x + cardW / 2, cardY + cardH - 13);
        if (cleared) {
          ctx.fillStyle = '#fbbf24'; ctx.font = '9px system-ui, sans-serif';
          ctx.fillText(st + '★', x + cardW / 2, cardY + cardH - 3);
        }
        // 卡片下方：通关可扫荡 / 当前挑战中 / 未解锁显示「未待解锁」
        var fy = cardY + cardH + 4;
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, fy, cardW, 18, 5); }
        else { ctx.beginPath(); ctx.rect(x, fy, cardW, 18); }
        ctx.fillStyle = cleared ? '#f59e0b'
          : (unlocked ? 'rgba(8,47,73,0.75)' : 'rgba(15,23,42,0.85)');
        ctx.fill();
        ctx.fillStyle = cleared ? '#3b2405' : (unlocked ? '#67e8f9' : '#94a3b8');
        ctx.font = 'bold ' + Math.max(8, Math.min(10, cardW / 6)) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(cleared ? '扫荡' : (unlocked ? '挑战中' : '未待解锁'), x + cardW / 2, fy + 13);
        if (cleared) {
          self.buttons.push({
            label: '', x: x, y: fy, w: cardW, h: 18, style: 'normal',
            action: function () { self._sweepLevel(ch.id, idx); }
          });
        }
        // 命中区（不绘制背景）
        self.buttons.push({
          label: '', x: x, y: cardY, w: cardW, h: cardH, style: 'normal',
          action: function () {
            if (!unlocked) { self._toast('先通关前一关'); return; }
            self.selChapter = ch.id;
            self.selLevel = idx;
            self._openDiff();
          }
        });
        // 连接箭头
        if (idx < n - 1) {
          ctx.fillStyle = cleared ? '#22d3ee' : 'rgba(148,163,184,0.35)';
          ctx.font = '10px system-ui, sans-serif';
          ctx.fillText('➤', x + cardW + gap + arrowW / 2, cardY + cardH / 2);
        }
      })(i);
    }

    // 提示 + 扫荡
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(this._chapterUnlocked(ch.id) ? '点亮一关，下一关自动连通' : '通关上一章最后一关解锁本章', W / 2, cardY + cardH + 34);

    var swLeft = TS.Economy ? TS.Economy.sweepLeft(this.profile) : 0;
    var swLimit = TS.Economy ? TS.Economy.sweepLimit(this.profile) : 3;
    var bwx = Math.min(W - 50, 360), bxx = (W - bwx) / 2;
    var swY = cardY + cardH + 46;
    this._button('扫荡 ' + swLeft + '/' + swLimit + ' 次', bxx, swY, bwx * 0.6 - 4, 34, function () {
      for (var c = 1; c <= CFG.CHAPTERS.length; c++) {
        for (var l = 0; l < CFG.LEVELS_PER_CHAPTER; l++) {
          if ((self.profile.stars || {})[c + '-' + l]) { self._sweepChapter(c); return; }
        }
      }
      self._toast('还没有通关关卡可扫荡');
    }, 'gold');
    this._button('广告+1', bxx + bwx * 0.6 + 4, swY, bwx * 0.4 - 4, 34, function () { self._watchSweepAd(); });
    this._button('‹ 返回', 14, 16, 74, 32, function () { self.screen = 'menu'; });

    this.buttons.forEach(function (b) {
      if (b.label) self._drawButton(ctx, b);
    });
  };

  MiniApp.prototype._openDiff = function () {
    var self = this;
    var W = this.canvas.width, H = this.canvas.height;
    this.buttons = [];
    this.selLevel = this.selLevel || 0;
    // 难度按钮文案由配置生成，避免数值改了文案还写旧数字
    function diffLabel(key) {
      var d = CFG.DIFFICULTY[key];
      var speed = Math.round(CFG.TUNING.baseFallSpeed * d.fallSpeed);
      var per = (d.spawnInterval / 1000).toFixed(2);
      return d.label + ' · ' + speed + 'px/s · 每' + per + 's · 容错' + d.maxMiss + ' · ×' + d.scoreMul;
    }
    this._button(diffLabel('easy'), 20, H * 0.28, W - 40, 52, function () { self._start(self.selChapter, CFG.DIFFICULTY.easy); });
    this._button(diffLabel('normal'), 20, H * 0.28 + 64, W - 40, 52, function () { self._start(self.selChapter, CFG.DIFFICULTY.normal); });
    this._button(diffLabel('hard'), 20, H * 0.28 + 128, W - 40, 52, function () { self._start(self.selChapter, CFG.DIFFICULTY.hard); });
    this._button('取消', 20, H * 0.28 + 192, W - 40, 46, function () { self.screen = 'levels'; });
    this.screen = 'difficulty';
  };

  MiniApp.prototype._payStamina = function (type) {
    if (!TS.Economy) return true;
    var cost = TS.data.STAMINA.cost[type] || 0;
    var r = TS.Economy.consume(this.profile, cost);
    if (!r.ok) { this._toast('体力不足，等5分钟或看广告补充'); return false; }
    this.storage.saveProfile(this.profile);
    return true;
  };

  // v8：出战宠的展示信息（属性加成已在 playerStats.final 里）
  MiniApp.prototype._battlePets = function () {
    var p = this.profile, out = [];
    (p.activePets || []).forEach(function (id) {
      if (id == null) return;
      var pet = (p.pets || []).filter(function (x) { return x.id === id; })[0];
      if (!pet) return;
      out.push({ q: pet.q, level: pet.level || 1, atk: (pet.stats && pet.stats.atk) || 0,
        name: TS.Assets.petName(pet.q) });
    });
    return out.slice(0, 2);
  };

  // v15：小游戏端同样按已装备武器决定追踪/加速能力
  MiniApp.prototype._gearEffect = function () {
    var p = this.profile, fx = null, self = this;
    (p.equipped || []).forEach(function (id) {
      (p.equipment || []).forEach(function (eq) {
        if (eq.id !== id || !eq.skill) return;
        var sk = TS.data.EQUIPMENT.weaponSkills.filter(function (w) { return w.id === eq.skill; })[0];
        if (sk) fx = { effect: sk.effect, color: sk.color, name: sk.name };
      });
    });
    return fx;
  };

  MiniApp.prototype._start = function (chapterId, diff, levelIndex) {
    if (!this._payStamina('level')) return;
    this.lastDiff = diff;
    // v15：允许「下一关」直接带关卡号进入，同时同步选择状态给 HUD/扫荡
    var idx = levelIndex === undefined ? (this.selLevel || 0) : levelIndex;
    this.selChapter = chapterId;
    this.selLevel = idx;
    this.engine.start({ difficulty: diff, charPool: CFG.getCharPool(chapterId, idx),
      mode: 'level', fireMode: this.fireMode, chapterId: chapterId,
      levelIndex: idx,
      enemyQuota: CFG.levelEnemyQuota(chapterId, idx, diff),
      charStats: this.profile.playerStats ? this.profile.playerStats.final : null,
      weaponEffect: this._gearEffect(),
      speakEnabled: !!this.profile.speakEnabled, battlePets: this._battlePets() });
  };

  MiniApp.prototype._drawDaily = function (ctx, W, H) {
    var self = this;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('每日挑战 ' + CFG.dailySeed(), W / 2, 70);
    ctx.fillStyle = '#94a3b8'; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('每天固定题目，全玩家相同', W / 2, 105);
    this._button('‹ 返回', 16, 20, 80, 40, function () { self.screen = 'menu'; });
    var bw = Math.min(W - 50, 360), bx = (W - bw) / 2, y = H * 0.32;
    this._button('简单模式', bx, y, bw, 52, function () { self._startDaily(CFG.DIFFICULTY.easy); });
    this._button('一般模式', bx, y + 64, bw, 52, function () { self._startDaily(CFG.DIFFICULTY.normal); });
    this._button('困难模式', bx, y + 128, bw, 52, function () { self._startDaily(CFG.DIFFICULTY.hard); });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  MiniApp.prototype._startDaily = function (diff) {
    if (!this._payStamina('daily')) return;
    this.lastDiff = diff;
    this.engine.start({ difficulty: diff, charPool: CFG.getCharPool(7, 4),
      mode: 'daily', seed: CFG.dailySeed(), fireMode: this.fireMode,
      charStats: this.profile.playerStats ? this.profile.playerStats.final : null,
      weaponEffect: this._gearEffect(),
      speakEnabled: !!this.profile.speakEnabled, battlePets: this._battlePets() });
  };

  MiniApp.prototype._startEndless = function () {
    if (!this._payStamina('endless')) return;
    this.engine.start({ difficulty: CFG.DIFFICULTY.hard,
      charPool: CFG.CHAR_SETS.words.concat(CFG.CHAR_SETS.english),
      mode: 'endless', fireMode: this.fireMode,
      charStats: this.profile.playerStats ? this.profile.playerStats.final : null,
      weaponEffect: this._gearEffect(),
      speakEnabled: !!this.profile.speakEnabled, battlePets: this._battlePets() });
  };

  MiniApp.prototype._toggleFireMode = function () {
    this.fireMode = this.fireMode === 'auto' ? 'input' : 'auto';
    this.engine.setFireMode(this.fireMode);
    this._toast(this.fireMode === 'input' ? '输入发射：命中秒杀×1.5' : '自动射击');
  };

  // v7：读音默认关闭，每张关卡卡片右上角点一下切换
  MiniApp.prototype._toggleSpeak = function () {
    this.profile.speakEnabled = !this.profile.speakEnabled;
    this.storage.saveProfile(this.profile);
    if (this.engine && this.engine.pronunciation) {
      this.engine.pronunciation.setEnabled(this.profile.speakEnabled);
    }
    this._toast(this.profile.speakEnabled ? '读音已开启' : '读音已关闭');
  };

  // v7：扫荡指定关卡（卡片下方按钮）
  MiniApp.prototype._sweepLevel = function (chapterId, levelIndex) {
    var p = this.profile;
    var r = TS.Economy.doSweep(p, chapterId, levelIndex, 'normal');
    if (!r.ok) {
      this._toast(r.reason === 'sweep_limit' ? '今日扫荡次数已用完'
        : (r.reason === 'not_cleared' ? '该关未通关，不能扫荡' : '体力不足'));
      return;
    }
    TS.Growth.gainExp(p, r.exp);
    this.storage.saveProfile(p);
    this._toast('扫荡完成：+' + r.coins + '金币 +' + r.exp + '经验（剩 ' + r.left + ' 次）');
  };

  // 扫荡本章已通关的关卡（用户要求：每天3次/广告+1/上限5）
  MiniApp.prototype._sweepChapter = function (chapterId) {
    var self = this, p = this.profile;
    var done = [];
    for (var i = 0; i < CFG.LEVELS_PER_CHAPTER; i++) {
      if ((p.stars || {})[chapterId + '-' + i]) done.push(i);
    }
    if (!done.length) { this._toast('本章还没有通关关卡'); return; }
    var idx = done[done.length - 1]; // 扫荡最高关
    var r = TS.Economy.doSweep(p, chapterId, idx, 'normal');
    if (!r.ok) {
      this._toast(r.reason === 'sweep_limit' ? '今日扫荡次数已用完'
        : (r.reason === 'no_stamina' ? '体力不足' : '无法扫荡'));
      return;
    }
    TS.Growth.gainExp(p, r.exp);
    this.storage.saveProfile(p);
    this._toast('扫荡完成：+' + r.coins + '金币 +' + r.exp + '经验（剩 ' + r.left + ' 次）');
  };

  // 看广告增加扫荡机会
  MiniApp.prototype._watchSweepAd = function () {
    var self = this, p = this.profile;
    this.platform.showRewarded(TS.Platform.adId('sweep', this.platform.name), '增加扫荡机会').then(function (ok) {
      if (!ok) return;
      var r = TS.Economy.watchSweep(p);
      self.storage.saveProfile(p);
      self._toast(r.ok ? ('扫荡机会 +1（剩 ' + r.left + ' 次）') : '今日扫荡广告次数已用完');
    });
  };

  MiniApp.prototype._drawDiff = function (ctx, W, H) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('选择难度', W / 2, H * 0.2);
    this.buttons.forEach(function (b) { this._drawButton(ctx, b); }, this);
  };

  // v8 调试页：纯 Canvas 数值面板（小游戏端没有 DOM，走这套加减按钮）
  MiniApp.prototype._debugFields = function () {
    var B = CFG.BALANCE, T = CFG.TUNING, D = CFG.DIFFICULTY;
    return [
      { obj: T, key: 'baseFallSpeed', label: '基准掉落', step: 4, min: 20, max: 200 },
      { obj: D.easy, key: 'spawnInterval', label: '简单刷怪间隔', step: 100, min: 300, max: 4000 },
      { obj: B, key: 'bulletDamage', label: '单发伤害', step: 1, min: 1, max: 60 },
      { obj: B, key: 'enemyHpBase', label: 'Lv1 血量', step: 5, min: 5, max: 300 },
      { obj: B, key: 'enemyHpPerLevel', label: '每级血量', step: 0.002, min: 0, max: 0.15, digits: 3 },
      { obj: B, key: 'enemyDefBase', label: 'Lv1 防御', step: 0.5, min: 0, max: 30, digits: 1 },
      { obj: B, key: 'enemyDefPerLevel', label: '每级防御', step: 0.01, min: 0, max: 1, digits: 2 },
      { obj: B, key: 'autoFireBase', label: 'Lv1 射速', step: 0.1, min: 0.5, max: 12, digits: 1 }
    ];
  };
  MiniApp.prototype._debugApply = function () {
    var e = this.engine;
    if (!e) return;
    var lv = (this.profile.playerStats && this.profile.playerStats.final && this.profile.playerStats.final.level) || 1;
    var ch = e.chapterId || 1;
    e.autoRate = CFG.autoFireRate(lv);
    e.fireInterval = 1 / e.autoRate;
    e.enemyHpHits = CFG.hitsNeeded(lv, ch);
    e.enemyHpPoints = CFG.enemyHp(lv, ch);
    e.enemyDefPoints = CFG.enemyDef(lv, ch);
    e.damagePerShot = CFG.bulletDamage(e.enemyDefPoints);
    e.spawnInterval = (e.difficulty || CFG.DIFFICULTY.easy).spawnInterval * e._keyCost(e.charPool);
    e.metrics = {
      level: lv, fallSpeed: Math.round(CFG.TUNING.baseFallSpeed * (e.difficulty || CFG.DIFFICULTY.easy).fallSpeed),
      fireRate: +e.autoRate.toFixed(1), hp: e.enemyHpPoints, def: e.enemyDefPoints,
      damage: e.damagePerShot, hits: e.enemyHpHits,
      ttk: +(e.enemyHpHits / e.autoRate).toFixed(1), intervalMs: Math.round(e.spawnInterval)
    };
  };
  MiniApp.prototype._drawDebug = function (ctx, W, H) {
    var self = this;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#67e8f9'; ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('数值调试', W / 2, 40);
    var m = this.engine.metrics || {};
    ctx.fillStyle = '#fbbf24'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('掉落' + (m.fallSpeed || 0) + ' 射速' + (m.fireRate || 0).toFixed(1) +
      ' 血' + (m.hp || 0) + ' 防' + (m.def || 0) + ' 每发' + (m.damage || 0) +
      ' TTK' + (m.ttk || 0).toFixed(1) + 's', W / 2, 68);

    var fields = this._debugFields();
    var rowH = 46, y0 = 96;
    fields.forEach(function (f, i) {
      var y = y0 + i * rowH;
      var v = f.obj[f.key];
      var txt = f.digits ? v.toFixed(f.digits) : String(v);
      ctx.fillStyle = '#cbd5e1'; ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'left'; ctx.fillText(f.label, 20, y);
      ctx.textAlign = 'center'; ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(txt, W / 2, y);
      self._button('−', W - 126, y - 15, 46, 30, function () {
        f.obj[f.key] = Math.max(f.min, Math.round((v - f.step) * 1000) / 1000); self._debugApply();
      });
      self._button('+', W - 72, y - 15, 46, 30, function () {
        f.obj[f.key] = Math.min(f.max, Math.round((v + f.step) * 1000) / 1000); self._debugApply();
      });
    });
    this._button('恢复默认并重载', 20, H - 66, W - 40, 44, function () {
      location && location.reload && location.reload();
      self.screen = 'menu'; self._toast('请重新进入以加载默认值');
    });
    this._button('‹ 返回', 20, 16, 84, 34, function () { self.screen = 'menu'; });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  MiniApp.prototype._drawGameHUD = function (ctx, W, H) {
    var e = this.engine;
    // 分数
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#fff'; ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 12;
    ctx.fillText(String(e.score), 16, 14);
    ctx.shadowBlur = 0;
    // v13：剩余怪数（关卡有限配额，每日/无尽显示 ∞）
    ctx.fillStyle = e.enemyQuota > 0 ? '#a5f3fc' : '#94a3b8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('剩余怪 ' + (e.enemyQuota > 0
      ? (Math.max(0, e.enemyQuota - e.levelResolved) + '/' + e.enemyQuota) : '∞'), 16, 44);
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('容错 ' + Math.max(0, e.maxMiss - e.missed), 16, 64);
    // v8：战斗数值常驻（用户要求显示掉落/射速/血/防）
    var m = e.metrics || {};
    ctx.fillStyle = '#67e8f9'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('掉落' + (m.fallSpeed || 0) + ' 射速' + (m.fireRate || 0).toFixed(1) +
      ' 弹' + (m.homing ? '追踪' : '直线') + ' 血' + (m.hp || 0) + ' 防' + (m.def || 0) +
      ' TTK' + (m.ttk || 0).toFixed(1) + 's', 16, 82);
    // 发射模式
    ctx.fillStyle = this.fireMode === 'input' ? '#fbbf24' : '#e879f9';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(this.fireMode === 'input' ? '输入发射·秒杀' : '自动射击', 16, 100);
    // v9：炸弹按钮（右上角，避开连击数字）
    var self = this;
    var bx = W - 104, by = 40, bw = 88, bh = 34;
    var usable = e.bombs > 0 && e.bombCd <= 0;
    ctx.fillStyle = usable ? 'rgba(251,191,36,0.3)' : 'rgba(100,100,100,0.2)';
    ctx.strokeStyle = usable ? '#fbbf24' : '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, 8);
    else ctx.rect(bx, by, bw, bh);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = usable ? '#fde68a' : '#94a3b8';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✸ 炸弹 ' + e.bombs, bx + bw / 2, by + bh / 2);
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    this.buttons.push({ label: '', x: bx, y: by, w: bw, h: bh, action: function () { self.engine.useBomb(); }, style: 'normal', silent: true });
    // 连击
    if (e.combo > 1) {
      ctx.textAlign = 'right';
      ctx.fillStyle = e.combo >= CFG.TUNING.comboThreshold ? '#fb923c' : '#22d3ee';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText('COMBO ×' + e.combo, W - 16, 16);
    }
    // v10：字符显隐开关（与 Web 端按钮同义）
    var vx = W - 104, vy = 80, vw = 88, vh = 28;
    ctx.fillStyle = 'rgba(15,23,42,0.55)';
    ctx.strokeStyle = e.showChar ? '#94a3b8' : '#fbbf24';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(vx, vy, vw, vh, 7);
    else ctx.rect(vx, vy, vw, vh);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = e.showChar ? '#cbd5e1' : '#fde047';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(e.showChar ? '栏 显' : '栏 隐', vx + vw / 2, vy + vh / 2);
    this.buttons.push({
      label: '', x: vx, y: vy, w: vw, h: vh, style: 'normal', silent: true,
      action: function () { self.engine.setCharVisible(!self.engine.showChar); }
    });
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    // toast
    if (this._toastMsg && Date.now() < this._toastUntil) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(8,145,178,0.9)';
      ctx.fillRect(W / 2 - 120, H - 160, 240, 40);
      ctx.fillStyle = '#fff'; ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(this._toastMsg, W / 2, H - 140);
    }
  };

  MiniApp.prototype._drawResult = function (ctx, W, H) {
    var self = this;
    var d = this.lastResult;
    // v15：数字滚动入场（800ms），和 Web 端同一套节奏
    var raw = (Date.now() - (this._resultT0 || Date.now())) / 800;
    var p = Math.max(0, Math.min(1, raw));
    var e = 1 - Math.pow(1 - p, 3);
    var num = function (v) { return Math.round((v || 0) * e); };
    ctx.fillStyle = 'rgba(5,8,25,0.85)'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = d.win ? '#4ade80' : '#f87171'; ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(d.win ? '任务完成！' : '任务失败', W / 2, H * 0.16);
    var stars = d.win ? (d.missed === 0 ? 3 : (d.missed <= 1 ? 2 : 1)) : 0;
    ctx.fillStyle = '#fbbf24'; ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('★'.repeat(stars) + '☆'.repeat(3 - stars), W / 2, H * 0.16 + 30);
    ctx.fillStyle = '#22d3ee'; ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText(String(num(d.score)), W / 2, H * 0.16 + 82);
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('关卡收获总结', W / 2, H * 0.16 + 105);
    // 四格收获摘要（击杀 / 连击 / 用时 / 评级），随数字滚动
    var gx = W * 0.12, gy = H * 0.16 + 122, gw = W * 0.76, gh = 38;
    var cells = [
      ['击杀', num(d.kills)], ['连击', num(d.maxCombo)],
      ['用时', num(d.elapsed) + 's'], ['评级', stars === 3 ? 'S' : (stars === 2 ? 'A' : (stars === 1 ? 'B' : 'C'))]
    ];
    ctx.textAlign = 'left';
    cells.forEach(function (c, i) {
      var cx = gx + (i % 2) * (gw / 2 + 2), cy = gy + Math.floor(i / 2) * (gh + 6);
      ctx.fillStyle = 'rgba(34,211,238,0.07)'; ctx.strokeStyle = 'rgba(56,189,248,0.25)'; ctx.lineWidth = 1;
      self._rr(ctx, cx, cy, gw / 2 - 4, gh, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#94a3b8'; ctx.font = '11px system-ui, sans-serif'; ctx.fillText(c[0], cx + 10, cy + 24);
      ctx.fillStyle = '#67e8f9'; ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'right'; ctx.fillText(String(c[1]), cx + gw / 2 - 14, cy + 25); ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    var bw = Math.min(W - 60, 320), bx = (W - bw) / 2, y = H * 0.48;
    var nx = d.win && d.mode === 'level' ? self._nextLevelInfo() : null;
    if (nx) {
      this._button('进入下一关 →', bx, y, bw, 46, function () {
        var panel = self.root;
        if (panel) panel.classList.remove('active');
        self.pendingResult = null;
        self._start(nx.chapterId, self.lastDiff || CFG.DIFFICULTY.easy, nx.levelIndex);
      }, 'primary');
    }
    var off = nx ? 54 : 0;
    this._button('再来一局', bx, y + off, bw, 46, function () {
      if (d.mode === 'daily') self._startDaily(self.lastDiff);
      else if (d.mode === 'endless') self._startEndless();
      else self._start(self.selChapter, self.lastDiff);
    }, nx ? 'normal' : 'primary');
    this._button('看广告 · 分数翻倍 ×2', bx, y + off + 54, bw, 46, function () {
      self.platform.showRewarded(TS.Platform.adId('double', self.platform.name), '结算翻倍').then(function (ok) {
        if (ok) { d.score *= 2; self.profile.bestScore = Math.max(self.profile.bestScore, d.score);
          self.storage.saveProfile(self.profile); self._toast('翻倍成功！'); }
      });
    }, 'gold');
    if (!d.win && d.difficulty !== 'easy') {
      this._button('看广告 · 复活继续', bx, y + off + 108, bw, 46, function () {
        self.platform.showRewarded(TS.Platform.adId('revive', self.platform.name), '复活').then(function (ok) {
          if (ok) { self.engine.revive(); self.screen = 'game'; }
        });
      });
    }
    this._button('返回主菜单', bx, y + off + (d.difficulty !== 'easy' && !d.win ? 162 : 108), bw, 42, function () {
      self.engine.stop(); self.screen = 'menu';
    });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  MiniApp.prototype._nextLevelInfo = function () {
    var ch = this.selChapter || 1, idx = (this.selLevel || 0) + 1;
    if (idx >= CFG.LEVELS_PER_CHAPTER) { ch++; idx = 0; }
    return ch <= CFG.CHAPTERS.length ? { chapterId: ch, levelIndex: idx } : null;
  };

  // ---------- v2：宠物页（canvas 简化版） ----------
  // ---------- 小游戏端图形：圆角矩形 / 蛋 / 宠物 / 宝箱 ----------
  MiniApp.prototype._rr = function (ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  var PET_Q = ['#c3cbd8', '#4ade80', '#60a5fa', '#c084fc', '#fbbf24', '#ff5a5a'];
  var EGG_Q = { common: 1, rare: 2, epic: 3 };

  MiniApp.prototype._drawEggIcon = function (ctx, x, y, s, q) {
    var c = PET_Q[q] || PET_Q[0];
    ctx.save();
    ctx.beginPath();
    if (ctx.ellipse) ctx.ellipse(x, y, s * 0.30, s * 0.40, 0, 0, Math.PI * 2);
    else ctx.arc(x, y, s * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = c; ctx.globalAlpha = 0.3; ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = c; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - s * 0.09, y - s * 0.13, s * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fill();
    if (q >= 2) {
      ctx.beginPath();
      ctx.moveTo(x - s * 0.05, y - s * 0.06);
      ctx.lineTo(x + s * 0.04, y + s * 0.02);
      ctx.lineTo(x - s * 0.03, y + s * 0.10);
      ctx.strokeStyle = c; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.restore();
  };

  MiniApp.prototype._drawPetIcon = function (ctx, x, y, s, q) {
    var c = PET_Q[q] || PET_Q[0];
    ctx.save();
    var g = ctx.createRadialGradient(x, y, 1, x, y, s * 0.55);
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.3; ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    // v12：与战斗场景同一套 16x16 像素灵兽，不再用矢量圆脸
    if (TS.PixelArt && TS.PixelArt.drawPet) {
      TS.PixelArt.drawPet(ctx, q, x, y, s / 16 * 0.92, Date.now() / 1000);
    } else {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(x, y + s * 0.06, s * 0.27, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  };

  // 宝箱：open=0 闭合 / 1 半开 / 2 全开（掀盖 + 光柱）
  MiniApp.prototype._drawChest = function (ctx, cx, cy, s, open) {
    ctx.save();
    ctx.translate(cx, cy);
    // 光柱
    if (open > 0.05) {
      var g = ctx.createLinearGradient(0, -s * 1.5, 0, s * 0.3);
      g.addColorStop(0, 'rgba(253,224,71,0)');
      g.addColorStop(1, 'rgba(253,224,71,' + (0.55 * open) + ')');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-s * 0.16, s * 0.25);
      ctx.lineTo(-s * 0.5 * open, -s * 1.4);
      ctx.lineTo(s * 0.5 * open, -s * 1.4);
      ctx.lineTo(s * 0.16, s * 0.25);
      ctx.closePath(); ctx.fill();
    }
    // 箱身
    ctx.fillStyle = '#a16207';
    this._rr(ctx, -s * 0.5, -s * 0.02, s, s * 0.52, s * 0.08); ctx.fill();
    ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2; ctx.stroke();
    // 金色横带
    ctx.fillStyle = 'rgba(251,191,36,.92)';
    ctx.fillRect(-s * 0.5, s * 0.08, s, s * 0.07);
    // 锁扣
    ctx.fillStyle = '#fde68a';
    this._rr(ctx, -s * 0.08, s * 0.10, s * 0.16, s * 0.2, s * 0.03); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 1.5; ctx.stroke();
    // 盖子（绕后缘旋转）
    var ang = -open * 0.9;
    ctx.save();
    ctx.translate(0, -s * 0.02);
    ctx.rotate(ang);
    ctx.fillStyle = '#fbbf24';
    this._rr(ctx, -s * 0.5, -s * 0.22, s, s * 0.22, s * 0.07); ctx.fill();
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(-s * 0.06, -s * 0.22, s * 0.12, s * 0.1);
    ctx.restore();
    ctx.restore();
  };

  MiniApp.prototype._drawPets = function (ctx, W, H) {
    var self = this, p = this.profile;
    ctx.textAlign = 'center'; ctx.fillStyle = '#22d3ee'; ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('宠物养成', W / 2, 50);
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('食物 ' + p.food + ' · 技能书 ' + (p.skillBooks || 0) + ' · 蛋 ' + p.eggs.length + ' · 宠 ' + p.pets.length, W / 2, 78);
    var bw = Math.min(W - 60, 340), bx = (W - bw) / 2, y = 100;

    // 蛋孵化/加速
    p.eggs.forEach(function (egg, i) {
      var ready = TS.Pet.eggReady(p, egg);
      var remain = TS.Pet.eggRemainMs(p, egg);
      var label = TS.data.EGGS[egg.tier].name + ' ' + (ready ? '可孵化' : Math.ceil(remain / 60000) + '分');
      var eq = EGG_Q[egg.tier] || 1;
      self._drawEggIcon(ctx, bx + 22, y + 20, 40, eq);
      self._button(label + (ready ? ' [点孵化]' : ' [看广告加速]'), bx + 44, y, bw - 44, 40, function () {
        if (ready) {
          var r = TS.Pet.hatch(p, i);
          self._toast(r.ok ? ('孵出' + TS.data.QUALITY[r.quality].name + '·' + TS.Assets.petName(r.quality)) : '孵化失败');
          if (r.ok) { TS.Growth.recalc(p); }
        } else {
          self.platform.showRewarded(TS.Platform.adId('hatch', self.platform.name), '孵化加速').then(function (ok) {
            if (!ok) return;
            if (!TS.Economy.adAvailable(p, 'hatch')) { self._toast('今日加速已用完'); return; }
            TS.Economy.adMark(p, 'hatch');
            var rr = TS.Pet.hatchSpeedup(p, i);
            self._toast(rr.ok ? ('加速' + Math.round(rr.cutMs / 60000) + '分钟') : '加速失败');
          });
        }
        self.storage.saveProfile(p);
      }, ready ? 'primary' : 'normal');
      y += 46;
    });
    // 宠物列表（前 4 只，简化）
    p.pets.slice(0, 4).forEach(function (pet, i) {
      var q = TS.data.QUALITY[pet.q];
      self._drawPetIcon(ctx, bx + 22, y + 20, 40, pet.q);
      self._button(q.name + '·' + TS.Assets.petName(pet.q) + ' Lv.' + pet.level + ' · 攻' + pet.stats.atk + ' [喂食/加点/出战]',
        bx + 44, y, bw - 44, 40, function () {
          var r = TS.Pet.feed(p, i, 1);
          if (!r.ok) { self._toast('食物不足'); return; }
          TS.Pet.allocPoint(p, i, 'atk');
          TS.Pet.setActive(p, i, 0);
          TS.Growth.recalc(p);
          self.storage.saveProfile(p);
          self._toast(r.leveled ? ('升级到Lv.' + r.level) : '喂养成功');
        });
      y += 46;
    });
    if (!p.eggs.length && !p.pets.length) {
      ctx.fillStyle = '#94a3b8'; ctx.font = '13px system-ui, sans-serif';
      ctx.fillText('还没有宠物，去幸运宝箱抽宠物蛋', W / 2, y + 20);
    }
    this._button('‹ 返回', 16, 20, 80, 40, function () { self.screen = 'menu'; });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  var SPIN_SECTORS = [
    { kind: 'equipment', label: '装备', color: '#60a5fa' },
    { kind: 'coins', label: '金币', color: '#fbbf24' },
    { kind: 'egg', label: '宠物蛋', color: '#4ade80' },
    { kind: 'equipment', label: '装备', color: '#818cf8' },
    { kind: 'doubleCard', label: '翻倍卡', color: '#e879f9' },
    { kind: 'coins', label: '金币', color: '#fcd34d' },
    { kind: 'equipment', label: '装备', color: '#38bdf8' },
    { kind: 'stamina', label: '体力', color: '#f87171' }
  ];

  MiniApp.prototype._drawWheel = function (ctx, cx, cy, radius) {
    var ang = (this.wheelAngle || 0) * Math.PI / 180;
    var n = SPIN_SECTORS.length;
    var seg = Math.PI * 2 / n;
    for (var i = 0; i < n; i++) {
      var a0 = ang + i * seg, a1 = a0 + seg;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, a0, a1);
      ctx.closePath();
      ctx.fillStyle = SPIN_SECTORS[i].color;
      ctx.fill();
      ctx.strokeStyle = '#0a0e27'; ctx.lineWidth = 2; ctx.stroke();
      // 标签
      var mid = a0 + seg / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(mid) * radius * 0.62, cy + Math.sin(mid) * radius * 0.62);
      ctx.rotate(mid + Math.PI / 2);
      ctx.fillStyle = '#0a0e27'; ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(SPIN_SECTORS[i].label, 0, 0);
      ctx.restore();
    }
    // 中心 GO
    ctx.beginPath(); ctx.arc(cx, cy, radius * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = '#0a0e27'; ctx.fill();
    ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GO', cx, cy);
  };

  MiniApp.prototype._drawSpin = function (ctx, W, H) {
    var self = this, p = this.profile;
    ctx.textAlign = 'center'; ctx.fillStyle = '#fbbf24'; ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('幸运宝箱', W / 2, 46);
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px system-ui, sans-serif';
    var tickets = TS.Economy ? TS.Economy.spinTickets(p) : 0;
    ctx.fillText('金币 ' + p.coins + ' · 钥匙 ' + tickets + ' 把（有钥匙优先免费开）', W / 2, 72);

    // 宝箱 + 开箱动画（摇晃 → 掀盖 → 弹窗）
    var now = Date.now();
    var open = 0;
    if (this._chestOpenAt && now > this._chestOpenAt) {
      open = Math.min(1, (now - this._chestOpenAt) / 360);
    }
    var shaking = this._chestShakeUntil && now < this._chestShakeUntil;
    var s = Math.min(W * 0.5, 172);
    var cy = 86 + s * 0.72;
    var dx = shaking ? Math.sin(now / 26) * 5 : 0;
    this._drawChest(ctx, W / 2 + dx, cy, s, open);

    if (this._lastSpinText && !this._modal) {
      ctx.fillStyle = '#4ade80'; ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(this._lastSpinText, W / 2, cy + s * 0.52);
    }
    var bw = Math.min(W - 60, 340), bx = (W - bw) / 2;
    var y = cy + s * 0.62;
    this._button('开 1 箱 · 100金币 / 1钥匙', bx, y, bw, 46, function () { self._doSpin(1); }, 'primary');
    this._button('连开 10 箱 · 900金币（保底蓝品）', bx, y + 54, bw, 46, function () { self._doSpin(10); }, 'gold');
    this._button('看广告 +1 钥匙（每天最多5次）', bx, y + 108, bw, 42, function () {
      self.platform.showRewarded(TS.Platform.adId('spin', self.platform.name), '增加钥匙').then(function (ok) {
        if (!ok) return;
        var r = TS.Economy.watchSpinChance(p);
        if (!r.ok) { self._toast('今日钥匙广告次数已用完'); return; }
        self.storage.saveProfile(p);
        self._toast('钥匙 +1（现有 ' + r.tickets + ' 把）');
      });
    });
    this._button('‹ 返回', 16, 20, 80, 40, function () { self.screen = 'menu'; });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
    if (this._modal) this._drawModal(ctx, W, H);
  };

  // 开箱结果弹窗（严格居中）
  MiniApp.prototype._drawModal = function (ctx, W, H) {
    ctx.save();
    ctx.fillStyle = 'rgba(5,8,25,.86)';
    ctx.fillRect(0, 0, W, H);
    var cw = Math.min(W - 56, 360);
    var lines = (this._modal && this._modal.lines) || [];
    var rows = Math.min(lines.length, 6);
    var ch = 108 + rows * 26 + 34;
    var cx = (W - cw) / 2, cy = (H - ch) / 2;
    ctx.fillStyle = 'rgba(18,22,52,.98)';
    this._rr(ctx, cx, cy, cw, ch, 16); ctx.fill();
    ctx.strokeStyle = this._modal.color || '#fbbf24';
    ctx.lineWidth = 2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = this._modal.color || '#fbbf24';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(this._modal.title || '开箱成功', W / 2, cy + 40);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    lines.slice(0, 6).forEach(function (l, i) {
      ctx.fillText(l, W / 2, cy + 74 + i * 26);
    });
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('点击任意位置继续', W / 2, cy + ch - 16);
    ctx.restore();
  };

  MiniApp.prototype._doSpin = function (n) {
    var self = this, p = this.profile;
    // 有券时单抽优先用券
    var useTicket = (n === 1 && TS.Economy && TS.Economy.spinTickets(p) > 0);
    if (!useTicket && p.coins < (n === 10 ? 900 : 100)) { this._toast('金币不足'); return; }
    if (useTicket) TS.Economy.useSpinTicket(p);
    var r = TS.Economy.spin(p, n);
    if (!r.ok) { if (useTicket) p.dailyCounter.spinTickets++; this._toast('金币不足'); return; }
    var names = r.results.map(function (x) {
      if (x.kind === 'equipment') return TS.data.QUALITY[x.quality].name + TS.data.EQUIPMENT.partName[x.part];
      if (x.kind === 'egg') return TS.data.EGGS[x.tier].name;
      if (x.kind === 'doubleCard') return '翻倍卡';
      if (x.kind === 'coins') return '金币+' + x.amount;
      return '体力+' + x.amount;
    });
    this._lastSpinText = names.slice(0, 4).join(' / ') + (names.length > 4 ? '…' : '');
    // 开箱动画：摇晃 600ms → 掀盖 → 1100ms 后弹窗
    this._chestShakeUntil = Date.now() + 600;
    this._chestOpenAt = Date.now() + 620;
    this._modal = null;
    this.storage.saveProfile(p);
    var maxQ = 0;
    r.results.forEach(function (x) {
      var q = (x.kind === 'equipment') ? x.quality : (x.kind === 'egg' ? (EGG_Q[x.tier] || 1) : (x.kind === 'doubleCard' ? 3 : 1));
      if (q > maxQ) maxQ = q;
    });
    setTimeout(function () {
      self._modal = {
        title: (r.results.length > 1 ? '连开 ' + r.results.length + ' 箱' : '开箱成功'),
        lines: names,
        color: PET_Q[maxQ] || '#fbbf24'
      };
    }, 1120);
  };

  MiniApp.prototype._drawGear = function (ctx, W, H) {
    var self = this, p = this.profile;
    ctx.textAlign = 'center'; ctx.fillStyle = '#c084fc'; ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('装备与成长', W / 2, 50);
    var bw = Math.min(W - 60, 340), bx = (W - bw) / 2, y = 90;
    var f = p.playerStats.final;
    ctx.fillStyle = '#e2e8f0'; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('Lv.' + p.playerStats.level + ' 攻' + f.atk + ' 防' + f.def + ' 血' + f.hp, W / 2, y);
    ctx.fillText('暴击' + Math.round(f.crit * 100) + '% 技能' + f.skill + ' · 属性点' + p.playerStats.points, W / 2, y + 22);
    y += 50;
    // 装备列表（前 4 件）
    p.equipment.slice(0, 4).forEach(function (eq, i) {
      var q = TS.data.QUALITY[eq.q];
      var on = (p.equipped || []).indexOf(eq.id) >= 0;
      self._button(q.name + TS.data.EQUIPMENT.partName[eq.part] + ' 攻+' + eq.atk + (on ? ' [已装备]' : ' [装备]'),
        bx, y, bw, 38, function () {
          TS.Growth.equip(p, eq.id); TS.Growth.recalc(p); self.storage.saveProfile(p);
        });
      y += 44;
    });
    if (p.playerStats.points > 0) {
      this._button('▲ 攻击加点（剩余' + p.playerStats.points + '）', bx, y, bw, 40, function () {
        TS.Growth.allocPoint(p, 'atk'); self.storage.saveProfile(p);
        self._toast('攻击已提升');
      }, 'gold');
      y += 46;
    }
    this._button('▲ 角色成长详情', bx, y, bw, 40, function () { self.screen = 'growth'; });
    this._button('‹ 返回', 16, 20, 80, 40, function () { self.screen = 'menu'; });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  MiniApp.prototype._drawGrowth = function (ctx, W, H) {
    var self = this, p = this.profile, s = p.playerStats, f = s.final;
    ctx.textAlign = 'center'; ctx.fillStyle = '#4ade80'; ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('角色成长 Lv.' + s.level, W / 2, 50);
    ctx.fillStyle = '#94a3b8'; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('经验 ' + s.exp + '/' + TS.data.GROWTH.expFor(s.level) + ' · 属性点 ' + s.points, W / 2, 80);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText('攻' + f.atk + ' 防' + f.def + ' 血' + f.hp + ' 暴' + Math.round(f.crit * 100) + '% 技' + f.skill, W / 2, 106);
    var bw = (W - 80) / 2, bx = 20, y = 140;
    var stats = [['atk','攻击+'],['def','防御+'],['hp','生命+'],['crit','暴击+'],['skill','技能+']];
    stats.forEach(function (st, i) {
      var col = i % 2, row = Math.floor(i / 2);
      self._button(st[1], bx + col * (bw + 20), y + row * 54, bw, 44, function () {
        var r = TS.Growth.allocPoint(p, st[0]);
        self._toast(r.ok ? '加点成功' : '没有属性点');
        if (r.ok) self.storage.saveProfile(p);
      });
    });
    this._button('‹ 返回', W - 100, 20, 80, 40, function () { self.screen = 'gear'; });
    this.buttons.forEach(function (b) { self._drawButton(ctx, b); });
  };

  MiniApp.prototype._toast = function (msg) {
    // 简易 toast：存起来在下一帧画
    this._toastMsg = msg;
    this._toastUntil = Date.now() + 1800;
  };

  TS.MiniApp = MiniApp;
})(typeof GameGlobal !== 'undefined' ? GameGlobal : this);
