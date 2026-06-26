# API Forge（原 Copy XHR）

Chrome DevTools 扩展：**接口排查报告**一键生成。融合 [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) 的网络能力思路，面向前端日常联调、发给后端、对接 Cursor AI。

## 功能概览

| 能力 | 说明 |
|------|------|
| **HAR 同步** | 从 Network 拉取完整 HAR（含 Preserve log 历史），不必先打开本面板 |
| **实时监听** | 新请求自动入列表 |
| **重发调试** | 选中请求后可编辑 Query / Body 并在页面内重发 |
| **复制最新** | 一键复制刚完成的请求（对标 MCP `get_network_request` 场景） |
| **类型过滤** | XHR / Fetch / Preflight / WS / Script / Doc / Other 多选 |
| **失败过滤** | 仅显示 4xx / 5xx |
| **耗时分解** | blocked、dns、ssl、connect、send、**TTFB (wait)**、receive |
| **Initiator** | 请求发起栈摘要 |
| **控制台关联** | 注入采集页内 error/warn，按请求时间 ±8s 打包 |
| **导出** | 复制 JSON / Markdown / curl；**下载 JSON**；**下载 HAR 单条片段** |
| **脱敏** | Authorization、Cookie、token 等（可关） |
| **分页** | 每页 25 条，适合长列表 |

## 安装

1. Chrome 打开 `chrome://extensions`
2. 开启 **开发者模式**
3. **加载已解压的扩展程序** → 选择 `copy-xhr` 目录
4. 若曾装过旧版，点扩展卡片 **重新加载**

## 使用（3 步）

1. 打开业务页，**F12** → 顶部选 **API Forge** 面板  
2. Network 勾选 **Preserve log**，点 **同步 HAR**（或直接在页面调接口）  
3. 点击列表中的请求 → **复制 JSON** / **复制 Markdown**；或点 **复制最新**

**快捷操作**

- 双击列表项 → 直接复制 JSON  
- `Ctrl+Enter` → 复制当前选中项 JSON  

## 与 chrome-devtools-mcp 如何配合

| 场景 | 用 API Forge 扩展 | 用 Cursor + chrome-devtools-mcp |
|------|------------------------|--------------------------------|
| 已登录内网、发给后端 | ✅ 复制/下载报告 | |
| AI 分析性能、批量扫请求 | | ✅ `list_network_requests` |
| 自动化点页面、录 trace | | ✅ Puppeteer + Performance 工具 |

Cursor MCP 配置示例：

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "command": "npx",
      "args": ["-y", "chrome-devtools-mcp@latest", "--autoConnect"]
    }
  }
}
```

需在 Chrome `chrome://inspect/#remote-debugging` 开启远程调试；敏感环境勿对含机密页面开 Agent。

## 报告 JSON 结构（v2）

```json
{
  "meta": { "copiedAt", "pageUrl", "resourceType", "startedDateTime", "reporterVersion" },
  "request": { "method", "url", "query", "headers", "body", "bodyEncoding" },
  "response": { "status", "headers", "body", "timingMs", "timings": { "wait", "dns", ... } },
  "initiator": { "type", "url", "lineNumber", "stack" },
  "console": [{ "t", "level", "text", "stack" }],
  "curl": "..."
}
```

## 项目结构

```
copy-xhr/
├── manifest.json
├── devtools.html / devtools.js
├── panel.html / panel.css / panel.js
└── lib/
    ├── harStore.js       # HAR + 实时请求仓库
    ├── consoleCapture.js # 页面 console 采集
    ├── formatRequest.js  # 报告组装
    ├── exportUtil.js     # 文件下载
    ├── parseBody.js
    └── sanitize.js
```

## 常见问题

**列表为空？**  
点 **同步 HAR**；确认 Network 有请求且 Preserve log 已开；勾选 XHR/Fetch 类型。

**响应体为空？**  
HAR 未缓存 body 时，在 Network 里重新触发该请求后再复制；或选列表里带 `getContent` 的最新记录。

**控制台关联不全？**  
仅采集**注入后**的 console；刷新页面后会重新注入。跨域 iframe 内日志可能采不到。

## 版本

- **2.0.0** — API Forge：HAR 同步、控制台关联、Initiator、耗时、分页、下载  
- 1.0.0 — 初始 Copy XHR 面板
