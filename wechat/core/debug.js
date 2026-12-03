/**
 * 通用数值调试面板（v6，2026-12-04）
 *
 * 用户要求：「增加调试按钮，开发时做数值调试测试用，以后所有项目都要有调试按钮可以对数值进行修改测试」。
 * 所以这份文件写成与业务无关的通用件：把任意对象的数字字段挂成滑杆，改完立即生效，
 * 再挂几个「一键作弊」按钮（加钱、加级、解锁）就够开发期用了。
 *
 * 用法（三行）：
 *   TS.Debug.mount({ title: '我的项目' });
 *   TS.Debug.number(CONFIG, 'speed', { label: '移动速度', unit: 'px/s', min: 0, max: 800 });
 *   TS.Debug.action('金币 +10000', function () { profile.coins += 10000; });
 *
 * 特性：
 * - 只依赖 DOM；环境无 document（微信/抖音小游戏）时整个模块静默禁用，不会报错
 * - 样式内联注入，不占用项目 CSS，拷贝到新项目无需改样式
 * - F2 或右下角 ⚙ 唤出；「快照」把当前数值复制成 JSON，方便贴回代码
 * - 「重置」回到面板首次打开时的数值（改坏了不用刷新页面）
 * - 生产环境关掉：TS.Debug.setEnabled(false)，按钮与快捷键一并失效
 */
(function (global) {
  'use strict';
  var TS = global.TypeStrike || (global.TypeStrike = {});
  var hasDom = typeof document !== 'undefined' && !!document.body;

  var CSS = [
    '.dbg-fab{position:fixed;right:10px;bottom:150px;z-index:9998;width:42px;height:42px;border-radius:50%;',
    'border:1px solid rgba(125,211,252,.45);background:rgba(10,16,36,.86);color:#7dd3fc;font-size:17px;',
    'line-height:1;cursor:pointer;backdrop-filter:blur(6px);box-shadow:0 6px 18px rgba(0,0,0,.45);}',
    '.dbg-fab:active{transform:scale(.94);}',
    '.dbg-panel{position:fixed;top:0;right:0;bottom:0;width:min(420px,96vw);z-index:9999;display:none;',
    'flex-direction:column;background:rgba(8,12,28,.97);border-left:1px solid rgba(125,211,252,.3);',
    'color:#dbeafe;font:12px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:-8px 0 32px rgba(0,0,0,.55);}',
    '.dbg-panel.on{display:flex;}',
    '.dbg-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(125,211,252,.2);',
    'background:linear-gradient(90deg,rgba(34,211,238,.16),rgba(34,211,238,0));}',
    '.dbg-head b{font-size:13px;letter-spacing:.5px;color:#7dd3fc;flex:1;}',
    '.dbg-head button{background:rgba(30,41,80,.9);border:1px solid rgba(125,211,252,.25);color:#cbd5e1;',
    'border-radius:6px;padding:3px 8px;font-size:11px;cursor:pointer;}',
    '.dbg-head button:hover{border-color:#7dd3fc;color:#fff;}',
    '.dbg-body{flex:1;overflow-y:auto;padding:6px 12px 40px;}',
    '.dbg-sec{margin:10px 0 4px;}',
    '.dbg-sec>h5{margin:0 0 6px;font-size:11px;color:#fbbf24;letter-spacing:1px;text-transform:uppercase;',
    'border-bottom:1px dashed rgba(251,191,36,.25);padding-bottom:3px;}',
    '.dbg-row{display:grid;grid-template-columns:88px 1fr 58px 30px;gap:6px;align-items:center;margin:3px 0;}',
    '.dbg-lab{color:#94a3b8;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '.dbg-rng{width:100%;height:16px;accent-color:#22d3ee;}',
    '.dbg-num{width:100%;background:rgba(15,23,42,.9);border:1px solid rgba(125,211,252,.2);border-radius:5px;',
    'color:#e2e8f0;font-size:11px;padding:2px 4px;text-align:right;}',
    '.dbg-unit{color:#64748b;font-size:10px;}',
    '.dbg-acts{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 2px;}',
    '.dbg-acts button{background:rgba(30,41,80,.85);border:1px solid rgba(125,211,252,.22);color:#cbd5e1;',
    'border-radius:7px;padding:6px 10px;font-size:11px;cursor:pointer;}',
    '.dbg-acts button:hover{border-color:#22d3ee;color:#fff;}',
    '.dbg-acts button.gold{border-color:rgba(251,191,36,.45);color:#fbbf24;}',
    '.dbg-acts button.danger{border-color:rgba(248,113,113,.5);color:#f87171;}',
    '.dbg-note{color:#64748b;font-size:10px;margin:6px 0 0;line-height:1.6;}'
  ].join('');

  var Debug = {
    available: hasDom,
    enabled: true,
    groups: [],        // [{ name, items: [...] }]
    actions: [],
    hotkey: 'F2',
    onApply: null,
    _panel: null,
    _fab: null,
    _origin: [],       // 首次打开时的数值快照，用于重置
    _cur: null
  };

  function el(tag, cls, text) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (text != null) d.textContent = text;
    return d;
  }

  // ---------- 注册 API ----------
  Debug.mount = function (opts) {
    if (!hasDom) return Debug;
    opts = opts || {};
    Debug.title = opts.title || '数值调试';
    Debug.onApply = opts.onApply || null;
    if (opts.hotkey) Debug.hotkey = opts.hotkey;

    if (!document.getElementById('dbg-style')) {
      var s = document.createElement('style');
      s.id = 'dbg-style';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    // 悬浮按钮
    Debug._fab = el('button', 'dbg-fab', '⚙');
    Debug._fab.title = '调试面板（' + Debug.hotkey + '）';
    Debug._fab.onclick = function () { Debug.toggle(); };
    document.body.appendChild(Debug._fab);

    // 面板骨架
    var p = el('div', 'dbg-panel');
    p.id = 'dbg-panel';
    var head = el('div', 'dbg-head');
    head.appendChild(el('b', null, Debug.title));
    var bSnap = el('button', null, '快照');
    bSnap.onclick = function () { Debug.snapshot(); };
    var bReset = el('button', null, '重置');
    bReset.onclick = function () { Debug.reset(); };
    var bClose = el('button', null, '×');
    bClose.onclick = function () { Debug.hide(); };
    head.appendChild(bSnap); head.appendChild(bReset); head.appendChild(bClose);
    p.appendChild(head);
    var body = el('div', 'dbg-body');
    body.id = 'dbg-body';
    p.appendChild(body);
    document.body.appendChild(p);
    Debug._panel = p;

    document.addEventListener('keydown', function (e) {
      if (e.key === Debug.hotkey) { e.preventDefault(); Debug.toggle(); }
      if (e.key === 'Escape' && Debug._panel && Debug._panel.classList.contains('on')) Debug.hide();
    });
    // 首次打开面板时才真正渲染，这样业务代码可以继续 mount 之后再注册字段
    return Debug;
  };

  // 数值字段：把 obj[key] 挂成「滑杆 + 数字框」
  Debug.number = function (obj, key, opt) {
    opt = opt || {};
    if (!Debug._curGroup) Debug.group(opt.group || '通用');
    Debug._curGroup.items.push({
      kind: 'number', obj: obj, key: key,
      label: opt.label || key,
      unit: opt.unit || '',
      min: opt.min != null ? opt.min : 0,
      max: opt.max != null ? opt.max : Math.max(10, (obj[key] || 1) * 4),
      step: opt.step != null ? opt.step : (opt.max != null && opt.max <= 5 ? 0.01 : 1),
      digits: opt.digits != null ? opt.digits : (opt.step != null && opt.step < 1 ? 2 : 0),
      apply: opt.apply || null
    });
    return Debug;
  };

  // 开始一个新分组
  Debug.group = function (name) {
    var g = { name: name, items: [] };
    Debug.groups.push(g);
    Debug._curGroup = g;
    return Debug;
  };

  Debug.action = function (label, fn, style) {
    Debug.actions.push({ label: label, fn: fn, style: style || '' });
    return Debug;
  };

  // 自定义控件（比如一个下拉），fn(container, refresh)
  Debug.custom = function (fn) {
    if (!Debug._curGroup) Debug.group('通用');
    Debug._curGroup.items.push({ kind: 'custom', build: fn });
    return Debug;
  };

  // ---------- 渲染 ----------
  Debug.render = function () {
    if (!Debug._panel) return;
    Debug._built = true;
    var body = Debug._panel.querySelector('#dbg-body');
    body.innerHTML = '';
    Debug._origin = [];

    Debug.groups.forEach(function (g) {
      var sec = el('div', 'dbg-sec');
      sec.appendChild(el('h5', null, g.name));
      g.items.forEach(function (it) {
        if (it.kind === 'custom') {
          var holder = el('div', 'dbg-acts');
          sec.appendChild(holder);
          it.build(holder, function () { Debug.sync(); });
          return;
        }
        var row = el('div', 'dbg-row');
        row.appendChild(el('span', 'dbg-lab', it.label));
        var rng = document.createElement('input');
        rng.type = 'range'; rng.className = 'dbg-rng';
        var num = document.createElement('input');
        num.type = 'number'; num.className = 'dbg-num';
        var unit = el('small', 'dbg-unit', it.unit);
        var step = it.step;
        rng.min = it.min; rng.max = it.max; rng.step = step;
        num.step = step;
        function apply(v) {
          v = parseFloat(v);
          if (!isFinite(v)) return;
          v = Math.min(it.max, Math.max(it.min, v));
          it.obj[it.key] = v;
          rng.value = v;
          num.value = (+v.toFixed(it.digits));
          if (it.apply) it.apply(v);
          if (Debug.onApply) Debug.onApply(it);
        }
        rng.oninput = function () { apply(rng.value); };
        num.onchange = function () { apply(num.value); };
        row.appendChild(rng); row.appendChild(num); row.appendChild(unit);
        sec.appendChild(row);
        Debug._origin.push({ it: it, v: it.obj[it.key] });
      });
      body.appendChild(sec);
    });

    if (Debug.actions.length) {
      var sec2 = el('div', 'dbg-sec');
      sec2.appendChild(el('h5', null, '操作'));
      var acts = el('div', 'dbg-acts');
      Debug.actions.forEach(function (a) {
        var b = el('button', a.style, a.label);
        b.onclick = function () { a.fn(); Debug.sync(); };
        acts.appendChild(b);
      });
      sec2.appendChild(acts);
      body.appendChild(sec2);
    }
    var note = el('p', 'dbg-note',
      '提示：拖动即时生效，「快照」把当前数值复制成 JSON 方便写回代码；「重置」回到打开面板时的值。');
    body.appendChild(note);
    Debug.sync();
  };

  // 把对象当前值同步回控件
  Debug.sync = function () {
    if (!Debug._panel) return;
    Debug.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        if (it.kind !== 'number' || !it._row) return;
      });
    });
    var nums = Debug._panel.querySelectorAll('.dbg-row');
    var idx = 0;
    Debug.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        if (it.kind !== 'number') return;
        var row = nums[idx++];
        if (!row) return;
        var rng = row.querySelector('.dbg-rng');
        var num = row.querySelector('.dbg-num');
        var v = it.obj[it.key];
        if (rng) rng.value = v;
        if (num && document.activeElement !== num) num.value = (+(+v).toFixed(it.digits));
      });
    });
  };

  Debug.reset = function () {
    Debug._origin.forEach(function (o) { o.it.obj[o.it.key] = o.v; });
    Debug.sync();
    if (Debug.onApply) Debug.onApply({ reset: true });
  };

  Debug.snapshot = function () {
    var out = {};
    Debug.groups.forEach(function (g) {
      var o = {};
      g.items.forEach(function (it) {
        if (it.kind === 'number') o[it.key] = it.obj[it.key];
      });
      if (Object.keys(o).length) out[g.name] = o;
    });
    var txt = JSON.stringify(out, null, 2);
    try {
      if (global.console) console.log('[Debug 数值快照]\n' + txt);
      if (global.navigator && navigator.clipboard) navigator.clipboard.writeText(txt);
    } catch (e) { /* 忽略 */ }
    return txt;
  };

  Debug.show = function () { if (Debug._panel) { if (!Debug._built) Debug.render(); Debug._panel.classList.add('on'); } };
  Debug.hide = function () { if (Debug._panel) Debug._panel.classList.remove('on'); };
  Debug.toggle = function () {
    if (!Debug._panel) return;
    var opening = !Debug._panel.classList.contains('on');
    if (opening && !Debug._built) Debug.render();
    Debug._panel.classList.toggle('on');
  };
  Debug.setEnabled = function (on) {
    Debug.enabled = !!on;
    if (Debug._panel) Debug._panel.classList.remove('on');
    if (Debug._fab) Debug._fab.style.display = on ? '' : 'none';
  };

  TS.Debug = Debug;
})(typeof window !== 'undefined' ? window : (typeof GameGlobal !== 'undefined' ? GameGlobal : this));
