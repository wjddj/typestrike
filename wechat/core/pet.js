/**
 * 字弹突击 - 宠物系统（孵化 / 品质 / 合成 / 食物 / 技能 / 出战）
 * 纯逻辑，所有随机可通过 rnd 注入做确定性测试。
 * 设计来源：文档/扩展策划案与数值设计.md 第九节
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var D = TS.data;

  function now() { return Date.now(); }

  function ensure(p) {
    p.pets = p.pets || [];
    p.eggs = p.eggs || [];
    p.food = typeof p.food === 'number' ? p.food : 0;
    p.skillBooks = p.skillBooks || 0;
    p.activePets = p.activePets || [];
    return p;
  }

  // ---------- 蛋与孵化 ----------
  function addEgg(p, tier) {
    ensure(p);
    if (!D.EGGS[tier]) return { ok: false, reason: 'bad_tier' };
    p.eggs.push({ id: 'egg_' + Math.floor(now() % 1e9).toString(36), tier: tier, start: now() });
    return { ok: true, eggs: p.eggs.length };
  }

  function eggReady(p, egg) {
    var need = D.EGGS[egg.tier].hours * 3600 * 1000;
    return now() - egg.start >= need;
  }

  function eggRemainMs(p, egg) {
    var need = D.EGGS[egg.tier].hours * 3600 * 1000;
    return Math.max(0, need - (now() - egg.start));
  }

  // 看广告加速：减少 30 分钟，或剩余时间的 20%，取大者
  function hatchSpeedup(p, eggIdx) {
    ensure(p);
    var egg = p.eggs[eggIdx];
    if (!egg) return { ok: false, reason: 'no_egg' };
    if (eggReady(p, egg)) return { ok: false, reason: 'ready' };
    var remain = eggRemainMs(p, egg);
    var cut = Math.max(30 * 60 * 1000, Math.floor(remain * 0.2));
    // 剩余时间 = 总时长 - (now - start)，所以要「缩短」必须把 start 往前推，
    // v2 这里写成 += 反而把孵化时间拉长了，v6 修正
    egg.start -= cut;
    return { ok: true, cutMs: cut, remainMs: eggRemainMs(p, egg) };
  }

  // ---------- 金币加速（v6 用户要求：用金币缩短孵化时间）----------
  // 按「还要等多少分钟」计价，符合直觉也方便调试；
  // mode = 'half' 砍掉一半剩余时间 / 'all' 立即完成
  function coinCutMs(p, egg, mode) {
    var remain = eggRemainMs(p, egg);
    if (mode === 'all') return remain;
    return Math.max(60000, Math.floor(remain / 2)); // 至少砍 1 分钟，避免剩余很少时白扣钱
  }

  function coinCost(p, egg, cutMs) {
    var cfg = D.EGGS[egg.tier] || {};
    var rate = cfg.coinPerMin || 2;
    return Math.max(1, Math.ceil((cutMs / 60000) * rate));
  }

  // 报价：不扣钱，只告诉 UI「这次要花多少、能砍多久」
  function hatchCoinQuote(p, eggIdx, mode) {
    ensure(p);
    var egg = p.eggs[eggIdx];
    if (!egg) return { ok: false, reason: 'no_egg' };
    if (eggReady(p, egg)) return { ok: false, reason: 'ready' };
    var cut = coinCutMs(p, egg, mode);
    var cost = coinCost(p, egg, cut);
    return {
      ok: true, cost: cost, cutMs: cut, mode: mode || 'half',
      remainMs: eggRemainMs(p, egg),
      affordable: (p.coins || 0) >= cost
    };
  }

  // 真正扣金币并缩短时间
  function hatchSpeedupCoins(p, eggIdx, mode) {
    var q = hatchCoinQuote(p, eggIdx, mode);
    if (!q.ok) return q;
    if (!q.affordable) return { ok: false, reason: 'no_coin', cost: q.cost, coins: p.coins || 0 };
    p.coins = (p.coins || 0) - q.cost;
    var egg = p.eggs[eggIdx];
    egg.start -= q.cutMs;   // 往前推 = 剩余时间变少（与 hatchSpeedup 同向）
    q.remainMs = eggRemainMs(p, egg);
    q.ready = q.remainMs <= 0;
    q.coins = p.coins;
    return q;
  }

  // 生成随机技能列表（按品质槽位数）
  function rollSkills(qi, rnd) {
    rnd = rnd || Math.random;
    var slots = D.QUALITY[qi].petSlots;
    var list = [];
    for (var i = 0; i < slots; i++) {
      list.push(D.SKILLS[Math.floor(rnd() * D.SKILLS.length)].id);
    }
    return list;
  }

  // 孵化：按蛋档概率抽品质，生成宠物
  function hatch(p, eggIdx, rnd) {
    ensure(p);
    var egg = p.eggs[eggIdx];
    if (!egg) return { ok: false, reason: 'no_egg' };
    if (!eggReady(p, egg)) return { ok: false, reason: 'not_ready', remainMs: eggRemainMs(p, egg) };
    var cfg = D.EGGS[egg.tier];
    var qi = D.weightedIndex(cfg.rates, rnd);
    p.eggs.splice(eggIdx, 1);
    var pet = {
      id: 'pet_' + Math.floor((rnd ? rnd() * 1e9 : now()) % 1e9).toString(36),
      q: qi, level: 1, exp: 0, points: 0,
      stats: { atk: 0, def: 0, hp: 0, crit: 0, skill: 0 },
      skills: rollSkills(qi, rnd)
    };
    recalcPet(pet);
    p.pets.push(pet);
    return { ok: true, pet: pet, quality: qi };
  }

  // 重算宠物属性 = 基础 * 品质成长 * 等级 + 自由点
  function recalcPet(pet) {
    var q = D.QUALITY[pet.q];
    var lvMul = 1 + (pet.level - 1) * 0.15;
    var base = D.GROWTH.statBase;
    var s = pet.stats;
    s.atk = Math.round(base.atk * q.grow * lvMul * 0.5) + (pet.alloc && pet.alloc.atk || 0) * D.PET_POINT_GAIN.atk;
    s.def = Math.round(base.def * q.grow * lvMul * 0.5) + (pet.alloc && pet.alloc.def || 0) * D.PET_POINT_GAIN.def;
    s.hp = Math.round(base.hp * q.grow * lvMul) + (pet.alloc && pet.alloc.hp || 0) * D.PET_POINT_GAIN.hp;
    s.crit = +(base.crit * q.grow + (pet.alloc && pet.alloc.crit || 0) * D.PET_POINT_GAIN.crit).toFixed(3);
    s.skill = +(q.grow + (pet.alloc && pet.alloc.skill || 0) * D.PET_POINT_GAIN.skill).toFixed(2);
    return pet;
  }

  // ---------- 喂养 ----------
  function feed(p, petIdx, amount) {
    ensure(p);
    var pet = p.pets[petIdx];
    if (!pet) return { ok: false, reason: 'no_pet' };
    amount = amount || 1;
    if (p.food < amount) return { ok: false, reason: 'no_food', food: p.food };
    p.food -= amount;
    var gain = D.FOOD_VALUE[pet.q] * 2 * amount;
    pet.exp += gain;
    var leveled = 0;
    while (pet.level < 60 && pet.exp >= D.petExp(pet.level)) {
      pet.exp -= D.petExp(pet.level);
      pet.level++;
      pet.points = (pet.points || 0) + 1;
      leveled++;
      recalcPet(pet);
    }
    return { ok: true, gain: gain, leveled: leveled, level: pet.level, food: p.food };
  }

  // 宠物加点
  function allocPoint(p, petIdx, stat) {
    ensure(p);
    var pet = p.pets[petIdx];
    if (!pet) return { ok: false, reason: 'no_pet' };
    if (!(pet.points > 0)) return { ok: false, reason: 'no_point' };
    if (!D.PET_POINT_GAIN[stat]) return { ok: false, reason: 'bad_stat' };
    pet.alloc = pet.alloc || { atk: 0, def: 0, hp: 0, crit: 0, skill: 0 };
    pet.alloc[stat] = (pet.alloc[stat] || 0) + 1;
    pet.points--;
    recalcPet(pet);
    return { ok: true, stat: stat, points: pet.points };
  }

  // ---------- 合成 ----------
  // 返回：成功则两只消失、产出高一品质宠；失败则两只转食物
  function synth(p, idxA, idxB, rnd) {
    ensure(p);
    rnd = rnd || Math.random;
    if (idxA === idxB || !p.pets[idxA] || !p.pets[idxB]) return { ok: false, reason: 'bad_pet' };
    var a = p.pets[idxA], b = p.pets[idxB];
    if (a.q !== b.q) return { ok: false, reason: 'quality_mismatch' };
    if (a.q >= 5) return { ok: false, reason: 'max_quality' };

    var rate = D.SYNTHESIS[a.q];
    var success = rnd() < rate;
    var foodGain = D.FOOD_VALUE[a.q] * 2;
    // 删除顺序：先大后小，避免索引错位
    var hi = Math.max(idxA, idxB), lo = Math.min(idxA, idxB);
    p.pets.splice(hi, 1);
    p.pets.splice(lo, 1);

    if (success) {
      var pet = {
        id: 'pet_' + Math.floor(rnd() * 1e9).toString(36),
        q: a.q + 1, level: 1, exp: 0, points: 0,
        stats: { atk: 0, def: 0, hp: 0, crit: 0, skill: 0 },
        skills: rollSkills(a.q + 1, rnd)
      };
      recalcPet(pet);
      p.pets.push(pet);
      return { ok: true, success: true, rate: rate, pet: pet, quality: pet.q };
    }
    p.food += foodGain;
    return { ok: true, success: false, rate: rate, foodGain: foodGain, food: p.food };
  }

  // ---------- 技能书刷新 ----------
  function refreshSkill(p, petIdx, slotIdx, rnd) {
    ensure(p);
    rnd = rnd || Math.random;
    var pet = p.pets[petIdx];
    if (!pet) return { ok: false, reason: 'no_pet' };
    if (slotIdx < 0 || slotIdx >= pet.skills.length) return { ok: false, reason: 'bad_slot' };
    if (p.skillBooks < 1) return { ok: false, reason: 'no_book' };
    p.skillBooks--;
    var old = pet.skills[slotIdx];
    var id;
    do { id = D.SKILLS[Math.floor(rnd() * D.SKILLS.length)].id; } while (id === old && D.SKILLS.length > 1);
    pet.skills[slotIdx] = id;
    return { ok: true, slot: slotIdx, skill: D.SKILL_BY_ID[id] };
  }

  // ---------- 出战 ----------
  function activeSlots(level) {
    if (level >= 30) return 3;
    if (level >= 10) return 2;
    return 1;
  }

  function setActive(p, petIdx, slot) {
    ensure(p);
    var lv = (p.playerStats && p.playerStats.level) || 1;
    var max = activeSlots(lv);
    if (slot < 0 || slot >= max) return { ok: false, reason: 'slot_locked', max: max };
    if (!p.pets[petIdx]) return { ok: false, reason: 'no_pet' };
    // 不允许同一只宠占多个槽
    var old = p.activePets.indexOf(p.pets[petIdx].id);
    if (old >= 0) p.activePets.splice(old, 1);
    while (p.activePets.length <= slot) p.activePets.push(null);
    p.activePets[slot] = p.pets[petIdx].id;
    return { ok: true, activePets: p.activePets.slice() };
  }

  // 汇总出战宠物的被动加成（供引擎/角色属性使用）
  function activeBonuses(p) {
    ensure(p);
    var bonus = { atk: 0, def: 0, hp: 0, crit: 0, coin: 0, skill: 0 };
    p.activePets.forEach(function (id) {
      if (!id) return;
      var pet = null;
      for (var i = 0; i < p.pets.length; i++) { if (p.pets[i].id === id) { pet = p.pets[i]; break; } }
      if (!pet) return;
      var qMul = D.QUALITY[pet.q].grow;
      pet.skills.forEach(function (sid) {
        var sk = D.SKILL_BY_ID[sid];
        if (sk && sk.type === 'passive') bonus[sk.stat] += sk.val * qMul * 0.5;
      });
    });
    return bonus;
  }

  TS.Pet = {
    ensure: ensure, addEgg: addEgg, eggReady: eggReady, eggRemainMs: eggRemainMs,
    hatchSpeedup: hatchSpeedup, hatchSpeedupCoins: hatchSpeedupCoins,
    hatchCoinQuote: hatchCoinQuote, hatch: hatch, recalcPet: recalcPet,
    feed: feed, allocPoint: allocPoint, synth: synth, refreshSkill: refreshSkill,
    activeSlots: activeSlots, setActive: setActive, activeBonuses: activeBonuses,
    rollSkills: rollSkills
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
