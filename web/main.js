/**
 * 字弹突击 - 网页版入口
 * 可直接部署到 ddj123.top 的小游戏栏目。
 * 开发模式：广告用 confirm 模拟。上线前在 platform.js 的 createWebPlatform 中替换真实广告 SDK。
 */
(function () {
  'use strict';
  var TS = window.TypeStrike;
  var root = document.getElementById('ts-app');
  var canvas = document.getElementById('ts-canvas');

  var platform = TS.Platform.createWebPlatform();
  var app = new TS.GameApp({ platform: platform, root: root, canvas: canvas });
  window.typeStrikeApp = app; // 便于调试

  // 菜单分页（闯关/养成/福利）
  root.querySelectorAll('.ts-tab').forEach(function (tab) {
    tab.onclick = function () {
      root.querySelectorAll('.ts-tab').forEach(function (t) { t.classList.remove('active'); });
      root.querySelectorAll('.ts-tab-panel').forEach(function (pn) { pn.classList.remove('active'); });
      tab.classList.add('active');
      var panel = root.querySelector('.ts-tab-panel[data-panel="' + tab.dataset.tab + '"]');
      if (panel) panel.classList.add('active');
    };
  });

  // 菜单按钮
  document.getElementById('ts-play').onclick = function () { app.showScreen('levels'); };
  document.getElementById('ts-daily-btn').onclick = function () { app.showScreen('daily'); };
  document.getElementById('ts-endless-btn').onclick = function () { app.startEndless(); };
  document.getElementById('ts-tasks-btn').onclick = function () { app.showScreen('tasks'); };
  document.getElementById('ts-claim-all').onclick = function () {
    var claimable = app._claimableTasks();
    if (!claimable.length) return;
    // 逐个领取（看广告翻倍由玩家单独领取时选择，一键领取按基础奖励）
    claimable.slice().forEach(function (d) { app._claimTask(d.key, false); });
    app._toast('已一键领取 ' + claimable.length + ' 项任务奖励');
  };
  document.getElementById('ts-signin').onclick = function () { app.doSignin(); };
  document.getElementById('ts-pets-btn').onclick = function () { app.showScreen('pets'); };
  document.getElementById('ts-spin-btn').onclick = function () { app.showScreen('spin'); };
  document.getElementById('ts-gear-btn').onclick = function () { app.showScreen('gear'); };
  document.getElementById('ts-growth-btn').onclick = function () { app.showScreen('growth'); };
  document.getElementById('ts-stamina-btn').onclick = function () { app.watchStamina(); };

  // 发射模式切换（菜单）
  root.querySelectorAll('.ts-mode-btn').forEach(function (btn) {
    btn.onclick = function () {
      root.querySelectorAll('.ts-mode-btn').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      app.setFireMode(btn.dataset.mode);
    };
  });
  // 关卡内模式切换
  var modeToggle = document.getElementById('ts-mode-toggle');
  if (modeToggle) modeToggle.onclick = function () {
    app.setFireMode(app.fireMode === 'auto' ? 'input' : 'auto');
    modeToggle.textContent = app.fireMode === 'auto' ? '⇄ 切输入' : '⇄ 切自动';
  };

  // 返回按钮
  root.querySelectorAll('[data-goto]').forEach(function (btn) {
    btn.onclick = function () { app.showScreen(btn.dataset.goto); };
  });

  // 结算按钮
  document.getElementById('ts-next-level').onclick = function () { app.nextLevel(); };
  document.getElementById('ts-retry').onclick = function () { app.retry(); };
  document.getElementById('ts-double').onclick = function () { app.watchDouble(); };
  document.getElementById('ts-revive').onclick = function () { app.watchRevive(); };
  document.getElementById('ts-refund').onclick = function () { app.watchRefund(); };
  document.getElementById('ts-back-menu').onclick = function () { app.backToMenu(); };

  // 难度弹层取消
  document.getElementById('ts-diff-cancel').onclick = function () {
    document.getElementById('ts-difficulty').classList.remove('active');
  };

  // 暂停
  document.getElementById('ts-pause-btn').onclick = function () {
    if (app.engine.state === 'playing') {
      app.engine.pause();
      if (confirm('游戏已暂停，点击确定继续')) app.engine.resume();
      else app.backToMenu();
    }
  };

  // 首次交互恢复音频（移动端限制）
  document.addEventListener('pointerdown', function () { app.engine.audio.resume(); }, { once: true });

  // 窗口尺寸变化
  window.addEventListener('resize', function () { app.engine.resize(); });

  // 修复签到天数显示
  var origRenderMenu = app._renderMenu.bind(app);
  app._renderMenu = function () {
    origRenderMenu();
    var d = document.getElementById('ts-signin-days');
    if (d) d.textContent = app.profile.signinDays || 0;
  };

  // 难度按钮文案由配置生成，避免数值改了文案还写着旧数字
  document.querySelectorAll('.ts-diff-btn').forEach(function (btn) {
    var key = btn.dataset.diff;
    var d = TS.config.DIFFICULTY[key];
    if (!d) return;
    var speed = Math.round(TS.config.TUNING.baseFallSpeed * d.fallSpeed);
    var per = (d.spawnInterval / 1000).toFixed(2);
    btn.innerHTML = '<span class="ts-diff-name">' + d.label + '</span>' +
      '<span class="ts-diff-meta">' + speed + 'px/s · 每 ' + per + 's 一只 · 容错 ' + d.maxMiss +
      ' · 分数 ×' + d.scoreMul + '</span>';
    btn.title = '要求玩家每秒约 ' + d.keyRate + ' 键，同屏最多 ' + d.maxOnScreen + ' 只，单字关卡的反应时间约 ' +
      ((TS.config.TUNING.killZoneRatio - TS.config.TUNING.engageRatio) * 800 / speed).toFixed(1) + ' 秒';
  });

  app.showScreen('menu');
})();
