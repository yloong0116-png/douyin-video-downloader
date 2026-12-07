# 安装指南

## 方式一：独立浏览器扩展（推荐，零依赖）

支持 Chrome 88+、Edge 88+、Brave、Arc、Vivaldi 等 Chromium 内核浏览器：

1. 获取本仓库代码（或运行 `npm run build` 生成最新产物）。
2. 在浏览器地址栏输入 `chrome://extensions/`（Edge 为 `edge://extensions/`）。
3. 打开右上角的 **开发者模式**。
4. 点击 **加载已解压的扩展程序**，选择项目里的 `dist/extension` 文件夹。
5. 固定扩展图标到工具栏，打开抖音、B站、小红书或任意视频网页即可直接下载。

## 方式二：Userscript 脚本管理器

1. 安装 Tampermonkey 或 Violentmonkey。
2. 导入 `dist/douyin-video-downloader.user.js`。
