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
