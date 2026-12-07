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
