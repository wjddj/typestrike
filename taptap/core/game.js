/**
 * 字弹突击 - 游戏流程控制器
 * 管理菜单/关卡选择/结算/每日任务/签到/广告调用，桥接引擎与平台层。
 * 设计来源：文档/游戏策划案.md 第六节（留存）与第七节（广告）
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var CFG = TS.config;

  function GameApp(opts) {
    this.platform = opts.platform;
    this.root = opts.root;              // UI 挂载容器
    this.canvas = opts.canvas;          // 游戏画布
    this.storage = new TS.Storage('typestrike_', opts.storageBackend);
    this.profile = this.storage.loadProfile();
    // v2：初始化经济/成长/宠物存档结构，刷新体力
    TS.Economy.ensure(this.profile);
    TS.Growth.ensure(this.profile);
    TS.Pet.ensure(this.profile);
    TS.Economy.recover(this.profile);
    // v7：读音默认关闭，玩家可在每张关卡卡片右上角点开
    if (this.profile.speakEnabled === undefined) this.profile.speakEnabled = false;
    this.storage.saveProfile(this.profile);
    this.engine = new TS.Engine(this.canvas, { platform: this.platform });
    this.engine.pronunciation.setEnabled(this.profile.speakEnabled);
    this.fireMode = 'auto';             // 玩家选择的发射模式
    // v10：敌机字符显隐（持久化，默认显示）
    var sc = null;
    try { sc = global.localStorage ? global.localStorage.getItem('ts_show_char') : null; } catch (e) { sc = null; }
    this._showChar = sc !== '0';
    this.currentLevel = null;
    this.currentDifficulty = CFG.DIFFICULTY.easy;
    this.pendingResult = null;
    this._bindEngine();
    this._syncEngineStats();
    this._bindGlobalAudio();
    this._mountDebug();
  }

  // 全局按钮点击音效：任何按钮/可点元素点击都发声（用户 2026-12-03 要求）
  GameApp.prototype._bindGlobalAudio = function () {
    var self = this;
    if (!this.root || !this.root.addEventListener) return;
    this.root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (!t.closest('button, .ts-tab, .ts-cand, .ts-level, .ts-claim, [data-act], [data-stat], [data-eq], [data-goto]')) return;
      if (t.disabled) return;
      self._sfx(function (a) { a.click(); });
    }, true);
    // 首次交互恢复音频上下文（移动端浏览器策略）
    var unlock = function () {
      if (self.engine && self.engine.audio) self.engine.audio.resume();
    };
    this.root.addEventListener('pointerdown', unlock, { once: true });
  };

  // 安全播放音效：引擎或音频不可用时静默跳过
  GameApp.prototype._sfx = function (fn) {
    try {
      var a = this.engine && this.engine.audio;
      if (a && a.enabled !== false) fn(a);
    } catch (e) { /* 音效失败不影响玩法 */ }
  };

  // ---------- 读音开关（v7）----------
  // 默认关闭；开关画在每张关卡卡片右上角，状态存 profile 跨会话保留。
  GameApp.prototype._speakEnabled = function () { return !!this.profile.speakEnabled; };
  GameApp.prototype._toggleSpeak = function () {
    this.profile.speakEnabled = !this.profile.speakEnabled;
    this.storage.saveProfile(this.profile);
    if (this.engine && this.engine.pronunciation) {
      this.engine.pronunciation.setEnabled(this.profile.speakEnabled);
    }
    this._renderLevels();
    this._toast(this.profile.speakEnabled ? '读音已开启' : '读音已关闭');
  };

  // ---------- 调试面板（v6）----------
  // 面板本体是通用件 core/debug.js；这里只描述「本游戏有哪些数字可以调」。
  // 小游戏端没有 DOM，TS.Debug.available = false，自动跳过。
  GameApp.prototype._mountDebug = function () {
    var D = TS.Debug;
    if (!D || !D.available) return;
    var self = this;
    var T = CFG.TUNING, B = CFG.BALANCE, DIFF = CFG.DIFFICULTY;
    var p = this.profile;

    D.mount({
      title: '字弹突击 · 数值调试',
      onApply: function () { self._applyBalance(); }
    });
    // 面板顶部实时读数：拖任意滑块都立刻刷新（用户要求「调整各数据并且显示出来」）
    D.readout(function () {
      var m = self.engine.metrics || {};
      return {
        '掉落速度': (m.fallSpeed || 0) + ' px/s',
        '自动射速': (m.fireRate || 0).toFixed(1) + ' 发/s',
        '怪物血量': m.hp || 0,
        '怪物防御': m.def || 0,
        '单发伤害': m.damage || 0,
        '需几发': m.hits || 0,
        '击杀耗时': (m.ttk || 0).toFixed(1) + ' s',
        '刷怪间隔': (m.intervalMs || 0) + ' ms'
      };
    });

    var live = function () { return self._applyBalance(); };

    D.group('掉落速度（倍率 × 78 = px/s）');
    D.number(DIFF.easy, 'fallSpeed', { label: '简单', unit: '×', min: 0.2, max: 3, step: 0.01, digits: 2, apply: live });
    D.number(DIFF.normal, 'fallSpeed', { label: '一般', unit: '×', min: 0.2, max: 3, step: 0.01, digits: 2, apply: live });
    D.number(DIFF.hard, 'fallSpeed', { label: '困难', unit: '×', min: 0.2, max: 3, step: 0.01, digits: 2, apply: live });
    D.number(T, 'baseFallSpeed', { label: '基准速度', unit: 'px/s', min: 20, max: 200, step: 1, apply: live });

    D.group('出生节奏');
    D.number(DIFF.easy, 'spawnInterval', { label: '简单间隔', unit: 'ms', min: 300, max: 4000, step: 50, apply: live });
    D.number(DIFF.normal, 'spawnInterval', { label: '一般间隔', unit: 'ms', min: 300, max: 4000, step: 50, apply: live });
    D.number(DIFF.hard, 'spawnInterval', { label: '困难间隔', unit: 'ms', min: 300, max: 4000, step: 50, apply: live });
    D.number(DIFF.easy, 'maxOnScreen', { label: '简单同屏', unit: '只', min: 2, max: 16, step: 1, apply: live });
    D.number(DIFF.normal, 'maxOnScreen', { label: '一般同屏', unit: '只', min: 2, max: 16, step: 1, apply: live });
    D.number(DIFF.hard, 'maxOnScreen', { label: '困难同屏', unit: '只', min: 2, max: 16, step: 1, apply: live });
    D.number(DIFF.easy, 'maxMiss', { label: '简单容错', unit: '次', min: 1, max: 20, step: 1, apply: live });

    D.group('射速 / 血量 / 防御（v8 平衡）');
    D.number(B, 'autoFireBase', { label: 'Lv1 射速', unit: '发/s', min: 0.5, max: 12, step: 0.1, digits: 1, apply: live });
    D.number(B, 'autoFirePerLevel', { label: '每级射速', unit: '+%', min: 0, max: 0.1, step: 0.002, digits: 3, apply: live });
    D.number(B, 'autoFireMax', { label: '射速上限', unit: '发/s', min: 1, max: 20, step: 0.1, digits: 1, apply: live });
    D.number(B, 'bulletDamage', { label: '单发伤害', unit: '点', min: 1, max: 60, step: 1, apply: live });
    D.number(B, 'enemyHpBase', { label: 'Lv1 血量', unit: '点', min: 5, max: 300, step: 5, apply: live });
    D.number(B, 'enemyHpPerLevel', { label: '每级血量', unit: '+%', min: 0, max: 0.15, step: 0.002, digits: 3, apply: live });
    D.number(B, 'chapterHpStep', { label: '每章血量', unit: '+%', min: 0, max: 0.3, step: 0.01, digits: 2, apply: live });
    D.number(B, 'enemyDefBase', { label: 'Lv1 防御', unit: '点', min: 0, max: 30, step: 0.5, digits: 1, apply: live });
    D.number(B, 'enemyDefPerLevel', { label: '每级防御', unit: '+点', min: 0, max: 1, step: 0.01, digits: 2, apply: live });
    D.number(B, 'chapterDefStep', { label: '每章防御', unit: '+点', min: 0, max: 5, step: 0.1, digits: 1, apply: live });

    D.group('子弹与节奏');
    D.number(T, 'bulletSpeed', { label: '子弹速度', unit: 'px/s', min: 200, max: 2000, step: 20, apply: live });
    D.number(T, 'bulletTurnRate', { label: '转向速率', unit: 'rad/s', min: 0, max: 20, step: 0.5, digits: 1, apply: live });
    D.number(T, 'minSpawnGap', { label: '最小间距', unit: 'px', min: 20, max: 200, step: 2, apply: live });
    D.number(T, 'sequenceEliteEvery', { label: '序列怪每', unit: '只', min: 2, max: 30, step: 1, apply: live });
    D.number(T, 'bossEvery', { label: 'Boss 每', unit: '只', min: 3, max: 60, step: 1, apply: live });

    D.group('存档速改（只影响本地存档）');
    D.action('金币 +10000', function () { p.coins = (p.coins || 0) + 10000; self.storage.saveProfile(p); self._renderMenu(); self._toast('金币 +10000'); }, 'gold');
    D.action('体力补满', function () { TS.Economy.recover(p); p.stamina = p.staminaMax; self.storage.saveProfile(p); self._renderMenu(); self._toast('体力已补满'); });
    D.action('等级 +5', function () {
      TS.Growth.ensure(p);
      p.playerStats.level += 5;
      p.playerStats.points = (p.playerStats.points || 0) + 15;
      TS.Growth.recalc(p); self.storage.saveProfile(p); self._syncEngineStats(); self._renderMenu(); self._toast('等级 +5');
    });
    D.action('食物 +50', function () { p.food = (p.food || 0) + 50; self.storage.saveProfile(p); self._toast('食物 +50'); });
    D.action('技能书 +5', function () { p.skillBooks = (p.skillBooks || 0) + 5; self.storage.saveProfile(p); self._toast('技能书 +5'); });
    D.action('各档蛋 +1', function () {
      TS.Pet.addEgg(p, 'common'); TS.Pet.addEgg(p, 'rare'); TS.Pet.addEgg(p, 'epic');
      self.storage.saveProfile(p); self._toast('三种蛋各 +1');
    });
    D.action('蛋立即成熟', function () {
      (p.eggs || []).forEach(function (e) { e.start = 0; });
      self.storage.saveProfile(p); self._toast('所有蛋已成熟');
    });
    D.action('解锁全部关卡', function () {
      p.stars = p.stars || {};
      CFG.CHAPTERS.forEach(function (ch) {
        for (var i = 0; i < CFG.LEVELS_PER_CHAPTER; i++) p.stars[ch.id + '-' + i] = 3;
      });
      self.storage.saveProfile(p); self._toast('全部关卡已点亮');
    }, 'gold');
    D.action('清空进度', function () {
      p.stars = {}; p.levelDifficulty = {};
      self.storage.saveProfile(p); self._toast('进度已清空');
    }, 'danger');
    D.group('说明');
    D.custom(function (box) {
      var s = document.createElement('div');
      s.className = 'dbg-note';
      s.innerHTML = '掉落 px/s = 基准速度 × 难度倍率。<br>' +
        'TTK = 怪血 ÷ 射速，改这两个数时保持比值不变才不会破坏平衡。<br>' +
        '「F2」开关面板，Esc 关闭。';
      box.appendChild(s);
    });
  };

  // 调试面板改完数值后：重算引擎的射速/血量/防御，并刷新 HUD、面板读数与难度文案
  GameApp.prototype._applyBalance = function () {
    var e = this.engine;
    if (e) {
      var lv = (this.profile.playerStats.final && this.profile.playerStats.final.level) || 1;
      e.autoRate = CFG.autoFireRate(lv);
      e.fireInterval = 1 / e.autoRate;
      e.enemyHpHits = CFG.hitsNeeded(lv, e.chapterId || 1);
      e.enemyHpPoints = CFG.enemyHp(lv, e.chapterId || 1);
      e.enemyDefPoints = CFG.enemyDef(lv, e.chapterId || 1);
      e.damagePerShot = CFG.bulletDamage(e.enemyDefPoints);
      if (e.difficulty) {
        e.spawnInterval = e.difficulty.spawnInterval * e._keyCost(e.charPool);
        e.maxOnScreen = e.difficulty.maxOnScreen || 8;
        e.metrics = {
          level: lv,
          fallSpeed: Math.round(CFG.TUNING.baseFallSpeed * e.difficulty.fallSpeed),
          fireRate: +e.autoRate.toFixed(1),
          hp: e.enemyHpPoints, def: e.enemyDefPoints, damage: e.damagePerShot,
          hits: e.enemyHpHits,
          ttk: +(e.enemyHpHits / e.autoRate).toFixed(1),
          intervalMs: Math.round(e.spawnInterval)
        };
      }
      // 已在场上的怪同步新数值，保证「拖滑块马上看到效果」
      e.enemies.forEach(function (en) {
        en.hp = en.maxHp = Math.round(e.enemyHpPoints * (en.kind === 'boss' ? 6 : en.kind === 'elite' ? 2 : 1));
        en.def = e.enemyDefPoints + (en.kind === 'boss' ? 2 : en.kind === 'elite' ? 1 : 0);
        en.damagePerShot = e.damagePerShot;
        en.damageTaken = 0;
      });
    }
    this._renderMetrics();
    this._refreshDiffLabels();
    if (TS.Debug && TS.Debug.readoutRefresh) TS.Debug.readoutRefresh();
  };

  // 难度按钮上的数值由配置实时生成，改完数值不用改文案
  GameApp.prototype._refreshDiffLabels = function () {
    var root = this.root;
    if (!root || !root.querySelectorAll) return;
    var T = CFG.TUNING;
    root.querySelectorAll('.ts-diff-btn[data-diff]').forEach(function (btn) {
      var d = CFG.DIFFICULTY[btn.dataset.diff];
      if (!d) return;
      var speed = Math.round(T.baseFallSpeed * d.fallSpeed);
      btn.innerHTML = '<span class="ts-diff-name">' + d.label + '</span>' +
        '<span class="ts-diff-meta">' + speed + 'px/s · 每 ' + (d.spawnInterval / 1000).toFixed(2) +
        's 一只 · 容错 ' + d.maxMiss + ' · 分数 ×' + d.scoreMul + '</span>';
    });
  };

  // 把角色最终属性 + 武器特效 + 出战宠同步给引擎
  GameApp.prototype._syncEngineStats = function () {
    var stats = this.profile.playerStats.final;
    this.engine.charStats = stats;
    this.engine.skillBooks = this.profile.skillBooks || 0;
    // 取已装备武器/护甲/饰品的攻击特效
    var fx = null;
    var self = this;
    (this.profile.equipped || []).forEach(function (id) {
      (self.profile.equipment || []).forEach(function (eq) {
        if (eq.id !== id || !eq.skill) return;
        var sk = TS.data.EQUIPMENT.weaponSkills.filter(function (w) { return w.id === eq.skill; })[0];
        if (sk) fx = { effect: sk.effect, color: sk.color, name: sk.name };
      });
    });
    this.engine.weaponEffect = fx;
    // v8：出战宠显示在玩家两侧（属性加成已在 final 里，这里只传视觉信息）
    this.engine.battlePets = this._battlePets();
  };

  // 取当前出战宠的展示信息（品质色 / 等级 / 攻击力）
  GameApp.prototype._battlePets = function () {
    var p = this.profile;
    var ids = p.activePets || [];
    var out = [];
    ids.forEach(function (id) {
      if (id == null) return;
      var pet = (p.pets || []).filter(function (x) { return x.id === id; })[0];
      if (!pet) return;
      out.push({ q: pet.q, level: pet.level || 1, atk: (pet.stats && pet.stats.atk) || 0, name: TS.Assets.petName(pet.q) });
    });
    return out.slice(0, 2);
  };

  GameApp.prototype._bindEngine = function () {
    var self = this;
    this.engine.listeners = {
      state: function (d) { self._onState(d); },
      tick: function (d) { self._updateHUD(d); },
      combo: function (d) { self._onCombo(d); },
      score: function (d) { self._onScore(d); },
      miss: function (d) { self._onMiss(d); },
      candidates: function (d) { self._renderCandidates(d.candidates); },
      firemode: function (d) { self._onFireMode(d); },
      sequence: function (d) { self._onSequence(d); },
      perfect: function (d) { self._toast('完美击杀！'); },
      boss: function (d) { self._toast('BOSS 来袭！按顺序输入机下目标'); },
      result: function (d) { self._onResult(d); }
    };
    // v9：炸弹按钮（空格键在引擎里绑定）
    var bombBtn = this.root.querySelector('#ts-bomb-btn');
    if (bombBtn) bombBtn.onclick = function () { self.engine.useBomb(); };
    // v10：字符显隐开关
    var charBtn = this.root.querySelector('#ts-char-btn');
    if (charBtn) charBtn.onclick = function () { self.toggleCharVisible(); };
    this._updateCharBtn();
  };

  // v11：怪身上不再有数字，显隐开关控制「机下目标栏」，想纯看机身躲弹就关掉。
  GameApp.prototype.toggleCharVisible = function () {
    this._showChar = !this._showChar;
    this.engine.setCharVisible(this._showChar);
    this._updateCharBtn();
    try {
      if (global.localStorage) global.localStorage.setItem('ts_show_char', this._showChar ? '1' : '0');
    } catch (e) { /* 隐私模式下忽略 */ }
    this._toast(this._showChar ? '机下目标栏已显示' : '机下目标栏已隐藏 · 靠记忆输入');
  };

  GameApp.prototype._updateCharBtn = function () {
    var btn = this.root.querySelector('#ts-char-btn');
    if (!btn) return;
    btn.textContent = this._showChar ? '栏 显' : '栏 隐';
    btn.classList.toggle('hidden-mode', !this._showChar);
  };

  // ---------- 显示切换 ----------
  GameApp.prototype.showScreen = function (name) {
    var screens = this.root.querySelectorAll('.ts-screen');
    for (var i = 0; i < screens.length; i++) {
      screens[i].classList.toggle('active', screens[i].dataset.screen === name);
    }
    if (name === 'menu') { TS.Economy.recover(this.profile); this._renderMenu(); }
    if (name === 'levels') this._renderLevels();
    if (name === 'daily') this._renderDaily();
    if (name === 'tasks') this._renderTasks();
    if (name === 'pets') this._renderPets();
    if (name === 'spin') this._renderSpin();
    if (name === 'gear') this._renderGear();
    if (name === 'growth') this._renderGrowth();
    this.platform.hideBanner && this.platform.hideBanner();
  };

  GameApp.prototype._onState = function (d) {
    if (d.state === 'playing') {
      this.showScreen('game');
      this.platform.vibrate && this.platform.vibrate(10);
    }
  };

  // ---------- 开始游戏 ----------
  // v2：扣体力。返回 false 表示体力不足
  GameApp.prototype._payStamina = function (type) {
    var cost = TS.data.STAMINA.cost[type] || 0;
    var r = TS.Economy.consume(this.profile, cost);
    if (!r.ok) {
      this._toast('体力不足，等 5 分钟恢复或看广告补充');
      return false;
    }
    this.storage.saveProfile(this.profile);
    return true;
  };

  GameApp.prototype.startLevel = function (chapterId, levelIndex, difficulty) {
    if (typeof difficulty === 'string') difficulty = CFG.DIFFICULTY[difficulty] || CFG.DIFFICULTY.easy;
    if (!difficulty) difficulty = CFG.DIFFICULTY.easy;
    if (!this._payStamina('level')) return;
    this.currentLevel = { chapterId: chapterId, levelIndex: levelIndex };
    this.currentDifficulty = difficulty;
    var pool = CFG.getCharPool(chapterId, levelIndex);
    this._syncEngineStats();
    this.engine.start({
      difficulty: difficulty,
      charPool: pool,
      mode: 'level',
      fireMode: this.fireMode,
      chapterId: chapterId,
      levelIndex: levelIndex,
      enemyQuota: CFG.levelEnemyQuota(chapterId, levelIndex, difficulty),
      showChar: this._showChar,
      charStats: this.profile.playerStats.final,
      speakEnabled: this._speakEnabled(),
      battlePets: this._battlePets()
    });
    this._setLevelInfo(chapterId, levelIndex, difficulty);
    this._renderMetrics();
  };

  GameApp.prototype.startDaily = function (difficulty) {
    if (!this._payStamina('daily')) return;
    difficulty = difficulty || CFG.DIFFICULTY.normal;
    this.currentDifficulty = difficulty;
    this.currentLevel = null;
    this._syncEngineStats();
    this.engine.start({
      difficulty: difficulty,
      charPool: CFG.getCharPool(7, 4),
      mode: 'daily',
      seed: CFG.dailySeed(),
      fireMode: this.fireMode,
      showChar: this._showChar,
      speakEnabled: this._speakEnabled(),
      battlePets: this._battlePets()
    });
    this._setLevelInfo(0, 0, difficulty, '每日挑战 ' + CFG.dailySeed());
  };

  GameApp.prototype.startEndless = function () {
    if (!this._payStamina('endless')) return;
    this.currentDifficulty = CFG.DIFFICULTY.hard;
    this.currentLevel = null;
    this._syncEngineStats();
    this.engine.start({
      difficulty: CFG.DIFFICULTY.hard,
      charPool: CFG.CHAR_SETS.words.concat(CFG.CHAR_SETS.english),
      mode: 'endless',
      fireMode: this.fireMode,
      showChar: this._showChar,
      speakEnabled: this._speakEnabled(),
      battlePets: this._battlePets()
    });
    this._setLevelInfo(0, 0, CFG.DIFFICULTY.hard, '无尽模式');
  };

  // 切换发射模式（菜单和关卡内都可调用）
  GameApp.prototype.setFireMode = function (mode) {
    this.fireMode = mode;
    this.engine.setFireMode(mode);
    this._renderFireMode();
  };
  GameApp.prototype._onFireMode = function (d) {
    this.fireMode = d.mode;
    this._renderFireMode();
    // 输入模式切换后候选按钮随之显示/隐藏
    if (this._lastCandidates) this._renderCandidates(this._lastCandidates);
  };
  GameApp.prototype._renderFireMode = function () {
    var el = this.root.querySelector('#ts-firemode');
    if (el) {
      el.textContent = this.fireMode === 'input' ? '输入发射' : '自动射击';
      el.classList.toggle('input', this.fireMode === 'input');
    }
    // 同步菜单里的模式按钮高亮（无论从入口还是关卡内切换）
    var self = this;
    this.root.querySelectorAll('.ts-mode-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === self.fireMode);
    });
    var toggle = this.root.querySelector('#ts-mode-toggle');
    if (toggle) toggle.textContent = this.fireMode === 'auto' ? '⇄ 切输入' : '⇄ 切自动';
  };
  GameApp.prototype._onSequence = function (d) {
    var el = this.root.querySelector('#ts-sequence');
    if (!el) return;
    el.textContent = '序列 ' + d.progress + '/' + d.total + ' · 按顺序打';
    el.style.display = '';
    clearTimeout(this._seqTimer);
    this._seqTimer = setTimeout(function () { el.style.display = 'none'; }, 2000);
  };

  // ---------- 引擎事件 ----------
  GameApp.prototype._updateHUD = function (d) {
    var el = this.root.querySelector('#ts-score');
    if (el) el.textContent = d.score;
    var cb = this.root.querySelector('#ts-combo');
    if (cb) {
      cb.textContent = d.combo > 1 ? ('COMBO ×' + d.combo) : '';
      cb.classList.toggle('hot', d.combo >= CFG.TUNING.comboThreshold);
    }
    var remain = this.root.querySelector('#ts-remain');
    if (remain) {
      if (d.quota > 0) {
        remain.textContent = '剩余怪 ' + d.remaining + '/' + d.quota;
        remain.classList.toggle('last', d.remaining <= 3);
      } else {
        remain.textContent = '剩余怪 ∞';
        remain.classList.remove('last');
      }
    }
    var miss = this.root.querySelector('#ts-miss');
    if (miss) {
      var left = Math.max(0, d.maxMiss - d.missed);
      miss.textContent = '容错 ' + left;
      miss.classList.toggle('danger', left <= 1);
    }
    // v9：炸弹数量与冷却
    var bomb = this.root.querySelector('#ts-bomb-num');
    var bombBtn = this.root.querySelector('#ts-bomb-btn');
    // v15：拾取火力解锁追踪 / 加速时，指标条随状态实时刷新
    var abilityKey = (d.homing ? 'H' : 'S') + '/' + d.fireRate;
    if (this._abilityKey !== undefined && this._abilityKey !== abilityKey) this._renderMetrics();
    this._abilityKey = abilityKey;
    if (bomb) bomb.textContent = d.bombs === undefined ? 3 : d.bombs;
    if (bombBtn) {
      var cooling = (d.bombCd || 0) > 0;
      bombBtn.classList.toggle('cooling', cooling || d.bombs <= 0);
      bombBtn.disabled = cooling || d.bombs <= 0;
    }
  };

  GameApp.prototype._onCombo = function () { /* HUD 已在 tick 处理 */ };
  GameApp.prototype._onScore = function () { /* 音效在引擎处理 */ };
  GameApp.prototype._onMiss = function () {
    /* HUD 已在 tick 处理 */
    // 第一次漏怪且还在自动射击：顺手教一次「输入发射」，只提示一次
    if (this.fireMode === 'auto' && !this._taughtInput) {
      this._taughtInput = true;
      this._toast('漏掉了！切「输入发射」敲掉落的字符可秒杀');
    }
  };

  // v10：候选栏已由引擎的「机下目标输入栏」取代（直接显示整串与输入进度），
  // 这里保留空实现，避免旧 DOM 栏与目标栏重复。
  GameApp.prototype._renderCandidates = function (candidates) {
    this._lastCandidates = candidates;
    var box = this.root.querySelector('#ts-candidates');
    if (box) { box.innerHTML = ''; box.classList.remove('show'); }
  };

  GameApp.prototype._setLevelInfo = function (chapterId, levelIndex, difficulty, title) {
    var el = this.root.querySelector('#ts-levelinfo');
    if (!el) return;
    if (title) { el.textContent = title; return; }
    var ch = CFG.CHAPTERS[chapterId - 1];
    el.textContent = '第' + chapterId + '章 ' + ch.name + ' · 第' + (levelIndex + 1) + '关 · ' + difficulty.label;
  };

  // v6/v8：把「掉落 / 射速 / 血量 / 防御 / 单发伤害 / TTK」露给玩家看（用户要求数值可见，
  // 否则「为什么这只怪打不死」「为什么字掉这么快」全靠猜）
  GameApp.prototype._renderMetrics = function () {
    var el = this.root.querySelector('#ts-metrics');
    if (!el) return;
    var m = this.engine.metrics || {};
    if (!m.fallSpeed) { el.textContent = ''; return; }
    var parts = [
      '掉落 ' + m.fallSpeed + 'px/s',
      '射速 ' + (m.fireRate || 0).toFixed(1) + '发/s',
      '血 ' + (m.hp || 0),
      '防 ' + (m.def || 0),
      '每发 ' + (m.damage || 0),
      '弹 ' + (m.homing ? '追踪' : '直线'),
      'TTK ' + (m.ttk || 0).toFixed(1) + 's'
    ];
    el.innerHTML = parts.map(function (t, i) {
      return '<span class="ts-metric' + (i === 0 ? ' speed' : (i === 1 ? ' rate' : '')) + '">' + t + '</span>';
    }).join('');
  };

  // ---------- 结算 ----------
  GameApp.prototype._onResult = function (d) {
    this.pendingResult = d;
    var self = this;
    var p = this.profile;
    p.totalGames++;
    p.totalKills += d.kills;
    if (d.score > p.bestScore) p.bestScore = d.score;
    if (d.maxCombo > p.bestCombo) p.bestCombo = d.maxCombo;
    if (d.mode === 'daily') {
      var today = String(CFG.dailySeed());
      if (p.dailyDate !== today) { p.dailyDate = today; p.dailyBest = 0; }
      if (d.score > p.dailyBest) p.dailyBest = d.score;
    }
    // 每日任务进度
    p.tasks = p.tasks || {};
    p.tasks.kills = (p.tasks.kills || 0) + d.kills;
    p.tasks.combo = Math.max(p.tasks.combo || 0, d.maxCombo);
    if (d.difficulty === 'hard') p.tasks.hard = (p.tasks.hard || 0) + 1;
    if (d.mode === 'daily') p.tasks.daily = (p.tasks.daily || 0) + 1;
    // 星星（通关才给）
    if (d.win && this.currentLevel) {
      var key = this.currentLevel.chapterId + '-' + this.currentLevel.levelIndex;
      var stars = d.missed === 0 ? 3 : (d.missed <= 1 ? 2 : 1);
      p.stars[key] = Math.max(p.stars[key] || 0, stars);
    }
    // v2：结算金币 + 经验（胜利才有经验，失败给少量）
    var isFirstClear = d.win && this.currentLevel && !p.achievements['clear_' + this.currentLevel.chapterId + '_' + this.currentLevel.levelIndex];
    var coinReward = TS.data.GROWTH && d.win
      ? ({ easy: 30, normal: 60, hard: 120 }[d.difficulty] || 30) + d.kills * 2 + (d.kind === 'boss' ? 50 : 0)
      : Math.floor(d.kills);
    if (isFirstClear) coinReward *= 2;
    // 胜利翻倍卡：自动消耗一张
    if (d.win && p.doubleCards > 0) { coinReward *= 2; p.doubleCards--; this._toast('胜利翻倍卡生效！'); }
    TS.Economy.addCoins(p, coinReward);
    var expReward = d.win ? (TS.data.GROWTH.expReward[d.difficulty] || 20) + d.kills : Math.floor(d.kills / 2);
    var lv = TS.Growth.gainExp(p, expReward);
    this._lastReward = { coins: coinReward, exp: expReward, leveled: lv.leveled };
    if (isFirstClear && this.currentLevel) {
      p.achievements['clear_' + this.currentLevel.chapterId + '_' + this.currentLevel.levelIndex] = true;
    }
    this.storage.saveProfile(p);

    var panel = this.root.querySelector('#ts-result');
    if (!panel) return;
    panel.classList.add('active');
    var title = panel.querySelector('.ts-result-title');
    title.textContent = d.win ? '任务完成！' : '任务失败';
    title.style.color = d.win ? '#4ade80' : '#f87171';
    var scoreEl = panel.querySelector('.ts-result-score');
    scoreEl.textContent = '0';
    var sub = panel.querySelector('#ts-result-sub');
    if (sub) {
      var lv = this.currentLevel;
      var ch = lv && CFG.CHAPTERS[lv.chapterId - 1];
      sub.textContent = lv
        ? ('第' + lv.chapterId + '章 ' + (ch ? ch.name : '') + ' · 第' + (lv.levelIndex + 1) + '关 · ' + d.difficulty)
        : (d.mode === 'daily' ? '每日挑战' : (d.mode === 'endless' ? '无尽模式' : '本局'));
    }
    panel.querySelector('.ts-result-detail').textContent = d.win ? '关卡收获总结' : '战斗收获总结';
    // v15：动态计数。每行从 0 滚到真实值，星级弹出，让结算有「战果入账」的感觉。
    var stars = d.win ? this._lastStars(d) : 0;
    var rank = stars === 3 ? 'S' : (stars === 2 ? 'A' : (stars === 1 ? 'B' : 'C'));
    var rewards = this._lastReward || { coins: 0, exp: 0 };
    var values = {
      kills: d.kills || 0, combo: d.maxCombo || 0,
      time: Math.round(d.elapsed || 0), coins: rewards.coins, exp: rewards.exp, rank: rank
    };
    var harvest = panel.querySelector('#ts-result-harvest');
    if (harvest) {
      harvest.querySelectorAll('[data-h]').forEach(function (b) {
        b.textContent = b.dataset.h === 'rank' ? values.rank : '0';
      });
      this._animateHarvest(scoreEl, harvest, d.score || 0, values);
    } else {
      scoreEl.textContent = d.score;
    }
    var starBox = panel.querySelector('.ts-result-stars');
    starBox.classList.remove('pop');
    // 触发重排后再加动画类，保证每局结算都会重新播放
    void starBox.offsetWidth;
    starBox.textContent = d.win ? ('★'.repeat(stars) + '☆'.repeat(3 - stars)) : '';
    if (d.win) starBox.classList.add('pop');

    // v15：胜利闯关且有下一关时才显示「进入下一关」
    var nextBtn = panel.querySelector('#ts-next-level');
    this._nextLevel = (d.win && d.mode === 'level') ? this._nextLevelInfo() : null;
    if (nextBtn) nextBtn.style.display = this._nextLevel ? '' : 'none';

    // 复活按钮：仅失败 + 非简单模式 + 未复活过
    var reviveBtn = panel.querySelector('#ts-revive');
    reviveBtn.style.display = (!d.win && d.difficulty !== 'easy') ? '' : 'none';
    this.platform.showBanner && this.platform.showBanner(TS.Platform.adId('banner', this.platform.name));
  };

  // 结算数字逐个滚到位；无 requestAnimationFrame（小游戏/测试）时直接落终值
  GameApp.prototype._animateHarvest = function (scoreEl, harvest, score, values) {
    var self = this;
    var cells = Array.prototype.slice.call(harvest.querySelectorAll('[data-h]'));
    var finish = function () {
      scoreEl.textContent = score;
      cells.forEach(function (b) {
        var k = b.dataset.h;
        b.textContent = k === 'time' ? (values[k] + 's') : values[k];
      });
    };
    if (typeof requestAnimationFrame !== 'function') { finish(); return; }
    if (this._harvestRaf) cancelAnimationFrame(this._harvestRaf);
    var start = null, dur = 850;
    var step = function (ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var e = 1 - Math.pow(1 - p, 3);   // ease-out cubic
      scoreEl.textContent = Math.round(score * e);
      cells.forEach(function (b) {
        var k = b.dataset.h;
        if (k === 'rank') { b.textContent = values.rank; return; }
        var v = Math.round(values[k] * e);
        b.textContent = k === 'time' ? (v + 's') : v;
      });
      if (p < 1) self._harvestRaf = requestAnimationFrame(step);
      else { self._harvestRaf = null; finish(); }
    };
    this._harvestRaf = requestAnimationFrame(step);
  };

  // 下一关：章内顺延，第 5 关通关后进入下一章第 1 关；最后一章最后一关没有下一关
  GameApp.prototype._nextLevelInfo = function () {
    var lv = this.currentLevel;
    if (!lv) return null;
    var ch = lv.chapterId, idx = lv.levelIndex + 1;
    if (idx >= CFG.LEVELS_PER_CHAPTER) { ch++; idx = 0; }
    if (ch > CFG.CHAPTERS.length) return null;
    return { chapterId: ch, levelIndex: idx };
  };

  GameApp.prototype.nextLevel = function () {
    var nx = this._nextLevel || this._nextLevelInfo();
    if (!nx) { this.backToMenu(); return; }
    var btn = this.root.querySelector('#ts-result');
    if (btn) btn.classList.remove('active');
    this.pendingResult = null;
    this._nextLevel = null;
    this.startLevel(nx.chapterId, nx.levelIndex, this.currentDifficulty || CFG.DIFFICULTY.easy);
  };

  GameApp.prototype._lastStars = function (d) {
    if (d.missed === 0) return 3;
    if (d.missed <= 1) return 2;
    return 1;
  };

  // ---------- 广告：结算翻倍 / 复活 ----------
  GameApp.prototype.watchDouble = function () {
    var self = this;
    if (!this.pendingResult) return;
    TS.Platform.adId('double', this.platform.name);
    this.platform.showRewarded(TS.Platform.adId('double', this.platform.name), '结算翻倍')
      .then(function (ok) {
        if (!ok) return;
        var r = self.pendingResult;
        var bonus = r.score;
        r.score *= 2;
        self.profile.bestScore = Math.max(self.profile.bestScore, r.score);
        self.storage.saveProfile(self.profile);
        if (self._harvestRaf) { cancelAnimationFrame(self._harvestRaf); self._harvestRaf = null; }
        self.root.querySelector('.ts-result-score').textContent = r.score;
        self._toast('翻倍成功！+' + bonus);
      });
  };

  GameApp.prototype.watchRevive = function () {
    var self = this;
    this.platform.showRewarded(TS.Platform.adId('revive', this.platform.name), '复活')
      .then(function (ok) {
        if (!ok) return;
        self.root.querySelector('#ts-result').classList.remove('active');
        self.engine.revive();
        self._toast('复活成功，继续战斗！');
      });
  };

  GameApp.prototype.backToMenu = function () {
    this.engine.stop();
    var r = this.pendingResult;
    if (r) {
      // 每 3 局最多 1 次插屏，避免打扰
      this.profile.totalGames = (this.profile.totalGames || 0);
      if (this.profile.totalGames % 3 === 0) {
        this.platform.showInterstitial && this.platform.showInterstitial(TS.Platform.adId('interstitial', this.platform.name));
      }
    }
    this.pendingResult = null;
    this.root.querySelector('#ts-result').classList.remove('active');
    this.showScreen('menu');
  };

  GameApp.prototype.retry = function () {
    this.root.querySelector('#ts-result').classList.remove('active');
    if (!this.pendingResult) return;
    var r = this.pendingResult;
    this.pendingResult = null;
    if (r.mode === 'daily') this.startDaily(this.currentDifficulty);
    else if (r.mode === 'endless') this.startEndless();
    else if (this.currentLevel) this.startLevel(this.currentLevel.chapterId, this.currentLevel.levelIndex, this.currentDifficulty);
  };

  // ---------- 菜单渲染 ----------
  GameApp.prototype._renderMenu = function () {
    var self = this;
    var p = this.profile;
    var best = this.root.querySelector('#ts-best');
    if (best) best.textContent = p.bestScore || 0;
    var coin = this.root.querySelector('#ts-coins');
    if (coin) coin.textContent = p.coins || 0;
    // v2：体力显示 + 倒计时
    var st = this.root.querySelector('#ts-stamina');
    if (st) {
      st.textContent = p.stamina + '/' + TS.Economy.staminaMax(p);
      clearInterval(this._staminaTimer);
      this._staminaTimer = setInterval(function () {
        var r = TS.Economy.recover(self.profile);
        var el = self.root.querySelector('#ts-stamina');
        if (el) el.textContent = self.profile.stamina + '/' + TS.Economy.staminaMax(self.profile);
        if (r.gain > 0) self.storage.saveProfile(self.profile);
      }, 1000);
    }
    var lv = this.root.querySelector('#ts-level');
    if (lv) lv.textContent = 'Lv.' + p.playerStats.level;
    // 签到状态
    var today = String(CFG.dailySeed());
    var signBtn = this.root.querySelector('#ts-signin');
    if (signBtn) {
      var signed = p.achievements && p.achievements['sign_' + today];
      signBtn.textContent = signed ? '今日已签到 ✓' : '每日签到';
      signBtn.disabled = !!signed;
    }
    this._renderFireMode();
    // 福利页角标：抽奖券数量、可领任务数
    var tickets = this.root.querySelector('#ts-spin-tickets');
    if (tickets) tickets.textContent = TS.Economy.spinTickets(p);
    var badge = this.root.querySelector('#ts-task-badge');
    var claimable = this._claimableTasks().length;
    if (badge) {
      badge.style.display = claimable > 0 ? '' : 'none';
      badge.textContent = '可领 ' + claimable;
    }
    var welfareTab = this.root.querySelector('#ts-tab-welfare');
    if (welfareTab) welfareTab.classList.toggle('has-alert', claimable > 0);
  };

  // 看广告加体力
  GameApp.prototype.watchStamina = function () {
    var self = this;
    // 广告是否看完由平台决定；次数与体力检查在看完后做
    this.platform.showRewarded(TS.Platform.adId('stamina', this.platform.name), '补充体力')
      .then(function (ok) {
        if (!ok) return;
        var r = TS.Economy.watchStamina(self.profile);
        if (!r.ok) { self._toast(r.reason === 'ad_limit' ? '今日看广告次数已用完' : '体力已满'); return; }
        self.storage.saveProfile(self.profile);
        self._toast('体力 +' + r.gain + '（当前 ' + r.stamina + '）');
        self._renderMenu();
      });
  };

  // 失败返还体力（每天 1 次）
  GameApp.prototype.watchRefund = function () {
    var self = this;
    if (!TS.Economy.adAvailable(this.profile, 'refund')) { this._toast('今日返实体力次数已用完'); return; }
    this.platform.showRewarded(TS.Platform.adId('refund', this.platform.name), '返还体力')
      .then(function (ok) {
        if (!ok) return;
        TS.Economy.adMark(self.profile, 'refund');
        var cost = TS.data.STAMINA.cost[self.pendingResult && self.pendingResult.mode === 'daily' ? 'daily' : 'level'];
        TS.Economy.addStamina(self.profile, cost);
        self.storage.saveProfile(self.profile);
        self._toast('已返还 ' + cost + ' 体力');
      });
  };

  GameApp.prototype._renderLevels = function () {
    var self = this;
    var p = this.profile;
    var box = this.root.querySelector('#ts-level-list');
    if (!box) return;
    // 默认展示「玩家当前正在推进的章节」
    if (!this.uiChapter) this.uiChapter = this._currentChapter();
    if (this.uiChapter > CFG.CHAPTERS.length) this.uiChapter = CFG.CHAPTERS.length;
    var chId = this.uiChapter;
    var ch = CFG.CHAPTERS[chId - 1];
    var levels = CFG.LEVELS_PER_CHAPTER;
    var speakOn = this._speakEnabled();
    var html = '';

    // 章节切换条
    html += '<div class="ts-stage-bar">' +
      '<button class="ts-stage-arrow" data-chstep="-1" ' + (chId <= 1 ? 'disabled' : '') + '>‹</button>' +
      '<div class="ts-stage-title" style="--ch-color:' + ch.color + '">' +
      '<b>第' + ch.id + '章 · ' + ch.name + '</b>' +
      '<small>' + this._chapterStars(ch.id) + '/' + (levels * 3) + ' ★ · ' + ch.desc + '</small></div>' +
      '<button class="ts-stage-arrow" data-chstep="1" ' + (chId >= CFG.CHAPTERS.length ? 'disabled' : '') + '>›</button>' +
      '</div>';

    // 章节小圆点（点一下直接跳章）
    html += '<div class="ts-stage-chips">';
    CFG.CHAPTERS.forEach(function (c) {
      var un = self._chapterUnlocked(c.id);
      html += '<button class="ts-stage-chip' + (c.id === chId ? ' active' : '') + (un ? '' : ' locked') +
        '" data-goto-ch="' + c.id + '" style="--ch-color:' + c.color + '" title="' +
        (un ? c.name : '未解锁') + '">' + c.id + '</button>';
    });
    html += '</div>';

    // 关卡卡片带（横向滚动）
    html += '<div class="ts-stage-strip">';
    for (var i = 0; i < levels; i++) {
      var key = ch.id + '-' + i;
      var st = (p.stars || {})[key] || 0;
      var unlocked = this._levelUnlocked(ch.id, i);
      var cleared = st > 0;
      var current = unlocked && !cleared;
      var cls = 'ts-stage-card' + (cleared ? ' cleared' : '') + (current ? ' current' : '') + (unlocked ? '' : ' locked');
      var medals = '';
      for (var m = 0; m < 3; m++) medals += '<i class="' + (m < st ? 'on' : '') + '"></i>';
      // 卡片下方：通关的可直接扫荡；当前关提示挑战中；其余显示未待解锁
      var foot = cleared
        ? '<button class="ts-stage-foot sweep" data-sweep-ch="' + ch.id + '" data-sweep-lv="' + i + '">扫荡</button>'
        : (unlocked ? '<span class="ts-stage-foot cur">挑战中</span>'
          : '<span class="ts-stage-foot lock">未待解锁</span>');
      html += '<div class="ts-stage-cell">' +
        '<button class="' + cls + '" data-ch="' + ch.id + '" data-lv="' + i + '" ' +
        (unlocked ? '' : 'disabled ') + 'style="--ch-color:' + ch.color + '">' +
        '<span class="ts-stage-medals">' + medals + '</span>' +
        '<span class="ts-stage-art">' + TS.Assets.stageSvg(ch.id, i) + '</span>' +
        '<span class="ts-stage-plate">第 ' + (i + 1) + ' 关' +
        (cleared ? '<em>' + st + '★</em>' : '') + '</span>' +
        '</button>' +
        '<button class="ts-stage-sound' + (speakOn ? ' on' : '') + '" data-sound="1" title="' +
        (speakOn ? '读音已开启，点击关闭' : '读音已关闭，点击开启') + '">' + (speakOn ? '🔊' : '🔇') + '</button>' +
        foot +
        '</div>';
      // 连接箭头：前一关点亮才连上（用户要求「一个关卡点亮后才能自动连接后续关卡」）
      if (i < levels - 1) {
        html += '<span class="ts-stage-link' + (cleared ? ' on' : '') + '">➤</span>';
      }
    }
    html += '</div>';

    // 进度提示 + 扫荡
    var left = TS.Economy.sweepLeft(p);
    html += '<div class="ts-stage-tip">' + (this._chapterUnlocked(ch.id)
      ? '点亮一关，下一关自动连通 · 点卡片选难度' : '通关上一章的最后一关才会解锁本章') + '</div>';
    html += '<div class="ts-sweep-bar"><span>扫荡剩余 <b>' + left + '</b>/' + TS.Economy.sweepLimit(p) + ' 次</span>' +
      '<button class="ts-btn small" id="ts-sweep-ad" title="看广告后额外 +1 次扫荡，每天最多 5 次">看广告 +1 次</button></div>';

    box.innerHTML = html;

    // 事件绑定
    box.querySelectorAll('[data-chstep]').forEach(function (b) {
      b.onclick = function () {
        self.uiChapter = Math.min(CFG.CHAPTERS.length, Math.max(1, self.uiChapter + parseInt(b.dataset.chstep, 10)));
        self._renderLevels();
      };
    });
    box.querySelectorAll('[data-goto-ch]').forEach(function (b) {
      b.onclick = function () { self.uiChapter = parseInt(b.dataset.gotoCh, 10); self._renderLevels(); };
    });
    box.querySelectorAll('.ts-stage-card').forEach(function (b) {
      b.onclick = function () {
        self._openDifficulties(parseInt(b.dataset.ch, 10), parseInt(b.dataset.lv, 10));
      };
    });
    box.querySelectorAll('[data-sound]').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); self._toggleSpeak(); };
    });
    box.querySelectorAll('[data-sweep-ch]').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        self._sweepLevel(parseInt(b.dataset.sweepCh, 10), parseInt(b.dataset.sweepLv, 10));
      };
    });
    var adBtn = box.querySelector('#ts-sweep-ad');
    if (adBtn) adBtn.onclick = function () {
      self.platform.showRewarded(TS.Platform.adId('sweep', self.platform.name), '增加扫荡机会')
        .then(function (ok) {
          if (!ok) return;
          var r = TS.Economy.watchSweep(self.profile);
          self.storage.saveProfile(self.profile);
          self._toast(r.ok ? ('扫荡机会 +1（剩 ' + r.left + ' 次）') : '今日扫荡广告次数已用完');
          self._renderLevels();
        });
    };
    // 把当前关卡滚到视野中间
    // 注意：卡片外面还套了 position:relative 的 .ts-stage-cell，用 offsetLeft 会拿到 0，
    // 必须用 getBoundingClientRect 差值算，否则永远滚不动
    var strip = box.querySelector('.ts-stage-strip');
    var cur = box.querySelector('.ts-stage-card.current') || box.querySelector('.ts-stage-card');
    if (strip && cur) {
      var sr = strip.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      strip.scrollLeft = Math.max(0, strip.scrollLeft + (cr.left - sr.left) - (strip.clientWidth - cr.width) / 2);
    }
  };

  // 玩家当前推进到第几章（第一个还有未通关关卡的章节）
  GameApp.prototype._currentChapter = function () {
    var p = this.profile;
    for (var c = 1; c <= CFG.CHAPTERS.length; c++) {
      for (var i = 0; i < CFG.LEVELS_PER_CHAPTER; i++) {
        if (!((p.stars || {})[c + '-' + i] > 0)) return c;
      }
    }
    return CFG.CHAPTERS.length;
  };

  // v6 顺序解锁：一关点亮才连下一关；章节之间靠「上一章最后一关」
  GameApp.prototype._levelCleared = function (ch, lv) {
    return ((this.profile.stars || {})[ch + '-' + lv] || 0) > 0;
  };
  GameApp.prototype._levelUnlocked = function (ch, lv) {
    if (lv > 0) return this._levelCleared(ch, lv - 1);
    if (ch <= 1) return true;
    return this._levelCleared(ch - 1, CFG.LEVELS_PER_CHAPTER - 1);
  };

  GameApp.prototype._chapterUnlocked = function (id) {
    return this._levelUnlocked(id, 0);
  };

  GameApp.prototype._chapterStars = function (id) {
    var s = this.profile.stars || {};
    var sum = 0;
    for (var i = 0; i < CFG.LEVELS_PER_CHAPTER; i++) sum += (s[id + '-' + i] || 0);
    return sum;
  };

  // 一键扫荡已通关关卡：消耗体力，直接发金币+经验
  GameApp.prototype._sweepLevel = function (chapterId, levelIndex) {
    var self = this;
    var p = this.profile;
    var key = chapterId + '-' + levelIndex;
    var stars = (p.stars || {})[key] || 1;
    // 难度取该关已通关的最高难度（存档未记录则按普通）
    var diff = (p.levelDifficulty && p.levelDifficulty[key]) || 'normal';
    var r = TS.Economy.doSweep(p, chapterId, levelIndex, diff);
    if (!r.ok) {
      this._toast(r.reason === 'not_cleared' ? '该关未通关，不能扫荡'
        : (r.reason === 'sweep_limit' ? '今日扫荡次数已用完' : '体力不足'));
      return;
    }
    var lv = TS.Growth.gainExp(p, r.exp);
    p.tasks = p.tasks || {};
    p.tasks.kills = (p.tasks.kills || 0) + 12; // 扫荡计入部分任务进度
    this.storage.saveProfile(p);
    this._syncEngineStats();
    this._renderLevels();
    this._toast('扫荡完成：+' + r.coins + '金币 +' + r.exp + '经验' +
      (lv.leveled ? ' · 升级×' + lv.leveled : '') + '（剩 ' + r.left + ' 次）');
  };

  GameApp.prototype._openDifficulties = function (chapterId, levelIndex) {
    var self = this;
    var modal = this.root.querySelector('#ts-difficulty');
    // 标题带上关卡号，避免玩家忘了点的是哪一关
    var h = modal.querySelector('h3');
    if (h) {
      var ch = CFG.CHAPTERS[chapterId - 1];
      h.innerHTML = '第' + chapterId + '章 ' + ch.name + ' · 第' + (levelIndex + 1) + '关' +
        '<small style="display:block;font-size:11px;color:var(--ts-dim);margin-top:2px">选择难度，难度越高分数倍率越高</small>';
    }
    this._refreshDiffLabels();
    modal.classList.add('active');
    modal.querySelectorAll('.ts-diff-btn').forEach(function (btn) {
      btn.onclick = function () {
        var key = btn.dataset.diff;
        modal.classList.remove('active');
        self.startLevel(chapterId, levelIndex, CFG.DIFFICULTY[key]);
      };
    });
    var cancel = modal.querySelector('#ts-diff-cancel');
    if (cancel) cancel.onclick = function () { modal.classList.remove('active'); };
    // 已通关的关卡可以直接扫荡（原来放在卡片上会和奖牌挤在一起）
    var sweepBtn = modal.querySelector('#ts-diff-sweep');
    if (sweepBtn) {
      var cleared = this._levelCleared(chapterId, levelIndex);
      sweepBtn.style.display = cleared ? '' : 'none';
      sweepBtn.textContent = '扫荡本关 · 消耗 ' + TS.data.STAMINA.cost.sweep + ' 体力（今日剩 ' +
        TS.Economy.sweepLeft(this.profile) + ' 次）';
      sweepBtn.onclick = function () {
        modal.classList.remove('active');
        self._sweepLevel(chapterId, levelIndex);
      };
    }
  };

  GameApp.prototype._renderDaily = function () {
    var box = this.root.querySelector('#ts-daily-info');
    if (!box) return;
    var p = this.profile;
    var today = String(CFG.dailySeed());
    var done = p.dailyDate === today;
    box.innerHTML =
      '<div class="ts-daily-card"><h3>每日挑战 · ' + today + '</h3>' +
      '<p>每天一套固定题目，全玩家相同。错过今天就没了。</p>' +
      '<p>你的今日最佳：<b>' + (done ? p.dailyBest : 0) + '</b></p>' +
      '<div class="ts-daily-diffs">' +
      '<button class="ts-diff-btn" data-diff="easy">简单</button>' +
      '<button class="ts-diff-btn" data-diff="normal">一般</button>' +
      '<button class="ts-diff-btn" data-diff="hard">困难</button>' +
      '</div></div>';
    var self = this;
    box.querySelectorAll('.ts-diff-btn').forEach(function (btn) {
      btn.onclick = function () { self.startDaily(CFG.DIFFICULTY[btn.dataset.diff]); };
    });
  };

  // 任务定义（供列表与徽章共用）
  GameApp.prototype._taskDefs = function () {
    var p = this.profile;
    var t = p.tasks || {};
    var today = CFG.dailySeed();
    var defs = [
      { key: 'kills', name: '击杀 50 个字符', cur: t.kills || 0, target: 50, reward: 100 },
      { key: 'combo', name: '达成 15 连击', cur: t.combo || 0, target: 15, reward: 100 },
      { key: 'hard', name: '完成 1 次困难模式', cur: t.hard || 0, target: 1, reward: 150 },
      { key: 'daily', name: '完成 1 次每日挑战', cur: t.daily || 0, target: 1, reward: 150 }
    ];
    var self = this;
    defs.forEach(function (d) {
      d.done = d.cur >= d.target;
      d.claimed = !!p.achievements['task_' + d.key + '_' + today];
      d.claimable = d.done && !d.claimed;
    });
    return defs;
  };

  // 可领取任务列表（徽章用）
  GameApp.prototype._claimableTasks = function () {
    return this._taskDefs().filter(function (d) { return d.claimable; });
  };

  // 领取单个任务奖励（doubled=是否看广告翻倍）
  GameApp.prototype._claimTask = function (key, doubled) {
    var defs = this._taskDefs();
    var d = null;
    defs.forEach(function (x) { if (x.key === key) d = x; });
    if (!d || !d.claimable) return false;
    var reward = d.reward * (doubled ? 2 : 1);
    this.profile.coins += reward;
    this.profile.achievements['task_' + key + '_' + CFG.dailySeed()] = true;
    this.storage.saveProfile(this.profile);
    this._toast('获得 ' + reward + ' 金币' + (doubled ? '（翻倍）' : ''));
    this._renderTasks();
    this._renderMenu();
    return true;
  };

  GameApp.prototype._renderTasks = function () {
    var box = this.root.querySelector('#ts-task-list');
    var claimedBox = this.root.querySelector('#ts-task-claimed');
    if (!box) return;
    var defs = this._taskDefs();
    var self = this;
    box.innerHTML = '';
    claimedBox && (claimedBox.innerHTML = '');
    // 待完成（未完成 + 可领取）在上
    defs.forEach(function (task) {
      if (task.claimed) return;
      var div = document.createElement('div');
      div.className = 'ts-task' + (task.claimable ? ' claimable' : (task.done ? ' done' : ''));
      div.innerHTML = '<span>' + task.name + '</span><span>' +
        Math.min(task.cur, task.target) + '/' + task.target + ' · +' + task.reward + '金币</span>';
      if (task.claimable) {
        var btn = document.createElement('button');
        btn.textContent = '领取';
        btn.className = 'ts-claim';
        btn.onclick = function () { self._claimTask(task.key, false); };
        div.appendChild(btn);
      } else if (!task.done) {
        // 未完成：给一个「去完成」跳转按钮（用户 2026-12-03 要求）
        var go = document.createElement('button');
        go.className = 'ts-go';
        go.textContent = '去完成 ›';
        go.onclick = function () {
          if (task.key === 'hard') self._toast('进入关卡后选择「困难」模式');
          if (task.key === 'kills' || task.key === 'combo') self._toast('开一局闯关即可累计');
          self.showScreen(task.key === 'daily' ? 'daily' : 'levels');
        };
        div.appendChild(go);
      }
      box.appendChild(div);
    });
    if (!box.children.length) box.innerHTML = '<div class="ts-task-empty">今日任务全部领完，明天再来</div>';
    // 已领取在下
    defs.forEach(function (task) {
      if (!task.claimed) return;
      var div = document.createElement('div');
      div.className = 'ts-task claimed';
      div.innerHTML = '<span>' + task.name + '</span><span class="ts-claimed">已领 +' + task.reward + '金币</span>';
      claimedBox && claimedBox.appendChild(div);
    });
    if (claimedBox && !claimedBox.children.length) {
      claimedBox.innerHTML = '<div class="ts-task-empty">还没有已领取的任务</div>';
    }
    // 一键领取按钮
    var allBtn = this.root.querySelector('#ts-claim-all');
    if (allBtn) {
      var n = this._claimableTasks().length;
      allBtn.disabled = n === 0;
      allBtn.textContent = n > 0 ? ('一键领取全部可领奖励（' + n + '）') : '暂无可领奖励';
    }
  };

  GameApp.prototype.doSignin = function () {
    var self = this;
    var p = this.profile;
    var today = String(CFG.dailySeed());
    if (p.achievements && p.achievements['sign_' + today]) {
      this._toast('今日已签到');
      return;
    }
    this.platform.showRewarded(TS.Platform.adId('reward', self.platform.name), '签到翻倍')
      .then(function (ok) {
        var r = TS.Economy.signin(p, ok);
        if (!r.ok) { self._toast('今日已签到'); return; }
        self.storage.saveProfile(p);
        var itemTxt = r.items.length ? ' + ' + r.items.join(', ') : '';
        self._toast('签到第' + r.day + '天 · +' + r.coins + '金币 +' + r.stamina + '体力' + itemTxt);
        self._renderMenu();
      });
  };

  // ---------- v2：宠物页 ----------
  GameApp.prototype._renderPets = function () {
    var box = this.root.querySelector('#ts-pet-list');
    if (!box) return;
    var p = this.profile;
    var self = this;
    var A = TS.Assets;
    TS.Economy.recover(p);
    var EGQ = { common: 1, rare: 2, epic: 3 };
    var html = '';
    html += '<div class="ts-pet-head">' +
      A.iconSvg('food') + ' 食物 <b>' + p.food + '</b> · ' +
      A.iconSvg('book') + ' 技能书 <b>' + (p.skillBooks || 0) + '</b> · ' +
      A.iconSvg('egg') + ' 蛋 <b>' + p.eggs.length + '</b></div>';

    // 蛋区
    if (p.eggs.length) {
      html += '<h4>孵化中的蛋 <small class="ts-egg-coin">金币 ' + (p.coins || 0) + '</small></h4>';
      p.eggs.forEach(function (egg, i) {
        var ready = TS.Pet.eggReady(p, egg);
        var remain = TS.Pet.eggRemainMs(p, egg);
        var mins = Math.ceil(remain / 60000);
        var txt = ready ? '可孵化' : (mins >= 60 ? Math.floor(mins / 60) + ' 小时 ' + (mins % 60) + ' 分' : mins + ' 分钟');
        var q = EGQ[egg.tier] != null ? EGQ[egg.tier] : 1;
        var acts;
        if (ready) {
          acts = '<button data-act="hatch" data-i="' + i + '" class="ts-egg-hatch">孵化</button>';
        } else {
          var qh = TS.Pet.hatchCoinQuote(p, i, 'half');
          var qa = TS.Pet.hatchCoinQuote(p, i, 'all');
          acts = '<div class="ts-egg-acts">' +
            '<button data-act="speed" data-i="' + i + '">看广告 -' + Math.round(30) + '分</button>' +
            '<button data-act="coin" data-mode="half" data-i="' + i + '" class="coin' + (qh.ok && qh.affordable ? '' : ' poor') +
            '" title="花金币砍掉一半剩余时间">' + A.iconSvg('coin') + ' -50% · ' + (qh.cost || 0) + '</button>' +
            '<button data-act="coin" data-mode="all" data-i="' + i + '" class="coin' + (qa.ok && qa.affordable ? '' : ' poor') +
            '" title="花金币立即完成">' + A.iconSvg('coin') + ' 立即 · ' + (qa.cost || 0) + '</button>' +
            '</div>';
        }
        html += '<div class="ts-egg' + (ready ? ' ready' : '') + '">' +
          '<div class="ts-egg-art">' + A.eggSvg(q) + '</div>' +
          '<div class="ts-egg-info"><b>' + TS.data.EGGS[egg.tier].name + '</b>' +
          '<small>' + (ready ? '可以孵化了' : txt + ' 后孵化') + '</small></div>' +
          acts + '</div>';
      });
    }

    // 宠物区
    html += '<h4>我的宠物 (' + p.pets.length + ')</h4>';
    if (!p.pets.length) html += '<div class="ts-empty">还没有宠物，去幸运宝箱抽宠物蛋吧</div>';
    p.pets.forEach(function (pet, i) {
      var q = TS.data.QUALITY[pet.q];
      var active = (p.activePets || []).indexOf(pet.id) >= 0 ? '出战中' : '';
      var skillHtml = pet.skills.map(function (s) {
        var nm = TS.data.SKILL_BY_ID[s] ? TS.data.SKILL_BY_ID[s].name : s;
        return '<span class="ts-skill-chip">' + A.skillIcon(s) + nm + '</span>';
      }).join('');
      html += '<div class="ts-pet" style="border-color:' + q.color + '">' +
        '<div class="ts-pet-art" style="--qc:' + q.color + '">' + A.petSvg(pet.q) + '</div>' +
        '<div class="ts-pet-main">' +
        '<div class="ts-pet-title" style="color:' + q.color + '">' + q.name + '·' + A.petName(pet.q) +
        ' <small>Lv.' + pet.level + ' ' + active + '</small></div>' +
        '<div class="ts-pet-desc">' + A.petDesc(pet.q) + '</div>' +
        '<div class="ts-pet-stats">攻' + pet.stats.atk + ' 防' + pet.stats.def + ' 血' + pet.stats.hp +
        ' 暴' + Math.round(pet.stats.crit * 100) + '% 技' + pet.stats.skill + '</div>' +
        '<div class="ts-pet-skills">' + (skillHtml || '<span class="ts-pet-tip">无技能</span>') + '</div>' +
        (pet.points > 0 ? '<div class="ts-pet-tip">待分配属性点 ' + pet.points + '</div>' : '') +
        '<div class="ts-pet-acts">' +
        '<button data-act="feed" data-i="' + i + '">喂食</button>' +
        '<button data-act="petpoint" data-i="' + i + '">加点</button>' +
        '<button data-act="skill" data-i="' + i + '">刷技能</button>' +
        '<button data-act="active" data-i="' + i + '">出战</button>' +
        '<button data-act="synth" data-i="' + i + '">合成</button>' +
        '</div></div></div>';
    });
    box.innerHTML = html;

    box.querySelectorAll('button[data-act]').forEach(function (btn) {
      btn.onclick = function () {
        self._petAction(btn.dataset.act, parseInt(btn.dataset.i, 10), btn.dataset.mode);
      };
    });
  };

  GameApp.prototype._petAction = function (act, i, extra) {
    var self = this;
    var p = this.profile;
    if (act === 'hatch') {
      var r = TS.Pet.hatch(p, i);
      if (!r.ok) { this._toast('孵化失败'); return; }
      this._sfx(function (a) { a.hatch(); });
      this._toast('孵出 ' + TS.data.QUALITY[r.quality].name + '·' + TS.Assets.petName(r.quality) + '！');
      TS.Growth.recalc(p);
    } else if (act === 'speed') {
      this.platform.showRewarded(TS.Platform.adId('hatch', this.platform.name), '孵化加速')
        .then(function (ok) {
          if (!ok) return;
          if (!TS.Economy.adAvailable(p, 'hatch')) { self._toast('今日加速次数已用完'); return; }
          TS.Economy.adMark(p, 'hatch');
          var rr = TS.Pet.hatchSpeedup(p, i);
          if (rr.ok) self._toast('孵化加速 ' + Math.round(rr.cutMs / 60000) + ' 分钟');
          self.storage.saveProfile(p);
          self._renderPets();
        });
      return;
    } else if (act === 'coin') {
      // 金币加速孵化（v6）：按剩余分钟计价，可砍一半或立即完成
      var rc = TS.Pet.hatchSpeedupCoins(p, i, extra === 'all' ? 'all' : 'half');
      if (!rc.ok) {
        this._toast(rc.reason === 'no_coin' ? ('金币不足，需要 ' + rc.cost)
          : (rc.reason === 'ready' ? '已经可以孵化了' : '加速失败'));
        return;
      }
      this._sfx(function (a) { a.click(); });
      this._toast(rc.ready ? ('-' + rc.cost + ' 金币，蛋已成熟') :
        ('-' + rc.cost + ' 金币，还需 ' + Math.ceil(rc.remainMs / 60000) + ' 分钟'));
      this.storage.saveProfile(p);
      this._renderPets();
      this._renderMenu();
      return;
    } else if (act === 'feed') {
      var rf = TS.Pet.feed(p, i, 1);
      this._toast(rf.ok ? ('喂食成功' + (rf.leveled ? '，升级到 Lv.' + rf.level : '')) : '食物不足');
    } else if (act === 'petpoint') {
      var pet = p.pets[i];
      if (!pet || !(pet.points > 0)) { this._toast('没有可分配属性点'); return; }
      this._toast('给宠物 ' + this._pickStat(p, function (s) { return TS.Pet.allocPoint(p, i, s); }));
    } else if (act === 'skill') {
      var rs = TS.Pet.refreshSkill(p, i);
      this._toast(rs.ok ? ('刷出技能：' + rs.skill.name) : '技能书不足');
    } else if (act === 'active') {
      var ra = TS.Pet.setActive(p, i, 0);
      this._toast(ra.ok ? '已出战' : '出战槽未解锁');
      TS.Growth.recalc(p);
    } else if (act === 'synth') {
      this._toast('请在合成界面选择两只同品质宠物');
      this._openSynth(i);
      return;
    }
    this.storage.saveProfile(p);
    this._syncEngineStats();
    this._renderPets();
  };

  // 简单的属性选择弹窗（用 prompt 保持零依赖，PC 端适用）
  GameApp.prototype._pickStat = function (p, apply) {
    var stats = ['atk', 'def', 'hp', 'crit', 'skill'];
    var names = { atk: '攻击', def: '防御', hp: '生命', crit: '暴击', skill: '技能' };
    var choice = global.prompt ? global.prompt('加哪个属性？（atk攻击/def防御/hp生命/crit暴击/skill技能）', 'atk') : 'atk';
    if (stats.indexOf(choice) < 0) choice = 'atk';
    var r = apply(choice);
    return r.ok ? names[choice] : '加点失败';
  };

  GameApp.prototype._openSynth = function (i) {
    var self = this;
    var p = this.profile;
    var petA = p.pets[i];
    if (!petA) return;
    var candidates = p.pets.map(function (pet, idx) {
      return { pet: pet, idx: idx };
    }).filter(function (x) { return x.idx !== i && x.pet.q === petA.q; });
    if (!candidates.length) { this._toast('没有同品质宠物可合成'); return; }
    // 取第一只同品质作为材料（PC prompt 选择简化）
    var b = candidates[0];
    var r = TS.Pet.synth(p, i, b.idx, Math.random);
    if (!r.ok) { this._toast('合成失败：' + r.reason); return; }
    if (r.success) this._toast('合成成功！获得 ' + TS.data.QUALITY[r.quality].name + ' 宠物');
    else this._toast('合成失败，转化为食物 +' + r.foodGain);
    TS.Growth.recalc(p);
    this.storage.saveProfile(p);
    this._syncEngineStats();
    this._renderPets();
  };

  // ---------- 幸运宝箱（原转盘，用户 2026-12-03 改为宝箱开箱） ----------
  GameApp.prototype._renderSpin = function () {
    var box = this.root.querySelector('#ts-spin-info');
    if (!box) return;
    var p = this.profile;
    var tickets = TS.Economy.spinTickets(p);
    var chest = this.root.querySelector('#ts-chest');
    if (chest) {
      chest.className = 'ts-chest';
      chest.innerHTML = TS.Assets.chestSvg(false);
    }
    var glow = this.root.querySelector('#ts-chest-glow');
    if (glow) glow.classList.remove('on');
    box.innerHTML =
      '<div class="ts-spin-card"><h3>幸运宝箱</h3>' +
      '<p>金币 <b id="ts-coin-inline">' + p.coins + '</b> · 钥匙 <b id="ts-spin-tickets2">' + tickets + '</b> 把（有钥匙优先免费开）</p>' +
      '<p class="pity">保底：十连必出蓝品以上 · 50 次未出金第 51 次必出金</p>' +
      '<div class="ts-spin-btns">' +
      '<button class="ts-btn primary" id="ts-spin1">开 1 箱<span class="ts-btn-sub">100 金币 或 1 钥匙</span></button>' +
      '<button class="ts-btn gold" id="ts-spin10">连开 10 箱<span class="ts-btn-sub">900 金币 · 省 100</span></button>' +
      '<button class="ts-btn wide" id="ts-spin-ad">看广告 +1 钥匙<span class="ts-btn-sub">每天最多 5 次</span></button>' +
      '</div></div>';
    var self = this;
    document.getElementById('ts-spin1').onclick = function () { self._startSpin(1); };
    document.getElementById('ts-spin10').onclick = function () { self._startSpin(10); };
    document.getElementById('ts-spin-ad').onclick = function () {
      self.platform.showRewarded(TS.Platform.adId('spin', self.platform.name), '增加钥匙')
        .then(function (ok) {
          if (!ok) return;
          var r = TS.Economy.watchSpinChance(self.profile);
          if (!r.ok) { self._toast('今日钥匙广告次数已用完'); return; }
          self.storage.saveProfile(self.profile);
          self._toast('钥匙 +1（现有 ' + r.tickets + ' 把）');
          self._renderSpin();
          self._renderMenu();
        });
    };
  };

  // 开箱：摇晃 → 开盖 → 光柱 → 奖品弹窗（按品质不同音效）
  GameApp.prototype._startSpin = function (n) {
    var self = this;
    var p = this.profile;
    var useTicket = (n === 1 && TS.Economy.spinTickets(p) > 0);
    if (!useTicket && p.coins < (n === 10 ? 900 : 100)) {
      this._toast('金币不足'); return;
    }
    if (useTicket) TS.Economy.useSpinTicket(p);
    var r = TS.Economy.spin(p, n);
    if (!r.ok) { if (useTicket) p.dailyCounter.spinTickets++; this._toast('金币不足'); return; }
    this.storage.saveProfile(p);
    this._syncEngineStats();

    var chest = this.root.querySelector('#ts-chest');
    var glow = this.root.querySelector('#ts-chest-glow');
    var btns = this.root.querySelectorAll('.ts-spin-btns button');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = true;

    if (chest) chest.classList.add('shaking');
    this._sfx(function (a) { a.click(); });

    setTimeout(function () {
      if (chest) {
        chest.classList.remove('shaking');
        chest.classList.add('open');
        chest.innerHTML = TS.Assets.chestSvg(true);
      }
      if (glow) glow.classList.add('on');
      self._sfx(function (a) { a.open(); });
    }, 620);

    setTimeout(function () {
      self._showPrizeModal(r.results);
      self._renderMenu();
    }, 1250);
  };

  // 奖品视图：图标 + 名称 + 数量 + 品质等级（用于音效）
  GameApp.prototype._prizeView = function (x) {
    var EGQ = { common: 1, rare: 2, epic: 3 };
    if (x.kind === 'equipment') {
      return {
        icon: TS.Assets.gearIcon(x.part),
        name: TS.data.QUALITY[x.quality].name + TS.data.EQUIPMENT.partName[x.part],
        qty: 'Lv.' + (x.level || 1),
        q: x.quality,
        color: TS.data.QUALITY[x.quality].color
      };
    }
    if (x.kind === 'egg') {
      var q = EGQ[x.tier] != null ? EGQ[x.tier] : 1;
      return {
        icon: TS.Assets.eggSvg(q),
        name: TS.data.EGGS[x.tier].name,
        qty: '×1',
        q: q,
        color: TS.Assets.QCOLOR[q]
      };
    }
    if (x.kind === 'doubleCard') {
      return { icon: TS.Assets.iconSvg('card'), name: '胜利翻倍卡', qty: '×1', q: 3, color: '#e879f9' };
    }
    if (x.kind === 'coins') {
      return { icon: TS.Assets.iconSvg('coin'), name: '金币', qty: '+' + x.amount, q: 1, color: '#fbbf24' };
    }
    if (x.kind === 'stamina') {
      return { icon: TS.Assets.iconSvg('stamina'), name: '体力', qty: '+' + x.amount, q: 1, color: '#22d3ee' };
    }
    return { icon: TS.Assets.iconSvg('crit'), name: String(x.kind), qty: '', q: 0, color: '#94a3b8' };
  };

  // 奖品弹窗：居中显示，逐个弹跳，按最高品质播放中奖音效
  GameApp.prototype._showPrizeModal = function (results) {
    var self = this;
    var modal = this.root.querySelector('#ts-prize-modal');
    if (!modal) { this._toast('开箱完成！'); return; }
    var views = results.map(function (r) { return self._prizeView(r); });
    var topQ = 0;
    views.forEach(function (v) { if (v.q > topQ) topQ = v.q; });
    var title = topQ >= 4 ? '金光闪闪！' : (views.length > 1 ? '连开 ' + views.length + ' 箱' : '开箱成功');
    var grid = views.map(function (v, i) {
      return '<div class="ts-prize-item" style="--pc:' + v.color + ';animation-delay:' + (i * 90) + 'ms">' +
        '<div class="ts-prize-icon">' + v.icon + '</div>' +
        '<div class="ts-prize-name">' + v.name + '</div>' +
        '<div class="ts-prize-qty">' + v.qty + '</div></div>';
    }).join('');
    modal.querySelector('.ts-prize-title').textContent = title;
    modal.querySelector('.ts-prize-title').style.color = TS.Assets.QCOLOR[topQ] || '#fbbf24';
    modal.querySelector('.ts-prize-grid').innerHTML = grid;
    // 超过 6 件改用紧凑 5 列布局，避免第 4 行被按钮压住
    var gridEl = modal.querySelector('.ts-prize-grid');
    gridEl.classList.toggle('many', views.length > 6);
    modal.classList.add('active');
    this._sfx(function (a) { a.prize(topQ); });
    var ok = modal.querySelector('#ts-prize-ok');
    ok.onclick = function () {
      modal.classList.remove('active');
      self._sfx(function (a) { a.click(); });
      self._renderSpin();
    };
  };

  // 兼容旧调用名：_doSpin 走开箱动画流程
  GameApp.prototype._doSpin = function (n, free) {
    if (free) TS.Economy.useSpinTicket(this.profile);
    this._startSpin(n);
  };

  // ---------- v2：装备页 ----------
  GameApp.prototype._renderGear = function () {
    var box = this.root.querySelector('#ts-gear-list');
    if (!box) return;
    var p = this.profile;
    var self = this;
    if (!p.equipment.length) { box.innerHTML = '<div class="ts-empty">还没有装备，去转盘抽吧</div>'; return; }
    var html = '';
    p.equipment.forEach(function (eq, i) {
      var q = TS.data.QUALITY[eq.q];
      var equipped = (p.equipped || []).indexOf(eq.id) >= 0;
      var skillName = eq.skill ? (self._skillName(eq.skill) || eq.skill) : '无技能';
      html += '<div class="ts-gear" style="border-color:' + q.color + '">' +
        '<div class="ts-gear-art" style="--qc:' + q.color + '">' + TS.Assets.gearIcon(eq.part) + '</div>' +
        '<div class="ts-gear-main">' +
        '<div class="ts-gear-title" style="color:' + q.color + '">' + q.name + TS.data.EQUIPMENT.partName[eq.part] +
        ' Lv.' + eq.level + (equipped ? ' <small class="ts-on">已装备</small>' : '') + '</div>' +
        '<div class="ts-gear-stats">攻+' + eq.atk + ' 防+' + eq.def + ' 血+' + eq.hp +
        ' 暴+' + Math.round(eq.crit * 100) + '% 技+' + eq.skillPower + '</div>' +
        '<div class="ts-gear-skill">' + (eq.skill ? TS.Assets.skillIcon(eq.skill) : '') +
        ' 技能：' + skillName + '</div>' +
        '<button data-eq="' + eq.id + '">' + (equipped ? '卸下' : '装备') + '</button></div></div>';
    });
    box.innerHTML = html;
    box.querySelectorAll('button[data-eq]').forEach(function (btn) {
      btn.onclick = function () {
        TS.Growth.equip(p, btn.dataset.eq);
        TS.Growth.recalc(p);
        self.storage.saveProfile(p);
        self._syncEngineStats();
        self._renderGear();
        self._toast('装备已更新');
      };
    });
  };
  GameApp.prototype._skillName = function (id) {
    var all = TS.data.EQUIPMENT.weaponSkills.concat(TS.data.EQUIPMENT.armorSkills, TS.data.EQUIPMENT.trinketSkills);
    var found = all.filter(function (s) { return s.id === id; })[0];
    return found ? found.name : null;
  };

  // ---------- v2：成长页（带进度条与 +1 动画） ----------
  GameApp.prototype._renderGrowth = function () {
    var box = this.root.querySelector('#ts-growth-info');
    if (!box) return;
    var p = this.profile;
    var s = p.playerStats;
    var f = s.final;
    var need = TS.data.GROWTH.expFor(s.level);
    var pct = Math.max(0, Math.min(100, Math.round(s.exp / need * 100)));
    var maxV = Math.max(f.atk, f.def, f.hp, 1);
    function bar(label, val, ratio, color, text) {
      return '<div class="ts-attr">' +
        '<span class="ts-attr-k">' + label + '</span>' +
        '<div class="ts-bar small"><i style="width:' + Math.round(ratio * 100) + '%;background:' + color + '"></i></div>' +
        '<span class="ts-attr-v">' + text + '</span></div>';
    }
    box.innerHTML =
      '<div class="ts-growth-card">' +
      '<div class="ts-growth-head"><h3>角色成长 Lv.' + s.level + '</h3>' +
      '<span class="ts-lv-badge">可分配 ' + s.points + ' 点</span></div>' +
      '<div class="ts-exp-row"><span>经验</span><b>' + s.exp + ' / ' + need + '</b></div>' +
      '<div class="ts-bar exp"><i class="ts-exp-fill" style="width:0%" data-w="' + pct + '"></i>' +
      '<em>' + pct + '%</em></div>' +
      bar('攻击', f.atk, f.atk / maxV, 'linear-gradient(90deg,#f87171,#fb923c)', f.atk) +
      bar('防御', f.def, f.def / maxV, 'linear-gradient(90deg,#38bdf8,#22d3ee)', f.def) +
      bar('生命', f.hp, f.hp / maxV, 'linear-gradient(90deg,#4ade80,#22c55e)', f.hp) +
      bar('暴击', f.crit, Math.min(1, f.crit / 0.5), 'linear-gradient(90deg,#fbbf24,#fde047)', Math.round(f.crit * 100) + '%') +
      bar('技能强度', f.skill, Math.min(1, f.skill / 2), 'linear-gradient(90deg,#c084fc,#e879f9)', f.skill) +
      '<p class="ts-pity">每级给 3 点 · 攻击+2 / 防御+2 / 生命+10 / 暴击+0.5% / 技能+1%</p>' +
      '<div class="ts-growth-btns">' +
      '<button data-stat="atk" data-gain="+2">攻击 +</button><button data-stat="def" data-gain="+2">防御 +</button>' +
      '<button data-stat="hp" data-gain="+10">生命 +</button><button data-stat="crit" data-gain="+0.5%">暴击 +</button>' +
      '<button data-stat="skill" data-gain="+1%">技能 +</button></div></div>';
    // 经验条增长动画
    var fill = box.querySelector('.ts-exp-fill');
    if (fill) {
      setTimeout(function () { fill.style.width = fill.dataset.w + '%'; }, 60);
    }
    var self = this;
    box.querySelectorAll('button[data-stat]').forEach(function (btn) {
      btn.onclick = function () {
        var r = TS.Growth.allocPoint(p, btn.dataset.stat);
        if (!r.ok) { self._toast('没有可分配属性点'); return; }
        self.storage.saveProfile(p);
        self._syncEngineStats();
        self._renderGrowth();
        self._floatPlus(btn, btn.dataset.gain);
        self._sfx(function (a) { a.coin(); });
      };
    });
  };

  // 属性 +N 上浮动画
  GameApp.prototype._floatPlus = function (el, text) {
    if (!el || !el.parentNode) return;
    var host = el.parentNode;
    if (host.querySelector('.ts-plus1')) return;
    var s = document.createElement('span');
    s.className = 'ts-plus1';
    s.textContent = text;
    host.style.position = 'relative';
    host.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 900);
  };

  GameApp.prototype._toast = function (msg) {
    var box = this.root.querySelector('#ts-toast');
    if (!box) return;
    box.textContent = msg;
    box.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { box.classList.remove('show'); }, 2200);
  };

  TS.GameApp = GameApp;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
