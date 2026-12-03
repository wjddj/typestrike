/**
 * 字弹突击 - 角色成长系统（等级 / 经验 / 属性点 / 伤害）
 * 设计来源：文档/扩展策划案与数值设计.md 第八节
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var D = TS.data;

  function ensure(p) {
    var g = D.GROWTH;
    if (!p.playerStats) {
      p.playerStats = {
        level: 1, exp: 0, points: 0,
        alloc: { atk: 0, def: 0, hp: 0, crit: 0, skill: 0 }
      };
    }
    recalc(p);
    return p;
  }

  // 重算角色最终属性 = 基础 + 等级成长 + 自由点 + 宠物被动 + 装备
  function recalc(p) {
    var g = D.GROWTH;
    var s = p.playerStats;
    var lv = s.level;
    var base = g.statBase;
    var a = s.alloc || {};
    var petBonus = TS.Pet ? TS.Pet.activeBonuses(p) : { atk: 0, def: 0, hp: 0, crit: 0, skill: 0, coin: 0 };

    var stats = {
      level: lv,          // v6：引擎用等级算自动射速与怪血量（保持 TTK 恒定）
      atk: base.atk + (lv - 1) * 3 + (a.atk || 0) * g.pointGain.atk,
      def: base.def + (lv - 1) * 3 + (a.def || 0) * g.pointGain.def,
      hp: base.hp + (lv - 1) * 8 + (a.hp || 0) * g.pointGain.hp,
      crit: base.crit + (a.crit || 0) * g.pointGain.crit,
      skill: base.skill + (a.skill || 0) * g.pointGain.skill,
      coin: 0
    };
    // 宠物被动按百分比加成
    stats.atk = Math.round(stats.atk * (1 + petBonus.atk));
    stats.def = Math.round(stats.def * (1 + petBonus.def));
    stats.hp = Math.round(stats.hp * (1 + petBonus.hp));
    stats.crit = +(stats.crit + petBonus.crit).toFixed(3);
    stats.skill = +(stats.skill * (1 + petBonus.skill)).toFixed(2);
    stats.coin = petBonus.coin;

    // 已装备加成
    (p.equipped || []).forEach(function (eqId) {
      var eq = null;
      for (var i = 0; i < (p.equipment || []).length; i++) {
        if (p.equipment[i].id === eqId) { eq = p.equipment[i]; break; }
      }
      if (!eq) return;
      stats.atk += eq.atk || 0;
      stats.def += eq.def || 0;
      stats.hp += eq.hp || 0;
      stats.crit += eq.crit || 0;
      stats.skill += eq.skillPower || 0;
    });
    s.final = stats;
    return stats;
  }

  // 加经验，自动升级
  function gainExp(p, amount) {
    ensure(p);
    var s = p.playerStats;
    s.exp += amount;
    var leveled = 0;
    while (s.level < D.GROWTH.maxLevel && s.exp >= D.GROWTH.expFor(s.level)) {
      s.exp -= D.GROWTH.expFor(s.level);
      s.level++;
      s.points += D.GROWTH.pointsPerLevel;
      leveled++;
    }
    recalc(p);
    return { ok: true, leveled: leveled, level: s.level, points: s.points };
  }

  // 加点
  function allocPoint(p, stat) {
    ensure(p);
    var s = p.playerStats;
    if (!(s.points > 0)) return { ok: false, reason: 'no_point' };
    if (!D.GROWTH.pointGain[stat]) return { ok: false, reason: 'bad_stat' };
    s.alloc[stat] = (s.alloc[stat] || 0) + 1;
    s.points--;
    recalc(p);
    return { ok: true, stat: stat, points: s.points, final: s.final };
  }

  function equip(p, eqId) {
    p.equipped = p.equipped || [];
    var idx = p.equipped.indexOf(eqId);
    if (idx >= 0) p.equipped.splice(idx, 1);
    else {
      // 同部位只能装一件
      var eq = null;
      for (var i = 0; i < (p.equipment || []).length; i++) {
        if (p.equipment[i].id === eqId) { eq = p.equipment[i]; break; }
      }
      if (!eq) return { ok: false, reason: 'no_equipment' };
      p.equipped = p.equipped.filter(function (id) {
        var e = null;
        for (var j = 0; j < p.equipment.length; j++) if (p.equipment[j].id === id) e = p.equipment[j];
        return !e || e.part !== eq.part;
      });
      p.equipped.push(eqId);
    }
    recalc(p);
    return { ok: true, equipped: p.equipped.slice() };
  }

  // 计算一次攻击伤害（暴击判定由调用方做）
  function hit(p, critMul) {
    ensure(p);
    var s = p.playerStats.final;
    return Math.round(D.damage(s.atk, 100, critMul || 1));
  }

  TS.Growth = {
    ensure: ensure, recalc: recalc, gainExp: gainExp,
    allocPoint: allocPoint, equip: equip, hit: hit
  };
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
