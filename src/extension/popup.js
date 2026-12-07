'use strict';

(function () {
  var DEFAULTS = { media: true, music: false, cover: false, music_cover: false, avatar: false, text: false };
  var KEYS = ['media', 'music', 'cover', 'music_cover', 'avatar', 'text'];

  var activeTab = null;
  var currentSnapshot = null;

  var elBadge = document.getElementById('platformBadge');
  var elVia = document.getElementById('workVia');
  var elTitle = document.getElementById('workTitle');
  var elBtnDown = document.getElementById('btnDownload');
  var elBtnSave = document.getElementById('btnSavePrefs');
  var elSniffList = document.getElementById('sniffList');
  var elSniffCount = document.getElementById('sniffCount');
  var elBtnClear = document.getElementById('btnClearSniff');
  var elChkFloating = document.getElementById('chkFloating');
  var elStatus = document.getElementById('statusMsg');

  function setStatus(msg, isErr) {
    elStatus.textContent = msg || '';
    elStatus.className = isErr ? 'status err' : 'status';
  }

  function normalizePrefs(o) {
    var out = {};
    KEYS.forEach(function (k) { out[k] = (o && typeof o[k] === 'boolean') ? o[k] : DEFAULTS[k]; });
    return out;
  }

  function applyPrefs(prefs) {
    var boxes = document.querySelectorAll('#optsGrid input[type="checkbox"]');
    for (var i = 0; i < boxes.length; i++) {
      var k = boxes[i].getAttribute('data-k');
      boxes[i].checked = !!prefs[k];
    }
  }

  function readPrefs() {
    var out = {};
    var boxes = document.querySelectorAll('#optsGrid input[type="checkbox"]');
    for (var i = 0; i < boxes.length; i++) {
      out[boxes[i].getAttribute('data-k')] = boxes[i].checked;
    }
    return normalizePrefs(out);
  }

  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return '未知大小';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function sanitize(s) {
    return String(s || 'media').replace(/[\\/:*?"<>|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'media';
  }

  function renderSniffed(items) {
    elSniffCount.textContent = String(items.length);
    if (!items.length) {
      elSniffList.innerHTML = '<div class="empty">播放视频后会自动捕获直链</div>';
      return;
    }
    elSniffList.innerHTML = '';
    items.forEach(function (item, idx) {
      var row = document.createElement('div');
      row.className = 'sniff-item';

      var meta = document.createElement('div');
      meta.className = 'sniff-meta';
      var name = document.createElement('div');
      name.className = 'sniff-name';
      name.textContent = '[' + item.ext.toUpperCase() + '] ' + (item.host || 'media');
      name.title = item.url;
      var sub = document.createElement('div');
      sub.className = 'sniff-sub';
      sub.textContent = item.kind + ' · ' + formatSize(item.size);
      meta.appendChild(name);
      meta.appendChild(sub);

      var btn = document.createElement('button');
      btn.className = 'btn-primary btn-sm';
      btn.textContent = '下载';
      btn.addEventListener('click', function () {
        var base = sanitize(currentSnapshot && currentSnapshot.title ? currentSnapshot.title : (activeTab && activeTab.title));
        var fn = base + '_' + (idx + 1) + '.' + (item.ext || 'mp4');
        setStatus('正在启动下载...');
        chrome.runtime.sendMessage({
          type: 'DVD_DOWNLOAD',
          url: item.url,
          filename: fn,
          referer: (activeTab && activeTab.url) || ''
        }, function (res) {
          if (res && res.ok) setStatus('已加入浏览器下载队列: ' + fn);
          else setStatus('下载失败: ' + ((res && res.err) || '未知错误'), true);
        });
      });

      row.appendChild(meta);
      row.appendChild(btn);
      elSniffList.appendChild(row);
    });
  }

  function loadSniffed(tabId) {
    chrome.runtime.sendMessage({ type: 'DVD_GET_SNIFFED', tabId: tabId }, function (res) {
      if (chrome.runtime.lastError) return;
      renderSniffed((res && res.items) || []);
    });
  }

  chrome.storage.local.get(['prefs', 'floatingBtn'], function (res) {
    applyPrefs(normalizePrefs(res && res.prefs));
    elChkFloating.checked = (res && typeof res.floatingBtn === 'boolean') ? res.floatingBtn : true;
  });

  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    activeTab = tabs && tabs[0];
    if (!activeTab) {
      elTitle.textContent = '未找到活动标签页';
      elBtnDown.disabled = true;
      return;
    }

    loadSniffed(activeTab.id);

    chrome.tabs.sendMessage(activeTab.id, { type: 'DVD_RESOLVE_PAGE' }, function (res) {
      if (chrome.runtime.lastError || !res) {
        elBadge.textContent = '受限页面';
        elTitle.textContent = activeTab.title || '当前页面不支持脚本注入（可尝试下方嗅探列表）';
        elBtnDown.disabled = true;
        return;
      }
      elBadge.textContent = res.platformLabel || res.platform || '通用';
      if (res.ok && res.snapshot) {
        currentSnapshot = res.snapshot;
        elVia.textContent = res.snapshot.via || '';
        elTitle.textContent = res.snapshot.title || res.snapshot.itemId || activeTab.title || '已识别当前作品';
        elBtnDown.disabled = false;
      } else {
        elTitle.textContent = '未识别到具体作品，可播放后从下方嗅探列表下载';
        elBtnDown.disabled = true;
      }
    });
  });

  elBtnDown.addEventListener('click', function () {
    if (!activeTab || !currentSnapshot) return;
    var selected = KEYS.filter(function (k) {
      var cb = document.querySelector('#optsGrid input[data-k="' + k + '"]');
      return cb && cb.checked;
    });
    if (!selected.length) {
      setStatus('请至少选择一项下载内容', true);
      return;
    }
    elBtnDown.disabled = true;
    setStatus('正在解析并开始下载...');
    var task = Object.assign({}, currentSnapshot, { selected: selected });
    chrome.tabs.sendMessage(activeTab.id, { type: 'DVD_START_TASK', task: task }, function (res) {
      elBtnDown.disabled = false;
      if (chrome.runtime.lastError) {
        setStatus('页面通信失败，请刷新页面后重试', true);
        return;
      }
      if (res && res.ok) setStatus('已开始下载 ' + res.files.length + ' 个文件');
      else setStatus('下载失败: ' + ((res && res.err) || '未获取到直链'), true);
    });
  });

  elBtnSave.addEventListener('click', function () {
    var next = readPrefs();
    chrome.storage.local.set({ prefs: next }, function () {
      setStatus('默认选项已保存');
    });
  });

  elBtnClear.addEventListener('click', function () {
    if (!activeTab) return;
    chrome.runtime.sendMessage({ type: 'DVD_CLEAR_SNIFFED', tabId: activeTab.id }, function () {
      renderSniffed([]);
    });
  });

  elChkFloating.addEventListener('change', function () {
    var visible = elChkFloating.checked;
    chrome.storage.local.set({ floatingBtn: visible });
    if (activeTab) {
      chrome.tabs.sendMessage(activeTab.id, { type: 'DVD_TOGGLE_FLOATING', visible: visible }, function () {
        void chrome.runtime.lastError;
      });
    }
  });
})();
