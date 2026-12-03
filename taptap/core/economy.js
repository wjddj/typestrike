/**
 * 字弹突击 - 经济系统（体力 / 金币 / 签到 / 转盘 / 广告计数）
 * 纯逻辑，存档结构由调用方提供，所有方法返回 { ok, ... } 便于 UI 反馈。
 * 设计来源：文档/扩展策划案与数值设计.md 第四/五/六/十三节
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var D = TS.data;

  function now() { return Date.now(); }
  function todaySeed() {
    var d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  // 确保存档有经济相关字段（幂等）
  function ensure(p) {
    p.coins = typeof p.coins === 'number' ? p.coins : 0;
    p.doubleCards = p.doubleCards || 0;
    p.stamina = typeof p.stamina === 'number' ? p.stamina : D.STAMINA.baseMax;
    p.staminaTs = p.staminaTs || now();
    p.adCounts = p.adCounts || {};
    p.spinPity = p.spinPity || 0;
    p.signinDay = p.signinDay || 0;
    p.dailyCounter = p.dailyCounter || {};
    // 每日刷新：广告次数、扫荡次数、抽奖券
    if (p.adCounts._date !== todaySeed()) {
      p.adCounts = { _date: todaySeed() };
    }
    if (p.dailyCounter._date !== todaySeed()) {
      // 每天基础 1 张免费抽奖券（保留原有免费单抽体验）
      p.dailyCounter = { _date: todaySeed(), sweepUsed: 0, spinTickets: 1 };
    }
    if (typeof p.dailyCounter.sweepUsed !== 'number') p.dailyCounter.sweepUsed = 0;
    if (typeof p.dailyCounter.spinTickets !== 'number') p.dailyCounter.spinTickets = 1;
    // 老存档体力上限 20 → 50 的一次性补偿：补满，避免开屏显示 20/50
    if (!p.staminaMigrated) {
      p.stamina = staminaMax(p);
      p.staminaTs = now();
      p.staminaMigrated = true;
    }
    return p;
  }

  // 体力上限：每 10 级 +1，封顶 60
  function staminaMax(p) {
    var lv = (p.playerStats && p.playerStats.level) || 1;
    return Math.min(D.STAMINA.hardCap, D.STAMINA.baseMax + Math.floor(lv / 10));
  }

  // ---------- 扫荡（用户要求：已通关关卡一键扫荡，每天基础 3 次，广告 +1，最多 5 次） ----------
  function sweepLimit(p) {
    ensure(p);
    var adBonus = (p.adCounts.sweep || 0) * D.SWEEP.adPerChance;
    return Math.min(D.SWEEP.dailyBase + D.SWEEP.adDailyMax, D.SWEEP.dailyBase + adBonus);
  }
  function sweepLeft(p) {
    ensure(p);
    return Math.max(0, sweepLimit(p) - (p.dailyCounter.sweepUsed || 0));
  }
  function sweepEligible(p, chapterId, levelIndex) {
    ensure(p);
    var key = chapterId + '-' + levelIndex;
    return !!((p.stars || {})[key]); // 通关过（有星）才能扫荡
  }
  function sweepReward(difficulty, stars) {
    difficulty = difficulty || 'easy';
    var coinBase = { easy: 30, normal: 60, hard: 120 }[difficulty] || 30;
    var expBase = (D.GROWTH.expReward[difficulty] || 20);
    var s = D.SWEEP.rewardScale;
    // 星级加成：每星 +10%
    var starMul = 1 + Math.max(0, Math.min(3, stars || 1)) * 0.1;
    return {
      coins: Math.round(coinBase * s * starMul),
      exp: Math.round(expBase * s * starMul)
    };
  }
  // 执行一次扫荡：检查次数与体力，扣体力发奖励
  function doSweep(p, chapterId, levelIndex, difficulty) {
    ensure(p);
    if (!sweepEligible(p, chapterId, levelIndex)) return { ok: false, reason: 'not_cleared' };
    if (sweepLeft(p) <= 0) return { ok: false, reason: 'sweep_limit' };
    var cost = D.STAMINA.cost.sweep;
    var paid = consume(p, cost);
    if (!paid.ok) return { ok: false, reason: 'no_stamina' };
    p.dailyCounter.sweepUsed++;
    var stars = (p.stars || {})[chapterId + '-' + levelIndex] || 1;
    var reward = sweepReward(difficulty, stars);
    addCoins(p, reward.coins);
    return { ok: true, cost: cost, coins: reward.coins, exp: reward.exp,
             left: sweepLeft(p), stamina: p.stamina };
  }
  // 看广告增加扫荡机会（每天最多 2 次）
  function watchSweep(p) {
    ensure(p);
    if (!adAvailable(p, 'sweep')) return { ok: false, reason: 'ad_limit' };
    adMark(p, 'sweep');
    return { ok: true, left: sweepLeft(p) };
  }

  // ---------- 抽奖机会（用户要求：看广告 +1 次，每天最多 5 次） ----------
  function spinTickets(p) {
    ensure(p);
    return p.dailyCounter.spinTickets || 0;
  }
  function watchSpinChance(p) {
    ensure(p);
    if (!adAvailable(p, 'spin')) return { ok: false, reason: 'ad_limit' };
    adMark(p, 'spin');
    p.dailyCounter.spinTickets++;
    return { ok: true, tickets: p.dailyCounter.spinTickets };
  }
  function useSpinTicket(p) {
    ensure(p);
    if (p.dailyCounter.spinTickets <= 0) return { ok: false, reason: 'no_ticket' };
    p.dailyCounter.spinTickets--;
    return { ok: true, tickets: p.dailyCounter.spinTickets };
  }

  // 按时间恢复体力（读档和进菜单时调用）
  function recover(p) {
    ensure(p);
    var t = now();
    var elapsed = t - (p.staminaTs || t);
    var gain = Math.floor(elapsed / D.STAMINA.recoverMs);
    if (gain > 0) {
      var max = staminaMax(p);
      var before = p.stamina;
      p.stamina = Math.min(max, p.stamina + gain);
      // 只推进实际消耗的时间，满体力时不累积溢出
      if (p.stamina < max) p.staminaTs += gain * D.STAMINA.recoverMs;
      else p.staminaTs = t;
      return { ok: true, gain: p.stamina - before, stamina: p.stamina };
    }
    return { ok: false, gain: 0, stamina: p.stamina };
  }

  // 距离下一点体力的毫秒数（UI 倒计时用）
  function nextRecoveryMs(p) {
    ensure(p);
    var max = staminaMax(p);
    if (p.stamina >= max) return 0;
    var elapsed = now() - (p.staminaTs || now());
    return Math.max(0, D.STAMINA.recoverMs - (elapsed % D.STAMINA.recoverMs));
  }

  function canConsume(p, cost) {
    recover(p);
    return p.stamina >= cost;
  }

  function consume(p, cost) {
    recover(p);
    if (p.stamina < cost) return { ok: false, reason: 'no_stamina', stamina: p.stamina };
    p.stamina -= cost;
    if (p.stamina < staminaMax(p) && !p._staminaTsSet) {
      // 扣体力时若之前是满的，重置计时锚点
      p.staminaTs = now();
    }
    return { ok: true, stamina: p.stamina };
  }

  function addStamina(p, amount) {
    ensure(p);
    var max = staminaMax(p);
    var before = p.stamina;
    p.stamina = Math.min(max, p.stamina + amount);
    if (before < max && p.stamina < max) p.staminaTs = p.staminaTs || now();
    return { ok: true, gain: p.stamina - before, stamina: p.stamina };
  }

  function addCoins(p, amount) {
    ensure(p);
    p.coins = Math.max(0, p.coins + amount);
    return { ok: true, coins: p.coins };
  }

  // 广告次数：返回是否还能看
  function adAvailable(p, scene) {
    ensure(p);
    var limit = D.AD_DAILY[scene] || 0;
    return (p.adCounts[scene] || 0) < limit;
  }
  function adMark(p, scene) {
    ensure(p);
    p.adCounts[scene] = (p.adCounts[scene] || 0) + 1;
    return p.adCounts[scene];
  }

  // 看广告加体力
  function watchStamina(p) {
    if (!adAvailable(p, 'stamina')) return { ok: false, reason: 'ad_limit' };
    var max = staminaMax(p);
    if (p.stamina >= max) return { ok: false, reason: 'stamina_full' };
    adMark(p, 'stamina');
    return addStamina(p, D.STAMINA.ad.gain);
  }

  // 签到：day 循环 1..7
  function signin(p, doubled) {
    ensure(p);
    var key = 'sign_' + todaySeed();
    if (p.achievements && p.achievements[key]) return { ok: false, reason: 'already' };
    var day = (p.signinDay % 7) + 1; // 1..7
    var reward = D.SIGNIN[day - 1];
    p.signinDay = day;
    p.achievements = p.achievements || {};
    p.achievements[key] = true;
    var mul = doubled ? 2 : 1;
    addStamina(p, reward.stamina * (doubled ? 1 : 1)); // 体力不翻倍，防溢出过快
    addCoins(p, reward.coins * mul);
    var items = [];
    if (reward.item) {
      items.push(reward.item);
      if (reward.item.indexOf('egg:') === 0) {
        p.eggs = p.eggs || [];
        p.eggs.push({ tier: reward.item.split(':')[1], start: now() });
      } else if (reward.item === 'skillBook') {
        p.skillBooks = (p.skillBooks || 0) + 1;
      }
    }
    return { ok: true, day: day, coins: reward.coins * mul, stamina: reward.stamina, items: items };
  }

  // 转盘单抽核心（不带扣费，供 10 连复用）
  function _roll(p, rnd) {
    rnd = rnd || Math.random;
    var w = D.SPIN.weights;
    var keys = Object.keys(w);
    var rates = keys.map(function (k) { return w[k]; });
    var idx = D.weightedIndex(rates, rnd);
    var kind = keys[idx];
    var result = { kind: kind };

    // 保底：累计 >= 50 抽未出金，第 51 抽出金（这里简化为强制提升品质）
    var forceGold = p.spinPity >= D.SPIN.pityAt;
    if (kind === 'equipment') {
      var ratesQ = D.DROP.normal.slice();
      var q;
      if (forceGold) {
        q = 4; p.spinPity = 0;
      } else {
        q = D.weightedIndex(ratesQ, rnd);
        if (q >= 4) p.spinPity = 0; else p.spinPity++;
      }
      result.quality = q;
      result.part = D.EQUIPMENT.parts[Math.floor(rnd() * D.EQUIPMENT.parts.length)];
    } else if (kind === 'egg') {
      var tiers = Object.keys(D.SPIN.eggTiers);
      var tierRates = tiers.map(function (t) { return D.SPIN.eggTiers[t]; });
      result.tier = tiers[D.weightedIndex(tierRates, rnd)];
    } else if (kind === 'doubleCard') {
      p.doubleCards = (p.doubleCards || 0) + 1;
    } else if (kind === 'coins') {
      var r = D.SPIN.coinsRange;
      result.amount = r[0] + Math.floor(rnd() * (r[1] - r[0] + 1));
      addCoins(p, result.amount);
    } else if (kind === 'stamina') {
      result.amount = D.STAMINA.ad.gain;
      addStamina(p, result.amount);
    }
    return result;
  }

  // 转盘：n=1 或 10
  function spin(p, n, rnd) {
    ensure(p);
    n = n === 10 ? 10 : 1;
    var cost = n === 10 ? D.SPIN.tenCost : D.SPIN.singleCost;
    if (p.coins < cost) return { ok: false, reason: 'no_coins', coins: p.coins };
    p.coins -= cost;
    var results = [];
    for (var i = 0; i < n; i++) results.push(_roll(p, rnd));

    // 10 连保底：至少一个蓝品及以上（装备或蛋）
    if (n === 10) {
      var hasGood = results.some(function (r) {
        return (r.kind === 'equipment' && r.quality >= 2) ||
               (r.kind === 'egg' && r.tier !== 'common');
      });
      if (!hasGood) {
        results[results.length - 1] = { kind: 'equipment', quality: 2, part: 'weapon' };
      }
    }

    // 把装备和蛋真正写入存档
    results.forEach(function (r) {
      if (r.kind === 'equipment') {
        p.equipment = p.equipment || [];
        p.equipment.push(newEquipment(r.quality, r.part, rnd));
      } else if (r.kind === 'egg') {
        p.eggs = p.eggs || [];
        p.eggs.push({ tier: r.tier, start: now() });
      }
    });
    return { ok: true, cost: cost, results: results, coins: p.coins };
  }

  // 生成一件装备（品质/部位已定）
  function newEquipment(qi, part, rnd) {
    rnd = rnd || Math.random;
    var q = D.QUALITY[qi];
    var poolMap = {
      weapon: D.EQUIPMENT.weaponSkills,
      armor: D.EQUIPMENT.armorSkills,
      trinket: D.EQUIPMENT.trinketSkills
    };
    var pool = poolMap[part] || poolMap.weapon;
    var skill = q.slots > 0 ? pool[Math.floor(rnd() * pool.length)] : null;
    return {
      id: 'eq_' + Math.floor(rnd() * 1e9).toString(36),
      q: qi, part: part,
      level: 1,
      skill: skill ? skill.id : null,
      atk: Math.round(D.GROWTH.statBase.atk * q.statMul * (part === 'weapon' ? 0.5 : 0.1)),
      def: Math.round(D.GROWTH.statBase.def * q.statMul * (part === 'armor' ? 0.5 : 0.1)),
      hp: Math.round(D.GROWTH.statBase.hp * q.statMul * (part === 'armor' ? 0.5 : 0.1)),
      crit: part === 'weapon' ? +(0.02 * q.statMul).toFixed(3) : 0,
      skillPower: part === 'trinket' ? +(0.1 * q.statMul).toFixed(2) : 0
    };
  }

  TS.Economy = {
    ensure: ensure, todaySeed: todaySeed,
    staminaMax: staminaMax, recover: recover, nextRecoveryMs: nextRecoveryMs,
    canConsume: canConsume, consume: consume, addStamina: addStamina,
    addCoins: addCoins, adAvailable: adAvailable, adMark: adMark,
    watchStamina: watchStamina, signin: signin, spin: spin,
    sweepLimit: sweepLimit, sweepLeft: sweepLeft, sweepEligible: sweepEligible,
    sweepReward: sweepReward, doSweep: doSweep, watchSweep: watchSweep,
    spinTickets: spinTickets, watchSpinChance: watchSpinChance, useSpinTicket: useSpinTicket,
    newEquipment: newEquipment, _roll: _roll
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
