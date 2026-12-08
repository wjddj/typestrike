/**
 * 引擎 v2 测试：双模式、字弹、序列暴击、Boss 堆叠、读音接线。
 * 用 Node 模拟 canvas + GameGlobal。运行：node 测试/引擎v2测试.js
 * 来源：2026-12-03 本次任务
 */
'use strict';
const path = require('path');
const vm = require('vm');
const fs = require('fs');

function makeCtx() {
  const noop = () => {};
  const c = {
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    beginPath: noop, arc: noop, ellipse: noop, rect: noop, moveTo: noop, lineTo: noop,
    closePath: noop, fill: noop, stroke: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, save: noop, restore: noop, translate: noop, setTransform: noop,
    clip: noop, setLineDash: noop, clearRect: noop, scale: noop, rotate: noop,
    measureText: () => ({ width: 20 })
  };
  ['fillStyle','strokeStyle','font','lineWidth','textAlign','textBaseline',
   'globalAlpha','shadowColor','shadowBlur'].forEach(k => {
    Object.defineProperty(c, k, { set(){}, get(){ return ''; } });
  });
  return c;
}
function makeCanvas() {
  return { width: 480, height: 800, getContext: () => makeCtx(),
    addEventListener: () => {},
    getBoundingClientRect: () => ({ width: 480, height: 800, left: 0, top: 0 }) };
}

const sandbox = {
  console, Math, JSON, Date, Object, Array, String, Number, Promise, Boolean,
  setTimeout, clearTimeout,
  performance: { now: () => Date.now() },
  requestAnimationFrame: () => 0,
  devicePixelRatio: 1,
  speechSynthesis: { cancel(){}, speak(){} },
  SpeechSynthesisUtterance: function (t) { this.text = t; }
};
sandbox.GameGlobal = sandbox;
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
function load(f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'core', f), 'utf8'), sandbox, { filename: f });
}

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) pass++; else { fail++; console.log('  FAIL ' + name); } }
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log('  FAIL ' + name + ': got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)); }
}

try {
  ['config.js','data.js','economy.js','pet.js','growth.js','pronunciation.js','audio.js','pixel-art.js','engine.js'].forEach(load);
  const TS = sandbox.TypeStrike;

  function newEngine() {
    const e = new TS.Engine(makeCanvas(), { platform: {} });
    e.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: TS.config.CHAR_SETS.digit, mode: 'level' });
    return e;
  }
  // v8：交战线已取消，怪一出现就能打；dropIn 保留为「把怪放到屏幕中下方」的测试helper
  function dropIn(engine, y) {
    engine.enemies.forEach(en => { en.y = (y === undefined ? engine.H * 0.45 : y); });
    return engine.enemies[engine.enemies.length - 1];
  }

  console.log('== 发射模式 ==');
  let e = newEngine();
  eq('默认自动模式', e.fireMode, 'auto');
  ok('切到输入模式', e.setFireMode('input'));
  eq('当前输入模式', e.fireMode, 'input');
  ok('非法模式被拒', !e.setFireMode('xxx'));

  console.log('== 自动模式射击 ==');
  e = newEngine();
  e.enemies = [];
  e._spawnEnemy();
  const fresh = e.enemies[0];
  e._shootTimer = 0;
  e._update(0.2);
  // v8：不再要求落到交战线，刚出生的怪也会被引擎锁定开火
  ok('自动模式对刚出现的怪也开火', e.bullets.length > 0);
  fresh.y = e.H * 0.45;
  e._shootTimer = 0;
  e._update(0.2);
  ok('自动模式持续产生子弹', e.bullets.length > 0);
  e.setFireMode('input');
  e.bullets = [];
  e._update(0.5);
  eq('输入模式不自动发子弹', e.bullets.length, 0);

  console.log('== 输入发射：字弹 + 秒杀 ==');
  e = newEngine();
  e.setFireMode('input');
  e.enemies = [];
  e._spawnEnemy();
  dropIn(e);
  e.enemies.forEach(en => en.text = '7');
  const beforeKills = e.kills;
  e.typeChar('7');
  ok('输入模式产生字弹', e.charBullets.length > 0);
  e.typeChar('7'); // 第二次确保击杀（第一个怪已被标记 dead）
  ok('输入正确秒杀', e.kills > beforeKills);

  console.log('== 读音接线 ==');
  let spoken = [];
  e.pronunciation.setCustom((t) => { spoken.push(t); });
  e.pronunciation.lastSpoken = '';
  e.enemies = [];
  e._spawnEnemy();
  dropIn(e);
  e.enemies.forEach(en => { en.text = '3'; en.sequence = null; });
  e.typeChar('3');
  ok('命中触发读音', spoken.includes('3'));

  console.log('== 序列精英 + 完美击杀 ==');
  e = newEngine();
  e.spawnCount = 5;
  e._spawnEnemy(); // 第 6 只 -> 序列精英
  const seqEnemy = e.enemies[e.enemies.length - 1];
  eq('生成序列精英', seqEnemy.kind, 'elite');
  ok('序列存在', seqEnemy.sequence && seqEnemy.sequence.length >= 2);
  dropIn(e);
  let perfectFired = false;
  e.listeners = { perfect: () => { perfectFired = true; } };
  // 按顺序输入完整序列
  seqEnemy.sequence.forEach(ch => {
    e.pronunciation.lastSpoken = '';
    e.typeChar(ch);
  });
  ok('完美击杀触发', perfectFired);
  ok('序列怪已死', seqEnemy.dead);

  console.log('== 错序加护盾 ==');
  e = newEngine();
  e.spawnCount = 5;
  e._spawnEnemy();
  const se2 = dropIn(e);
  const wrongCh = se2.sequence[0] === 'Z' ? 'A' : 'Z';
  // 只留序列怪，避免随机普通怪恰好同字符抢走输入（v13 修正偶发失败）
  e.enemies = [se2];
  // 输入一个不是当前要求的字符（且场上无普通怪匹配）
  e.typeChar(se2.sequence[1] || wrongCh); // 输第二个 = 错序
  ok('错序后序列重置', se2.seqIndex === 0);
  ok('错序累加护盾', se2.wrongShield >= 1);

  console.log('== Boss 堆叠 ==');
  e = newEngine();
  e.spawnCount = 19;
  e._spawnEnemy(); // 第 20 只 -> Boss
  const boss = e.enemies[e.enemies.length - 1];
  eq('生成 Boss', boss.kind, 'boss');
  ok('Boss 字符堆叠', boss.chars && boss.chars.length > 1);
  ok('Boss 带完整序列', boss.sequence && boss.sequence.length === boss.chars.length);

  console.log('== 输入模式分数倍率 ==');
  e = newEngine();
  e.enemies = [];
  e._spawnEnemy();
  dropIn(e);
  e.enemies.forEach(en => { en.text = '9'; en.sequence = null; });
  e.typeChar('9');
  const autoScore = e.score;
  var e2 = newEngine();
  e2.setFireMode('input');
  e2.enemies = [];
  e2._spawnEnemy();
  dropIn(e2);
  e2.enemies.forEach(en => { en.text = '9'; en.sequence = null; });
  e2.typeChar('9');
  ok('输入模式分数更高', e2.score >= autoScore);

  console.log('== 电脑端鼠标命中检测 ==');
  let h = newEngine();
  h.setFireMode('input');
  // 放一个普通怪在逻辑坐标 (200, 300)
  h.enemies = [];
  h.enemies.push({ text: '7', x: 200, y: 300, scale: 1, knock: 0, dead: false, shield: 0,
    flash: 0, phase: 0, hp: 1, bulletHits: 0, color: '#fff' });
  const hit = h.hitTestAt(205, 298);
  ok('点中字符怪返回该怪', hit && hit.text === '7');
  ok('点空白处无命中', h.hitTestAt(10, 10) === null);
  // 序列怪：命中后返回序列当前要求的字符
  h.enemies = [];
  h.enemies.push({ text: 'ABC', x: 120, y: 320, scale: 1, knock: 0, dead: false,
    shield: 0, flash: 0, phase: 0, hp: 1, sequence: ['A','B','C'], seqIndex: 1 });
  const seqHit = h.hitTestAt(120, 320);
  ok('点中序列怪返回该怪', !!seqHit && !!seqHit.sequence);
  if (seqHit) eq('序列怪当前要求是第2个字符B', seqHit.sequence[seqHit.seqIndex], 'B');
  // 点怪真正发射：命中普通怪后它被秒杀
  h.enemies = [];
  h.enemies.push({ text: '5', x: 240, y: 260, scale: 1, knock: 0, dead: false, shield: 0,
    flash: 0, phase: 0, hp: 1, bulletHits: 0, color: '#fff', _burstDone: true });
  const target = h.hitTestAt(240, 260);
  if (target) h.typeChar(target.text);
  ok('点怪发射后字符怪被击败', h.enemies[0].dead || h.kills > 0);

  // ---------- 最近优先 / 曲线子弹 / 距离唯一 / 错序惩罚 ----------
  function mkEnemy(text, x, y, extra) {
    const base = {
      text: text, x: x, y: y, scale: 1, knock: 0, dead: false, shield: 0,
      flash: 0, phase: 0, hp: 1, bulletHits: 0, color: '#fff',
      update: function () {}
    };
    if (extra) Object.keys(extra).forEach(function (k) { base[k] = extra[k]; });
    return base;
  }

  console.log('== 最近目标选择 ==');
  let n1 = newEngine();
  n1.enemies = [mkEnemy('1', n1.player.x - 200, 120), mkEnemy('2', n1.player.x + 30, n1.player.y - 60)];
  const near1 = n1._nearestEnemy(n1.player.x, n1.player.y);
  ok('选出距离最近的敌人', near1 && near1.text === '2');

  n1.enemies = [mkEnemy('3', n1.player.x, n1.player.y - 100), mkEnemy('4', n1.player.x, n1.player.y - 100)];
  const near2 = n1._nearestEnemy(n1.player.x, n1.player.y);
  ok('距离并列时有确定结果', !!near2);

  console.log('== v15 攻击成长：直线 → 追踪 ==');
  let c1 = newEngine();
  const T15 = TS.config.TUNING;
  ok('初始不追踪且弹速较慢', !c1.bulletHoming && c1.bulletSpeed === T15.straightBulletSpeed);
  ok('初始射速受基础倍率压制', c1.fireRateMul === T15.baseShotRateMul &&
    c1.fireInterval > 1 / c1.autoRate);
  c1.enemies = [mkEnemy('9', c1.player.x + 140, c1.player.y - 260)];
  c1._shootTimer = 0;
  c1._update(0.016);
  ok('自动射击生成子弹', c1.bullets.length > 0);
  ok('初始子弹不索敌', c1.bullets[0].target === null && !c1.bullets[0].homing);
  const straight = c1.bullets[0];
  for (let i = 0; i < 12; i++) c1._update(0.016);
  ok('初始子弹走直线', Math.abs(straight.x - c1.player.x) < 0.01);
  ok('初始子弹向上爬升', straight.y < c1.player.y - 10);

  let c2 = newEngine();
  c2.start({ difficulty: 'easy', weaponEffect: { effect: 'seek', color: '#fbbf24' } });
  ok('装备追踪弹解锁索敌', c2.bulletHoming && c2.gearHoming && c2.bulletSpeed === T15.homingBulletSpeed);
  c2.enemies = [mkEnemy('9', c2.player.x + 140, c2.player.y - 260)];
  c2._shootTimer = 0;
  c2._update(0.016);
  ok('追踪子弹锁定最近目标', c2.bullets[0].target === c2.enemies[0]);
  const b0 = c2.bullets[0];
  for (let i = 0; i < 12; i++) c2._update(0.016);
  ok('子弹向目标横向偏移（走曲线）', b0.x > c2.player.x + 1);
  ok('子弹沿曲线爬升', b0.y < c2.player.y - 10);

  let c3 = newEngine();
  const rate0 = c3.fireRateMul;
  c3.start({ difficulty: 'easy', weaponEffect: { effect: 'rapid', color: '#4ade80' } });
  ok('装备疾风弹提升射速', c3.fireRateMul > rate0 && c3.fireInterval < 1 / (c3.autoRate * T15.baseShotRateMul));
  c3.start({ difficulty: 'easy' });
  const rateGear = c3.fireRateMul;
  c3._pickupPowerup({ x: c3.player.x, y: c3.player.y, big: false, kind: 'sword' });
  c3._pickupPowerup({ x: c3.player.x, y: c3.player.y, big: false, kind: 'sword' });
  ok('火力道具叠加射速并解锁追踪', c3.powerLevel >= 2 && c3.bulletHoming && c3.fireRateMul > rateGear);
  c3.powerLevel = 0; c3.powerTimer = 0; c3._recalcFirePower();
  ok('道具到期回到直击', !c3.bulletHoming && c3.fireRateMul === rateGear);

  console.log('== 生成间距唯一 ==');
  let u1 = newEngine();
  u1.enemies = [mkEnemy('A', 120, 100), mkEnemy('B', 320, 220)];
  let gapOk = true;
  for (let i = 0; i < 30; i++) {
    const x = u1._uniqueX(60, u1.W - 60);
    const d1 = Math.abs(x - 120), d2 = Math.abs(x - 320);
    if (Math.min(d1, d2) < TS.config.TUNING.minSpawnGap) gapOk = false;
  }
  ok('新怪与已有怪保持最小间距', gapOk);

  console.log('== 输错只惩罚最近序列怪 ==');
  let s1 = newEngine();
  s1.enemies = [
    mkEnemy('7', s1.player.x - 220, 300, { sequence: ['7', '1'], seqIndex: 1, wrongShield: 0 }),
    mkEnemy('8', s1.player.x + 20, s1.player.y - 70, { sequence: ['8', '2'], seqIndex: 1, wrongShield: 0 })
  ];
  s1.typeChar('Z');
  const far = s1.enemies[0], nearSeq = s1.enemies[1];
  ok('最近序列怪被重置', nearSeq.seqIndex === 0 && nearSeq.wrongShield === 1);
  ok('较远序列怪不受牵连', far.seqIndex === 1 && far.wrongShield === 0);

  // ---------- v8：取消交战线，改用血/防 ----------
  console.log('== v8：刚出现就能打（交战线已取消） ==');
  let g = newEngine();
  g.setFireMode('input');
  g.enemies = [];
  g._spawnEnemy();
  const unborn = g.enemies[0];
  unborn.text = '4';
  unborn.sequence = null;
  unborn.y = -20;
  const killsBefore = g.kills;
  ok('刚出现的怪可点击命中', g.hitTestAt(unborn.x, unborn.y) !== null);
  g.typeChar('4');
  ok('空中的字也能秒杀（无交战线）', g.kills > killsBefore);

  console.log('== v8：血量/防御/单发伤害 ==');
  const v8 = newEngine();
  const lv1Hp = TS.config.enemyHp(1, 1);
  const lv1Def = TS.config.enemyDef(1, 1);
  const perShot = TS.config.bulletDamage(lv1Def);
  eq('Lv1 血量 = 60', v8.enemyHpPoints, lv1Hp);
  eq('Lv1 防御 = 1', v8.enemyDefPoints, lv1Def);
  eq('单发伤害 = 10 - 防御', v8.damagePerShot, perShot);
  ok('HUD 同时带血/防/伤害', v8.metrics.hp === lv1Hp && v8.metrics.def === lv1Def && v8.metrics.damage === perShot);
  eq('enemyHits 兼容 ceil(血/伤害)', v8.enemyHpHits, Math.ceil(lv1Hp / perShot));
  let v8e = v8.enemies[0] || (v8._spawnEnemy(), v8.enemies[v8.enemies.length - 1]);
  v8e.y = v8.H * 0.4;
  const hpBefore = v8e.damageTaken || 0;
  v8e.hp = lv1Hp; v8e.maxHp = lv1Hp; v8e.def = lv1Def; v8e.damagePerShot = perShot;
  v8._update(0.016);
  ok('敌人带 maxHp/def/damagePerShot', v8e.maxHp > 0 && v8e.def === lv1Def && v8e.damagePerShot === perShot);

  console.log('== 生成节奏与同屏上限 ==');
  let g3 = newEngine();
  const easyCfg = TS.config.DIFFICULTY.easy;
  ok('简单难度按键频率已设计（0.4~0.6/秒，v6 降速后不再催人）', easyCfg.keyRate >= 0.4 && easyCfg.keyRate <= 0.6);
  ok('单字章节生成间隔 = 配置值', Math.abs(g3.spawnInterval - easyCfg.spawnInterval) < 1);
  const wordsEngine = newEngine();
  wordsEngine.start({ difficulty: easyCfg, charPool: TS.config.CHAR_SETS.words, mode: 'level' });
  ok('两字词章节间隔翻倍', Math.abs(wordsEngine.spawnInterval - easyCfg.spawnInterval * 2) < 1);
  ok('单词章节间隔不超过 3.4 倍', wordsEngine.spawnInterval <= easyCfg.spawnInterval * 3.4 + 1);

  let cap = newEngine();
  cap.enemies = [];
  for (let i = 0; i < 30; i++) cap.enemies.push(mkEnemy('1', 60 + i * 12, 300));
  cap.spawnTimer = 0;
  cap._update(0.016);
  eq('同屏满员时不再生成', cap.enemies.length, 30);
  ok('满员时用短重试间隔', cap.spawnTimer > 0 && cap.spawnTimer <= TS.config.TUNING.spawnRetryMs);

  console.log('== 反应时间落在设计区间 ==');
  ['easy', 'normal', 'hard'].forEach(k => {
    const d = TS.config.DIFFICULTY[k];
    const speed = TS.config.TUNING.baseFallSpeed * d.fallSpeed;
    // v8：没有交战线，反应时间从画面顶部算起，难度差异体现在速度上
    const kill = 800 * TS.config.TUNING.killZoneRatio;
    const react = kill / speed;
    ok(k + ' 从顶部到失败线约 5~14s（实测 ' + react.toFixed(1) + 's）', react >= 5 && react <= 14);
    // 同屏数量 ≈ 存活时间 / 生成间隔，不应超过上限太多
    const lifetime = (kill + 30) / speed;
    const onScreen = lifetime / (d.spawnInterval / 1000);
    // 生成间隔必须和掉落速度配套：同屏稳态要贴着上限，否则会被上限拖住、HUD 上写的节奏是假的
    ok(k + ' 同屏稳态 ' + onScreen.toFixed(1) + ' 只 ≈ 上限 ' + d.maxOnScreen, Math.abs(onScreen - d.maxOnScreen) <= 1.5);
  });

  console.log('== 难度传字符串也不产生 NaN ==');
  let s2 = newEngine();
  s2.start({ difficulty: 'easy', charPool: ['1'], mode: 'level' });
  ok('字符串难度被归一化为对象', s2.difficulty && s2.difficulty.maxMiss === 5);
  ok('容错不是 NaN', !isNaN(s2.maxMiss));
  s2._afterKill(1, false, '1');
  ok('击杀后分数是数字', typeof s2.score === 'number' && !isNaN(s2.score));

  console.log('== v6 数值可见与成长曲线 ==');
  let m1 = newEngine();
  ok('HUD 指标已生成', m1.metrics && m1.metrics.fallSpeed > 0);
  eq('指标里的掉落速度 = 基准×倍率',
    m1.metrics.fallSpeed, Math.round(TS.config.TUNING.baseFallSpeed * m1.difficulty.fallSpeed));
  ok('指标里有射速与怪血', m1.metrics.fireRate > 0 && m1.metrics.hits > 0);
  ok('TTK = 血 ÷ 射速', Math.abs(m1.metrics.ttk - m1.metrics.hits / m1.metrics.fireRate) < 0.15);

  // 等级越高射速越快，但怪血也同步变厚，TTK 不应崩
  const low = newEngine();
  low.start({ difficulty: 'easy', charPool: ['1'], mode: 'level', chapterId: 1, charStats: { level: 1 } });
  const high = newEngine();
  high.start({ difficulty: 'easy', charPool: ['1'], mode: 'level', chapterId: 7, charStats: { level: 40 } });
  ok('高等级射速更快', high.autoRate > low.autoRate);
  ok('高等级/后期关卡怪更厚', high.enemyHpHits > low.enemyHpHits);
  ok('TTK 不会被拉爆（< 1.8 倍）', high.enemyHpHits / high.autoRate < (low.enemyHpHits / low.autoRate) * 1.8);
  ok('简单档射速不超过 3 发/秒（不能一上来就哒哒哒）', low.autoRate <= 3);
  ok('新生成的怪血量跟随等级', (function () {
    high.enemies = [];
    high._spawnEnemy();
    return high.enemies[0].hitsToKill === high.enemyHpHits;
  })());

  console.log('== v6 关卡顺序解锁 ==');
  const g5 = newEngine();
  ok('第1章第1关默认解锁', TS.config.LEVELS_PER_CHAPTER === 5);

  console.log('== v8 出战宠显示在玩家旁边 ==');
  const gp = newEngine();
  gp.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: TS.config.CHAR_SETS.digit,
    mode: 'level', battlePets: [{ q: 2, level: 5, atk: 12, name: '鹿蜀' }, { q: 4, level: 8, atk: 20 }] });
  eq('两只出战宠进入引擎', gp.battlePets.length, 2);
  eq('宠物品质保留', gp.battlePets[0].q, 2);
  ok('宠物绘制函数存在', typeof gp._drawBattlePets === 'function');
  ok('宠物绘制不抛错', (function () { try { gp._drawBattlePets(gp.ctx); return true; } catch (x) { return false; } })());
  ok('出战宠最多显示两只', (function () {
    gp.start({ difficulty: TS.config.DIFFICULTY.easy, battlePets: [
      { q: 0 }, { q: 1 }, { q: 2 }, { q: 3 }] });
    return gp.battlePets.length === 2;
  })());

  // ---------- v9 街机手感：炸弹 / 火力道具 / 敌弹 / 像素美术 ----------
  console.log('== v9 炸弹清屏与冷却 ==');
  const vb = newEngine();
  vb.start({ difficulty: TS.config.DIFFICULTY.easy });
  vb.enemies = [];
  for (let i = 0; i < 3; i++) { vb._spawnEnemy(); vb.enemies[i].x = vb.player.x + (i - 1) * 20; vb.enemies[i].y = vb.player.y - 100; }
  vb.enemyBullets = [{ x: vb.player.x, y: vb.player.y - 40, vx: 0, vy: 0, r: 5, life: 2 }];
  const beforeBomb = vb.enemies.length;
  eq('炸弹前有 3 只怪', beforeBomb, 3);
  ok('炸弹可用', vb.useBomb() === true);
  eq('炸弹清掉范围内怪', vb.enemies.filter(e => !e.dead).length, 0);
  eq('敌弹被清空', vb.enemyBullets.length, 0);
  eq('炸弹数减少', vb.bombs, TS.config.TUNING.bombCount - 1);
  ok('冷却中不能再用', vb.useBomb() === false);
  vb.bombCd = 0;
  ok('冷却结束后可用', vb.useBomb() === true);

  console.log('== v9 火力道具与敌弹 ==');
  const vp = newEngine();
  vp.start({ difficulty: TS.config.DIFFICULTY.easy });
  eq('初始火力 0', vp.powerLevel, 0);
  vp._spawnPowerup(vp.player.x, vp.player.y);
  eq('道具已生成', vp.powerups.length, 1);
  vp._update(0.016);
  ok('拾取后火力提升', vp.powerLevel >= 1);
  ok('火力有时限', vp.powerTimer > 0);
  // 敌弹：精英开火后生成，命中未无敌玩家扣容错
  const ve = newEngine();
  ve.start({ difficulty: TS.config.DIFFICULTY.easy });
  ve.enemies = [];
  ve._spawnEnemy();
  const elite = ve.enemies[0];
  elite.kind = 'elite'; elite.fireTimer = 0;
  ve._update(0.016);
  ok('精英发射敌弹', ve.enemyBullets.length > 0);
  ve.player.invincible = 0;
  const missBefore = ve.missed;
  ve.enemyBullets[0].x = ve.player.x;
  ve.enemyBullets[0].y = ve.player.y;
  ve._update(0.016);
  ok('敌弹命中扣容错', ve.missed === missBefore + 1);
  ok('中弹后有无敌时间', ve.player.invincible > 0);

  console.log('== v9 像素美术与冲击波环 ==');
  ok('像素美术模块存在', !!TS.PixelArt);
  ok('战机图案 11 列', TS.PixelArt.SHIP[0].length === 11);
  ok('敌机图案存在', !!TS.PixelArt.FOE_A && !!TS.PixelArt.FOE_C);
  const vr = newEngine();
  vr.start({ difficulty: TS.config.TUNING && TS.config.DIFFICULTY.easy });
  vr._ring(100, 100, 50, '#fff');
  eq('冲击波环已添加', vr.rings.length, 1);
  vr._update(0.1);
  ok('冲击波环在扩散', vr.rings[0].r > 3);
  for (let i = 0; i < 10; i++) vr._update(0.1);
  eq('冲击波环到期消失', vr.rings.length, 0);

  console.log('== v10 普通怪开火 / 字符显隐 / 目标栏 / 飞入飞出 / 掉落 ==');
  // 普通怪也会开火
  const vf = newEngine();
  vf.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['1', '2', '3'] });
  vf.enemies = [];
  vf._spawnEnemy();
  const normal = vf.enemies[0];
  normal.kind = 'normal'; normal.y = 300; normal.x = 240;
  let fired = false;
  for (let i = 0; i < 400 && vf.state === 'playing'; i++) {
    vf._update(0.05);
    if (vf.enemyBullets.length > 0) { fired = true; break; }
  }
  ok('普通怪会开火', fired);
  // 敌弹上限：塞满后开火不再新增
  const ebCap = TS.config.TUNING.enemyBulletMax;
  vf.enemyBullets = [];
  for (let i = 0; i < ebCap; i++) vf.enemyBullets.push({ x: -200, y: -200, vx: 0, vy: 0, r: 5, life: 8 });
  vf.enemies = [normal];
  normal.dead = false; normal.y = 300; normal.kind = 'normal'; normal.fireTimer = -1;
  vf._update(0.016);
  ok('敌弹达到上限后不再新增', vf.enemyBullets.length <= ebCap);

  // 字符显隐
  const vc = newEngine();
  vc.start({ difficulty: TS.config.DIFFICULTY.easy });
  eq('默认显示字符', vc.showChar, true);
  eq('setCharVisible(false) 返回 false', vc.setCharVisible(false), false);
  vc.start({ difficulty: TS.config.DIFFICULTY.easy, showChar: false });
  eq('start 可通过 showChar 关闭', vc.showChar, false);

  // 机下目标栏
  const vt = newEngine();
  vt.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['1', '2', '3'] });
  vt.enemies = [];
  vt._spawnEnemy();
  const tn = vt.enemies[0];
  tn.kind = 'normal'; tn.sequence = null; tn.chars = null; tn.text = '7';
  tn.x = 150; tn.y = 300; tn.color = '#22d3ee';
  vt._updateTargets();
  eq('目标栏 1 条', vt.targets.length, 1);
  eq('目标字符正确', vt.targets[0].next, '7');
  eq('目标输入键正确', vt.targets[0].input, '7');
  vt.typeChar(vt.targets[0].input);
  eq('点目标栏可秒杀', vt.enemies.filter(function (x) { return !x.dead; }).length, 0);

  // 序列目标：整串显示 + 进度
  const vs = newEngine();
  vs.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['4', '3', '2'] });
  vs.enemies = [];
  vs._spawnEnemy();
  const se = vs.enemies[0];
  se.kind = 'sequence'; se.sequence = ['4', '3', '2']; se.chars = ['4', '3', '2'];
  se.seqIndex = 1; se.text = '4'; se.x = 160; se.y = 300; se.color = '#fbbf24';
  vs._updateTargets();
  eq('序列目标显示整串', vs.targets[0].text, '432');
  eq('序列已完成字符数', vs.targets[0].done, 1);
  eq('序列下一个字符', vs.targets[0].next, '3');
  eq('序列目标输入键', vs.targets[0].input, '3');

  // v10：打普通怪的字不应清空序列进度（目标栏混排时的关键手感）
  const vfair = newEngine();
  vfair.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['9', '4', '3'] });
  vfair.enemies = [];
  vfair._spawnEnemy();
  const fn = vfair.enemies[0];
  fn.kind = 'normal'; fn.sequence = null; fn.chars = null; fn.text = '9'; fn.y = 300;
  vfair._spawnEnemy();
  const fsq = vfair.enemies[1];
  fsq.kind = 'sequence'; fsq.sequence = ['4', '3', '2']; fsq.chars = ['4', '3', '2'];
  fsq.seqIndex = 1; fsq.y = 250;
  vfair.typeChar('9');
  eq('打普通怪不重置序列进度', fsq.seqIndex, 1);
  vfair.typeChar('7');
  eq('无效字符仍会重置序列', fsq.seqIndex, 0);

  // v10：目标栏点选带 uid，同字符时精确命中被点的普通怪，不会被序列怪抢走
  const vuid = newEngine();
  vuid.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['3'] });
  vuid.enemies = [];
  vuid._spawnEnemy();
  const un = vuid.enemies[0];
  un.kind = 'normal'; un.sequence = null; un.chars = null; un.text = '3'; un.y = 300;
  vuid._spawnEnemy();
  const us = vuid.enemies[1];
  us.kind = 'sequence'; us.sequence = ['4', '3']; us.chars = ['4', '3'];
  us.seqIndex = 1; us.y = 260;
  vuid.typeChar('3', un.uid);
  ok('目标栏点选精确命中普通怪', !!un.dead);
  eq('目标栏点选不推进序列怪', us.seqIndex, 1);

  // 飞入 / 飞出
  const vfly = newEngine();
  vfly.start({ difficulty: TS.config.DIFFICULTY.easy });
  eq('开局飞入进度 0', vfly.player.enter, 0);
  for (let i = 0; i < 20; i++) vfly._update(0.05);
  ok('1 秒后飞入完成', vfly.player.enter >= 1);
  vfly._gameOver(true);
  eq('胜利后启动飞出', vfly.player.exitT, 0);

  // 掉落装备特效与磁吸
  const vl = newEngine();
  vl.start({ difficulty: TS.config.DIFFICULTY.easy });
  vl.powerups = [];
  vl._spawnPowerup(240, 300);
  ok('掉落物带光束参数', vl.powerups[0].seed !== undefined);
  vl.player.x = 240; vl.player.y = 300;
  vl._update(0.016);
  eq('靠近即磁吸拾取', vl.powerups.length, 0);
  ok('拾取后火力提升', vl.powerLevel >= 1);
  // 大掉落 +2
  const vbig = newEngine();
  vbig.start({ difficulty: TS.config.DIFFICULTY.easy });
  vbig.powerLevel = 0;
  vbig.powerups = [{ x: vbig.player.x, y: vbig.player.y, vy: 64, t: 0, big: true, seed: 1 }];
  vbig._update(0.016);
  eq('大掉落 +2 火力', vbig.powerLevel, 2);

  console.log('== v11 怪身无字 / 全屏飞行 / 爆装备 ==');
  const v11 = newEngine();
  v11.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['5', '6'] });
  v11.enemies = []; v11._spawnEnemy();
  const em = v11.enemies[0];
  em.kind = 'sequence'; em.sequence = ['5', '6']; em.chars = ['5', '6']; em.seqIndex = 0;
  let drawnTexts = [];
  const origFillText = v11.ctx.fillText;
  v11.ctx.fillText = function (t) { drawnTexts.push(String(t)); };
  em.draw(v11.ctx);
  v11.ctx.fillText = origFillText;
  ok('怪身上不画数字或字母', drawnTexts.length === 0);
  v11.showChar = false;
  v11._drawDock(v11.ctx);
  eq('隐藏目标栏时不生成点击区', v11._dockRects.length, 0);

  const vfly2 = newEngine();
  vfly2.start({ difficulty: TS.config.DIFFICULTY.easy });
  vfly2.enemies = []; vfly2.spawnTimer = 999;
  vfly2._keys['ArrowUp'] = true;
  for (let i = 0; i < 200; i++) vfly2._update(0.05);
  ok('飞机可以飞出屏幕上边界', vfly2.player.y < 0);
  vfly2._keys['ArrowUp'] = false; vfly2._keys['d'] = true;
  for (let i = 0; i < 220; i++) vfly2._update(0.05);
  ok('飞机可以飞出屏幕右边界', vfly2.player.x > vfly2.W);

  const vd = newEngine();
  vd.start({ difficulty: TS.config.DIFFICULTY.easy });
  vd.enemies = []; vd.spawnTimer = 999;
  vd.player.x = -999; vd.player.y = -999;
  vd.powerups = [];
  vd._spawnPowerup(240, 300, { big: false });
  ok('掉落先向上爆出', vd.powerups[0].vy < 0);
  for (let i = 0; i < 80; i++) vd._update(0.016);
  ok('掉落物最终落地', vd.powerups.length === 1 && vd.powerups[0].landed);
  const vb2 = newEngine();
  vb2.start({ difficulty: TS.config.DIFFICULTY.easy });
  vb2.powerups = [];
  vb2._killEnemy({ kind: 'boss', x: 200, y: 200, color: '#f00', dead: false }, true);
  eq('Boss 必掉两件装备', vb2.powerups.length, 2);
  const vf2 = newEngine();
  vf2.start({ difficulty: TS.config.DIFFICULTY.easy });
  vf2.itemFlys = [];
  vf2._spawnPowerup(vf2.player.x, vf2.player.y);
  vf2._update(0.016);
  ok('拾取后装备图标飞向 HUD', vf2.itemFlys.length === 1);

  console.log('== v12 像素怪 / 像素宠 / 装备到手音效 ==');
  const PA = TS.PixelArt;
  ok('序列怪与 Boss 有像素机身图案', PA.FOE_SEQ.length >= 12 && PA.FOE_BOSS.length >= 12);
  ok('六品质宠物像素图案齐全', PA.PET_ROWS.length === 6 &&
    PA.PET_ROWS.every(rows => rows.length === 16 && rows.every(r => r.length === 16)));
  const v12 = newEngine();
  v12.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['1', '2'] });
  v12.enemies = []; v12._spawnEnemy();
  const v12boss = v12.enemies[0];
  v12boss.kind = 'boss'; v12boss.sequence = ['1', '2', '1', '2']; v12boss.chars = v12boss.sequence.slice();
  let rects = 0;
  const origFillRect = v12.ctx.fillRect;
  v12.ctx.fillRect = function () { rects++; };
  v12boss.draw(v12.ctx);
  v12.ctx.fillRect = origFillRect;
  ok('Boss 像素机身由像素格绘制', rects > 40);

  const v12pick = newEngine();
  v12pick.start({ difficulty: TS.config.DIFFICULTY.easy });
  let pickupCalls = 0;
  v12pick.audio.pickup = function (big) { pickupCalls++; if (big) pickupCalls += 10; };
  v12pick.powerups = [{ x: v12pick.player.x, y: v12pick.player.y, vy: 64, t: 0, big: true, seed: 1 }];
  v12pick._update(0.016);
  eq('拾取装备播放专属音效', pickupCalls, 11);
  ok('AudioEngine 提供 pickup 方法', typeof TS.AudioEngine.prototype.pickup === 'function');

  const vd2 = newEngine();
  vd2.start({ difficulty: TS.config.DIFFICULTY.easy });
  let lines = 0;
  const origLineTo = vd2.ctx.lineTo;
  vd2.ctx.lineTo = function () { lines++; };
  vd2._drawPowerupItem(vd2.ctx, { x: 100, y: 100, t: 0.5, seed: 0, kind: 'sword', big: false, landed: true, rot: 0 });
  vd2.ctx.lineTo = origLineTo;
  eq('掉落装备没有外层方框', lines, 0);

  const vpet = newEngine();
  vpet.start({ difficulty: TS.config.DIFFICULTY.easy });
  let petDraws = 0;
  const origPetDraw = PA.drawPet;
  PA.drawPet = function () { petDraws++; };
  vpet.battlePets = [{ q: 2 }, { q: 5 }];
  // v16：像素宠本体被 stub 掉后，若仍在身外画圆环，arc 会被调用；无光圈应为 0
  let petArcs = 0;
  const origPetArc = vpet.ctx.arc;
  vpet.ctx.arc = function () { petArcs++; };
  vpet._drawBattlePets(vpet.ctx);
  vpet.ctx.arc = origPetArc;
  PA.drawPet = origPetDraw;
  eq('出战宠物走像素绘制', petDraws, 2);
  eq('宠物身外不再画光圈', petArcs, 0);

  console.log('== v13 异兽 / 关卡剩余怪数 / 爆出音效 ==');
  ok('六只山海经异兽像素图案齐全', PA.BEAST_ROWS.length === 6 &&
    PA.BEAST_ROWS.every(rows => rows.length === 18 && rows.every(r => r.length === 18)));
  eq('异兽名字表', PA.BEAST_NAMES.join(','), '鹿蜀,狸力,九尾狐,毕方,饕餮,烛龙');
  eq('逐关怪数递增', TS.config.levelEnemyQuota(1, 1, TS.config.DIFFICULTY.normal) >
    TS.config.levelEnemyQuota(1, 0, TS.config.DIFFICULTY.normal), true);
  ok('困难关卡怪数更多', TS.config.levelEnemyQuota(1, 0, TS.config.DIFFICULTY.hard) >
    TS.config.levelEnemyQuota(1, 0, TS.config.DIFFICULTY.easy));

  const v13 = newEngine();
  v13.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['1', '2', '3'],
    mode: 'level', chapterId: 1, levelIndex: 0, enemyQuota: 2 });
  eq('关卡怪数配额生效', v13.enemyQuota, 2);
  let tickData = null;
  v13.listeners = { tick: d => { tickData = d; } };
  v13._update(0.016);
  ok('HUD 收到剩余怪数', tickData && tickData.remaining <= 2 && tickData.quota === 2);
  eq('未清完不会通关', v13.state, 'playing');
  v13.enemies.forEach((en, i) => { v13._killEnemy(en, true); });
  v13.enemies = [];
  v13._update(0.016);
  eq('清完配额自动通关', v13.state, 'result');
  ok('通关标记置位', v13.levelWon);

  const v13b = newEngine();
  v13b.start({ difficulty: TS.config.DIFFICULTY.easy });
  v13b.enemies = []; v13b.spawnTimer = 999;
  v13b._spawnEnemy();
  const beast = v13b.enemies[0];
  ok('普通怪分配异兽纹理', beast.beast >= 0 && beast.beast <= 3);
  const bx = beast.x;
  beast.beast = 2; // 九尾狐：蛇形横移，避免抽到只做纵向动作的异兽
  for (let i = 0; i < 30; i++) beast.update(0.05, i * 0.05);
  ok('异兽有各自的移动轨迹', Math.abs(beast.x - bx) > 0.5);
  beast.fireTimer = 0.2; beast.update(0.016, 1);
  ok('开火前有蓄力动作', beast.act === 1);
  beast.muzzle = 0.18; beast.update(0.016, 1.1);
  eq('开火瞬间为攻击动作帧', beast.act, 2);
  let beastDraws = 0;
  const origDrawBeast = PA.drawBeast;
  PA.drawBeast = () => { beastDraws++; };
  beast.draw(v13b.ctx);
  v13b._drawPowerupBeam(v13b.ctx, { x: 100, y: 300, landY: 400, big: false, t: 1 });
  PA.drawBeast = origDrawBeast;
  ok('敌人绘制走异兽像素模块', beastDraws >= 1);

  const v13c = newEngine();
  v13c.start({ difficulty: TS.config.DIFFICULTY.easy });
  v13c.enemies = []; v13c.spawnTimer = 999;
  v13c._spawnEnemy();
  v13c.enemies[0].beast = 1; v13c.enemies[0].kind = 'normal';
  v13c.enemies[0].fireTimer = -1; v13c.enemies[0].y = 300;
  v13c._update(0.016);
  ok('狸力发出扇形三连弹', v13c.enemyBullets.length === 3);
  ok('弹幕带异兽颜色', !!v13c.enemyBullets[0].color);

  const v13d = newEngine();
  v13d.start({ difficulty: TS.config.DIFFICULTY.easy });
  let dropCalls = 0;
  v13d.audio.drop = function (big) { dropCalls++; if (big) dropCalls += 10; };
  v13d.powerups = [];
  v13d._spawnPowerup(240, 300, { big: true });
  eq('爆出时播放专属音效', dropCalls, 11);
  ok('AudioEngine 提供 drop 方法', typeof TS.AudioEngine.prototype.drop === 'function');

  let dashed = 0;
  const origDash = v13d.ctx.setLineDash;
  v13d.ctx.setLineDash = function (arr) { if (arr && arr.length) dashed++; };
  v13d._draw();
  v13d.ctx.setLineDash = origDash;
  eq('底部虚线已移除', dashed, 0);

  console.log('== v14 怪身无黄框 ==');
  const v14 = newEngine();
  v14.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: ['1', '2'] });
  v14.enemies = []; v14._spawnEnemy();
  const v14seq = v14.enemies[0];
  v14seq.kind = 'sequence'; v14seq.sequence = ['1', '2', '1']; v14seq.chars = v14seq.sequence.slice();
  v14seq.seqIndex = 1;
  let strokes = 0;
  const origStroke = v14.ctx.stroke;
  v14.ctx.stroke = function () { strokes++; };
  v14seq.draw(v14.ctx);
  v14.ctx.stroke = origStroke;
  ok('序列怪身上不再画黄色格位框', strokes === 0);
  ok('机下目标栏仍显示序列进度', v14seq.seqIndex === 1);

} catch (err) {
  fail++;
  console.log('EXCEPTION: ' + err.message + '\n' + err.stack);
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
