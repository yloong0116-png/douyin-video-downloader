const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const DIST = path.join(__dirname, '..', 'dist', 'douyin-video-downloader.user.js');
const EXT_DIR = path.join(__dirname, '..', 'dist', 'extension');

test('构建产物存在（Userscript 与独立扩展）', () => {
  assert.ok(fs.existsSync(DIST), '缺少 userscript 产物，请先运行 npm run build');
  assert.ok(fs.existsSync(path.join(EXT_DIR, 'manifest.json')), '缺少 extension/manifest.json');
  assert.ok(fs.existsSync(path.join(EXT_DIR, 'background.js')), '缺少 extension/background.js');
  assert.ok(fs.existsSync(path.join(EXT_DIR, 'popup.html')), '缺少 extension/popup.html');
  assert.ok(fs.existsSync(path.join(EXT_DIR, 'popup.js')), '缺少 extension/popup.js');
  assert.ok(fs.existsSync(path.join(EXT_DIR, 'content.js')), '缺少 extension/content.js');
  assert.ok(fs.existsSync(path.join(EXT_DIR, 'icons', 'icon128.png')), '缺少 extension/icons/icon128.png');
});

test('独立扩展 manifest.json 为合法 MV3 且无外部依赖', () => {
  const m = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.ok(m.permissions.includes('downloads'));
  assert.ok(m.permissions.includes('storage'));
  assert.ok(m.permissions.includes('webRequest'));
  assert.ok(m.host_permissions.includes('<all_urls>'));
  assert.equal(m.background.service_worker, 'background.js');
  assert.equal(m.action.default_popup, 'popup.html');
});

test('userscript header 合法', () => {
  const s = fs.readFileSync(DIST, 'utf8');
  assert.match(s, /^\/\/ ==UserScript==/);
  assert.match(s, /@name\s+Douyin Video Downloader/);
  assert.match(s, /@match\s+https:\/\/www\.douyin\.com\/\*/);
  assert.match(s, /@grant\s+GM_download/);
  assert.match(s, /\/\/ ==\/UserScript==/);
});

test('模块按依赖顺序拼接', () => {
  const s = fs.readFileSync(DIST, 'utf8');
  const order = [
    'src/platform/browser.js',
    'src/storage/preferences.js',
    'src/core/arbiter.js',
    'src/core/resolver.js',
    'src/core/downloader.js',
    'src/adapters/registry.js',
    'src/adapters/douyin.js',
    'src/adapters/generic.js',
    'src/ui/panel.js',
    'src/userscript.js'
  ];
  let last = -1;
  for (const m of order) {
    const i = s.indexOf('/* ---- ' + m + ' ---- */');
    assert.ok(i > last, m + ' 顺序错误或缺失');
    last = i;
  }
});

test('产物中不含宿主私有依赖', () => {
  const s = fs.readFileSync(DIST, 'utf8');
  assert.equal(s.includes('__dySave'), false);
  assert.equal(s.includes('__dySetPrefs'), false);
  assert.equal(s.includes('__DY_PREFS'), false);
});
