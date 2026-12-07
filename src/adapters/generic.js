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
