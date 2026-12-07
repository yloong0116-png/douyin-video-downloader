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
