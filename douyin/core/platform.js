/**
 * 字弹突击 - 平台适配抽象层
 * 定义统一接口：广告、震动、登录、分享、存储。
 * 各平台入口注入具体的 platform 对象，游戏核心只认这套接口。
 * 设计来源：文档/游戏策划案.md 第七节（广告变现）与第九节（架构）
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});

  /**
   * 平台接口约定（各平台必须实现）：
   * {
   *   name: 'web' | 'wechat' | 'douyin' | 'taptap',
   *   isMobile: boolean,
   *   storage: { getStorageSync, setStorageSync, removeStorageSync },
   *   vibrate(duration): void,
   *   // 广告：返回 Promise<boolean>，true 表示玩家完整看完
   *   showRewarded(adUnitId, scene): Promise<boolean>,
   *   showInterstitial(adUnitId): void,
   *   showBanner(adUnitId): void,
   *   hideBanner(): void,
   *   share(options): void,
   *   getLaunchOptions(): object
   * }
   */

  // 默认广告场景 -> 各平台广告位 ID 的映射（占位，上线前填真实 ID）
  var AD_SLOTS = {
    revive:    { web: 'web-revive', wechat: 'adunit-revive', douyin: 'adunit-revive', taptap: 'tap-revive' },
    double:    { web: 'web-double', wechat: 'adunit-double', douyin: 'adunit-double', taptap: 'tap-double' },
    reward:    { web: 'web-reward', wechat: 'adunit-reward', douyin: 'adunit-reward', taptap: 'tap-reward' },
    extraTime: { web: 'web-extra', wechat: 'adunit-extra', douyin: 'adunit-extra', taptap: 'tap-extra' },
    stamina:   { web: 'web-stamina', wechat: 'adunit-stamina', douyin: 'adunit-stamina', taptap: 'tap-stamina' },
    hatch:     { web: 'web-hatch', wechat: 'adunit-hatch', douyin: 'adunit-hatch', taptap: 'tap-hatch' },
    spin:      { web: 'web-spin', wechat: 'adunit-spin', douyin: 'adunit-spin', taptap: 'tap-spin' },
    refund:    { web: 'web-refund', wechat: 'adunit-refund', douyin: 'adunit-refund', taptap: 'tap-refund' },
    interstitial: { web: '', wechat: 'adunit-inter', douyin: 'adunit-inter', taptap: 'tap-inter' },
    banner:    { web: '', wechat: 'adunit-banner', douyin: 'adunit-banner', taptap: 'tap-banner' }
  };

  // Web 端默认实现（无广告 SDK，提示开发者模式）
  function createWebPlatform() {
    var isMobile = /Mobile|Android|iPhone|iPad/i.test(global.navigator ? global.navigator.userAgent : '');
    return {
      name: 'web',
      isMobile: isMobile,
      storage: null, // 用 localStorage
      vibrate: function () { /* 网页端无震动 */ },
      showRewarded: function (id, scene) {
        return new Promise(function (resolve) {
          // 开发模式：直接模拟看完广告，方便测试。上线前替换为真实 SDK。
          if (global.confirm && global.confirm('【开发模式】模拟观看激励视频（' + scene + '）\n点确定=看完，点取消=放弃')) {
            resolve(true);
          } else resolve(false);
        });
      },
      showInterstitial: function () { /* 开发模式不弹插屏 */ },
      showBanner: function () { /* 开发模式不显示 banner */ },
      hideBanner: function () {},
      share: function () { if (global.alert) global.alert('分享功能请在微信/抖音等平台使用'); },
      getLaunchOptions: function () { return {}; }
    };
  }

  // 广告位 ID 查询
  function adId(scene, platformName) {
    var slot = AD_SLOTS[scene];
    if (!slot) return '';
    return slot[platformName] || slot.web || '';
  }

  TS.Platform = {
    AD_SLOTS: AD_SLOTS,
    adId: adId,
    createWebPlatform: createWebPlatform
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
