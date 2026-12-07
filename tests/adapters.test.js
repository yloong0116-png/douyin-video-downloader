const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./helper');

const MODS = [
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
  'src/adapters/generic.js'
];

test('多平台域名路由到对应适配器，未知域名回退通用嗅探', () => {
  const DVD = load(MODS);
  const cases = [
    ['www.douyin.com', 'douyin'],
    ['www.bilibili.com', 'bilibili'],
    ['www.xiaohongshu.com', 'xiaohongshu'],
    ['www.kuaishou.com', 'kuaishou'],
    ['weibo.com', 'weibo'],
    ['x.com', 'twitter'],
    ['twitter.com', 'twitter'],
    ['www.tiktok.com', 'tiktok'],
    ['www.youtube.com', 'youtube'],
    ['vimeo.com', 'generic'],
    ['example.org', 'generic']
  ];
  for (const [hostname, expected] of cases) {
    const adapter = DVD.registry.current({ hostname });
    assert.equal(adapter && adapter.name, expected, `${hostname} 应匹配 ${expected}`);
  }
});

test('合并网络嗅探媒体流时选择最大非 blob 视频与音频', () => {
  const DVD = load(MODS);
  const merged = DVD.downloader.mergeSniffedIntoData(
    { type: 'video', video: '' },
    [
      { kind: 'video', url: 'blob:https://example.com/123', size: 9999999 },
      { kind: 'video', url: 'https://cdn.example.com/small.mp4', size: 100000 },
      { kind: 'video', url: 'https://cdn.example.com/hd.mp4', size: 5000000 },
      { kind: 'audio', url: 'https://cdn.example.com/bg.m4a', size: 800000 }
    ]
  );
  assert.equal(merged.video, 'https://cdn.example.com/hd.mp4');
  assert.equal(merged.audio, 'https://cdn.example.com/bg.m4a');
});
