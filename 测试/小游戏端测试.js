/**
 * 小游戏端逻辑测试：用 Node 模拟 GameGlobal + wx API，验证三端入口与核心玩法。
 * 运行：node 测试/小游戏端测试.js
 * 来源：2026-12-03 本次任务
 */
'use strict';
const path = require('path');
const vm = require('vm');

// 模拟 canvas + 2D context
function makeCtx() {
  const noop = () => {};
  return {
    createLinearGradient: () => ({ addColorStop: noop }),
    beginPath: noop, arc: noop, arcTo: noop, moveTo: noop, lineTo: noop,
    closePath: noop, fill: noop, stroke: noop, fillRect: noop, strokeRect: noop,
    fillText: noop, save: noop, restore: noop, translate: noop, setTransform: noop,
    clip: noop, rect: noop, setLineDash: noop, clearRect: noop, scale: noop,
    measureText: () => ({ width: 20 }),
    set fillStyle(v) {}, set strokeStyle(v) {}, set font(v) {}, set lineWidth(v) {},
    set textAlign(v) {}, set textBaseline(v) {}, set globalAlpha(v) {},
    set shadowColor(v) {}, set shadowBlur(v) {}
  };
}
function makeCanvas() {
  return {
    width: 750, height: 1334,
    getContext: () => makeCtx(),
    addEventListener: () => {},
    getBoundingClientRect: () => ({ width: 375, height: 667, left: 0, top: 0 })
  };
}

// 模拟小游戏全局环境
function makeEnv(apiName) {
  const storage = {};
  const api = {
    createCanvas: () => makeCanvas(),
    getSystemInfoSync: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2 }),
    getStorageSync: (k) => storage[k],
    setStorageSync: (k, v) => { storage[k] = v; },
    removeStorageSync: (k) => { delete storage[k]; },
    vibrateShort: () => {},
    onTouchStart: () => {}, onTouchMove: () => {},
    createRewardedVideoAd: () => ({ onClose: () => {}, offClose: () => {}, show: () => Promise.reject(), load: () => Promise.reject() }),
    getLaunchOptionsSync: () => ({})
  };
  const sandbox = {
    console,
    Math, JSON, Date, Object, Array, String, Number, Promise, setTimeout, clearTimeout,
    performance: { now: () => Date.now() },
    requestAnimationFrame: () => 0, // 不真正循环
    devicePixelRatio: 2,
    confirm: () => true
  };
  sandbox.GameGlobal = sandbox;
  sandbox[apiName] = api;
  sandbox.globalThis = sandbox;
  return sandbox;
}

// CommonJS require shim（小游戏用 require，Node 沙箱里手动注入）
function loadFile(sandbox, file) {
  const code = require('fs').readFileSync(file, 'utf-8');
  vm.createContext(sandbox);
  try {
    vm.runInContext(code, sandbox, { filename: file });
    return { ok: true };
  } catch (e) {
    return { ok: false, err: e.message };
  }
}

function testPlatform(dir, apiName, createFn) {
  const sandbox = makeEnv(apiName);
  const coreDir = path.join(__dirname, '..', dir, 'core');
  const files = ['config.js', 'assets.js', 'data.js', 'economy.js', 'pet.js', 'growth.js',
    'pronunciation.js', 'audio.js', 'engine.js', 'storage.js', 'platform.js',
    'game.js', 'minigame-ui.js'];
  for (const f of files) {
    const r = loadFile(sandbox, path.join(coreDir, f));
    if (!r.ok) return { platform: dir, ok: false, stage: f, err: r.err };
  }
  const pfFile = path.join(__dirname, '..', dir, 'platform.js');
  let r = loadFile(sandbox, pfFile);
  if (!r.ok) return { platform: dir, ok: false, stage: 'platform.js', err: r.err };

  // 实例化平台 + MiniApp
  try {
    const TS = sandbox.TypeStrike;
    const platform = TS[createFn]();
    const app = new TS.MiniApp(makeCanvas(), platform, {
      onTouchStart: () => {}, onTouchMove: () => {}
    });
    // v7：读音默认关闭，右上角开关可翻转并写回存档
    const v7 = { speakDefault: app.profile.speakEnabled };
    app._toggleSpeak(); v7.speakAfterOn = app.profile.speakEnabled;
    app._toggleSpeak(); v7.speakAfterOff = app.profile.speakEnabled;
    // 测打字必杀
    app.engine.start({ difficulty: TS.config.DIFFICULTY.easy,
      charPool: TS.config.CHAR_SETS.digit, mode: 'level', speakEnabled: false });
    v7.engineSpeak = app.engine.pronunciation.enabled;
    app.engine._spawnEnemy(); app.engine._spawnEnemy();
    // v5 交战线：把怪挪到线下才能被字符必杀
    app.engine.enemies.forEach(e => { e.text = '5'; e.y = app.engine.engageY + 80; });
    app.engine.typeChar('5');
    // v6：关卡卡片页（纯 Canvas 绘制）必须能渲染且点亮规则正确
    const ctx = app.ctx;
    app.profile.stars = {};
    app.selChapter = 1;
    let levelsErr = null;
    try {
      app.buttons = [];
      app._drawLevels(ctx, app.canvas.width, app.canvas.height);
      if (!app.buttons.length) throw new Error('关卡卡片没有生成命中区');
    } catch (e) { levelsErr = e.message; }
    const chain = {
      lv0: app._levelUnlocked(1, 0),
      lv1Before: app._levelUnlocked(1, 1),
      ch2Before: app._chapterUnlocked(2)
    };
    app.profile.stars['1-0'] = 3;
    chain.lv1After = app._levelUnlocked(1, 1);
    app.profile.stars['1-4'] = 1;
    chain.ch2After = app._chapterUnlocked(2);

    // v7：通关关卡有扫荡命中区；五张卡各有一个读音开关
    app.profile.stars = { '1-0': 3 };
    app.buttons = [];
    app._drawLevels(ctx, app.canvas.width, app.canvas.height);
    v7.soundBtns = app.buttons.filter(b => b.action && b.action.toString().includes('_toggleSpeak')).length;
    v7.sweepBtns = app.buttons.filter(b => b.action && b.action.toString().includes('_sweepLevel')).length;
    app.profile.stars = {};
    v7.ok = v7.speakDefault === false && v7.speakAfterOn === true &&
      v7.speakAfterOff === false && v7.engineSpeak === false &&
      v7.soundBtns === 5 && v7.sweepBtns === 1;

    // v8：调试页可渲染且能改数值；出战宠进入引擎；HUD 显示血/防/射速
    const v8 = {};
    app.buttons = [];
    app._drawDebug(ctx, app.canvas.width, app.canvas.height);
    v8.debugFields = app._debugFields().length;
    v8.debugBtns = app.buttons.length;
    app.buttons = [];
    app._drawMenu(ctx, app.canvas.width, app.canvas.height);
    v8.menuDebugBtns = app.buttons.filter(b => b.action && b.action.toString().includes("'debug'")).length;
    app.profile.activePets = ['p1'];
    app.profile.pets = [{ id: 'p1', q: 3, level: 5, stats: { atk: 12 } }];
    v8.battlePets = app._battlePets().length;
    app.engine.start({ difficulty: TS.config.DIFFICULTY.easy, battlePets: app._battlePets() });
    v8.enginePets = app.engine.battlePets.length;
    v8.metrics = { hp: app.engine.metrics.hp, def: app.engine.metrics.def, damage: app.engine.metrics.damage };
    v8.ok = v8.debugFields === 8 && v8.debugBtns >= 17 && v8.menuDebugBtns === 1 &&
      v8.battlePets === 1 && v8.enginePets === 1 &&
      v8.metrics.hp > 0 && v8.metrics.def >= 0 && v8.metrics.damage > 0;

    // v15：结算动态总结 + 下一关按钮 + 攻击能力解锁（小游戏端）
    const v15 = {};
    app.selChapter = 1; app.selLevel = 4;
    v15.next = app._nextLevelInfo();
    app.lastResult = { win: true, mode: 'level', difficulty: 'easy', score: 240,
      kills: 14, maxCombo: 12, missed: 0, elapsed: 22 };
    app.buttons = [];
    app._drawResult(app.ctx, app.canvas.width, app.canvas.height);
    v15.nextBtn = app.buttons.filter(b => /进入下一关/.test(b.label)).length;
    app.engine.start({ difficulty: TS.config.DIFFICULTY.easy, weaponEffect: { effect: 'seek' } });
    v15.gearHoming = app.engine.bulletHoming;
    v15.ok = v15.next && v15.next.chapterId === 2 && v15.next.levelIndex === 0 &&
      v15.nextBtn === 1 && v15.gearHoming === true;

    const result = {
      platform: dir, ok: !levelsErr && v7.ok && v8.ok && v15.ok,
      stage: levelsErr ? 'drawLevels' : (!v7.ok ? 'v7' : (!v8.ok ? 'v8' : undefined)),
      err: levelsErr || (!v7.ok ? JSON.stringify(v7) : (!v8.ok ? JSON.stringify(v8) : undefined)),
      levels: chain, v7, v8, v15,
      platformName: platform.name,
      score: app.engine.score,
      combo: app.engine.combo,
      kills: app.engine.kills,
      particles: app.engine.particles.length,
      lightning: app.engine.lightnings.length,
      chapters: TS.config.CHAPTERS.length,
      screen: app.screen
    };
    return result;
  } catch (e) {
    return { platform: dir, ok: false, stage: 'instantiate', err: e.message + '\n' + (e.stack || '').split('\n')[1] };
  }
}

const results = [
  testPlatform('wechat', 'wx', 'createWechatPlatform'),
  testPlatform('douyin', 'tt', 'createDouyinPlatform'),
  testPlatform('taptap', 'tt', 'createTapTapPlatform')
];
console.log(JSON.stringify(results, null, 2));
