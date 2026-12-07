/* 平台适配器注册表与通用 DOM 辅助函数 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};
  var adapters = [];
  var byName = Object.create(null);

  function register(adapter) {
    if (!adapter || !adapter.name) return;
    byName[adapter.name] = adapter;
    adapters = adapters.filter(function (a) { return a.name !== adapter.name; });
    adapters.push(adapter);
  }

  function get(name) {
    return byName[name] || null;
  }

  function current(loc) {
    var l = loc || (typeof location !== 'undefined' ? location : { hostname: '', href: '' });
    for (var i = 0; i < adapters.length; i++) {
      var a = adapters[i];
      if (a.name === 'generic') continue;
      try {
        if (typeof a.match === 'function' && a.match(l)) return a;
      } catch (e) {}
    }
    return byName.generic || DVD.adapter || null;
  }

  /* 共享 DOM 辅助函数，避免各平台适配器重复实现 */
  function meta(name) {
    if (typeof document === 'undefined' || !document.querySelector) return '';
    var el = document.querySelector('meta[property="' + name + '"], meta[name="' + name + '"]');
    return el ? String(el.getAttribute('content') || '').trim() : '';
  }

  function visibleVideo() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return null;
    var best = null, bestScore = -1;
    var list = document.querySelectorAll('video');
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var r = v.getBoundingClientRect ? v.getBoundingClientRect() : { width: 0, height: 0, left: 0, top: 0, right: 0, bottom: 0 };
      if (r.width < 40 || r.height < 40) continue;
      var w = Math.max(0, Math.min(r.right, window.innerWidth) - Math.max(r.left, 0));
      var h = Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0));
      var area = w * h;
      if (area <= 0) continue;
      var playing = !v.paused && !v.ended && v.currentTime > 0;
      var score = area + (playing ? 5e5 : 0);
      if (score > bestScore) { best = v; bestScore = score; }
    }
    return best;
  }

  function directVideoSrc(v) {
    if (!v) return '';
    var s = v.currentSrc || v.src || '';
    if (!s) {
      var srcEl = v.querySelector && v.querySelector('source[src]');
      if (srcEl) s = srcEl.getAttribute('src') || '';
    }
    return (s && s.indexOf('blob:') !== 0 && s.indexOf('http') === 0) ? s : '';
  }

  DVD.dom = { meta: meta, visibleVideo: visibleVideo, directVideoSrc: directVideoSrc };
  DVD.registry = { register: register, get: get, current: current, list: function () { return adapters.slice(); } };
})(window);
