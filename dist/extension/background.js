/* Manifest V3 Background Service Worker: 跨域请求代理、媒体流嗅探、带 Referer 规则的原生下载 */
'use strict';

var sniffedByTab = Object.create(null);
var ruleSeq = 10000;
var downloadRuleMap = Object.create(null);

function classifyMedia(url, headers) {
  var u = String(url || '');
  if (!u || u.indexOf('http') !== 0) return null;
  var mime = '';
  var size = 0;
  if (Array.isArray(headers)) {
    for (var i = 0; i < headers.length; i++) {
      var n = (headers[i].name || '').toLowerCase();
      if (n === 'content-type') mime = (headers[i].value || '').toLowerCase().split(';')[0].trim();
      if (n === 'content-length') size = parseInt(headers[i].value || '0', 10) || 0;
    }
  }

  var pathPart = u.split('?')[0].toLowerCase();
  var extMatch = pathPart.match(/\.(mp4|m4s|webm|mov|flv|m3u8|mp3|m4a|aac|ogg)$/);
  var ext = extMatch ? extMatch[1] : '';

  var kind = '';
  if (mime.indexOf('video/') === 0 || ['mp4', 'm4s', 'webm', 'mov', 'flv'].indexOf(ext) >= 0) {
    kind = 'video';
  } else if (mime.indexOf('audio/') === 0 || ['mp3', 'm4a', 'aac', 'ogg'].indexOf(ext) >= 0) {
    kind = 'audio';
  } else if (mime.indexOf('mpegurl') >= 0 || ext === 'm3u8') {
    kind = 'stream';
  }
  if (!kind) return null;

  /* 忽略极小的分片或探测请求（< 10KB 且有明确 content-length） */
  if (size > 0 && size < 10240 && kind !== 'stream') return null;

  var host = '';
  try { host = new URL(u).hostname; } catch (e) {}

  return {
    url: u,
    kind: kind,
    mime: mime,
    ext: ext || (kind === 'audio' ? 'm4a' : (kind === 'stream' ? 'm3u8' : 'mp4')),
    size: size,
    host: host,
    ts: Date.now()
  };
}

function recordSniffed(tabId, item) {
  if (typeof tabId !== 'number' || tabId < 0 || !item) return;
  var list = sniffedByTab[tabId] || (sniffedByTab[tabId] = []);
  for (var i = 0; i < list.length; i++) {
    if (list[i].url === item.url) {
      if (item.size > list[i].size) list[i].size = item.size;
      list[i].ts = item.ts;
      return;
    }
  }
  list.unshift(item);
  if (list.length > 50) list.length = 50;
}

if (chrome.webRequest && chrome.webRequest.onHeadersReceived) {
  chrome.webRequest.onHeadersReceived.addListener(
    function (details) {
      if (details.tabId < 0) return;
      var item = classifyMedia(details.url, details.responseHeaders);
      if (item) recordSniffed(details.tabId, item);
    },
    { urls: ['<all_urls>'] },
    ['responseHeaders']
  );
}

if (chrome.tabs) {
  chrome.tabs.onRemoved.addListener(function (tabId) {
    delete sniffedByTab[tabId];
  });
  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
    if (changeInfo.url) {
      delete sniffedByTab[tabId];
    }
  });
}

function cleanupRule(ruleId) {
  if (!ruleId || !chrome.declarativeNetRequest) return;
  chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [ruleId] }, function () {
    void chrome.runtime.lastError;
  });
}

if (chrome.downloads && chrome.downloads.onChanged) {
  chrome.downloads.onChanged.addListener(function (delta) {
    if (!delta || !delta.state) return;
    if (delta.state.current === 'complete' || delta.state.current === 'interrupted') {
      var rid = downloadRuleMap[delta.id];
      if (rid) {
        delete downloadRuleMap[delta.id];
        cleanupRule(rid);
      }
    }
  });
}

function addRefererRule(url, referer) {
  return new Promise(function (resolve) {
    if (!referer || !chrome.declarativeNetRequest || referer.indexOf('http') !== 0) {
      resolve(null);
      return;
    }
    var targetHost = '';
    try { targetHost = new URL(url).hostname; } catch (e) {}
    if (!targetHost) { resolve(null); return; }

    ruleSeq = (ruleSeq >= 19999) ? 10000 : (ruleSeq + 1);
    var id = ruleSeq;
    var origin = '';
    try { origin = new URL(referer).origin; } catch (e) {}

    var reqHeaders = [{ header: 'Referer', operation: 'set', value: referer }];
    if (origin) reqHeaders.push({ header: 'Origin', operation: 'set', value: origin });

    chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [id],
      addRules: [{
        id: id,
        priority: 1,
        action: { type: 'modifyHeaders', requestHeaders: reqHeaders },
        condition: {
          requestDomains: [targetHost],
          resourceTypes: ['other', 'xmlhttprequest', 'media']
        }
      }]
    }, function () {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }
      setTimeout(function () { cleanupRule(id); }, 45000);
      resolve(id);
    });
  });
}

function sanitizeFilename(name) {
  return String(name || 'download').replace(/[\\/:*?"<>|\r\n\t]/g, '_').trim() || 'download';
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;

  if (msg.type === 'DVD_FETCH') {
    var opt = msg.opt || {};
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, opt.timeout || 20000);
    fetch(opt.url, {
      method: opt.method || 'GET',
      headers: opt.headers || {},
      body: opt.body,
      signal: ctrl.signal
    }).then(function (r) {
      return r.text().then(function (t) {
        clearTimeout(timer);
        sendResponse({ ok: r.ok, status: r.status, text: t });
      });
    }).catch(function (e) {
      clearTimeout(timer);
      sendResponse({ ok: false, err: e && e.message ? e.message : 'fetch failed' });
    });
    return true;
  }

  if (msg.type === 'DVD_DOWNLOAD') {
    var url = msg.url;
    var filename = sanitizeFilename(msg.filename);
    var referer = msg.referer || '';
    addRefererRule(url, referer).then(function (ruleId) {
      chrome.downloads.download({
        url: url,
        filename: filename,
        conflictAction: 'uniquify',
        saveAs: false
      }, function (downloadId) {
        if (chrome.runtime.lastError || typeof downloadId !== 'number') {
          if (ruleId) cleanupRule(ruleId);
          sendResponse({ ok: false, err: (chrome.runtime.lastError && chrome.runtime.lastError.message) || 'download rejected' });
          return;
        }
        if (ruleId) downloadRuleMap[downloadId] = ruleId;
        sendResponse({ ok: true, downloadId: downloadId });
      });
    });
    return true;
  }

  if (msg.type === 'DVD_DOWNLOAD_TEXT') {
    var dataUrl = 'data:text/plain;charset=utf-8,' + encodeURIComponent(msg.text || '');
    chrome.downloads.download({
      url: dataUrl,
      filename: sanitizeFilename(msg.filename || 'caption.txt'),
      conflictAction: 'uniquify',
      saveAs: false
    }, function (downloadId) {
      if (chrome.runtime.lastError || typeof downloadId !== 'number') {
        sendResponse({ ok: false, err: (chrome.runtime.lastError && chrome.runtime.lastError.message) || 'text download failed' });
        return;
      }
      sendResponse({ ok: true, downloadId: downloadId });
    });
    return true;
  }

  if (msg.type === 'DVD_GET_SNIFFED') {
    var tid = (typeof msg.tabId === 'number') ? msg.tabId : (sender && sender.tab && sender.tab.id);
    sendResponse({ ok: true, items: (typeof tid === 'number' && sniffedByTab[tid]) ? sniffedByTab[tid] : [] });
    return true;
  }

  if (msg.type === 'DVD_CLEAR_SNIFFED') {
    var ctid = (typeof msg.tabId === 'number') ? msg.tabId : (sender && sender.tab && sender.tab.id);
    if (typeof ctid === 'number') delete sniffedByTab[ctid];
    sendResponse({ ok: true });
    return true;
  }
});
