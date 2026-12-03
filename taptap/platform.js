/**
 * 字弹突击 - TapTap 小游戏平台适配 + TapADN 广告
 * TapTap 小游戏广告通过 tapAd / ttf 提供的 API，具体以 TapTap 开发者文档为准。
 * 这里做成"优先 TapADN，回退通用"的兼容写法，上线前按实测 API 调整。
 * 来源：TapTap 开发者平台 TapADN 公开文档（接入前请以最新版为准复核）
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike;

  function createTapTapPlatform() {
    var tap = global.tap || global.taptap || {};
    // TapTap 小游戏兼容 tt/wx 风格 API，取可用者
    var api = tap.createRewardedVideoAd ? tap : (global.tt || global.wx || {});
    var rewardedCache = {};

    function getRewarded(id) {
      if (!id || !api.createRewardedVideoAd) return null;
      if (rewardedCache[id]) return rewardedCache[id];
      try {
        var ad = api.createRewardedVideoAd({ adUnitId: id });
        rewardedCache[id] = ad;
        return ad;
      } catch (e) { return null; }
    }

    var platform = {
      name: 'taptap',
      isMobile: true,
      storage: {
        getStorageSync: function (k) { return api.getStorageSync ? api.getStorageSync(k) : null; },
        setStorageSync: function (k, v) { api.setStorageSync && api.setStorageSync(k, v); },
        removeStorageSync: function (k) { api.removeStorageSync && api.removeStorageSync(k); }
      },
      vibrate: function () { api.vibrateShort && api.vibrateShort({ type: 'light' }); },
      showRewarded: function (id, scene) {
        return new Promise(function (resolve) {
          var ad = getRewarded(id);
          if (!ad) {
            if (global.confirm) resolve(global.confirm('【TapTap 开发模式】模拟看完广告（' + scene + '）'));
            else resolve(false);
            return;
          }
          var onClose = function (res) { ad.offClose(onClose); resolve(res && res.isEnded); };
          ad.onClose(onClose);
          ad.show().catch(function () {
            ad.load().then(function () { return ad.show(); }).catch(function () { resolve(false); });
          });
        });
      },
      showInterstitial: function (id) {
        if (!id || !api.createInterstitialAd) return;
        try { api.createInterstitialAd({ adUnitId: id }).show().catch(function () {}); } catch (e) {}
      },
      showBanner: function (id) {
        if (!id || !api.createBannerAd) return;
        try {
          if (platform._banner) { platform._banner.show(); return; }
          var sys = api.getSystemInfoSync ? api.getSystemInfoSync() : {};
          platform._banner = api.createBannerAd({
            adUnitId: id,
            style: { left: 0, top: (sys.windowHeight || 800) - 100, width: sys.windowWidth || 480 }
          });
          platform._banner.show().catch(function () {});
        } catch (e) {}
      },
      hideBanner: function () { if (platform._banner) platform._banner.hide(); },
      share: function (opts) {
        (api.shareAppMessage || function () {})(opts || { title: '字弹突击 - 来比连击！' });
      },
      getLaunchOptions: function () {
        return (api.getLaunchOptionsSync ? api.getLaunchOptionsSync() : {});
      }
    };
    return platform;
  }

  TS.createTapTapPlatform = createTapTapPlatform;
})(typeof GameGlobal !== 'undefined' ? GameGlobal : this);
