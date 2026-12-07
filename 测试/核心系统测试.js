/**
 * v2 核心系统测试：数值表、经济、宠物、成长、读音。
 * 用固定 RNG 让概率路径可复现。运行：node 测试/核心系统测试.js
 * 来源：2026-12-03 本次任务
 */
'use strict';
const path = require('path');
const vm = require('vm');
const fs = require('fs');

// 加载 core 文件到一个共享 sandbox（模拟浏览器 + GameGlobal）
const sandbox = {
  console, Math, JSON, Date, Object, Array, String, Number, Promise, Boolean,
  setTimeout, clearTimeout,
  performance: { now: () => Date.now() },
  navigator: { userAgent: 'node' },
  speechSynthesis: {
    _last: null,
    cancel() {},
    speak(u) { this._last = { text: u.text, lang: u.lang }; }
  },
  SpeechSynthesisUtterance: function (t) { this.text = t; }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
function load(f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'core', f), 'utf-8'), sandbox, { filename: f });
}

let pass = 0, fail = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { pass++; }
  else { fail++; console.log('  FAIL ' + name + ': got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)); }
}
function ok(name, cond) {
  if (cond) pass++; else { fail++; console.log('  FAIL ' + name); }
}

try {
  ['config.js', 'assets.js', 'data.js', 'economy.js', 'pet.js', 'growth.js', 'pronunciation.js', 'pixel-art.js', 'game.js'].forEach(load);
  const TS = sandbox.TypeStrike;
  const D = TS.data;
  const Eco = TS.Economy, Pet = TS.Pet, G = TS.Growth;

  // 固定 RNG 序列
  function rngSeq(arr) { let i = 0; return () => arr[i++ % arr.length]; }
  function rngConst(v) { return () => v; }

  console.log('== 数值表 ==');
  eq('品质 6 档', D.QUALITY.length, 6);
  eq('白成长系数', D.QUALITY[0].grow, 1.0);
  eq('神话成长系数', D.QUALITY[5].grow, 4.0);
  eq('合成成功率表', D.SYNTHESIS, [0.80, 0.60, 0.40, 0.20, 0.05]);
  eq('伤害公式 攻防相等打五折', D.damage(100, 100), 50);
  ok('伤害公式 200vs100', Math.abs(D.damage(200, 100) - 133.33) < 0.01);
  eq('加权随机 必选首项', D.weightedIndex([1, 0, 0], rngConst(0.01)), 0);
  eq('加权随机 必选末项', D.weightedIndex([1, 1, 8], rngConst(0.99)), 2);

  console.log('== 经济：体力 ==');
  let p = {};
  Eco.ensure(p);
  eq('初始体力', p.stamina, D.STAMINA.baseMax);
  // 模拟 15 分钟前
  p.stamina = 0; p.staminaTs = Date.now() - 15 * 60 * 1000;
  const rec = Eco.recover(p);
  eq('15分钟回3体力', rec.gain, 3);
  eq('恢复后体力', p.stamina, 3);
  ok('体力不超上限', (() => { p.stamina = Eco.staminaMax(p) - 1; Eco.addStamina(p, 10); return p.stamina === Eco.staminaMax(p); })());
  eq('广告次数上限', D.AD_DAILY.stamina, 5);
  // 看广告受每天 5 次限制（体力满时也会因 stamina_full 拒绝，这里每次先把体力清掉模拟消耗）
  p = {}; Eco.ensure(p);
  for (let i = 0; i < 5; i++) { p.stamina = 0; Eco.watchStamina(p); }
  eq('广告计数到5', p.adCounts.stamina, 5);
  p.stamina = 0;
  eq('第6次广告被拒', Eco.watchStamina(p).reason, 'ad_limit');

  console.log('== 经济：签到 ==');
  p = {}; Eco.ensure(p); p.achievements = {};
  const s1 = Eco.signin(p, false);
  eq('签到第1天', s1.day, 1);
  eq('签到第1天金币', s1.coins, 100);
  eq('签到体力', s1.stamina, 10);
  eq('重复签到被拒', Eco.signin(p, false).reason, 'already');

  console.log('== 经济：转盘 ==');
  p = {}; Eco.ensure(p); p.coins = 10000; p.achievements = {};
  const spin = Eco.spin(p, 10, rngSeq([0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.05, 0.6, 0.8, 0.4, 0.25]));
  ok('10连成功', spin.ok);
  eq('10连扣费', spin.cost, 900);
  eq('10连产出数量', spin.results.length, 10);
  // 检查 10 连保底
  const r2 = Eco.spin(p, 10, rngConst(0.999)); // 全落到最后一类 stamina
  ok('10连保底有蓝品以上', r2.results.some(r =>
    (r.kind === 'equipment' && r.quality >= 2) || (r.kind === 'egg' && r.tier !== 'common')));

  console.log('== 扫荡（每天3次/广告+1/上限5） ==');
  p = {}; Eco.ensure(p); p.stars = { '1-0': 3 }; p.coins = 0;
  eq('扫荡上限初始 3', Eco.sweepLimit(p), 3);
  eq('扫荡剩余初始 3', Eco.sweepLeft(p), 3);
  ok('未通关不可扫荡', !Eco.sweepEligible(p, 1, 1));
  ok('已通关可扫荡', Eco.sweepEligible(p, 1, 0));
  const sw = Eco.doSweep(p, 1, 0, 'easy');
  ok('扫荡成功', sw.ok);
  ok('扫荡给金币', sw.coins > 0);
  ok('扫荡给经验', sw.exp > 0);
  eq('扫荡扣体力', p.stamina, D.STAMINA.baseMax - D.STAMINA.cost.sweep);
  Eco.doSweep(p, 1, 0, 'easy'); Eco.doSweep(p, 1, 0, 'easy');
  eq('3次后剩余0', Eco.sweepLeft(p), 0);
  eq('第4次被拒', Eco.doSweep(p, 1, 0, 'easy').reason, 'sweep_limit');
  // 看广告 +1
  ok('看广告加扫荡机会', Eco.watchSweep(p).ok);
  eq('广告后剩余1', Eco.sweepLeft(p), 1);
  ok('第4次可扫荡', Eco.doSweep(p, 1, 0, 'easy').ok);
  // 再看 2 次广告到上限 5
  Eco.watchSweep(p); Eco.watchSweep(p);
  eq('扫荡上限封顶5', Eco.sweepLimit(p), 5);
  eq('第3次广告被拒', Eco.watchSweep(p).reason, 'ad_limit');

  console.log('== 抽奖机会（看广告+1/每天最多5） ==');
  p = {}; Eco.ensure(p);
  eq('每日基础1张券', Eco.spinTickets(p), 1);
  ok('用掉基础券', Eco.useSpinTicket(p).ok);
  eq('用后0张', Eco.spinTickets(p), 0);
  eq('无券拒绝', Eco.useSpinTicket(p).reason, 'no_ticket');
  for (let i = 0; i < 5; i++) ok('看广告+1券#' + i, Eco.watchSpinChance(p).ok);
  eq('5次广告共5券', Eco.spinTickets(p), 5);
  eq('第6次广告被拒', Eco.watchSpinChance(p).reason, 'ad_limit');

  console.log('== 宠物：孵化 ==');
  p = {}; Pet.ensure(p);
  Pet.addEgg(p, 'common');
  eq('蛋入库', p.eggs.length, 1);
  ok('蛋未熟', !Pet.eggReady(p, p.eggs[0]));
  // 把开始时间推到 2 小时前
  p.eggs[0].start = Date.now() - 2 * 3600 * 1000;
  ok('蛋已熟', Pet.eggReady(p, p.eggs[0]));
  const h = Pet.hatch(p, 0, rngConst(0.01)); // 白品
  ok('孵化成功', h.ok);
  eq('孵化出白品', h.quality, 0);
  eq('宠物入库', p.pets.length, 1);
  eq('白品1技能槽', p.pets[0].skills.length, 1);
  eq('神话6技能槽', D.QUALITY[5].petSlots, 6);

  console.log('== v6 金币加速孵化 ==');
  p = { coins: 1000 }; Pet.ensure(p);
  Pet.addEgg(p, 'common');
  const q0 = Pet.hatchCoinQuote(p, 0, 'half');
  ok('半程加速有报价', q0.ok && q0.cost > 0);
  ok('半程砍掉一半时间', Math.abs(q0.cutMs - 3600000) < 5000);
  eq('金币够时买得起', q0.affordable, true);
  const r0 = Pet.hatchSpeedupCoins(p, 0, 'half');
  ok('扣金币成功', r0.ok && p.coins === 1000 - q0.cost);
  ok('剩余时间已减半', Pet.eggRemainMs(p, p.eggs[0]) <= 3605000);
  const qa = Pet.hatchCoinQuote(p, 0, 'all');
  ok('立即完成有报价', qa.ok && qa.cost > 0);
  const ra = Pet.hatchSpeedupCoins(p, 0, 'all');
  ok('金币立即完成', ra.ok && ra.ready && Pet.eggReady(p, p.eggs[0]));
  const p2 = { coins: 0 }; Pet.ensure(p2); Pet.addEgg(p2, 'epic');
  const bad = Pet.hatchSpeedupCoins(p2, 0, 'all');
  ok('金币不足被拒', !bad.ok && bad.reason === 'no_coin' && p2.coins === 0);
  ok('被拒后时间不变', !Pet.eggReady(p2, p2.eggs[0]));
  ok('史诗蛋比普通蛋更贵', D.EGGS.epic.coinPerMin > D.EGGS.common.coinPerMin);
  const p3 = {}; Pet.ensure(p3); Pet.addEgg(p3, 'rare');
  const beforeAd = Pet.eggRemainMs(p3, p3.eggs[0]);
  const spAd = Pet.hatchSpeedup(p3, 0);
  ok('看广告加速真的缩短时间（v2 曾写成反向）', spAd.ok && Pet.eggRemainMs(p3, p3.eggs[0]) < beforeAd);

  console.log('== v6 成长平衡（TTK 恒定） ==');
  const C = TS.config;
  [1, 30, 60].forEach(function (lv) {
    const hits = C.enemyHits(0, lv, 1);
    const rate = C.autoFireRate(lv);
    const ttk = hits / rate;
    // v8：撤交战线后改用血/防挡自动射击，TTK 允许随等级温和上升到 4.2s
    ok('Lv' + lv + ' TTK 落在 2.0~4.2s（实测 ' + ttk.toFixed(2) + 's）', ttk >= 2 && ttk <= 4.2);
  });
  ok('射速随等级提升', C.autoFireRate(30) > C.autoFireRate(1));
  ok('射速有上限', C.autoFireRate(99) <= C.BALANCE.autoFireMax + 1e-9);
  ok('后期章节怪更硬', C.enemyHits(0, 1, 7) > C.enemyHits(0, 1, 1));
  ok('后期关卡怪更硬', C.enemyHits(0, 60, 7) > C.enemyHits(0, 1, 1));

  console.log('== v8 血量与防御（撤交战线） ==');
  ok('Lv1 第1章血量 = 60', C.enemyHp(1, 1) === 60);
  ok('Lv1 第1章防御 = 1', C.enemyDef(1, 1) === 1);
  ok('防御降低单发伤害', C.bulletDamage(C.enemyDef(1, 1)) < C.BALANCE.bulletDamage);
  ok('血量随等级增长', C.enemyHp(60, 1) > C.enemyHp(1, 1));
  ok('血量随章节增长', C.enemyHp(1, 7) > C.enemyHp(1, 1));
  ok('防御随等级增长', C.enemyDef(60, 1) > C.enemyDef(1, 1));
  ok('防御随章节增长', C.enemyDef(1, 7) > C.enemyDef(1, 1));
  ok('伤害被防御压到最低 1', C.bulletDamage(999) === 1);
  ok('hitsNeeded = ceil(血 / 伤害)',
    C.hitsNeeded(1, 1) === Math.ceil(C.enemyHp(1, 1) / C.bulletDamage(C.enemyDef(1, 1))));
  ok('enemyHits 兼容返回 hitsNeeded', C.enemyHits(0, 30, 3) === C.hitsNeeded(30, 3));
  ok('不再需要交战线字段（保留兼容但为 0 用途）', C.TUNING.engageRatio === 0.30);

  console.log('== 宠物：合成 ==');
  p = {}; Pet.ensure(p);
  // 造两只白宠
  p.pets.push({ id: 'a', q: 0, level: 1, exp: 0, points: 0, stats: {}, skills: [] });
  p.pets.push({ id: 'b', q: 0, level: 1, exp: 0, points: 0, stats: {}, skills: [] });
  const sOK = Pet.synth(p, 0, 1, rngConst(0.1)); // 0.1 < 0.8 成功
  ok('白合成绿成功', sOK.success);
  eq('合成后绿品', sOK.quality, 1);
  eq('合成后宠物数', p.pets.length, 1);
  // 失败路径（先清空，避免上一只绿宠干扰索引）
  p.pets = [];
  p.pets.push({ id: 'c', q: 0, level: 1, exp: 0, points: 0, stats: {}, skills: [] });
  p.pets.push({ id: 'd', q: 0, level: 1, exp: 0, points: 0, stats: {}, skills: [] });
  const sFail = Pet.synth(p, 0, 1, rngConst(0.99)); // 0.99 > 0.8 失败
  ok('合成失败', !sFail.success);
  eq('失败转食物', sFail.foodGain, 20); // 2 白 × 10
  eq('宠物归零', p.pets.length, 0);

  console.log('== 宠物：喂养/技能/出战 ==');
  p = {}; Pet.ensure(p);
  p.pets.push({ id: 'a', q: 0, level: 1, exp: 0, points: 0, alloc: {}, stats: {}, skills: ['p_atk'] });
  p.food = 100;
  const fd = Pet.feed(p, 0, 1);
  ok('喂养加经验', fd.gain > 0);
  ok('喂养扣食物', p.food === 99);
  p.skillBooks = 2;
  const rf = Pet.refreshSkill(p, 0, 0, rngConst(0.5));
  ok('技能书刷新', rf.ok);
  eq('刷新扣书', p.skillBooks, 1);
  eq('出战槽初始1', Pet.activeSlots(1), 1);
  eq('出战槽10级2', Pet.activeSlots(10), 2);
  eq('出战槽30级3', Pet.activeSlots(30), 3);
  ok('设置出战', Pet.setActive(p, 0, 0).ok);

  console.log('== 成长 ==');
  p = {}; G.ensure(p);
  eq('初始等级', p.playerStats.level, 1);
  const ge = G.gainExp(p, 200);
  ok('加经验升级', ge.level > 1);
  ok('升级给点', p.playerStats.points > 0);
  const before = p.playerStats.final.atk;
  const ap = G.allocPoint(p, 'atk');
  ok('加点成功', ap.ok);
  ok('攻击提升', p.playerStats.final.atk > before);

  console.log('== 读音 ==');
  const pro = new TS.Pronunciation();
  ok('中文朗读', pro.speak('天'));
  eq('中文语种', sandbox.speechSynthesis._last.lang, 'zh-CN');
  pro.lastSpoken = '';
  ok('英文朗读', pro.speak('A'));
  eq('英文语种', sandbox.speechSynthesis._last.lang, 'en-US');

  console.log('== 双语朗读（先中文后英文） ==');
  var langs = [];
  var pro2 = new TS.Pronunciation();
  pro2.setCustom(function (text, lang) { langs.push(lang); });
  pro2.speakBilingual('432');
  eq('数字串双语顺序', langs.join(','), 'zh-CN,en-US');
  langs = []; pro2.lastSpoken = '';
  pro2.speakBilingual('天');
  eq('中文只读一遍', langs.join(','), 'zh-CN');
  langs = []; pro2.lastSpoken = '';
  pro2.speakBilingual('cat');
  eq('英文单词双语顺序', langs.join(','), 'zh-CN,en-US');

  console.log('== v12 像素宠物图标 ==');
  const svg = TS.Assets.petSvg(2);
  ok('宠物页图标改为像素风', svg.indexOf('ts-pixel-pet') >= 0);
  ok('像素图标由 rect 拼成', (svg.match(/<rect/g) || []).length > 40);
  eq('六品质图标都能生成', [0, 1, 2, 3, 4, 5].every(q => TS.Assets.petSvg(q).indexOf('ts-pixel-pet') >= 0), true);

  console.log('== v15 关卡收获与下一关 ==');
  const nx = TS.GameApp.prototype._nextLevelInfo;
  eq('章内顺延下一关', nx.call({ currentLevel: { chapterId: 1, levelIndex: 0 } }), { chapterId: 1, levelIndex: 1 });
  eq('第5关后进入下一章', nx.call({ currentLevel: { chapterId: 1, levelIndex: 4 } }), { chapterId: 2, levelIndex: 0 });
  eq('最后一关没有下一关', nx.call({ currentLevel: { chapterId: 7, levelIndex: 4 } }), null);
  ok('疾风弹技能在装备池', D.EQUIPMENT.weaponSkills.some(s => s.effect === 'rapid'));
  ok('追踪弹技能描述已更新', D.EQUIPMENT.weaponSkills.some(s => s.effect === 'seek' && /解锁追踪/.test(s.desc)));

} catch (e) {
  fail++;
  console.log('EXCEPTION: ' + e.message + '\n' + e.stack);
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
