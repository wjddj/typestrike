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
    beginPath: noop, arc: noop, rect: noop, moveTo: noop, lineTo: noop,
    closePath: noop, fill: noop, stroke: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, save: noop, restore: noop, translate: noop, setTransform: noop,
    clip: noop, setLineDash: noop, clearRect: noop, scale: noop,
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
  ['config.js','data.js','economy.js','pet.js','growth.js','pronunciation.js','audio.js','engine.js'].forEach(load);
  const TS = sandbox.TypeStrike;

  function newEngine() {
    const e = new TS.Engine(makeCanvas(), { platform: {} });
    e.start({ difficulty: TS.config.DIFFICULTY.easy, charPool: TS.config.CHAR_SETS.digit, mode: 'level' });
    return e;
  }

  console.log('== 发射模式 ==');
  let e = newEngine();
  eq('默认自动模式', e.fireMode, 'auto');
  ok('切到输入模式', e.setFireMode('input'));
  eq('当前输入模式', e.fireMode, 'input');
  ok('非法模式被拒', !e.setFireMode('xxx'));

  console.log('== 自动模式射击 ==');
  e = newEngine();
  e._update(0.2);
  ok('自动模式产生子弹', e.bullets.length > 0);
  e.setFireMode('input');
  e.bullets = [];
  e._update(0.5);
  eq('输入模式不自动发子弹', e.bullets.length, 0);

  console.log('== 输入发射：字弹 + 秒杀 ==');
  e = newEngine();
  e.setFireMode('input');
  e.enemies.push(new (Object.getPrototypeOf(e.enemies[0] || {}).constructor || function(){})());
  // 用引擎自己的生成器造怪
  e.enemies = [];
  e._spawnEnemy();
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
  const se2 = e.enemies[e.enemies.length - 1];
  const wrongCh = se2.sequence[0] === 'Z' ? 'A' : 'Z';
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
  e.enemies.forEach(en => { en.text = '9'; en.sequence = null; });
  e.typeChar('9');
  const autoScore = e.score;
  var e2 = newEngine();
  e2.setFireMode('input');
  e2.enemies = [];
  e2._spawnEnemy();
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
  h.enemies.push({ text: 'ABC', x: 120, y: 200, scale: 1, knock: 0, dead: false,
    shield: 0, flash: 0, phase: 0, hp: 1, sequence: ['A','B','C'], seqIndex: 1 });
  const seqHit = h.hitTestAt(120, 200);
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

  console.log('== 曲线追踪子弹 ==');
  let c1 = newEngine();
  c1.enemies = [mkEnemy('9', c1.player.x + 140, c1.player.y - 260)];
  c1._shootTimer = 0;
  c1._update(0.016);
  ok('自动射击生成子弹', c1.bullets.length > 0);
  ok('子弹锁定最近目标', c1.bullets[0].target === c1.enemies[0]);
  const b0 = c1.bullets[0];
  for (let i = 0; i < 12; i++) c1._update(0.016);
  ok('子弹向目标横向偏移（走曲线）', b0.x > c1.player.x + 1);
  ok('子弹沿曲线爬升', b0.y < c1.player.y - 10);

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
    mkEnemy('7', s1.player.x - 220, 80, { sequence: ['7', '1'], seqIndex: 1, wrongShield: 0 }),
    mkEnemy('8', s1.player.x + 20, s1.player.y - 70, { sequence: ['8', '2'], seqIndex: 1, wrongShield: 0 })
  ];
  s1.typeChar('Z');
  const far = s1.enemies[0], nearSeq = s1.enemies[1];
  ok('最近序列怪被重置', nearSeq.seqIndex === 0 && nearSeq.wrongShield === 1);
  ok('较远序列怪不受牵连', far.seqIndex === 1 && far.wrongShield === 0);

  console.log('== 难度传字符串也不产生 NaN ==');
  let s2 = newEngine();
  s2.start({ difficulty: 'easy', charPool: ['1'], mode: 'level' });
  ok('字符串难度被归一化为对象', s2.difficulty && s2.difficulty.maxMiss === 5);
  ok('容错不是 NaN', !isNaN(s2.maxMiss));
  s2._afterKill(1, false, '1');
  ok('击杀后分数是数字', typeof s2.score === 'number' && !isNaN(s2.score));

} catch (err) {
  fail++;
  console.log('EXCEPTION: ' + err.message + '\n' + err.stack);
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
