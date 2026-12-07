// ==UserScript==
// @name         Douyin Video Downloader
// @name:zh-CN   全网视频下载器 (抖音 / B站 / 小红书 / 通用)
// @namespace    https://github.com/yloong0116-png/douyin-video-downloader
// @version      0.2.0
// @description  Save videos, images, music, covers, avatars and captions across Douyin and other platforms
// @author       YG
// @license      MIT
// @match        https://www.douyin.com/*
// @match        https://www.bilibili.com/*
// @match        https://www.xiaohongshu.com/*
// @match        https://www.kuaishou.com/*
// @match        https://weibo.com/*
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://www.tiktok.com/*
// @match        https://www.youtube.com/*
// @match        https://*/*
// @match        http://*/*
// @connect      parse.rcuts.com
// @connect      api.bilibili.com
// @connect      *
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @run-at       document-idle
// @noframes
// ==/UserScript==

/* ---- src/platform/browser.js ---- */
/* 平台能力层：统一封装 Browser Extension (MV3) / Userscript (GM_*) / 原生浏览器 API */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};
  DVD.VERSION = DVD.VERSION || '0.2.0';

  var hasExt = typeof chrome !== 'undefined' && !!(chrome.runtime && chrome.runtime.id && chrome.runtime.sendMessage);
  var hasGM = !hasExt && typeof GM_setValue === 'function';

  function sendExt(msg) {
    return new Promise(function (resolve, reject) {
      try {
        chrome.runtime.sendMessage(msg, function (res) {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message || 'runtime error'));
            return;
          }
          resolve(res);
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  /* 扩展模式下异步同步 chrome.storage.local 到 localStorage 缓存，保证同步 load() 可用 */
  if (hasExt && chrome.storage && chrome.storage.local) {
    try {
      chrome.storage.local.get(['prefs', 'floatingBtn'], function (res) {
        if (!res) return;
        try {
          if (res.prefs !== undefined) localStorage.setItem('dvd:prefs', JSON.stringify(res.prefs));
          if (res.floatingBtn !== undefined) localStorage.setItem('dvd:floatingBtn', JSON.stringify(res.floatingBtn));
        } catch (e) {}
      });
    } catch (e) {}
  }

  DVD.platform = {
    env: hasExt ? 'extension' : (hasGM ? 'userscript' : 'web'),

    get: function (k, dflt) {
      try {
        if (hasGM) {
          var v = GM_getValue(k);
          return v === undefined ? dflt : v;
        }
        var raw = localStorage.getItem('dvd:' + k);
        return raw === null ? dflt : JSON.parse(raw);
      } catch (e) { return dflt; }
    },

    set: function (k, v) {
      try {
        if (hasGM) { GM_setValue(k, v); return true; }
        localStorage.setItem('dvd:' + k, JSON.stringify(v));
        if (hasExt && chrome.storage && chrome.storage.local) {
          var obj = {};
          obj[k] = v;
          chrome.storage.local.set(obj);
        }
        return true;
      } catch (e) { return false; }
    },

    /* 跨域请求：扩展模式走 background Service Worker，Userscript 走 GM_xmlhttpRequest，回退 fetch */
    request: function (opt) {
      if (hasExt) {
        return sendExt({
          type: 'DVD_FETCH',
          opt: {
            method: opt.method || 'GET',
            url: opt.url,
            headers: opt.headers || {},
            body: opt.body,
            timeout: opt.timeout || 20000
          }
        }).then(function (r) {
          if (!r) throw new Error('empty background response');
          if (r.err) throw new Error(r.err);
          return { ok: !!r.ok, status: r.status || 0, text: r.text || '' };
        });
      }
      return new Promise(function (resolve, reject) {
        if (typeof GM_xmlhttpRequest === 'function') {
          GM_xmlhttpRequest({
            method: opt.method || 'GET', url: opt.url,
            headers: opt.headers || {}, data: opt.body,
            timeout: opt.timeout || 20000,
            onload: function (r) { resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, text: r.responseText }); },
            onerror: function () { reject(new Error('network')); },
            ontimeout: function () { reject(new Error('timeout')); }
          });
          return;
        }
        fetch(opt.url, { method: opt.method || 'GET', headers: opt.headers || {}, body: opt.body })
          .then(function (r) { return r.text().then(function (t) { resolve({ ok: r.ok, status: r.status, text: t }); }); })
          .catch(reject);
      });
    },

    /* 保存二进制文件：扩展模式走 chrome.downloads，Userscript 走 GM_download，回退 blob + a[download] */
    saveBlob: function (url, filename, referer) {
      if (hasExt) {
        return sendExt({
          type: 'DVD_DOWNLOAD',
          url: url,
          filename: filename,
          referer: referer || ''
        }).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.err) || 'download failed');
          return filename;
        });
      }
      return new Promise(function (resolve, reject) {
        if (typeof GM_download === 'function') {
          GM_download({
            url: url, name: filename, saveAs: false,
            headers: referer ? { Referer: referer } : undefined,
            onload: function () { resolve(filename); },
            onerror: function (e) { reject(new Error('download: ' + (e && e.error))); },
            ontimeout: function () { reject(new Error('download timeout')); }
          });
          return;
        }
        fetch(url, { headers: referer ? { Referer: referer } : {} })
          .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.blob(); })
          .then(function (b) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(b); a.download = filename;
            document.body.appendChild(a); a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
            resolve(filename);
          })
          .catch(reject);
      });
    },

    /* 保存文本文件：扩展模式走 background data URL 下载，其他环境走 Blob + a[download] */
    saveText: function (text, filename) {
      if (hasExt) {
        return sendExt({
          type: 'DVD_DOWNLOAD_TEXT',
          text: text,
          filename: filename
        }).then(function (r) {
          if (!r || !r.ok) throw new Error((r && r.err) || 'text download failed');
          return filename;
        });
      }
      return new Promise(function (resolve, reject) {
        try {
          var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = filename;
          document.body.appendChild(a); a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
          resolve(filename);
        } catch (e) {
          reject(e);
        }
      });
    },

    /* 获取当前标签页嗅探到的网络媒体（仅扩展模式可用） */
    getSniffedMedia: function () {
      if (!hasExt) return Promise.resolve([]);
      return sendExt({ type: 'DVD_GET_SNIFFED' })
        .then(function (r) { return (r && Array.isArray(r.items)) ? r.items : []; })
        .catch(function () { return []; });
    }
  };
})(window);

/* ---- src/storage/preferences.js ---- */
/* 六类资源偏好：默认只勾 media，其余 false */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};
  var KEY = 'prefs';
  var DEFAULTS = { media: true, music: false, cover: false, music_cover: false, avatar: false, text: false };
  var KEYS = ['media', 'music', 'cover', 'music_cover', 'avatar', 'text'];

  function normalize(o) {
    var out = {};
    KEYS.forEach(function (k) { out[k] = (o && typeof o[k] === 'boolean') ? o[k] : DEFAULTS[k]; });
    return out;
  }

  DVD.storage = {
    KEYS: KEYS,
    DEFAULTS: DEFAULTS,
    normalize: normalize,
    load: function () { return normalize(DVD.platform.get(KEY, null)); },
    save: function (o) { return DVD.platform.set(KEY, normalize(o)); }
  };
})(window);

/* ---- src/core/arbiter.js ---- */
/* 作品 ID 仲裁：纯函数，无 DOM 依赖，可直接单元测试。
 * 规则（v3.3 保留）：
 *  - 候选必须来自不同来源，按可信度排序
 *  - URL 显式标识（path / modal_id / vid）与浮层播放器有裁决权
 *  - 无权威来源且候选互相矛盾 → 拒绝，绝不回退旧上下文
 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  var PRI = {
    'url:path': 100, 'url:modal_id': 96, 'url:vid': 94,
    'dialog-video': 92, 'feed-active-video': 85,
    'video-href': 70, 'video-attr': 65, 'recent-click': 30
  };

  function decide(candidates) {
    var list = (candidates || []).filter(function (c) { return c && c.id; });
    var ids = [];
    list.forEach(function (c) { if (ids.indexOf(c.id) < 0) ids.push(c.id); });

    var ranked = list.slice().sort(function (a, b) { return (PRI[b.via] || 0) - (PRI[a.via] || 0); });
    var top = ranked[0];
    var out = { ids: ids, chosen: null, conflict: false, note: '' };

    if (ids.length === 1) {
      out.chosen = { id: ids[0], via: (top && top.via) || 'single' };
      return out;
    }
    if (ids.length === 0) return out;

    var authoritative = top && (top.via.indexOf('url:') === 0 || top.via === 'dialog-video');
    if (authoritative) {
      out.chosen = { id: top.id, via: top.via };
      var others = ids.filter(function (x) { return x !== top.id; });
      if (others.length) out.note = 'dom-disagrees:' + others.join(',');
      return out;
    }
    out.conflict = true;
    out.note = 'multi:' + ids.join(',');
    return out;
  }

  DVD.arbiter = { decide: decide, PRIORITY: PRI };
})(window);

/* ---- src/core/resolver.js ---- */
/* 作品上下文对外接口：冻结一次任务的作品信息，落盘前不再变化 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function snapshot(r, descOf) {
    if (!r || !r.chosen) return null;
    var title = r.title || (descOf ? descOf(r.bestEl) : '');
    return Object.freeze({
      taskId: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      platform: r.platform || 'douyin',
      platformLabel: r.platformLabel || '抖音',
      awemeId: String(r.chosen.id),
      itemId: String(r.chosen.id),
      via: r.chosen.via,
      page: r.page || location.pathname,
      pageUrl: r.pageUrl || location.href,
      referer: r.referer || location.origin + '/',
      title: String(title || '').trim(),
      resolved: r.resolved || null,
      capturedAt: Date.now()
    });
  }

  DVD.resolver = { snapshot: snapshot };
})(window);

/* ---- src/core/downloader.js ---- */
/* 下载引擎：多平台解析 → 组装任务 → 落盘。任务绑定在 snapshot 上，不受页面切换影响。 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};
  var API = 'https://parse.rcuts.com:8443/v1/parse';
  var UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 aweme_8.3.1 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/zh Region/CN';

  function sanitize(s) {
    return String(s || '').replace(/[\\/:*?"<>|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  function extOf(u, fallback) {
    var m = String(u || '').split('?')[0].match(/\.(mp4|webm|mov|m4s|m4a|mp3|aac|flv|jpe?g|png|webp|gif)$/i);
    if (!m) return fallback || '.jpg';
    var e = m[1].toLowerCase().replace('jpeg', 'jpg');
    return '.' + e;
  }
  function stamp() { return new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14); }
  function topQuality(q) { return String(q || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean)[0] || ''; }

  function parseDouyinApi(id, quality) {
    return DVD.platform.request({
      method: 'POST', url: API,
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ url: 'https://www.douyin.com/video/' + id, sv: '1', client: 'ios-shortcut', quality: quality || 'all' }),
      timeout: 20000
    }).then(function (r) {
      var j = null;
      try { j = JSON.parse(r.text); } catch (e) {}
      if (!j) return { err: 'invalid json' };
      if (j.code !== 0 || !j.data) return { err: 'code=' + j.code + ' ' + (j.msg || '') };
      return { data: j.data };
    }).catch(function (e) {
      return { err: e && e.message ? e.message : 'request failed' };
    });
  }

  function buildJob(d, snap) {
    var sel = (snap && snap.selected) || [];
    var job = [];
    var type = String(d.type || '').toLowerCase();
    var seen = Object.create(null);
    var imgs = (d.medias || []).filter(function (m) { return m && m.type === 'image' && m.url; })
      .map(function (m, i) { return { url: m.url, index: typeof m.index === 'number' ? m.index : i }; })
      .sort(function (a, b) { return a.index - b.index; })
      .filter(function (m) { return seen[m.url] ? false : (seen[m.url] = 1, true); });

    if (sel.indexOf('media') >= 0) {
      if (type !== 'video' && imgs.length) {
        imgs.forEach(function (m, i) {
          job.push({ k: 'media', url: m.url, ext: extOf(m.url, '.jpg'), seq: i + 1 });
        });
      } else {
        var v = d.video || ((d.medias || [])[0] && d.medias[0].url) || '';
        if (v) job.push({ k: 'media', url: v, ext: extOf(v, '.mp4'), seq: 0 });
      }
    }
    var musicUrl = (d.music && d.music.url) || d.audio || '';
    if (sel.indexOf('music') >= 0 && musicUrl) job.push({ k: 'music', url: musicUrl, ext: extOf(musicUrl, '.mp3'), seq: 0 });
    if (sel.indexOf('cover') >= 0 && d.cover) job.push({ k: 'cover', url: d.cover, ext: extOf(d.cover, '.jpg'), tag: '_cover', seq: 0 });
    var mc = (d.music && d.music.cover) || '';
    if (sel.indexOf('music_cover') >= 0 && mc) job.push({ k: 'music_cover', url: mc, ext: extOf(mc, '.jpg'), tag: '_music_cover', seq: 0 });
    var av = (d.author && d.author.avatar) || d.avatar || '';
    if (sel.indexOf('avatar') >= 0 && av) job.push({ k: 'avatar', url: av, ext: extOf(av, '.jpg'), tag: '_avatar', seq: 0 });
    return job;
  }

  function hasMediaPayload(d) {
    if (!d) return false;
    return !!(d.video || (d.medias && d.medias.length) || (d.music && d.music.url) || d.audio || d.cover || (d.author && d.author.avatar) || d.avatar);
  }

  function mergeSniffedIntoData(data, sniffed) {
    var d = Object.assign({}, data || {});
    if (!d.video && Array.isArray(sniffed) && sniffed.length) {
      var vids = sniffed.filter(function (s) { return s.kind === 'video' && s.url && s.url.indexOf('blob:') !== 0; });
      var auds = sniffed.filter(function (s) { return s.kind === 'audio' && s.url && s.url.indexOf('blob:') !== 0; });
      if (vids.length) {
        vids.sort(function (a, b) { return (b.size || 0) - (a.size || 0); });
        d.video = vids[0].url;
        d.type = d.type || 'video';
      }
      if (!d.audio && (!d.music || !d.music.url) && auds.length) {
        d.audio = auds[0].url;
      }
    }
    return d;
  }

  function resolveTaskData(task) {
    var platform = task.platform || 'douyin';
    var itemId = String(task.itemId || task.awemeId || '');
    var adapter = DVD.registry && DVD.registry.get ? DVD.registry.get(platform) : null;

    /* 1. 如果适配器提供了异步解析（如 Bilibili API / 小红书状态），优先调用 */
    var p = Promise.resolve(task.resolved || null);
    if (adapter && typeof adapter.fetchDetails === 'function') {
      p = p.then(function (cur) {
        if (cur && (cur.video || (cur.medias && cur.medias.length))) return cur;
        return adapter.fetchDetails(task).then(function (extra) {
          return Object.assign({}, cur || {}, extra || {});
        }).catch(function () { return cur; });
      });
    }

    /* 2. 抖音专用：若页面直出不足，调 parse.rcuts.com，再回退到嗅探流 */
    if (platform === 'douyin' && /^\d{8,}$/.test(itemId)) {
      p = p.then(function (cur) {
        if (cur && (cur.video || (cur.medias && cur.medias.length))) return cur;
        return parseDouyinApi(itemId, 'all').then(function (r) {
          if (r.err) return cur || { _err: r.err };
          var d = r.data;
          var got = String(d.id || '');
          if (got && got !== itemId) return cur || { _err: 'id mismatch' };
          var q = topQuality(d.quality_list);
          if (q && d.quality !== q) {
            return parseDouyinApi(itemId, q).then(function (r2) {
              return (!r2.err && String(r2.data.id || '') === itemId) ? r2.data : d;
            });
          }
          return d;
        });
      });
    }

    /* 3. 通用兜底：合并网络嗅探到的音视频流 */
    return p.then(function (data) {
      if (hasMediaPayload(data) && (data.video || (data.medias && data.medias.length))) return data;
      return DVD.platform.getSniffedMedia().then(function (sniffed) {
        var merged = mergeSniffedIntoData(data, sniffed);
        if (!hasMediaPayload(merged) && data && data._err) throw new Error(data._err);
        return merged;
      });
    });
  }

  function start(task) {
    var itemId = String(task.itemId || task.awemeId || '');
    var taskId = task.taskId || task.task_id || ('t' + Date.now().toString(36));
    var platform = task.platform || 'douyin';
    var T = '[DVD] task=' + taskId + ' [' + platform + ']';
    console.log(T + ' start id=' + itemId + ' via=' + task.via + ' selected=' + (task.selected || []).join(','));

    return resolveTaskData(task).then(function (data) {
      if (!data) return { ok: false, err: 'no media data' };
      var title = String(data.title || data.desc || task.title || platform).trim();
      var base = sanitize(title) || platform;
      var sel = task.selected || [];
      var job = buildJob(data, { selected: sel });
      var name = base + '_' + stamp();
      var referer = data.referer || task.referer || task.pageUrl || 'https://www.douyin.com/';
      var files = [], chain = Promise.resolve();

      job.forEach(function (item) {
        chain = chain.then(function () {
          var fn = name + (item.seq ? '_' + String(item.seq).padStart(2, '0') : '') + (item.tag || '') + item.ext;
          return DVD.platform.saveBlob(item.url, fn, referer)
            .then(function () { files.push(fn); console.log(T + ' ok ' + item.k + ' -> ' + fn); })
            .catch(function (e) { console.warn(T + ' fail ' + item.k + ' ' + e.message); });
        });
      });

      if (sel.indexOf('text') >= 0 && title) {
        chain = chain.then(function () {
          return DVD.platform.saveText(title + '\n', name + '.txt')
            .then(function () { files.push(name + '.txt'); console.log(T + ' ok text'); })
            .catch(function (e) { console.warn(T + ' fail text ' + e.message); });
        });
      }

      return chain.then(function () {
        console.log(T + ' DONE files=' + files.length + ' :: ' + files.join(' | '));
        return { ok: files.length > 0, files: files, err: files.length ? '' : '未获取到可下载资源' };
      });
    }).catch(function (e) {
      console.warn(T + ' FAILED ' + e.message);
      return { ok: false, err: e.message };
    });
  }

  DVD.downloader = {
    start: start,
    buildJob: buildJob,
    sanitize: sanitize,
    extOf: extOf,
    topQuality: topQuality,
    mergeSniffedIntoData: mergeSniffedIntoData
  };
})(window);

/* ---- src/adapters/registry.js ---- */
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

/* ---- src/adapters/douyin.js ---- */
/* 抖音页面适配层：把 DOM 状态转成候选作品 ID 列表。
 * DOM 改版时只改这一层。所有 v3.3 保护机制在此保留：
 *  - 路由变化清空点击上下文
 *  - href 优先于可能滞留的 data-e2e-vid
 *  - 无 URL 标识且无浮层时，只接受正在播放且可见的播放器
 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};
  var area = function (el) {
    var r = el.getBoundingClientRect();
    var w = Math.max(0, Math.min(r.right, window.innerWidth) - Math.max(r.left, 0));
    var h = Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0));
    return w * h;
  };
  var lastClick = null;     // { id, ts, path }
  var lastPath = location.pathname;

  function idLike(s) { return /^\d{8,}$/.test(String(s || '')); }

  function attrsOf(el) {
    if (!el || !el.getAttribute) return '';
    var v = el.getAttribute('data-e2e-vid') || el.getAttribute('data-aweme-id') ||
            el.getAttribute('data-vid') || el.getAttribute('data-id');
    return idLike(v) ? String(v) : '';
  }

  function urlIds() {
    var out = [];
    var m = location.search.match(/[?&]modal_id=(\d{8,})/);
    if (m) out.push({ id: m[1], via: 'url:modal_id' });
    var p = location.pathname.match(/\/video\/(\d{8,})/) || location.pathname.match(/\/note\/(\d{8,})/);
    if (p) out.push({ id: p[1], via: 'url:path' });
    var v = location.search.match(/[?&]vid=(\d{8,})/);
    if (v) out.push({ id: v[1], via: 'url:vid' });
    return out;
  }

  /* 宿主：href 优先（渲染态更可信），attr 次之；两者不一致时用 href 并记录 */
  function hostOf(v) {
    var n = v, byHref = null, byAttr = null;
    for (var i = 0; i < 14 && n; i++) {
      if (!byAttr) { var a = attrsOf(n); if (a) byAttr = { id: a, el: n }; }
      if (!byHref && n.getAttribute) {
        var h = n.getAttribute('href');
        if (h) {
          var m = String(h).match(/\/video\/(\d{8,})/) || String(h).match(/[?&]modal_id=(\d{8,})/);
          if (m) byHref = { id: m[1], el: n };
        }
      }
      n = n.parentElement;
    }
    if (byHref) return { id: byHref.id, el: byHref.el, via: 'href', attrDisagree: (byAttr && byAttr.id !== byHref.id) ? byAttr.id : '' };
    return byAttr ? { id: byAttr.id, el: byAttr.el, via: 'attr', attrDisagree: '' } : null;
  }

  function onScreen(v) {
    var r = v.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return false;
    var w = Math.max(0, Math.min(r.right, window.innerWidth) - Math.max(r.left, 0));
    var h = Math.max(0, Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0));
    return (w * h) >= (r.width * r.height) * 0.3;
  }

  /* 只有"内部真的含播放器"的可见浮层才算作品浮层；登录弹窗等一律忽略 */
  function dialogScope() {
    var list = document.querySelectorAll('[role="dialog"], [data-e2e="video-detail"], [class*="modal"], [class*="Modal"]');
    for (var i = 0; i < list.length && i < 8; i++) {
      var d = list[i];
      var r = d.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (!d.querySelector('video')) continue;
      return d;
    }
    return null;
  }

  function resolveCurrent() {
    var out = { videos: document.querySelectorAll('video').length, candidates: [], chosen: null,
                conflict: false, note: '', page: location.pathname };

    if (location.pathname !== lastPath) {      // SPA 切路由：旧点击上下文立即作废
      lastPath = location.pathname;
      lastClick = null;
    }

    urlIds().forEach(function (c) { out.candidates.push({ id: c.id, via: c.via }); });
    var hasUrl = out.candidates.length > 0;

    var act = document.querySelector('[data-e2e="feed-active-video"][data-e2e-vid]');
    if (act) {
      var ar = act.getBoundingClientRect();
      if (ar.width > 0 && ar.height > 0) out.candidates.push({ id: act.getAttribute('data-e2e-vid'), via: 'feed-active-video' });
      else out.note = 'active-hidden';
    }

    var scope = dialogScope();
    var best = null, skipped = 0;
    [].slice.call((scope || document).querySelectorAll('video')).forEach(function (v) {
      if (!onScreen(v)) { skipped++; return; }
      var h = hostOf(v);
      if (!h) { skipped++; return; }
      var playing = !v.paused && !v.ended && v.currentTime > 0;
      /* 无 URL 标识、无浮层时：播放中的才算"当前作品"，否则视为残留播放器 */
      if (!hasUrl && !scope && !playing) { skipped++; return; }
      var a = area(v);
      var score = a + (playing ? 5e5 : 0);
      if (!best || score > best.score) {
        best = { id: h.id, via: (scope ? 'dialog-video' : (h.via === 'href' ? 'video-href' : 'video-attr')),
                 score: score, el: v, playing: playing, attrDisagree: h.attrDisagree };
      }
    });
    if (best) {
      out.candidates.push({ id: best.id, via: best.via });
      out.play = best.playing;
      if (best.attrDisagree) out.note = (out.note ? out.note + ';' : '') + 'attr-stale:' + best.attrDisagree;
    }
    out.bestEl = best ? best.el : null;
    out.scope = scope;
    out.skipped = skipped;

    if (lastClick && lastClick.path === location.pathname && Date.now() - lastClick.ts < 30000) {
      out.candidates.push({ id: lastClick.id, via: 'recent-click' });
    }

    var d = DVD.arbiter.decide(out.candidates);
    out.ids = d.ids; out.chosen = d.chosen; out.conflict = d.conflict;
    out.platform = 'douyin';
    out.platformLabel = '抖音';
    if (d.note) out.note = (out.note ? out.note + ';' : '') + d.note;
    return out;
  }

  document.addEventListener('click', function (e) {
    var n = e.target;
    for (var i = 0; i < 14 && n; i++) {
      var id = attrsOf(n);
      if (id) { lastClick = { id: id, ts: Date.now(), path: location.pathname }; return; }
      var href = n.getAttribute && n.getAttribute('href');
      if (href) {
        var m = String(href).match(/\/video\/(\d{8,})/) || String(href).match(/[?&]modal_id=(\d{8,})/);
        if (m) { lastClick = { id: m[1], ts: Date.now(), path: location.pathname }; return; }
      }
      n = n.parentElement;
    }
  }, true);

  DVD.adapter = {
    name: 'douyin',
    label: '抖音',
    match: function (loc) { return /(^|\.)douyin\.com$/i.test((loc && loc.hostname) || ''); },
    resolveCurrent: resolveCurrent,
    descOf: function (el) {
      var scope = (el && el.closest && el.closest('[data-e2e="feed-item"]')) || document;
      var d = scope.querySelector('[data-e2e="video-desc"], [data-e2e="browse-video-desc"]');
      if (!d) d = document.querySelector('[data-e2e="video-desc"], [data-e2e="browse-video-desc"]');
      return d ? d.textContent.trim() : '';
    }
  };
  if (DVD.registry) DVD.registry.register(DVD.adapter);
})(window);

/* ---- src/adapters/bilibili.js ---- */
/* 哔哩哔哩 (Bilibili) 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var m = location.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
    if (m) return { id: m[1], kind: 'bvid', via: 'url:bvid' };
    var av = location.pathname.match(/\/video\/av(\d+)/i);
    if (av) return { id: av[1], kind: 'aid', via: 'url:aid' };
    var bvq = location.search.match(/[?&]bvid=(BV[0-9A-Za-z]+)/i);
    if (bvq) return { id: bvq[1], kind: 'bvid', via: 'url:query' };
    return null;
  }

  function descOf() {
    var h1 = document.querySelector('h1.video-title, h1[title], .video-title');
    if (h1 && h1.textContent) return h1.textContent.trim();
    return (DVD.dom && DVD.dom.meta('og:title')) || document.title || '';
  }

  function resolveCurrent() {
    var info = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    if (!info && !bestEl) return { chosen: null, platform: 'bilibili', platformLabel: '哔哩哔哩' };
    var id = info ? info.id : ('bili_' + Date.now());
    var via = info ? info.via : 'dom-video';
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    var cover = DVD.dom ? DVD.dom.meta('og:image') : '';
    return {
      platform: 'bilibili',
      platformLabel: '哔哩哔哩',
      chosen: { id: id, via: via },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: 'https://www.bilibili.com/',
      title: descOf(),
      resolved: {
        type: 'video',
        video: vSrc,
        cover: cover ? cover.replace(/^http:/, 'https:') : '',
        referer: 'https://www.bilibili.com/'
      }
    };
  }

  function fetchDetails(task) {
    var id = String(task.itemId || task.awemeId || '');
    var q = /^BV/i.test(id) ? ('bvid=' + encodeURIComponent(id)) : (/^\d+$/.test(id) ? ('aid=' + id) : '');
    if (!q) return Promise.resolve(null);

    return DVD.platform.request({
      method: 'GET',
      url: 'https://api.bilibili.com/x/web-interface/view?' + q,
      timeout: 15000
    }).then(function (r) {
      var j = null;
      try { j = JSON.parse(r.text); } catch (e) {}
      if (!j || j.code !== 0 || !j.data) return null;
      var d = j.data;
      var cid = d.cid || (d.pages && d.pages[0] && d.pages[0].cid);
      var out = {
        type: 'video',
        title: d.title || task.title || '',
        desc: d.desc || '',
        cover: (d.pic || '').replace(/^http:/, 'https:'),
        author: { avatar: ((d.owner && d.owner.face) || '').replace(/^http:/, 'https:') },
        referer: 'https://www.bilibili.com/'
      };
      if (!cid) return out;

      var pq = 'bvid=' + encodeURIComponent(d.bvid || id) + '&cid=' + cid + '&qn=80&fnval=1&platform=html5&high_quality=1';
      return DVD.platform.request({
        method: 'GET',
        url: 'https://api.bilibili.com/x/player/playurl?' + pq,
        timeout: 15000
      }).then(function (pr) {
        var pj = null;
        try { pj = JSON.parse(pr.text); } catch (e) {}
        var durl = pj && pj.data && pj.data.durl;
        if (durl && durl[0] && durl[0].url) {
          out.video = durl[0].url;
          return out;
        }
        return DVD.platform.request({
          method: 'GET',
          url: 'https://api.bilibili.com/x/player/playurl?bvid=' + encodeURIComponent(d.bvid || id) + '&cid=' + cid + '&qn=80&fnval=1',
          timeout: 15000
        }).then(function (pr2) {
          var pj2 = null;
          try { pj2 = JSON.parse(pr2.text); } catch (e) {}
          var durl2 = pj2 && pj2.data && pj2.data.durl;
          if (durl2 && durl2[0] && durl2[0].url) out.video = durl2[0].url;
          return out;
        }).catch(function () { return out; });
      }).catch(function () { return out; });
    }).catch(function () { return null; });
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'bilibili',
      label: '哔哩哔哩',
      match: function (loc) { return /(^|\.)bilibili\.com$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf,
      fetchDetails: fetchDetails
    });
  }
})(window);

/* ---- src/adapters/xiaohongshu.js ---- */
/* 小红书 (Xiaohongshu) 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var m = location.pathname.match(/\/(?:explore|discovery\/item)\/([0-9a-zA-Z]+)/);
    return m ? m[1] : '';
  }

  function descOf() {
    var t = document.querySelector('#detail-title, .note-content .title, #detail-desc, .desc');
    if (t && t.textContent) return t.textContent.trim();
    return (DVD.dom && DVD.dom.meta('og:title')) || document.title || '';
  }

  function collectImages() {
    var seen = Object.create(null);
    var imgs = [];
    var els = document.querySelectorAll('.swiper-slide img, .note-slider img, [class*="carousel"] img, .media-container img');
    for (var i = 0; i < els.length; i++) {
      var u = els[i].getAttribute('src') || els[i].getAttribute('data-src') || '';
      if (!u || u.indexOf('http') !== 0 || seen[u]) continue;
      seen[u] = 1;
      imgs.push({ type: 'image', url: u, index: imgs.length });
    }
    if (!imgs.length && DVD.dom) {
      var og = DVD.dom.meta('og:image');
      if (og) imgs.push({ type: 'image', url: og, index: 0 });
    }
    return imgs;
  }

  function resolveCurrent() {
    var id = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    if (!vSrc && DVD.dom) vSrc = DVD.dom.meta('og:video');
    var imgs = collectImages();
    if (!id && !bestEl && !imgs.length) return { chosen: null, platform: 'xiaohongshu', platformLabel: '小红书' };

    var avEl = document.querySelector('.author-wrapper img, .user-info img, [class*="avatar"] img');
    var avatar = avEl ? (avEl.getAttribute('src') || '') : '';
    var cover = DVD.dom ? DVD.dom.meta('og:image') : (imgs[0] ? imgs[0].url : '');
    var isVideo = !!(bestEl || vSrc);

    return {
      platform: 'xiaohongshu',
      platformLabel: '小红书',
      chosen: { id: id || ('xhs_' + Date.now()), via: id ? 'url:path' : 'dom-media' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: 'https://www.xiaohongshu.com/',
      title: descOf(),
      resolved: {
        type: isVideo ? 'video' : 'image',
        video: vSrc,
        medias: isVideo ? [] : imgs,
        cover: cover,
        author: { avatar: avatar },
        referer: 'https://www.xiaohongshu.com/'
      }
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'xiaohongshu',
      label: '小红书',
      match: function (loc) { return /(^|\.)xiaohongshu\.com$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/adapters/kuaishou.js ---- */
/* 快手 (Kuaishou) 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var m = location.pathname.match(/\/short-video\/([A-Za-z0-9_-]+)/);
    if (m) return m[1];
    var q = location.search.match(/[?&]photoId=([A-Za-z0-9_-]+)/);
    return q ? q[1] : '';
  }

  function descOf() {
    var d = document.querySelector('.video-info-title, [class*="video-desc"], .caption');
    if (d && d.textContent) return d.textContent.trim();
    return (DVD.dom && DVD.dom.meta('og:title')) || document.title || '';
  }

  function resolveCurrent() {
    var id = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    if (!id && !bestEl) return { chosen: null, platform: 'kuaishou', platformLabel: '快手' };
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    var cover = DVD.dom ? DVD.dom.meta('og:image') : '';
    var avEl = document.querySelector('[class*="avatar"] img');
    return {
      platform: 'kuaishou',
      platformLabel: '快手',
      chosen: { id: id || ('ks_' + Date.now()), via: id ? 'url:path' : 'dom-video' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: 'https://www.kuaishou.com/',
      title: descOf(),
      resolved: {
        type: 'video',
        video: vSrc,
        cover: cover,
        author: { avatar: avEl ? (avEl.getAttribute('src') || '') : '' },
        referer: 'https://www.kuaishou.com/'
      }
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'kuaishou',
      label: '快手',
      match: function (loc) { return /(^|\.)kuaishou\.com$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/adapters/weibo.js ---- */
/* 微博 (Weibo) 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var m = location.pathname.match(/\/(?:tv\/show|detail)\/([0-9:]+)/) || location.pathname.match(/\/\d+\/([A-Za-z0-9]+)/);
    return m ? m[1] : '';
  }

  function descOf() {
    var d = document.querySelector('[class*="detail_wbtext"], .wbpro-feed-content, [node-type="feed_list_content"]');
    if (d && d.textContent) return d.textContent.trim();
    return (DVD.dom && DVD.dom.meta('og:title')) || document.title || '';
  }

  function resolveCurrent() {
    var id = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    if (!id && !bestEl) return { chosen: null, platform: 'weibo', platformLabel: '微博' };
    var cover = (bestEl && bestEl.getAttribute && bestEl.getAttribute('poster')) || (DVD.dom && DVD.dom.meta('og:image')) || '';
    return {
      platform: 'weibo',
      platformLabel: '微博',
      chosen: { id: id || ('wb_' + Date.now()), via: id ? 'url:path' : 'dom-video' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: 'https://weibo.com/',
      title: descOf(),
      resolved: {
        type: 'video',
        video: vSrc,
        cover: cover,
        referer: 'https://weibo.com/'
      }
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'weibo',
      label: '微博',
      match: function (loc) { return /(^|\.)weibo\.(com|cn)$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/adapters/twitter.js ---- */
/* X / Twitter 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var m = location.pathname.match(/\/status\/(\d+)/);
    return m ? m[1] : '';
  }

  function descOf() {
    var t = document.querySelector('[data-testid="tweetText"]');
    if (t && t.textContent) return t.textContent.trim();
    return (DVD.dom && DVD.dom.meta('og:description')) || document.title || '';
  }

  function collectImages() {
    var seen = Object.create(null);
    var imgs = [];
    var els = document.querySelectorAll('img[src*="pbs.twimg.com/media/"]');
    for (var i = 0; i < els.length; i++) {
      var u = els[i].getAttribute('src') || '';
      if (!u) continue;
      var hi = u.replace(/([?&])name=[^&]+/, '$1name=orig');
      if (seen[hi]) continue;
      seen[hi] = 1;
      imgs.push({ type: 'image', url: hi, index: imgs.length });
    }
    return imgs;
  }

  function resolveCurrent() {
    var id = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    var imgs = collectImages();
    if (!id && !bestEl && !imgs.length) return { chosen: null, platform: 'twitter', platformLabel: 'X / Twitter' };
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    var cover = (bestEl && bestEl.getAttribute && bestEl.getAttribute('poster')) || '';
    var avEl = document.querySelector('[data-testid="Tweet-User-Avatar"] img');
    return {
      platform: 'twitter',
      platformLabel: 'X / Twitter',
      chosen: { id: id || ('x_' + Date.now()), via: id ? 'url:status' : 'dom-media' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: location.origin + '/',
      title: descOf(),
      resolved: {
        type: (bestEl || vSrc) ? 'video' : 'image',
        video: vSrc,
        medias: (bestEl || vSrc) ? [] : imgs,
        cover: cover,
        author: { avatar: avEl ? (avEl.getAttribute('src') || '') : '' },
        referer: location.origin + '/'
      }
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'twitter',
      label: 'X / Twitter',
      match: function (loc) { return /(^|\.)(x|twitter)\.com$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/adapters/tiktok.js ---- */
/* TikTok 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var m = location.pathname.match(/\/video\/(\d+)/);
    return m ? m[1] : '';
  }

  function descOf() {
    var d = document.querySelector('[data-e2e="browse-video-desc"], [data-e2e="video-desc"], h1');
    if (d && d.textContent) return d.textContent.trim();
    return (DVD.dom && DVD.dom.meta('og:title')) || document.title || '';
  }

  function readUniversalData(id) {
    try {
      var el = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
      if (!el || !el.textContent) return null;
      var j = JSON.parse(el.textContent);
      var scope = j && j.__DEFAULT_SCOPE__ && j.__DEFAULT_SCOPE__['webapp.video-detail'];
      var item = scope && scope.itemInfo && scope.itemInfo.itemStruct;
      if (!item || (id && String(item.id) !== String(id))) return null;
      return {
        type: 'video',
        video: (item.video && (item.video.playAddr || item.video.downloadAddr)) || '',
        cover: (item.video && (item.video.cover || item.video.originCover)) || '',
        music: {
          url: (item.music && item.music.playUrl) || '',
          cover: (item.music && item.music.coverLarge) || ''
        },
        author: { avatar: (item.author && item.author.avatarLarger) || '' },
        title: item.desc || ''
      };
    } catch (e) { return null; }
  }

  function resolveCurrent() {
    var id = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    if (!id && !bestEl) return { chosen: null, platform: 'tiktok', platformLabel: 'TikTok' };
    var data = readUniversalData(id) || {
      type: 'video',
      video: DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '',
      cover: DVD.dom ? DVD.dom.meta('og:image') : ''
    };
    data.referer = 'https://www.tiktok.com/';
    return {
      platform: 'tiktok',
      platformLabel: 'TikTok',
      chosen: { id: id || ('tt_' + Date.now()), via: id ? 'url:path' : 'dom-video' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: 'https://www.tiktok.com/',
      title: data.title || descOf(),
      resolved: data
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'tiktok',
      label: 'TikTok',
      match: function (loc) { return /(^|\.)tiktok\.com$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/adapters/youtube.js ---- */
/* YouTube 适配器 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function extractId() {
    var v = location.search.match(/[?&]v=([A-Za-z0-9_-]{6,})/);
    if (v) return v[1];
    var s = location.pathname.match(/\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,})/);
    return s ? s[1] : '';
  }

  function descOf() {
    var t = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1, meta[name="title"]');
    if (t) return (t.textContent || t.getAttribute('content') || '').trim();
    return (DVD.dom && DVD.dom.meta('og:title')) || document.title || '';
  }

  function resolveCurrent() {
    var id = extractId();
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    if (!id && !bestEl) return { chosen: null, platform: 'youtube', platformLabel: 'YouTube' };
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    var cover = id ? ('https://i.ytimg.com/vi/' + id + '/maxresdefault.jpg') : (DVD.dom ? DVD.dom.meta('og:image') : '');
    var avEl = document.querySelector('#owner #img, ytd-video-owner-renderer #img');
    return {
      platform: 'youtube',
      platformLabel: 'YouTube',
      chosen: { id: id || ('yt_' + Date.now()), via: id ? 'url:v' : 'dom-video' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: 'https://www.youtube.com/',
      title: descOf(),
      resolved: {
        type: 'video',
        video: vSrc,
        cover: cover,
        author: { avatar: avEl ? (avEl.getAttribute('src') || '') : '' },
        referer: 'https://www.youtube.com/'
      }
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'youtube',
      label: 'YouTube',
      match: function (loc) { return /(^|\.)(youtube\.com|youtu\.be)$/i.test((loc && loc.hostname) || ''); },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/adapters/generic.js ---- */
/* 通用网页适配器：支持任意包含 <video> / <audio> / og:video / 网络嗅探流媒体 的网站 */
(function (global) {
  'use strict';
  var DVD = global.DVD = global.DVD || {};

  function descOf() {
    return (DVD.dom && (DVD.dom.meta('og:title') || DVD.dom.meta('twitter:title'))) || document.title || location.hostname || 'media';
  }

  function resolveCurrent() {
    var bestEl = DVD.dom ? DVD.dom.visibleVideo() : null;
    var vSrc = DVD.dom ? DVD.dom.directVideoSrc(bestEl) : '';
    if (!vSrc && DVD.dom) vSrc = DVD.dom.meta('og:video:secure_url') || DVD.dom.meta('og:video');

    var audioEl = !bestEl && document.querySelector ? document.querySelector('audio[src]') : null;
    var aSrc = audioEl ? (audioEl.currentSrc || audioEl.src || '') : '';
    if (aSrc.indexOf('blob:') === 0) aSrc = '';

    var cover = (bestEl && bestEl.getAttribute && bestEl.getAttribute('poster')) ||
      (DVD.dom && DVD.dom.meta('og:image')) || '';

    /* 在扩展模式下即使 DOM 是 blob:，也可由下载引擎合并 background 嗅探到的真实音视频流 */
    var hasSniffer = DVD.platform && DVD.platform.env === 'extension';
    if (!bestEl && !vSrc && !aSrc && !hasSniffer) {
      return { chosen: null, platform: 'generic', platformLabel: '通用嗅探' };
    }

    return {
      platform: 'generic',
      platformLabel: '通用嗅探',
      chosen: { id: location.hostname + '_' + Date.now(), via: bestEl ? 'dom-video' : 'page-sniff' },
      bestEl: bestEl,
      page: location.pathname,
      pageUrl: location.href,
      referer: location.href,
      title: descOf(),
      resolved: {
        type: 'video',
        video: vSrc,
        audio: aSrc,
        cover: cover,
        referer: location.href
      }
    };
  }

  if (DVD.registry) {
    DVD.registry.register({
      name: 'generic',
      label: '通用嗅探',
      match: function () { return true; },
      resolveCurrent: resolveCurrent,
      descOf: descOf
    });
  }
})(window);

/* ---- src/ui/panel.js ---- */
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

/* ---- src/userscript.js ---- */
(function (global) {
  'use strict';
  var DVD = global.DVD;
  if (!DVD || !DVD.ui) { console.error('[DVD] modules missing'); return; }
  DVD.ui.mount();
})(window);
