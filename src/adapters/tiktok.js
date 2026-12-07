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
