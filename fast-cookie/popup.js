const activeSrcInfo = document.getElementById("activeSrcInfo");
const windowModePill = document.getElementById("windowModePill");
const dstTab = document.getElementById("dstTab");
const dstSelectRoot = document.getElementById("dstSelectRoot");
const dstTabTrigger = document.getElementById("dstTabTrigger");
const dstTabValueText = document.getElementById("dstTabValueText");
const dstTabList = document.getElementById("dstTabList");
const btnRefreshTabs = document.getElementById("btnRefreshTabs");
const btnSyncCookies = document.getElementById("btnSyncCookies");
const syncLog = document.getElementById("syncLog");
const dstModeNormal = document.getElementById("dstModeNormal");
const dstModeIncognito = document.getElementById("dstModeIncognito");

async function getHttpTabList() {
  const tabs = await chrome.tabs.query({});
  return tabs.filter((t) => t.id != null && t.url && /^https?:/i.test(t.url));
}

/** @param {number} tabId */
async function cookieStoreIdForTab(tabId) {
  try {
    const stores = await chrome.cookies.getAllCookieStores();
    const found = stores.find((s) => s.tabIds.includes(tabId));
    return found?.id;
  } catch {
    return undefined;
  }
}

/** @param {string} [url] */
function tabHostKey(url) {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/**
 * 同一 host（含端口）只保留一个标签：优先当前窗口里该 host 下正在激活的标签，否则保留先出现的。
 * @param {chrome.tabs.Tab[]} tabs
 * @param {number} [preferActiveTabId]
 */
function dedupeTabsByHost(tabs, preferActiveTabId) {
  /** @type {Map<string, chrome.tabs.Tab>} */
  const byHost = new Map();
  /** @type {string[]} */
  const order = [];

  for (const t of tabs) {
    if (!t.url) continue;
    const key = tabHostKey(t.url);
    if (!key) continue;

    if (!byHost.has(key)) {
      order.push(key);
      byHost.set(key, t);
      continue;
    }

    const cur = byHost.get(key);
    const tPreferred = preferActiveTabId != null && t.id === preferActiveTabId;
    const curPreferred = preferActiveTabId != null && cur.id === preferActiveTabId;
    if (tPreferred && !curPreferred) {
      byHost.set(key, t);
    }
  }

  return order.map((k) => byHost.get(k)).filter(Boolean);
}

function dstTabOptionLabel(t) {
  const host = tabHostKey(t.url);
  const title = t.title?.trim() || "(无标题)";
  return host ? `${host} — ${title}` : title;
}

function updateDstTriggerLabel() {
  const opt = dstTab.selectedOptions[0];
  dstTabValueText.textContent = opt ? opt.textContent : "（无可用标签）";
}

function buildDstListOptions() {
  dstTabList.innerHTML = "";
  for (const o of dstTab.options) {
    const li = document.createElement("li");
    li.className = "custom-select-option";
    li.setAttribute("role", "option");
    li.dataset.value = o.value;
    li.textContent = o.textContent;
    li.setAttribute("aria-selected", o.selected ? "true" : "false");
    if (o.selected) li.classList.add("is-selected");
    dstTabList.appendChild(li);
  }
}

function setDstDropdownOpen(open) {
  dstTabList.hidden = !open;
  dstTabTrigger.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) buildDstListOptions();
}

function closeDstDropdown() {
  setDstDropdownOpen(false);
}

function toggleDstDropdown() {
  if (dstTabList.hidden) {
    setDstDropdownOpen(true);
  } else {
    closeDstDropdown();
  }
}

dstTabList.addEventListener("click", (e) => {
  const li = e.target.closest(".custom-select-option");
  if (!li?.dataset.value) return;
  dstTab.value = li.dataset.value;
  closeDstDropdown();
  updateDstTriggerLabel();
});

dstTabTrigger.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleDstDropdown();
});

dstSelectRoot.addEventListener("click", (e) => e.stopPropagation());

document.addEventListener("click", () => closeDstDropdown());

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !dstTabList.hidden) {
    closeDstDropdown();
    dstTabTrigger.focus();
  }
});

/** @param {chrome.tabs.Tab[]} tabs */
async function fillDstTabSelect(tabs) {
  const prevId = dstTab.value;
  let prevHost = "";
  if (prevId) {
    const pid = Number(prevId);
    const kept = tabs.find((t) => String(t.id) === prevId);
    if (kept?.url) {
      prevHost = tabHostKey(kept.url);
    } else if (pid) {
      const prevTab = await chrome.tabs.get(pid).catch(() => null);
      if (prevTab?.url) prevHost = tabHostKey(prevTab.url);
    }
  }

  dstTab.innerHTML = "";
  for (const t of tabs) {
    const opt = document.createElement("option");
    opt.value = String(t.id);
    opt.textContent = dstTabOptionLabel(/** @type {chrome.tabs.Tab} */ (t));
    dstTab.appendChild(opt);
  }

  if (prevId && [...dstTab.options].some((o) => o.value === prevId)) {
    dstTab.value = prevId;
  } else if (prevHost) {
    const match = tabs.find((t) => tabHostKey(t.url) === prevHost);
    if (match) dstTab.value = String(match.id);
    else if (dstTab.options.length) dstTab.selectedIndex = 0;
  } else if (dstTab.options.length) {
    dstTab.selectedIndex = 0;
  }

  updateDstTriggerLabel();
  if (!dstTabList.hidden) buildDstListOptions();
}

/** @returns {Promise<{ tabId: number; url: string; incognito: boolean } | null>} */
async function getActiveHttpTab() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!active?.id || !active.url || !/^https?:/i.test(active.url)) return null;
  return { tabId: active.id, url: active.url, incognito: Boolean(active.incognito) };
}

/** @returns {boolean} */
function getDstTargetIncognito() {
  if (dstModeIncognito?.checked) return true;
  if (dstModeNormal?.checked) return false;
  return false;
}

/** 首次打开且未选时，默认与当前来源窗口一致 */
async function ensureDstModeDefault() {
  const checked =
    dstModeNormal?.checked || dstModeIncognito?.checked;
  if (checked) return;
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (active?.incognito) {
    if (dstModeIncognito) dstModeIncognito.checked = true;
  } else if (dstModeNormal) {
    dstModeNormal.checked = true;
  }
}

async function buildDestinationList() {
  await ensureDstModeDefault();
  const wantIncognito = getDstTargetIncognito();
  const tabs = await getHttpTabList();
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  const inMode = tabs.filter((t) => Boolean(t.incognito) === wantIncognito);
  let deduped = dedupeTabsByHost(inMode, active?.id);
  if (active?.url && /^https?:/i.test(active.url)) {
    const srcHost = tabHostKey(active.url);
    if (srcHost) {
      deduped = deduped.filter((t) => tabHostKey(t.url) !== srcHost);
    }
  }
  await fillDstTabSelect(deduped);
}

async function updateActiveSourceDisplay() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (windowModePill) {
    windowModePill.textContent =
      active == null ? "当前窗口" : active.incognito ? "无痕窗口" : "普通窗口";
  }
  if (!active?.id) {
    activeSrcInfo.textContent = "无法获取当前标签。";
    return;
  }
  if (!active.url || !/^https?:/i.test(active.url)) {
    activeSrcInfo.textContent = "当前标签不是 http(s) 页面，无法作为 Cookie 来源。";
    return;
  }
  const modeLine = active.incognito ? "无痕模式 · 来源" : "普通模式 · 来源";
  const title = active.title || "(无标题)";
  const short = active.url.length > 72 ? `${active.url.slice(0, 70)}…` : active.url;
  activeSrcInfo.textContent = `${modeLine}\n${title}\n${short}`;
}

async function refreshTabs() {
  await buildDestinationList();
  await updateActiveSourceDisplay();
}

document.querySelectorAll('input[name="dstMode"]').forEach((el) => {
  el.addEventListener("change", () => {
    buildDestinationList().catch((e) => setSyncLog(String(e), true));
  });
});

function setSyncLog(text, show) {
  syncLog.textContent = text;
  syncLog.hidden = !show;
}

btnRefreshTabs.addEventListener("click", () => {
  refreshTabs().catch((e) => setSyncLog(String(e), true));
});

btnSyncCookies.addEventListener("click", async () => {
  const src = await getActiveHttpTab();
  const dstId = Number(dstTab.value);
  if (!src) {
    setSyncLog("当前激活标签不是可用的 http(s) 页面，无法读取来源 Cookie。", true);
    await updateActiveSourceDisplay();
    return;
  }
  if (!dstId) {
    setSyncLog("请选择有效的目标标签页。", true);
    return;
  }
  const dstTabInfo = await chrome.tabs.get(dstId).catch(() => null);
  if (!dstTabInfo?.url || !/^https?:/i.test(dstTabInfo.url)) {
    setSyncLog("目标标签页无效或不是 http(s) 页面。", true);
    return;
  }
  const dstUrl = dstTabInfo.url;
  const srcStoreId = await cookieStoreIdForTab(src.tabId);
  const dstStoreId = await cookieStoreIdForTab(dstId);
  const crossMode = Boolean(dstTabInfo.incognito) !== src.incognito;
  if (crossMode && dstStoreId == null) {
    setSyncLog(
      "跨无痕/普通写入时需要解析目标 Cookie 存储失败，请确认目标环境中已有 http(s) 页面打开。",
      true
    );
    return;
  }
  const getQuery =
    srcStoreId != null ? { url: src.url, storeId: srcStoreId } : { url: src.url };
  const list = await chrome.cookies.getAll(getQuery);
  if (!list.length) {
    setSyncLog(`来源页面没有可读的 Cookie：${src.url}`, true);
    return;
  }
  const writeStoreId = dstStoreId ?? srcStoreId;
  const lines = [];
  if (crossMode) {
    lines.push("来源与目标分属无痕/普通存储，将写入目标环境的 Cookie。");
  }
  lines.push(`已从来源读取 ${list.length} 条，开始写入目标…`);
  for (const c of list) {
    /** @type {chrome.cookies.SetDetails} */
    const details = {
      url: dstUrl,
      name: c.name,
      value: c.value,
      path: c.path || "/",
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite,
      expirationDate: c.expirationDate,
    };
    if (!details.sameSite) delete details.sameSite;
    if (writeStoreId != null) details.storeId = writeStoreId;
    try {
      await chrome.cookies.set(details);
      lines.push(`OK ${c.name}`);
    } catch (e) {
      lines.push(`FAIL ${c.name}: ${e}`);
    }
  }
  setSyncLog(lines.join("\n"), true);
});

refreshTabs().catch((e) => setSyncLog(String(e), true));
