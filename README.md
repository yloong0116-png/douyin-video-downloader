# Video Downloader (抖音及全网视频下载器)

一个**完全独立**的 Manifest V3 浏览器扩展（同时保留 Userscript 构建），**无需 Tampermonkey、Node.js 或任何外部依赖**，装进 Chrome / Edge / Brave 等 Chromium 内核浏览器即可直接下载。

> 第三方工具，与各内容平台无任何隶属或合作关系。请遵守平台规则与内容权利人的授权范围。

### [⬇ 点此一键安装到油猴（Tampermonkey / Violentmonkey）](https://github.com/yloong0116-png/douyin-video-downloader/raw/main/dist/douyin-video-downloader.user.js)

> 已安装 Tampermonkey 或 Violentmonkey 的浏览器，直接点击上方链接即可弹出安装页一键安装；若希望零依赖独立运行，也可按下方方式加载扩展。

## 核心特性

- **零外部依赖，开箱即用**：原生 Manifest V3 扩展，后台 Service Worker 直接处理跨域请求、Referer 规则与原生浏览器下载。
- **多平台支持**：
  - 专用适配器：抖音、哔哩哔哩 (Bilibili)、小红书、快手、微博、X / Twitter、TikTok、YouTube
  - 通用网页嗅探：支持任意包含 HTML5 视频、音频或网络媒体流的网站
- **双重入口**：
  - 浏览器工具栏弹窗：查看当前作品与实时嗅探到的 `.mp4` / `.m4a` / `.mp3` / `.webm` / `.m3u8` 媒体流，一键下载
  - 页面悬浮按钮 `⬇`：六类资源可勾选（视频/图文、背景音乐、视频封面、音乐封面、作者头像、视频文案）
- **任务级冻结**：点击下载时锁定当前作品上下文，切换视频不串台。

## 安装方法（独立浏览器扩展，推荐）

1. 打开 Chrome（或 Edge / Brave）扩展管理页：`chrome://extensions/`（Edge 为 `edge://extensions/`）
2. 开启右上角「开发者模式」
3. 点击「加载已解压的扩展程序」，选择本仓库中的 `dist/extension` 目录
4. 扩展即刻生效，无需任何脚本管理器或本地服务。

## 兼容模式（Userscript）

如果你仍希望通过 Tampermonkey / Violentmonkey 使用，构建产物仍保留在 `dist/douyin-video-downloader.user.js`。

## 开发与构建

```bash
npm run build     # 零依赖构建 dist/extension/ 与 dist/douyin-video-downloader.user.js
npm test          # 运行 25 项核心逻辑与扩展结构单元测试
```

## 已知限制

- 抖音作品解析在页面直出与网络嗅探之外，仍保留第三方接口 `parse.rcuts.com` 作为补充。
- 采用 DRM 加密或纯分片 MSE（未提供直链）的流媒体受浏览器安全策略限制，仅能捕获浏览器实际请求的媒体分片或封面/文案。
- 扩展沙箱限制文件保存路径，所有文件均保存至浏览器默认下载目录。
