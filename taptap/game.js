/**
 * 字弹突击 - TapTap 小游戏入口
 * 加载顺序：核心 → 平台适配 → 小游戏UI → 启动
 */
require('./core/config.js');
require('./core/assets.js');
require('./core/data.js');
require('./core/economy.js');
require('./core/pet.js');
require('./core/growth.js');
require('./core/pronunciation.js');
require('./core/audio.js');
require('./core/pixelfx-bundle.js');
require('./core/pixelfx.js');
require('./core/pixel-art.js');
require('./core/engine.js');
require('./core/storage.js');
require('./core/platform.js');
require('./core/game.js');
require('./core/minigame-ui.js');
require('./platform.js');

var TS = GameGlobal.TypeStrike;
var platform = TS.createTapTapPlatform();
var canvas = tt.createCanvas();

// canvas 尺寸用逻辑像素的 2 倍提升清晰度
var sys = tt.getSystemInfoSync ? tt.getSystemInfoSync() : {};
var dpr = sys.pixelRatio || 2;
canvas.width = (sys.windowWidth || 375) * dpr;
canvas.height = (sys.windowHeight || 667) * dpr;

var app = new TS.MiniApp(canvas, platform, {
  onTouchStart: function (cb) { tt.onTouchStart(cb); },
  onTouchMove: function (cb) { tt.onTouchMove(cb); }
});
GameGlobal.app = app;
