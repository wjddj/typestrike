/**
 * 字弹突击 - 抖音小游戏平台适配
 * 广告：穿山甲/巨量引擎激励视频、插屏、banner（tt API）
 * 上线前：把广告位 ID 换成抖音开发者后台申请的真实 ID。
 * 来源：抖音小游戏广告组件公开文档
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike;

  function createDouyinPlatform() {
    var tt = global.tt || {};
    var rewardedCache = {};

    function getRewarded(adUnitId) {
      if (!adUnitId || !tt.createRewardedVideoAd) return null;
      if (rewardedCache[adUnitId]) return rewardedCache[adUnitId];
      try {
        var ad = tt.createRewardedVideoAd({ adUnitId: adUnitId });
        rewardedCache[adUnitId] = ad;
        return ad;
      } catch (e) { return null; }
    }

    var platform = {
      name: 'douyin',
      isMobile: true,
      storage: {
        getStorageSync: function (k) { return tt.getStorageSync ? tt.getStorageSync(k) : null; },
        setStorageSync: function (k, v) { tt.setStorageSync && tt.setStorageSync(k, v); },
        removeStorageSync: function (k) { tt.removeStorageSync && tt.removeStorageSync(k); }
      },
      vibrate: function (ms) { tt.vibrateShort && tt.vibrateShort({ type: 'light' }); },
      showRewarded: function (adUnitId, scene) {
        return new Promise(function (resolve) {
          var ad = getRewarded(adUnitId);
          if (!ad) {
            if (global.confirm) resolve(global.confirm('【抖音开发模式】模拟看完广告（' + scene + '）'));
            else resolve(false);
            return;
          }
          var onClose = function (res) {
            ad.offClose(onClose);
            resolve(res && res.isEnded);
          };
          ad.onClose(onClose);
          ad.show().catch(function () {
            ad.load().then(function () { return ad.show(); }).catch(function () { resolve(false); });
          });
        });
      },
      showInterstitial: function (adUnitId) {
        if (!adUnitId || !tt.createInterstitialAd) return;
        try {
          var ad = tt.createInterstitialAd({ adUnitId: adUnitId });
          ad.show().catch(function () { ad.load().then(function () { ad.show(); }).catch(function () {}); });
        } catch (e) {}
      },
      showBanner: function (adUnitId) {
        if (!adUnitId || !tt.createBannerAd) return;
        try {
          if (platform._banner) { platform._banner.show(); return; }
          var sys = tt.getSystemInfoSync ? tt.getSystemInfoSync() : {};
          var ad = tt.createBannerAd({
            adUnitId: adUnitId,
            style: { left: 0, top: sys.windowHeight - 100, width: sys.windowWidth }
          });
          ad.show().catch(function () {});
          platform._banner = ad;
        } catch (e) {}
      },
      hideBanner: function () { if (platform._banner) platform._banner.hide(); },
      share: function (opts) {
        tt.shareAppMessage && tt.shareAppMessage({
          title: opts.title || '字弹突击 - 来比比谁的连击高！',
          query: opts.query || ''
        });
      },
      getLaunchOptions: function () { return tt.getLaunchOptionsSync ? tt.getLaunchOptionsSync() : {}; }
    };
    return platform;
  }

  TS.createDouyinPlatform = createDouyinPlatform;
})(typeof GameGlobal !== 'undefined' ? GameGlobal : this);
