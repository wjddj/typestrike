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
   * 三、玩家能力假设（keyRate 只用到 55%~70%，余量留给读词、换手、失误）：
   *     新手 1.6 键/秒 ≈ 96 字/分  → easy  0.77 键/秒（48%）
   *     普通 3.0 键/秒 ≈ 180 字/分 → normal 1.00 键/秒（33%）
   *     高手 5.0 键/秒 ≈ 300 字/分 → hard  1.33 键/秒（27%）
   *     注：单字关卡里「每秒按几下」= 「每秒来几只」，所以难度实际由同屏数量 + 掉落速度共同体现。
   *
   * 四、同屏上限 maxOnScreen 兜底：漏打时不继续堆怪，给玩家喘口气。
   *
   * 五、掉落速度按「到第 1 章画布高度」标定，基础 78px/s：
   *     从交战线(y=240) 落到失败线(y=688) 的反应时间 = 简单 5.9s / 一般 4.4s / 困难 3.4s
   */
  var DIFFICULTY = {
    easy: {
      key: 'easy', label: '简单', labelEn: 'Easy',
      fallSpeed: 1.0, spawnInterval: 1300, maxMiss: 5,
      scoreMul: 1.0, shieldChance: 0, color: '#4ade80',
      keyRate: 0.77, maxOnScreen: 6
    },
    normal: {
      key: 'normal', label: '一般', labelEn: 'Normal',
      fallSpeed: 1.35, spawnInterval: 1000, maxMiss: 3,
      scoreMul: 1.5, shieldChance: 0.1, color: '#fbbf24',
      keyRate: 1.00, maxOnScreen: 7
    },
    hard: {
      key: 'hard', label: '困难', labelEn: 'Hard',
      fallSpeed: 1.65, spawnInterval: 750, maxMiss: 2,
      scoreMul: 2.2, shieldChance: 0.25, color: '#f87171',
      keyRate: 1.33, maxOnScreen: 8
    }
  };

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
    PLAYER_PROFILE: PLAYER_PROFILE,
    BALANCE_VERSION: 'v5-2026-12-04',
    CHAR_SETS: CHAR_SETS,
    CHAPTERS: CHAPTERS,
    LEVELS_PER_CHAPTER: LEVELS_PER_CHAPTER,
    getCharPool: getCharPool,
    dailySeed: dailySeed,
    seededRandom: seededRandom,
    // 全局调参
    TUNING: {
      hitstopMs: 55,          // 命中停顿
      shakeLight: 2,          // 震屏强度
      shakeHeavy: 6,
      particleCount: 16,      // 爆炸粒子数
      comboThreshold: 5,      // 连击火焰阈值
      bulletSpeed: 620,       // 子弹速度 px/s
      playerSpeed: 340,       // 玩家移动速度 px/s
      baseFallSpeed: 78,      // 基础掉落速度 px/s（配合 engageRatio 标定反应时间）
      killZoneRatio: 0.86,    // 底线位置比例
      engageRatio: 0.30,      // 交战线：敌人落到画面该比例高度后才可被击中
      minEngageY: 120,        // 交战线最小像素深度，防止矮屏上一落就能打
      maxKeyCost: 3.4,        // 生成间隔随章节字符数放大的上限（防单词章节过稀）
      spawnRetryMs: 220,      // 同屏满员时的重试间隔
      charBulletSpeed: 900,   // 字弹速度（输入模式，比普通子弹快）
      // 自动射击的击杀成本：每秒约 5.5 发，7 发≈1.3 秒一只
      // 简单档 1.45s 一只 → 子弹勉强跟得上，字母能落到画面中部才被打掉
      // 一般/困难刷新更快 → 光靠子弹会漏，逼玩家动手打字符（这才是打字游戏的核心）
      normalHitsToKill: 7,    // 普通子弹打掉小怪的发数
      eliteHitsToKill: 14,    // 普通子弹打掉精英的发数
      inputScoreMul: 1.5,     // 输入模式击杀分数倍率
      perfectScoreMul: 3,     // 完美序列击杀倍率
      sequenceEliteEvery: 6,  // 每隔 N 只出一个序列精英
      bossEvery: 20,          // 每隔 N 只出一个 Boss
      bulletTurnRate: 6.5,    // 普通子弹最大转向速率（弧度/秒），产生曲线追踪
      fireInterval: 0.18,     // 自动开火间隔（秒）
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
