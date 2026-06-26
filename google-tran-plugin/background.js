const MENU_PARENT = 'ai-translate-parent';
const MENU_DIRECT = 'ai-translate-direct';
const MENU_POLISH = 'ai-translate-polish';
const MENU_TERMS = 'ai-translate-terms';

const DEFAULT_CONFIG = {
  apiBaseUrl: 'http://192.168.40.113:8088',
  apiKey: 'sk-IP2ly5ONjm79tsQPRZrMz6HzYRTLs7GwtrmtixhXbL5gkM7K',
  modelName: 'qwen3.6-plus',
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  blockSensitive: true
};

const SENSITIVE_URL_PATTERNS = [
  /^chrome:\/\//i,
  /^chrome-extension:\/\//i,
  /^edge:\/\//i,
  /^about:/i,
  /^devtools:\/\//i,
  /^file:\/\//i,
  /^view-source:/i
];

const PROMPTS = {
  [MENU_DIRECT]: (sourceLang, targetLang) =>
    `翻译助手：${sourceLang}→${targetLang}。只输出译文，无解释、无思考过程。`,
  [MENU_POLISH]: (sourceLang, targetLang) =>
    `润色翻译：${sourceLang}→${targetLang}。优化语序措辞，只输出润色译文。`,
  [MENU_TERMS]: (sourceLang, targetLang) =>
    `术语翻译：${sourceLang}→${targetLang}。格式：\n【译文】...\n【术语说明】关键术语释义（无则写"无特殊术语"）。`
};

const LANG_LABELS = {
  auto: '自动检测',
  en: '英语',
  ja: '日语',
  ko: '韩语',
  fr: '法语',
  'zh-CN': '简体中文'
};

function getLangLabel(code) {
  return LANG_LABELS[code] || code;
}

function isSensitiveUrl(url) {
  if (!url) return true;
  return SENSITIVE_URL_PATTERNS.some((re) => re.test(url));
}

function normalizeBaseUrl(url) {
  return (url || '').trim().replace(/\/+$/, '');
}

function createContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_PARENT,
      title: 'AI智能翻译',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: MENU_DIRECT,
      parentId: MENU_PARENT,
      title: '直译翻译',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: MENU_POLISH,
      parentId: MENU_PARENT,
      title: '润色优化',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: MENU_TERMS,
      parentId: MENU_PARENT,
      title: '术语解析',
      contexts: ['selection']
    });
  });
}

async function getConfig() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULT_CONFIG));
  return { ...DEFAULT_CONFIG, ...stored };
}

function estimateMaxTokens(text, mode) {
  const base = Math.ceil(text.length * 1.5);
  const caps = { [MENU_DIRECT]: 512, [MENU_POLISH]: 768, [MENU_TERMS]: 1024 };
  const cap = caps[mode] || 512;
  return Math.min(cap, Math.max(128, base));
}

function formatUserText(userText) {
  const text = (userText || '').trim();
  const lines = text.split('\n').filter((l) => l.trim());
  const hasTable =
    text.includes('\t') ||
    (lines.length >= 2 && lines.some((l) => l.split('\t').length >= 2));

  if (hasTable) {
    const cellCount = lines.reduce((sum, l) => sum + l.split('\t').length, 0);
    return (
      `【表格】约${cellCount}个单元格。禁止Markdown表格（禁止|和---）。仅用Tab分列、换行分行，按从左到右、从上到下顺序逐格输出译文，不要标题行说明。\n\n` +
      text
    );
  }
  if (lines.length >= 2) {
    return (
      '【多段/列表】每条独立一行，行数与原文块数一致。禁止Markdown、禁止合并成一段。\n\n' +
      text
    );
  }
  return text;
}

function buildPayload(config, systemPrompt, userText, mode) {
  return {
    model: config.modelName,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: formatUserText(userText) }
    ],
    temperature: 0.2,
    max_tokens: estimateMaxTokens(userText, mode),
    enable_thinking: false
  };
}

async function fetchWithTimeout(url, options, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function splitLongText(text, maxLen = 3000) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  const paragraphs = text.split(/\n\n+/);
  let current = '';
  for (const p of paragraphs) {
    if ((current + '\n\n' + p).length > maxLen) {
      if (current) chunks.push(current.trim());
      if (p.length > maxLen) {
        for (let i = 0; i < p.length; i += maxLen) chunks.push(p.slice(i, i + maxLen));
        current = '';
      } else {
        current = p;
      }
    } else {
      current = current ? current + '\n\n' + p : p;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

function parseApiError(status, bodyText) {
  let detail = bodyText;
  try {
    const json = JSON.parse(bodyText);
    detail = json.error?.message || json.message || bodyText;
  } catch (_) { /* ignore */ }
  if (status === 401 || status === 403) return 'API密钥无效，请检查插件设置';
  if (status === 429) return '接口限流，请稍后重试';
  if (status >= 500) return `服务端错误 (${status})：${detail}`;
  return `请求失败 (${status})：${detail}`;
}

async function callLLM(config, systemPrompt, userText, mode) {
  const baseUrl = normalizeBaseUrl(config.apiBaseUrl);
  const url = `${baseUrl}/v1/chat/completions`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`
    },
    body: JSON.stringify(buildPayload(config, systemPrompt, userText, mode))
  });

  const body = await res.text();
  if (!res.ok) throw new Error(parseApiError(res.status, body));

  const data = JSON.parse(body);
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('接口返回异常，未找到翻译结果');
  return content.trim();
}

async function translateText(mode, text, config) {
  const sourceLabel = getLangLabel(config.sourceLang);
  const targetLabel = getLangLabel(config.targetLang);
  const promptFn = PROMPTS[mode] || PROMPTS[MENU_DIRECT];
  const systemPrompt = promptFn(sourceLabel, targetLabel);
  const chunks = splitLongText(text);

  if (chunks.length === 1) {
    return callLLM(config, systemPrompt, chunks[0], mode);
  }
  const parts = await Promise.all(chunks.map((c) => callLLM(config, systemPrompt, c, mode)));
  return parts.join('\n\n');
}

async function saveHistory(record) {
  const { history = [] } = await chrome.storage.local.get('history');
  const next = [
    {
      time: Date.now(),
      mode: record.mode,
      original: record.original.slice(0, 500),
      translation: record.translation.slice(0, 500)
    },
    ...history
  ].slice(0, 20);
  await chrome.storage.local.set({ history: next });
}

async function pingFrame(tabId, frameId) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { action: 'ping' }, { frameId });
    return !!res?.ok;
  } catch (_) {
    return false;
  }
}

async function injectContentScript(tabId, frameIds) {
  const target = frameIds
    ? { tabId, frameIds }
    : { tabId, allFrames: true };
  await chrome.scripting.executeScript({
    ...target,
    files: ['content.js']
  });
}

async function findActiveFrame(tabId, perferFrameId) {
  if (perferFrameId != null && (await pingFrame(tabId, perferFrameId))) {
    return perferFrameId;
  }

  const frames = await chrome.webNavigation.getAllFrames({ tabId }).catch(() => []);
  for (const f of frames) {
    if (f.frameId === perferFrameId) continue;
    if (await pingFrame(tabId, f.frameId)) return f.frameId;
  }

  return null;
}

async function ensureContentScript(tabId, frameId = 0) {
  if (await pingFrame(tabId, frameId)) return frameId;

  for (let i = 0; i < 3; i++) {
    try {
      await injectContentScript(tabId, [frameId]);
      await new Promise((r) => setTimeout(r, 120 * (i + 1)));
      if (await pingFrame(tabId, frameId)) return frameId;
    } catch (_) { /* try all frames */ }

    try {
      await injectContentScript(tabId, null);
      await new Promise((r) => setTimeout(r, 200 * (i + 1)));
      const active = await findActiveFrame(tabId, frameId);
      if (active != null) return active;
    } catch (_) { /* continue */ }
  }

  return null;
}

async function sendToTab(tabId, frameId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message, { frameId });
  } catch (e) {
    return { ok: false, error: e?.message || '无法连接页面脚本，请刷新页面后重试' };
  }
}

async function registerContentScripts() {
  try {
    await chrome.scripting.unregisterContentScripts({ ids: ['llm-translate'] });
  } catch (_) { /* ignore */ }

  await chrome.scripting.registerContentScripts([
    {
      id: 'llm-translate',
      matches: ['<all_urls>'],
      js: ['content.js'],
      css: ['style.css'],
      runAt: 'document_idle',
      allFrames: true
    }
  ]);
}

async function injectOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.all(
    tabs.map(async (tab) => {
      if (!tab.id) return;
      try {
        await injectContentScript(tab.id, null);
      } catch (_) { /* ignore */ }
    })
  );
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'llm-translate') return;

  port.onMessage.addListener(async (msg) => {
    if (msg.action !== 'translate') return;
    try {
      const config = await getConfig();
      const translation = await translateText(msg.mode, msg.text, config);
      const modeLabels = {
        [MENU_DIRECT]: '直译翻译',
        [MENU_POLISH]: '润色优化',
        [MENU_TERMS]: '术语解析'
      };
      saveHistory({
        mode: modeLabels[msg.mode] || msg.mode,
        original: msg.text,
        translation
      });
      port.postMessage({ ok: true, translation });
    } catch (e) {
      let message = e?.message || '翻译失败';
      if (e?.name === 'AbortError') message = '请求超时，请检查接口地址';
      port.postMessage({ ok: false, error: message });
    }
  });
});

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get(['apiBaseUrl']);
  if (!stored.apiBaseUrl) await chrome.storage.local.set(DEFAULT_CONFIG);
  createContextMenus();
  await registerContentScripts();
  await injectOpenTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  createContextMenus();
  await registerContentScripts();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const mode = info.menuItemId;
  if (![MENU_DIRECT, MENU_POLISH, MENU_TERMS].includes(mode)) return;

  const text = (info.selectionText || '').trim();
  if (!tab?.id) return;

  const frameId = info.frameId ?? 0;
  const activeFrameId = await ensureContentScript(tab.id, frameId);

  if (activeFrameId == null) {
    const fallbackFrame = frameId;
    try {
      await sendToTab(tab.id, fallbackFrame, {
        action: 'notify',
        type: 'error',
        message: '无法连接页面，请按 F5 刷新本页后重试'
      });
    } catch (_) {
      /* page blocks extension completely */
    }
    return;
  }

  if (!text) {
    await sendToTab(tab.id, activeFrameId, {
      action: 'notify',
      type: 'error',
      message: '请先选中需要翻译的文本'
    });
    return;
  }

  const config = await getConfig();
  if (config.blockSensitive && isSensitiveUrl(tab.url)) {
    await sendToTab(tab.id, activeFrameId, {
      action: 'notify',
      type: 'error',
      message: '当前页面不支持翻译（系统/本地页面）'
    });
    return;
  }

  await sendToTab(tab.id, activeFrameId, {
    action: 'startTranslate',
    mode,
    text
  });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'ping') {
    sendResponse({ ok: true });
    return true;
  }
  if (msg.action === 'getConfig') {
    getConfig().then(sendResponse);
    return true;
  }
  return false;
});
