# AI大模型翻译 Chrome 插件

基于大模型 OpenAI 兼容 API 的右键翻译插件（Manifest V3）。

## 安装

1. 打开 Chrome → `chrome://extensions/`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」，选择本项目目录

## 使用

1. 在任意网页选中文本
2. 右键 → **AI智能翻译** → 选择「直译翻译 / 润色优化 / 术语解析」
3. 在选中位置附近弹出翻译结果，可一键复制

## 配置

点击浏览器工具栏插件图标，可修改：

- 接口地址（默认 `http://192.168.40.113:8088`）
- API 密钥、模型名称（默认 `qwen3.6-plus`）
- 源语言 / 目标语言
- 隐私页面拦截开关

## 目录结构

```
├── manifest.json
├── background.js    # 右键菜单、API 请求
├── content.js       # Shadow DOM 悬浮弹窗
├── popup.html/js    # 设置页
├── style.css
└── icons/
```
