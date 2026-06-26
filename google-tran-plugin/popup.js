const FIELDS = [
  'apiBaseUrl',
  'apiKey',
  'modelName',
  'sourceLang',
  'targetLang',
  'blockSensitive'
];

const DEFAULT_CONFIG = {
  apiBaseUrl: 'http://192.168.40.113:8088',
  apiKey: 'sk-IP2ly5ONjm79tsQPRZrMz6HzYRTLs7GwtrmtixhXbL5gkM7K',
  modelName: 'qwen3.6-plus',
  sourceLang: 'auto',
  targetLang: 'zh-CN',
  blockSensitive: true
};

function showStatus(text, isError = false) {
  const el = document.getElementById('status');
  el.textContent = text;
  el.className = isError ? 'status err' : 'status';
}

async function loadConfig() {
  const stored = await chrome.storage.local.get([...FIELDS, 'history']);
  const config = { ...DEFAULT_CONFIG, ...stored };

  document.getElementById('apiBaseUrl').value = config.apiBaseUrl;
  document.getElementById('apiKey').value = config.apiKey;
  document.getElementById('modelName').value = config.modelName;
  document.getElementById('sourceLang').value = config.sourceLang;
  document.getElementById('targetLang').value = config.targetLang;
  document.getElementById('blockSensitive').checked = config.blockSensitive !== false;

  renderHistory(stored.history || []);
}

function renderHistory(history) {
  const list = document.getElementById('historyList');
  if (!history.length) {
    list.innerHTML = '<div class="history-item" style="color:#999">暂无记录</div>';
    return;
  }
  list.innerHTML = history
    .map((item) => {
      const time = new Date(item.time).toLocaleString('zh-CN');
      return `<div class="history-item">
        <div class="time">${item.mode || '翻译'} · ${time}</div>
        <div class="text"><strong>原：</strong>${escapeHtml(item.original)}</div>
        <div class="text"><strong>译：</strong>${escapeHtml(item.translation)}</div>
      </div>`;
    })
    .join('');
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

document.getElementById('saveBtn').addEventListener('click', async () => {
  const config = {
    apiBaseUrl: document.getElementById('apiBaseUrl').value.trim(),
    apiKey: document.getElementById('apiKey').value.trim(),
    modelName: document.getElementById('modelName').value.trim(),
    sourceLang: document.getElementById('sourceLang').value,
    targetLang: document.getElementById('targetLang').value,
    blockSensitive: document.getElementById('blockSensitive').checked
  };

  if (!config.apiBaseUrl || !config.apiKey || !config.modelName) {
    showStatus('请填写完整的接口地址、密钥和模型名称', true);
    return;
  }

  await chrome.storage.local.set(config);
  showStatus('配置已保存');
});

document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
  await chrome.storage.local.set({ history: [] });
  renderHistory([]);
  showStatus('历史记录已清空');
});

loadConfig();
