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
