/**
 * 字弹突击 - 关卡/难度/字符库配置
 * 全平台共用。设计来源：文档/游戏策划案.md
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  /**
   * 数值设计（v5，2026-12-04）
   *
   * 一、交战线：敌人从 y=-30 生成，必须落到屏幕 22% 高度（engageRatio）之后
   *     才能被锁定/击中。之前没有这条线，自动模式的追踪子弹一出场就把字打没了，
   *     玩家看不到「字掉下来」的过程，也就失去了打字预判的空间。
   *
   * 二、生成频率不拍脑袋，按「玩家每秒按键数」反推：
   *     每只怪要按 1~N 下（N = 字符数），所以
   *     生成间隔 = 1000 / keyRate × 该章节平均字符数
   *     keyRate 是「这一档难度要求玩家每秒按几下」。这样第 1 章单字和第 7 章
   *     3 字母单词的按键压力是同一条曲线，只是认知负荷（读词、认词）在上升。
   *
   * 三、玩家能力假设（keyRate 只用到 27%~31%，余量留给读词、换手、失误）：
   *     新手 1.6 键/秒 ≈ 96 字/分  → easy  0.50 键/秒（31%）
   *     普通 3.0 键/秒 ≈ 180 字/分 → normal 0.77 键/秒（26%）
   *     高手 5.0 键/秒 ≈ 300 字/分 → hard  1.11 键/秒（22%）
   *     注：单字关卡里「每秒按几下」= 「每秒来几只」，所以难度实际由同屏数量 + 掉落速度共同体现。
   *
   * 四、同屏上限 maxOnScreen 兜底：漏打时不继续堆怪，给玩家喘口气。
   *
   * 五、掉落速度按「到第 1 章画布高度」标定，基础 78px/s：
   *     从交战线(y=240) 落到失败线(y=688) 的反应时间 = 简单 8.0s / 一般 5.7s / 困难 4.4s
   *     v6（用户反馈「简单关卡掉落的太快了」）把简单档从 78px/s 降到 56px/s，
   *     反应时间从 5.9s 拉到 8.0s，给新手留足找键的时间。
   *
   * 六、生成间隔必须跟着掉落速度一起改，否则会被同屏上限卡住：
   *     同屏稳态 ≈ 存活时间 / 生成间隔 = (688+30)/速度 / 间隔
   *     三档都让「稳态 ≈ maxOnScreen」，这样 HUD 上写的「每 X 秒一只」就是真实节奏：
   *       简单 718/56=12.8s ÷ 2.0s ≈ 6 只 = 上限 6
   *       一般 718/78= 9.2s ÷ 1.3s ≈ 7 只 = 上限 7
   *       困难 718/101=7.1s ÷ 0.9s ≈ 8 只 = 上限 8
   *     v5 只改了掉落速度没改间隔，结果是「字母掉得慢但一屏挤满 6 只、刷新被上限拖住」。
   */
  var DIFFICULTY = {
    easy: {
      key: 'easy', label: '简单', labelEn: 'Easy',
      fallSpeed: 0.72, spawnInterval: 2000, maxMiss: 5,
      scoreMul: 1.0, shieldChance: 0, color: '#4ade80',
      keyRate: 0.50, maxOnScreen: 6
    },
    normal: {
      key: 'normal', label: '一般', labelEn: 'Normal',
      fallSpeed: 1.00, spawnInterval: 1300, maxMiss: 3,
      scoreMul: 1.5, shieldChance: 0.1, color: '#fbbf24',
      keyRate: 0.77, maxOnScreen: 7
    },
    hard: {
      key: 'hard', label: '困难', labelEn: 'Hard',
      fallSpeed: 1.30, spawnInterval: 900, maxMiss: 2,
      scoreMul: 2.2, shieldChance: 0.25, color: '#f87171',
      keyRate: 1.11, maxOnScreen: 8
    }
  };

  /**
   * 成长平衡（v6，2026-12-04 用户要求）
   *
   * 用户反馈两件事：① 简单档掉得太快 ② 自动射速太快，不能一上来就哒哒哒。
   * 所以这里把「射速」和「怪物血量」做成一对同步增长的曲线，让「每只怪要打多久」
   * （TTK = 血 / 射速）在整个成长过程中基本恒定，玩家变强不会变成无脑扫射，
   * 怪物变强也不会变成打不动。
   *
   *   Lv.1  射速 2.2 发/s · 血 5 发  → TTK 2.27s
   *   Lv.30 射速 3.48 发/s · 血 9.1 发 → TTK 2.61s
   *   Lv.60 射速 4.4 发/s · 血 13.5 发 → TTK 3.07s
   *
   * 章节再加一层血量系数（每章 +6%），后期章节的怪更硬，但硬在「血量+护甲」，
   * 输入发射（字弹）依然是秒杀，保证打字永远是最优解。
   */
  var BALANCE = {
    autoFireBase: 2.2,       // Lv.1 自动射速上限基数（实际射速还要乘 TUNING.baseShotRateMul）
    autoFirePerLevel: 0.02,  // 每级 +2%
    autoFireMax: 4.5,        // 射速上限（发/秒）
    bulletDamage: 10,        // 每发自动子弹的基础伤害（防御按点数减伤）
    enemyHpBase: 60,         // Lv.1 第 1 章 普通怪的血量（点数）
    enemyHpPerLevel: 0.02,   // 每级 +2%
    chapterHpStep: 0.05,     // 每章 +5%
    enemyDefBase: 1,         // Lv.1 第 1 章 普通怪的防御（每发减伤点数）
    enemyDefPerLevel: 0.02,  // 每级 +0.02 点防御
    chapterDefStep: 0.2,     // 每章 +0.2 点防御
    eliteHpMul: 2.0,         // 序列精英是普通怪的几倍血
    bossHpMul: 3.0,          // Boss 再乘
    note: 'v8：撤掉交战线，改用「血量+防御」挡住自动射击；TTK 随等级温和上升，打字必杀仍秒杀'
  };

  // 由等级 + 章节算出本局「多少发自动子弹能打掉一只怪」（v6 起的 HUD 数值）。
  // v8 起内部改走「血量 ÷ (单发伤害 − 防御)」，base 参数保留兼容旧调用但不再使用。
  function enemyHits(base, level, chapterId, bal) {
    return hitsNeeded(level, chapterId, bal);
  }
  function autoFireRate(level, bal) {
    var b = bal || BALANCE;
    var lv = Math.max(1, level || 1);
    return Math.min(b.autoFireMax, b.autoFireBase * (1 + (lv - 1) * b.autoFirePerLevel));
  }

  // v8：血量（点数）与防御（每发减伤点数）分开成长，HUD 两个都显示。
  // 防御只减自动子弹伤害，输入发射（字弹）无视防御直接秒杀，保住打字的核心地位。
  function enemyHp(level, chapterId, bal) {
    var b = bal || BALANCE;
    var lv = Math.max(1, level || 1), ch = Math.max(1, chapterId || 1);
    var mul = (1 + (lv - 1) * b.enemyHpPerLevel) * (1 + (ch - 1) * b.chapterHpStep);
    return Math.max(10, Math.round((b.enemyHpBase || 60) * mul));
  }
  function enemyDef(level, chapterId, bal) {
    var b = bal || BALANCE;
    var lv = Math.max(1, level || 1), ch = Math.max(1, chapterId || 1);
    var d = (b.enemyDefBase || 0) + (lv - 1) * b.enemyDefPerLevel + (ch - 1) * b.chapterDefStep;
    return Math.max(0, Math.round(d * 10) / 10);
  }
  // 每发自动子弹的实际伤害：防御最多把伤害压到 1，防止后期完全打不动
  function bulletDamage(def, bal) {
    var b = bal || BALANCE;
    return Math.max(1, Math.round((b.bulletDamage || 10) - (def || 0)));
  }
  // 兼容 v6 的 enemyHits：换成「多少发子弹能打掉」，供 HUD 的 TTK 与测试继续使用
  function hitsNeeded(level, chapterId, bal) {
    var hp = enemyHp(level, chapterId, bal);
    var dmg = bulletDamage(enemyDef(level, chapterId, bal), bal);
    return Math.max(1, Math.ceil(hp / dmg));
  }

  // 玩家能力档位（只作设计依据与自检，不参与运行时计算）
  var PLAYER_PROFILE = {
    beginner: { cps: 1.6, note: '新手，单指找键' },
    casual:   { cps: 3.0, note: '普通，熟悉字母位' },
    skilled:  { cps: 5.0, note: '高手，盲打' }
  };

  // 字符库，按章节递进
  var CHAR_SETS = {
    digit: '0123456789'.split(''),
    lower: 'abcdefghijklmnopqrstuvwxyz'.split(''),
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
    hanzi: '我你他好中大国人民天日子月水火山木金土风雨云雷电战斗快乐天空朋友家人学校游戏 forever'.replace('forever', '').split(''),
    words: ['快乐', '天空', '战斗', '朋友', '星光', '闪电', '梦想', '勇气', '未来', '家乡',
            '大海', '森林', '太阳', '月亮', '城市', '道路', '时间', '世界', '胜利', '希望'],
    english: ['cat', 'dog', 'sun', 'sky', 'run', 'fly', 'game', 'hero', 'star', 'fire',
              'love', 'win', 'jump', 'beat', 'code', 'wave', 'ice', 'rock', 'gold', 'fast']
  };

  // 章节配置
  var CHAPTERS = [
    { id: 1, name: '数字哨兵', setName: 'digit', color: '#22d3ee', desc: '从 0 到 9，认识射击与打字' },
    { id: 2, name: '字母新兵', setName: 'lower', color: '#e879f9', desc: '小写字母 a-z' },
    { id: 3, name: '字母精英', setName: 'upper', color: '#c084fc', desc: '大写字母 A-Z' },
    { id: 4, name: '混合部队', setName: 'mix1', color: '#60a5fa', desc: '数字与字母混合' },
    { id: 5, name: '汉字来袭', setName: 'hanzi', color: '#fbbf24', desc: '常用汉字' },
    { id: 6, name: '词语连击', setName: 'words', color: '#fb923c', desc: '两字词语' },
    { id: 7, name: '单词远征', setName: 'english', color: '#4ade80', desc: '3-5 字母英文单词' }
  ];

  var LEVELS_PER_CHAPTER = 5;

  // 根据章节和关卡号取字符池
  function getCharPool(chapterId, levelIndex) {
    var ch = CHAPTERS[chapterId - 1] || CHAPTERS[0];
    var setName = ch.setName;
    var pool;
    if (setName === 'mix1') {
      pool = CHAR_SETS.digit.concat(CHAR_SETS.lower, CHAR_SETS.upper);
    } else {
      pool = CHAR_SETS[setName] || CHAR_SETS.digit;
    }
    // 低关卡缩小字符池，越往后越多
    var maxSize = Math.min(pool.length, 5 + levelIndex * 2);
    return pool.slice(0, maxSize);
  }

  // v13：每关的怪数配额。用户要求「每个关卡都要有剩余怪数」，
  // 所以闯关模式改成有限怪数：清完即通关；每日/无尽仍无限刷。
  // 第 1 章第 1 关 14 只，逐关 +2、逐章 +3，困难 +2，控制在 30~50 只一局。
  function levelEnemyQuota(chapterId, levelIndex, difficulty) {
    var ch = Math.max(1, chapterId || 1), lv = Math.max(0, levelIndex || 0);
    var diff = (difficulty && difficulty.key) || 'normal';
    var mod = diff === 'easy' ? -2 : (diff === 'hard' ? 2 : 0);
    return Math.max(10, 12 + ch * 2 + lv * 2 + mod);
  }

  // 每日挑战：用日期做种子，生成固定序列
  function dailySeed() {
    var d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  // 简单可复现的伪随机（mulberry32）
  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s |= 0; s = s + 0x6D2B79F5 | 0;
      var t = Math.imul(s ^ s >>> 15, 1 | s);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  TS.config = {
    DIFFICULTY: DIFFICULTY,
    BALANCE: BALANCE,
    enemyHits: enemyHits,
    enemyHp: enemyHp,
    enemyDef: enemyDef,
    bulletDamage: bulletDamage,
    hitsNeeded: hitsNeeded,
    autoFireRate: autoFireRate,
    PLAYER_PROFILE: PLAYER_PROFILE,
    BALANCE_VERSION: 'v8-2026-12-04',
    CHAR_SETS: CHAR_SETS,
    CHAPTERS: CHAPTERS,
    LEVELS_PER_CHAPTER: LEVELS_PER_CHAPTER,
    getCharPool: getCharPool,
    levelEnemyQuota: levelEnemyQuota,
    dailySeed: dailySeed,
    seededRandom: seededRandom,
    // 全局调参
    TUNING: {
      hitstopMs: 55,          // 命中停顿
      shakeLight: 2,          // 震屏强度
      shakeHeavy: 6,
      particleCount: 16,      // 爆炸粒子数
      // v9 玩法手感：炸弹 / 武器道具 / 敌机弹幕
      bombCount: 3,           // 每局炸弹数
      bombCooldown: 2.5,      // 炸弹冷却（秒）
      bombRadius: 260,        // 清屏半径（逻辑像素）
      powerDropRate: 0.14,    // 击杀掉落火力道具概率（仅普通怪）
      powerMax: 4,            // 火力等级上限（每级 +1 发齐射）
      powerDuration: 18,      // 火力道具持续时间（秒）
      enemyBulletSpeed: 150,  // 敌弹速度 px/s（慢，给玩家反应时间）
      enemyFireMin: 6,        // 精英/Boss 首次开火延迟（秒）
      enemyFireGap: 4.5,      // 敌弹间隔（秒）
      // v10：普通小怪也偶尔开火，制造紧张感但要控量
      normalFireMin: 2.6,     // 普通怪首次开火延迟下限（秒）
      normalFireGap: 5.0,     // 普通怪开火间隔（秒，再乘 0.8~1.35 随机）
      normalBulletMul: 0.88,  // 普通怪子弹速度倍率（比精英慢一点，更可躲）
      enemyBulletMax: 16,     // 全屏敌弹上限，防止弹幕压死打字
      playerBaseY: 118,       // 战机距底部基准高度（给机下目标栏留位）
      playerMinYRatio: 0.52,  // 战机可上移到的最高位置（画面高度比例）
      comboThreshold: 5,      // 连击火焰阈值
      bulletSpeed: 620,       // 子弹速度 px/s（追踪弹，v15 前为初始值）
      // v15：攻击能力成长。开局只有慢速直线弹，追踪/加速靠装备与道具解锁。
      baseShotRateMul: 0.48,  // 初始射速倍率（相对 autoRate，约 1 发/秒）
      straightBulletSpeed: 460, // 初始直线弹速 px/s
      homingBulletSpeed: 620,   // 解锁追踪后的弹速 px/s
      ratePerPower: 0.16,     // 每级火力 +16% 射速
      ratePerAtk: 0.006,      // 每点攻击 +0.6% 射速
      maxAtkRateBonus: 0.6,   // 攻击带来的射速加成上限
      homingPowerLevel: 2,    // 火力达到该级解锁追踪打击
      playerSpeed: 340,       // 玩家移动速度 px/s
      baseFallSpeed: 78,      // 基础掉落速度 px/s（配合 engageRatio 标定反应时间）
      killZoneRatio: 0.86,    // 底线位置比例
      engageRatio: 0.30,      // 交战线：敌人落到画面该比例高度后才可被击中
      minEngageY: 120,        // 交战线最小像素深度，防止矮屏上一落就能打
      maxKeyCost: 3.4,        // 生成间隔随章节字符数放大的上限（防单词章节过稀）
      spawnRetryMs: 220,      // 同屏满员时的重试间隔
      charBulletSpeed: 900,   // 字弹速度（输入模式，比普通子弹快）
      // 旧字段：v6 起子弹击杀数改为按等级/章节动态计算（见 BALANCE.enemyHits），
      // 这两个值仅作为无等级信息时的兜底
      normalHitsToKill: 5,    // 普通子弹打掉小怪的发数（兜底）
      eliteHitsToKill: 10,    // 普通子弹打掉精英的发数（兜底）
      inputScoreMul: 1.5,     // 输入模式击杀分数倍率
      perfectScoreMul: 3,     // 完美序列击杀倍率
      sequenceEliteEvery: 6,  // 每隔 N 只出一个序列精英
      bossEvery: 20,          // 每隔 N 只出一个 Boss
      bulletTurnRate: 6.5,    // 普通子弹最大转向速率（弧度/秒），产生曲线追踪
      fireInterval: 0.45,     // 自动开火间隔（秒）兜底值，实际由 BALANCE.autoFireBase 推导
      idleFireRetry: 0.1,     // 没有可打目标时的开火重试间隔（秒）
      minSpawnGap: 78,        // 新怪与现有怪的最小横向间距，避免距离并列
      sameDistEps: 2          // 判定「距离相同」的容差（px）
    },

    // 发射模式：auto 自动射击 / input 输入发射（字弹秒杀）
    FIRE_MODES: {
      auto:  { key: 'auto',  label: '自动射击', desc: '飞机自动开火，多发包磨怪' },
      input: { key: 'input', label: '输入发射', desc: '敲字符发字弹，命中即秒杀，分数×1.5' }
    },

    // Boss 主题字符（按章节），用于堆叠造型
    BOSS_SETS: {
      digit: '1234567890'.split(''),
      lower: 'abcdefghijklmnopqrstuvwxyz'.split(''),
      upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
      mix1: 'A1B2C3D4E5F6'.split(''),
      hanzi: ['战', '斗', '中', '王', '者', '归', '来'],
      words: '天空战斗梦想胜利'.split(''),
      english: ['hero', 'fire', 'star', 'game', 'win']
    }
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
