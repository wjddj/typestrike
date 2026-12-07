/**
 * 字弹突击 - 数值数据表（v2 扩展）
 * 所有概率、成长系数、公式集中在此，便于单测与调参。
 * 设计来源：文档/扩展策划案与数值设计.md（2026-12-03）
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  // 六档品质：索引即阶，0 白 5 神话
  // slots = 装备技能槽；petSlots = 宠物技能槽（两套独立，见策划案第七/九节）
  var QUALITY = [
    { key: 'white',   name: '普通', color: '#b8c0cc', grow: 1.0, statMul: 1.0, slots: 0, petSlots: 1 },
    { key: 'green',   name: '精良', color: '#4ade80', grow: 1.3, statMul: 1.4, slots: 1, petSlots: 2 },
    { key: 'blue',    name: '稀有', color: '#60a5fa', grow: 1.7, statMul: 2.0, slots: 1, petSlots: 3 },
    { key: 'purple',  name: '史诗', color: '#c084fc', grow: 2.2, statMul: 2.8, slots: 2, petSlots: 4 },
    { key: 'gold',    name: '传说', color: '#fbbf24', grow: 2.9, statMul: 4.0, slots: 2, petSlots: 5 },
    { key: 'mythic',  name: '神话', color: '#ff5a5a', grow: 4.0, statMul: 6.0, slots: 3, petSlots: 6 }
  ];
  var QINDEX = {};
  QUALITY.forEach(function (q, i) { QINDEX[q.key] = i; });

  // 体力
  var STAMINA = {
    baseMax: 50,                 // 默认上限 50（用户要求 50/50）
    recoverMs: 5 * 60 * 1000,   // 5 分钟回 1
    cost: { level: 2, daily: 3, endless: 3, sweep: 2 },
    ad: { gain: 5, dailyLimit: 5 },
    maxLevelBonus: 10,           // 每 10 级上限 +1
    hardCap: 60                  // 等级加成后封顶 60
  };

  // 扫荡：已通关关卡可消耗体力快速拿奖励
  var SWEEP = {
    dailyBase: 3,                // 每天基础 3 次
    adPerChance: 1,              // 看 1 次广告 +1 次
    adDailyMax: 2,               // 每天最多看 2 次广告 → 上限 5 次
    rewardScale: 0.8             // 扫荡奖励为实打的 80%
  };

  // 7 天签到（day 从 1 起）
  var SIGNIN = [
    { stamina: 10, coins: 100, item: null },
    { stamina: 10, coins: 150, item: null },
    { stamina: 15, coins: 200, item: 'skillBook' },
    { stamina: 15, coins: 250, item: null },
    { stamina: 20, coins: 300, item: 'egg:common' },
    { stamina: 20, coins: 350, item: null },
    { stamina: 30, coins: 500, item: 'egg:rare' }
  ];

  // 转盘奖池
  var SPIN = {
    singleCost: 100,
    tenCost: 900,
    weights: {
      equipment: 40, egg: 25, doubleCard: 15, coins: 15, stamina: 5
    },
    eggTiers: { common: 70, rare: 25, epic: 5 },
    coinsRange: [50, 200],
    tenGuaranteeMinQ: 3,       // 10 连保底蓝品(index 3? 见注) -> 实际蓝为 index 2
    pityAt: 51,                // 累计 50 抽未出金，第 51 抽必出金
    pityQuality: 4
  };
  // 注：品质索引 蓝=2，保底设 2
  SPIN.tenGuaranteeMinQ = 2;

  // 角色成长
  var GROWTH = {
    maxLevel: 60,
    expFor: function (n) { return Math.floor(50 * Math.pow(n, 1.5)); },
    expReward: { easy: 20, normal: 40, hard: 80 },
    pointsPerLevel: 3,
    statBase: { atk: 100, def: 100, hp: 200, crit: 0.05, skill: 1.0 },
    pointGain: { atk: 2, def: 2, hp: 10, crit: 0.005, skill: 0.01 }
  };

  // 宠物蛋档
  // coinPerMin：金币加速的单价（金币/分钟，v6 用户要求「孵化可以用金币缩短时间」）
  //   普通蛋 2h → 全款 144 金币，稀有蛋 8h → 864，史诗蛋 24h → 3744
  //   实际按「还剩多少分钟」计价，可反复点，也可以只买一半
  var EGGS = {
    common: { name: '普通蛋', hours: 2,  coinPerMin: 1.2, rates: [0.70, 0.25, 0.05, 0, 0, 0] },
    rare:   { name: '稀有蛋', hours: 8,  coinPerMin: 1.8, rates: [0, 0.30, 0.45, 0.20, 0.05, 0] },
    epic:   { name: '史诗蛋', hours: 24, coinPerMin: 2.6, rates: [0, 0, 0.20, 0.40, 0.30, 0.10] }
  };

  // 合成成功率：key = 品质索引，值为升到下一档的概率
  var SYNTHESIS = [0.80, 0.60, 0.40, 0.20, 0.05];

  // 食物价值（按品质）
  var FOOD_VALUE = [10, 25, 60, 150, 400, 1000];

  // 宠物升级经验
  function petExp(n) { return Math.floor(40 * Math.pow(n, 1.4)); }

  // 宠物自由属性点加成（同角色，但按品质 grow 放大在属性重算时）
  var PET_POINT_GAIN = { atk: 2, def: 2, hp: 10, crit: 0.005, skill: 0.01 };

  // 技能池：被动 + 主动。slot 数是孵化时随机生成用的
  var SKILLS = [
    // 被动
    { id: 'p_atk',   name: '猛攻',   type: 'passive', stat: 'atk',   val: 0.08, desc: '攻击 +8%' },
    { id: 'p_def',   name: '铁壁',   type: 'passive', stat: 'def',   val: 0.10, desc: '防御 +10%' },
    { id: 'p_hp',    name: '强健',   type: 'passive', stat: 'hp',    val: 0.12, desc: '生命 +12%' },
    { id: 'p_crit',  name: '锐眼',   type: 'passive', stat: 'crit',  val: 0.03, desc: '暴击 +3%' },
    { id: 'p_coin',  name: '招财',   type: 'passive', stat: 'coin',  val: 0.10, desc: '金币 +10%' },
    { id: 'p_skill', name: '精通',   type: 'passive', stat: 'skill', val: 0.08, desc: '技能强度 +8%' },
    // 主动
    { id: 'a_flame', name: '烈焰吐息', type: 'active', cd: 8,  power: 1.4, effect: 'flame', desc: '范围火焰伤害' },
    { id: 'a_chain', name: '雷电链',   type: 'active', cd: 10, power: 1.8, effect: 'chain', desc: '连锁雷击' },
    { id: 'a_heal',  name: '治疗光环', type: 'active', cd: 14, power: 0.3, effect: 'heal',  desc: '回复生命' },
    { id: 'a_shield',name: '护盾',     type: 'active', cd: 16, power: 0.5, effect: 'shield',desc: '减少伤害' },
    { id: 'a_vamp',  name: '吸血',     type: 'active', cd: 12, power: 0.2, effect: 'vamp',  desc: '击杀回血' }
  ];
  var SKILL_BY_ID = {};
  SKILLS.forEach(function (s) { SKILL_BY_ID[s.id] = s; });

  // 装备：部位 + 属性倾向 + 技能池
  var EQUIPMENT = {
    parts: ['weapon', 'armor', 'trinket'],
    partName: { weapon: '武器', armor: '护甲', trinket: '饰品' },
    mainStat: { weapon: ['atk', 'crit'], armor: ['hp', 'def'], trinket: ['skill', 'coin'] },
    weaponSkills: [
      { id: 'w_fire',  name: '火焰弹', effect: 'flame',  color: '#fb923c', desc: '橙色拖尾 + 小爆炸' },
      { id: 'w_ice',   name: '冰霜弹', effect: 'ice',    color: '#7dd3fc', desc: '蓝色 + 减速' },
      { id: 'w_thunder',name:'雷电弹', effect: 'chain',  color: '#c084fc', desc: '紫色 + 链闪' },
      { id: 'w_seek',  name: '追踪弹', effect: 'seek',   color: '#fbbf24', desc: '解锁追踪打击 · 子弹自动索敌' },
      { id: 'w_rapid', name: '疾风弹', effect: 'rapid',  color: '#4ade80', desc: '射速 +35% · 直线连射更快' }
    ],
    armorSkills: [
      { id: 'ar_shield', name: '护盾', effect: 'shield', desc: '开局护盾' },
      { id: 'ar_thorn',  name: '反伤', effect: 'thorn',  desc: '受到伤害反弹' },
      { id: 'ar_vamp',   name: '吸血', effect: 'vamp',   desc: '击杀回血' }
    ],
    trinketSkills: [
      { id: 't_crit', name: '暴击加成', effect: 'crit', desc: '暴击率提升' },
      { id: 't_coin', name: '金币加成', effect: 'coin', desc: '金币掉落提升' },
      { id: 't_regen',name: '体力加速', effect: 'regen',desc: '体力恢复加快' }
    ]
  };

  // 掉落概率
  var DROP = {
    normal:  [0.90, 0.08, 0.01, 0.006, 0.003, 0.001],
    elite:   [0.50, 0.30, 0.10, 0.05, 0.03, 0.02],
    boss:    [0.02, 0.03, 0.50, 0.30, 0.10, 0.05],
    skillBookChance: 0.45
  };

  // 广告每日限额
  // spin: 看广告增加抽奖机会，每天最多 5 次（用户要求）
  // sweep: 看广告增加扫荡机会，每天最多 2 次（基础 3 + 2 = 5）
  var AD_DAILY = { stamina: 5, hatch: 3, spin: 5, refund: 1, sweep: 2 };

  // 伤害公式：攻击^2 / (攻击 + 防御)
  function damage(atk, def, critMul) {
    if (atk + def <= 0) return 0;
    var d = (atk * atk) / (atk + def);
    return d * (critMul || 1);
  }

  // 加权随机：rates 数组，返回索引
  function weightedIndex(rates, rnd) {
    rnd = rnd || Math.random;
    var total = 0, i;
    for (i = 0; i < rates.length; i++) total += rates[i];
    var x = rnd() * total;
    var acc = 0;
    for (i = 0; i < rates.length; i++) {
      acc += rates[i];
      if (x < acc) return i;
    }
    return rates.length - 1;
  }

  TS.data = {
    QUALITY: QUALITY, QINDEX: QINDEX,
    STAMINA: STAMINA, SWEEP: SWEEP, SIGNIN: SIGNIN, SPIN: SPIN,
    GROWTH: GROWTH, EGGS: EGGS, SYNTHESIS: SYNTHESIS,
    FOOD_VALUE: FOOD_VALUE, petExp: petExp,
    PET_POINT_GAIN: PET_POINT_GAIN,
    SKILLS: SKILLS, SKILL_BY_ID: SKILL_BY_ID,
    EQUIPMENT: EQUIPMENT, DROP: DROP, AD_DAILY: AD_DAILY,
    damage: damage, weightedIndex: weightedIndex
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
