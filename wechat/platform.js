/**
 * 字弹突击 - 微信小游戏平台适配
 * 广告：微信流量主激励视频 / 插屏 / banner
 * 上线前：把 AD_SLOTS 里的 adunit-xxx 换成流量主后台申请的真实广告位 ID。
 * 来源：微信小游戏广告组件公开文档
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike;

  function createWechatPlatform() {
    var wx = global.wx || {};

    // 激励视频实例缓存（每个广告位一个）
    var rewardedCache = {};

    function getRewarded(adUnitId) {
      if (!adUnitId || !wx.createRewardedVideoAd) return null;
      if (rewardedCache[adUnitId]) return rewardedCache[adUnitId];
      try {
        var ad = wx.createRewardedVideoAd({ adUnitId: adUnitId });
        rewardedCache[adUnitId] = ad;
        return ad;
      } catch (e) { return null; }
    }

    var platform = {
      name: 'wechat',
      isMobile: true,
      storage: {
        getStorageSync: function (k) { return wx.getStorageSync ? wx.getStorageSync(k) : null; },
        setStorageSync: function (k, v) { wx.setStorageSync && wx.setStorageSync(k, v); },
        removeStorageSync: function (k) { wx.removeStorageSync && wx.removeStorageSync(k); }
      },
      vibrate: function (ms) { wx.vibrateShort && wx.vibrateShort({ type: 'light' }); },
      showRewarded: function (adUnitId, scene) {
        return new Promise(function (resolve) {
          var ad = getRewarded(adUnitId);
          if (!ad) {
            // 开发模式：无广告位时模拟看完
            if (global.confirm) resolve(global.confirm('【微信开发模式】模拟看完广告（' + scene + '）'));
            else resolve(false);
            return;
          }
          var onClose = function (res) {
            ad.offClose(onClose);
            // isEnded=true 表示完整看完，才发奖励
            resolve(res && res.isEnded);
          };
          ad.onClose(onClose);
          ad.show().catch(function () {
            ad.load().then(function () { return ad.show(); }).catch(function () { resolve(false); });
          });
        });
      },
      showInterstitial: function (adUnitId) {
        if (!adUnitId || !wx.createInterstitialAd) return;
        try {
          var ad = wx.createInterstitialAd({ adUnitId: adUnitId });
          ad.show().catch(function () { ad.load().then(function () { ad.show(); }).catch(function () {}); });
        } catch (e) {}
      },
      showBanner: function (adUnitId) {
        if (!adUnitId || !wx.createBannerAd) return;
        try {
          if (platform._banner) { platform._banner.show(); return; }
          var sys = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {};
          var ad = wx.createBannerAd({
            adUnitId: adUnitId,
            style: { left: 0, top: sys.windowHeight - 100, width: sys.windowWidth }
          });
          ad.show().catch(function () {});
          platform._banner = ad;
        } catch (e) {}
      },
      hideBanner: function () { if (platform._banner) { platform._banner.hide(); } },
      share: function (opts) {
        wx.shareAppMessage && wx.shareAppMessage({
          title: opts.title || '字弹突击 - 来比比谁的连击高！',
          query: opts.query || ''
        });
      },
      getLaunchOptions: function () { return wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : {}; },
      login: function () {
        return new Promise(function (resolve) {
          wx.login ? wx.login({ success: resolve, fail: function () { resolve(null); } }) : resolve(null);
        });
      }
    };
    return platform;
  }

  TS.createWechatPlatform = createWechatPlatform;
})(typeof GameGlobal !== 'undefined' ? GameGlobal : this);
