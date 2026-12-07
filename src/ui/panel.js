/* 下载面板：六类勾选 + 默认设置 + 多平台状态反馈 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};
  var btn = null, panel = null, settings = null, snap = null;
  var prefs = DVD.storage.load();
  var normalize = DVD.storage.normalize;
  var DEFAULTS = DVD.storage.DEFAULTS;

  var OPTS = [
    { k: 'media', label: '视频 / 图文', hint: '原片 · 全部原图' },
    { k: 'music', label: '背景音乐', hint: '.mp3 / .m4a' },
    { k: 'cover', label: '视频封面', hint: '作品封面图' },
    { k: 'music_cover', label: '音乐封面', hint: '音乐封面图' },
    { k: 'avatar', label: '作者头像', hint: '头像图' },
    { k: 'text', label: '视频文案', hint: '.txt' }
  ];

  function toast(msg, ms) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);padding:12px 18px;' +
      'background:rgba(20,20,20,.92);color:#fff;border-radius:10px;font:14px/1.5 system-ui;z-index:2147483647;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.45);pointer-events:none;max-width:340px;text-align:center';
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2400);
  }
  function flash(txt) {
    if (!btn) return;
    btn.textContent = txt;
    setTimeout(function () { btn.textContent = '\u2B07'; }, 1800);
  }

  function boxes(scope) {
    return scope ? [].slice.call(scope.querySelectorAll('input[type="checkbox"]')) : [];
  }
  function setAll(scope, v) { boxes(scope).forEach(function (b) { b.checked = v; }); }
  function readChecked(scope) {
    var o = {};
    boxes(scope).forEach(function (b) { o[b.getAttribute('data-k')] = b.checked; });
    return o;
  }
  function applyChecked(scope, obj) {
    boxes(scope).forEach(function (b) {
      var k = b.getAttribute('data-k');
      b.checked = typeof obj[k] === 'boolean' ? obj[k] : DEFAULTS[k];
    });
  }
  function selected() {
    return boxes(panel).filter(function (b) { return b.checked; }).map(function (b) { return b.getAttribute('data-k'); });
  }
  function closeSettings() { if (settings) settings.style.display = 'none'; }
  function close() { closeSettings(); if (panel) panel.style.display = 'none'; snap = null; }

  function mkBtn(text, primary, fn, parent, flex) {
    var b = document.createElement('button');
    b.textContent = text;
    b.style.cssText = 'flex:' + (flex === undefined ? 1 : flex) + ';padding:7px 0;border:none;border-radius:8px;cursor:pointer;font:12px system-ui;' +
      (primary ? 'background:#fe2c55;color:#fff' : 'background:rgba(255,255,255,.13);color:#e8e8ea');
    b.addEventListener('mouseenter', function () { b.style.filter = 'brightness(1.18)'; });
    b.addEventListener('mouseleave', function () { b.style.filter = 'none'; });
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
    parent.appendChild(b);
    return b;
  }

  function row(o, scope) {
    var r = document.createElement('label');
    r.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px;border-radius:8px;cursor:pointer';
    r.addEventListener('mouseenter', function () { r.style.background = 'rgba(255,255,255,.08)'; });
    r.addEventListener('mouseleave', function () { r.style.background = 'transparent'; });
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.setAttribute('data-k', o.k);
    cb.style.cssText = 'accent-color:#fe2c55;width:15px;height:15px;cursor:pointer';
    var t = document.createElement('span');
    t.innerHTML = '<span style="font-weight:500">' + o.label + '</span>' +
      '<span style="opacity:.45;font-size:11px;margin-left:6px">' + o.hint + '</span>';
    r.appendChild(cb); r.appendChild(t);
    scope.appendChild(r);
    return cb;
  }

  function buildSettings() {
    if (settings) return settings;
    settings = document.createElement('div');
    settings.style.cssText = 'position:fixed;right:282px;bottom:196px;width:236px;padding:12px 14px;' +
      'background:rgba(24,24,27,.96);border-radius:14px;color:#f2f2f3;font:13px/1.5 system-ui;' +
      'z-index:2147483647;box-shadow:0 10px 30px rgba(0,0,0,.55);display:none';

    var head = document.createElement('div');
    head.textContent = '默认下载选项';
    head.style.cssText = 'font-size:13px;font-weight:600;margin-bottom:6px;opacity:.92';
    settings.appendChild(head);

    OPTS.forEach(function (o) { row(o, settings); });

    var hint = document.createElement('div');
    hint.style.cssText = 'font-size:11px;opacity:.45;margin-top:6px;line-height:1.4';
    hint.textContent = '修改后需点「保存默认选项」才会生效';
    settings.appendChild(hint);

    var r1 = document.createElement('div');
    r1.style.cssText = 'display:flex;gap:6px;margin-top:8px';
    mkBtn('保存默认选项', true, function () {
      var next = normalize(readChecked(settings));
      try {
        DVD.storage.save(next);
        prefs = next;
        toast('默认选项已保存');
      } catch (e) {
        toast('保存失败');
      }
      closeSettings();
    }, r1, 1.4);
    settings.appendChild(r1);

    var r2 = document.createElement('div');
    r2.style.cssText = 'display:flex;gap:6px;margin-top:6px';
    mkBtn('恢复默认', false, function () {
      applyChecked(settings, DEFAULTS);
      hint.textContent = '已填入默认值，点「保存默认选项」后生效';
      hint.style.color = '#fe2c55';
    }, r2);
    mkBtn('取消', false, function () { closeSettings(); }, r2);
    settings.appendChild(r2);

    document.body.appendChild(settings);
    return settings;
  }

  function buildPanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;right:16px;bottom:196px;width:256px;padding:12px 14px;' +
      'background:rgba(18,18,20,.94);border-radius:14px;color:#f2f2f3;font:13px/1.5 system-ui;' +
      'z-index:2147483647;box-shadow:0 10px 30px rgba(0,0,0,.5);display:none';

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:6px';
    var h = document.createElement('div');
    h.className = 'dvd-panel-title';
    h.textContent = '选择下载内容';
    h.style.cssText = 'font-size:13px;font-weight:600;opacity:.92';
    var gear = document.createElement('div');
    gear.textContent = '\u2699';
    gear.title = '默认下载选项';
    gear.style.cssText = 'cursor:pointer;font-size:15px;opacity:.55;line-height:1;padding:2px 4px;border-radius:6px';
    gear.addEventListener('mouseenter', function () { gear.style.opacity = '1'; gear.style.background = 'rgba(255,255,255,.1)'; });
    gear.addEventListener('mouseleave', function () { gear.style.opacity = '.55'; gear.style.background = 'transparent'; });
    gear.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var s = buildSettings();
      if (s.style.display === 'block') { s.style.display = 'none'; return; }
      applyChecked(s, prefs);
      s.style.display = 'block';
    });
    head.appendChild(h); head.appendChild(gear);
    panel.appendChild(head);

    OPTS.forEach(function (o) { row(o, panel); });

    var r1 = document.createElement('div');
    r1.style.cssText = 'display:flex;gap:6px;margin-top:10px';
    mkBtn('全选', false, function () { setAll(panel, true); }, r1);
    mkBtn('全不选', false, function () { setAll(panel, false); }, r1);
    panel.appendChild(r1);

    var r2 = document.createElement('div');
    r2.style.cssText = 'display:flex;gap:6px;margin-top:6px';
    mkBtn('取消', false, function () { close(); }, r2);
    mkBtn('开始下载', true, function () {
      if (!snap) { close(); return; }
      var sel = selected();
      if (!sel.length) { toast('至少选择一项'); return; }
      var task = Object.assign({}, snap, { selected: sel });
      flash('\u2026');
      close();
      DVD.downloader.start(task).then(function (res) {
        if (res && res.ok) {
          flash('\u2713');
          toast('已开始下载 ' + res.files.length + ' 个文件');
        } else {
          flash('\u2715');
          toast('下载失败：' + ((res && res.err) || '未检测到直链资源'));
        }
      }).catch(function (e) {
        flash('\u2715');
        toast('下载异常：' + e.message);
      });
    }, r2);
    panel.appendChild(r2);

    document.body.appendChild(panel);
    return panel;
  }

  function openPanel() {
    var adapter = DVD.registry ? DVD.registry.current() : DVD.adapter;
    var r = adapter.resolveCurrent();
    if (!r || !r.chosen) {
      toast('无法确定当前作品（本页未检测到可下载视频或作品标识）');
      flash('\u2715');
      return;
    }
    snap = DVD.resolver.snapshot(r, adapter.descOf);
    var p = buildPanel();
    var titleEl = p.querySelector('.dvd-panel-title');
    if (titleEl) titleEl.textContent = '选择下载 · ' + (snap.platformLabel || snap.platform);
    prefs = DVD.storage.load();
    applyChecked(p, prefs);
    closeSettings();
    p.style.display = 'block';
  }

  function shouldMountFloating() {
    if (DVD.platform.get('floatingBtn', true) === false) return false;
    var adapter = DVD.registry ? DVD.registry.current() : null;
    if (adapter && adapter.name !== 'generic') return true;
    return !!document.querySelector('video');
  }

  function mount(force) {
    if (btn || !document.body) return;
    if (!force && !shouldMountFloating()) return;
    btn = document.createElement('div');
    btn.textContent = '\u2B07';
    btn.title = '下载当前作品（支持多平台）';
    btn.style.cssText = 'position:fixed;right:16px;bottom:150px;width:34px;height:34px;line-height:32px;text-align:center;' +
      'font-size:18px;color:#fff;background:rgba(30,30,30,.78);border-radius:50%;cursor:pointer;' +
      'z-index:2147483646;user-select:none;font-family:system-ui;box-shadow:0 2px 10px rgba(0,0,0,.4)';
    btn.addEventListener('mouseenter', function () { btn.style.background = 'rgba(254,44,85,.92)'; });
    btn.addEventListener('mouseleave', function () { btn.style.background = 'rgba(30,30,30,.78)'; });
    btn.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (panel && panel.style.display === 'block') { close(); return; }
      openPanel();
    });
    document.body.appendChild(btn);
    console.log('[DVD] v' + (DVD.VERSION || '0.2.0') + ' mounted env=' + DVD.platform.env);
  }

  /* 监听来自扩展 Popup 的消息，支持在弹窗里直接解析和触发下载 */
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    try {
      chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
        if (!msg || !msg.type) return;
        if (msg.type === 'DVD_RESOLVE_PAGE') {
          var adapter = DVD.registry ? DVD.registry.current() : DVD.adapter;
          var r = adapter.resolveCurrent();
          var s = (r && r.chosen) ? DVD.resolver.snapshot(r, adapter.descOf) : null;
          sendResponse({ ok: !!s, snapshot: s, platform: adapter.name, platformLabel: adapter.label || adapter.name });
          return true;
        }
        if (msg.type === 'DVD_START_TASK' && msg.task) {
          DVD.downloader.start(msg.task).then(function (res) {
            sendResponse(res);
          });
          return true;
        }
        if (msg.type === 'DVD_TOGGLE_FLOATING') {
          if (msg.visible) {
            if (btn) btn.style.display = 'block';
            else mount(true);
          } else if (btn) {
            btn.style.display = 'none';
          }
          sendResponse({ ok: true });
          return true;
        }
      });
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(false); }, { once: true });
  else mount(false);

  DVD.ui = { mount: mount, openPanel: openPanel };
})(window);
