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
