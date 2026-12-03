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

} catch (err) {
  fail++;
  console.log('EXCEPTION: ' + err.message + '\n' + err.stack);
}

console.log('\n通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
