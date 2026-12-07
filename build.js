/* 零依赖构建：同时生成独立浏览器扩展 (dist/extension/) 与 Userscript (dist/douyin-video-downloader.user.js) */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const pkg = require('./package.json');

const ORDER = [
  'src/platform/browser.js',
  'src/storage/preferences.js',
  'src/core/arbiter.js',
  'src/core/resolver.js',
  'src/core/downloader.js',
  'src/adapters/registry.js',
  'src/adapters/douyin.js',
  'src/adapters/bilibili.js',
  'src/adapters/xiaohongshu.js',
  'src/adapters/kuaishou.js',
  'src/adapters/weibo.js',
  'src/adapters/twitter.js',
  'src/adapters/tiktok.js',
  'src/adapters/youtube.js',
  'src/adapters/generic.js',
  'src/ui/panel.js',
  'src/userscript.js'
];

const body = ORDER.map(f => {
  const code = fs.readFileSync(path.join(__dirname, f), 'utf8');
  return '/* ---- ' + f + ' ---- */\n' + code;
}).join('\n');

/* 1. 构建 Userscript */
const header = `// ==UserScript==
// @name         Douyin Video Downloader
// @name:zh-CN   全网视频下载器 (抖音 / B站 / 小红书 / 通用)
// @namespace    https://github.com/yloong0116-png/douyin-video-downloader
// @version      ${pkg.version}
// @description  Save videos, images, music, covers, avatars and captions across Douyin and other platforms
// @author       YG
// @license      MIT
// @match        https://www.douyin.com/*
// @match        https://www.bilibili.com/*
// @match        https://www.xiaohongshu.com/*
// @match        https://www.kuaishou.com/*
// @match        https://weibo.com/*
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://www.tiktok.com/*
// @match        https://www.youtube.com/*
// @match        https://*/*
// @match        http://*/*
// @connect      parse.rcuts.com
// @connect      api.bilibili.com
// @connect      *
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @run-at       document-idle
// @noframes
// ==/UserScript==

`;

const distDir = path.join(__dirname, 'dist');
fs.mkdirSync(distDir, { recursive: true });
const userJsPath = path.join(distDir, 'douyin-video-downloader.user.js');
fs.writeFileSync(userJsPath, header + body, 'utf8');

/* 2. 构建独立浏览器扩展 (Manifest V3) */
const extDir = path.join(distDir, 'extension');
const iconsDir = path.join(extDir, 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'src/extension/manifest.json'), 'utf8'));
manifest.version = pkg.version;
fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

['background.js', 'popup.html', 'popup.js'].forEach(file => {
  fs.copyFileSync(
    path.join(__dirname, 'src/extension', file),
    path.join(extDir, file)
  );
});

const contentBanner = '/* Universal Video Downloader v' + pkg.version + ' (Standalone MV3 Extension) */\n' +
  'window.DVD = window.DVD || {}; window.DVD.VERSION = ' + JSON.stringify(pkg.version) + ';\n';
fs.writeFileSync(path.join(extDir, 'content.js'), contentBanner + body, 'utf8');

/* 3. 纯 Node 生成 PNG 图标（零外部依赖） */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function makeIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const rCorner = size * 0.22;
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = Math.max(rCorner - x, x - (size - 1 - rCorner), 0);
      const dy = Math.max(rCorner - y, y - (size - 1 - rCorner), 0);
      const inside = (dx * dx + dy * dy) <= (rCorner * rCorner);
      if (!inside) {
        raw[px] = 0; raw[px + 1] = 0; raw[px + 2] = 0; raw[px + 3] = 0;
        continue;
      }
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const inStem = Math.abs(nx - 0.5) <= 0.08 && ny >= 0.22 && ny <= 0.58;
      const inHead = ny >= 0.48 && ny <= 0.72 && Math.abs(nx - 0.5) <= (0.72 - ny) * 0.95;
      const inBar = ny >= 0.76 && ny <= 0.84 && nx >= 0.26 && nx <= 0.74;
      if (inStem || inHead || inBar) {
        raw[px] = 255; raw[px + 1] = 255; raw[px + 2] = 255; raw[px + 3] = 255;
      } else {
        raw[px] = 254; raw[px + 1] = 44; raw[px + 2] = 85; raw[px + 3] = 255;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

[16, 48, 128].forEach(sz => {
  fs.writeFileSync(path.join(iconsDir, 'icon' + sz + '.png'), makeIconPng(sz));
});

console.log('built dist/douyin-video-downloader.user.js ' + fs.statSync(userJsPath).size + ' bytes');
console.log('built dist/extension/ (MV3 standalone extension) v' + pkg.version);
