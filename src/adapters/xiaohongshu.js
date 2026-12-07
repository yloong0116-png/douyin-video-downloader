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
