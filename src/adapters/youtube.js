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
