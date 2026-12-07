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
