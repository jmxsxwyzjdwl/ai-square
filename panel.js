(function () {
  const PAGE_SIZE = 25;
  const CONSOLE_WINDOW_MS = 8000;

  const store = new window.ApiReporterStore.RequestStore();
  const {
    buildPayload,
    toPrettyJson,
    toMarkdown,
    matchesResourceTypes,
    extractTimings,
    getRequestLabel,
  } = window.CopyXhrFormat;
  const { setSanitizeEnabled } = window.CopyXhrSanitize;
  const { getResourceType, fetchResponseContent } = window.ApiReporterStore;
  const { injectHook, fetchLogs, filterNearRequest } = window.ApiReporterConsole;
  const { downloadJsonReport, downloadHarEntry } = window.ApiReporterExport;
  const { buildSlim } = window.ApiReporterSlim;
  const { parseResponseContent } = window.CopyXhrParse;
  const {
    extractDraft,
    buildSpec,
    executeResend,
    abortResend,
  } = window.ApiReporterResend;
  const { createJsonEditor } = window.ApiReporterJsonEditor;
  const { createJsonResponseViewer } = window.ApiReporterJsonViewer;
  const { createResponseAiPanel } = window.ApiReporterResponseAi;

  const RESOURCE_TYPES = [
    { id: 'xhr', label: 'XHR', default: true },
    { id: 'fetch', label: 'Fetch', default: true },
    { id: 'preflight', label: 'Preflight', default: false },
    { id: 'websocket', label: 'WS', default: false },
    { id: 'script', label: 'Script', default: false },
    { id: 'document', label: 'Doc', default: false },
    { id: 'other', label: 'Other', default: false },
  ];

  let selectedId = null;
  let latestId = null;
  let pageIdx = 0;
  let toastTimer = null;
  let resendDraft = null;
  let resending = false;
  let currentResendId = null;
  let resendingItemId = null;
  let previewState = null;

  const $ = (id) => document.getElementById(id);
  const filterInput = $('filterInput');
  const typeFiltersEl = $('typeFilters');
  const requestList = $('requestList');
  const modalEl = $('resendModal');
  const modalContent = $('resendModalContent');
  const modalFooter = $('resendModalFooter');
  const modalTitle = $('resendModalTitle');
  const statsEl = null;
  const pageInfoEl = $('pageInfo');
  const toastEl = $('toast');

  function showToast(message, type) {
    toastEl.textContent = message;
    toastEl.className = 'toast ' + (type || 'ok');
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2600);
  }

  function clearResendValidationError() {
    if (!previewState || !previewState.validationErrorEl) return;
    previewState.validationErrorEl.remove();
    previewState.validationErrorEl = null;
  }

  function showResendValidationError(message) {
    showToast(message, 'err');
    if (!previewState || !isModalOpen() || previewState.mode !== 'edit') return;
    clearResendValidationError();
    const el = document.createElement('div');
    el.className = 'modal__error';
    el.textContent = message;
    modalFooter.insertBefore(el, modalFooter.firstChild);
    previewState.validationErrorEl = el;
  }

  function getActiveResourceTypes() {
    const types = [];
    typeFiltersEl.querySelectorAll('input[type=checkbox]').forEach(function (cb) {
      if (cb.checked) types.push(cb.value);
    });
    return types;
  }

  function buildTypeFilters() {
    typeFiltersEl.innerHTML = '';
    RESOURCE_TYPES.forEach(function (t) {
      const label = document.createElement('label');
      if (t.default) label.classList.add('active');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = t.id;
      cb.checked = t.default;
      const checkIcon = document.createElement('span');
      checkIcon.className = 'filter-check';
      checkIcon.textContent = t.default ? '✓' : '';
      cb.addEventListener('change', function () {
        label.classList.toggle('active', cb.checked);
        checkIcon.textContent = cb.checked ? '✓' : '';
        pageIdx = 0;
        renderList();
      });
      label.appendChild(cb);
      label.appendChild(checkIcon);
      label.appendChild(document.createTextNode(t.label));
      typeFiltersEl.appendChild(label);
    });
  }

  function getFilteredItems() {
    const q = filterInput.value.trim().toLowerCase();
    const types = getActiveResourceTypes();
    const onlyFailed = $('onlyFailed').checked;

    return store.getOrderedItems().filter(function (item) {
      const entry = item.entry;
      if (!matchesResourceTypes(entry, types)) return false;
      if (onlyFailed) {
        const st = entry.response && entry.response.status;
        if (!st || st < 400) return false;
      }
      if (q) {
        const url = (entry.request && entry.request.url) || '';
        if (!url.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  function statusClass(status) {
    if (!status) return '';
    if (status >= 500) return 'error';
    if (status >= 400) return 'warn';
    if (status >= 300) return 'redirect';
    return '';
  }

  function methodClass(method) {
    const m = (method || '').toUpperCase();
    if (m === 'GET') return 'method-get';
    if (m === 'POST') return 'method-post';
    if (m === 'PUT' || m === 'PATCH') return 'method-put';
    if (m === 'DELETE') return 'method-delete';
    return 'method-other';
  }

  function formatRequestTime(startedDateTime) {
    if (!startedDateTime) return '';
    const d = new Date(startedDateTime);
    if (Number.isNaN(d.getTime())) return '';
    const pad = function (n, w) {
      return String(n).padStart(w, '0');
    };
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    const hms =
      pad(d.getHours(), 2) +
      ':' +
      pad(d.getMinutes(), 2) +
      ':' +
      pad(d.getSeconds(), 2) +
      '.' +
      pad(d.getMilliseconds(), 3);
    if (sameDay) return hms;
    return (
      d.getFullYear() +
      '-' +
      pad(d.getMonth() + 1, 2) +
      '-' +
      pad(d.getDate(), 2) +
      ' ' +
      hms
    );
  }

  function formatItemMeta(entry) {
    const parts = [];
    const timeStr = formatRequestTime(entry.startedDateTime);
    if (timeStr) parts.push(timeStr);
    if (typeof entry.time === 'number') {
      parts.push(Math.round(entry.time) + ' ms');
    }
    parts.push(getResourceType(entry) || 'fetch');
    return parts.join(' · ');
  }

  function updateStats(total, shown) {
    // stats display removed from UI
  }

  function isModalOpen() {
    return modalEl && !modalEl.hidden;
  }

  function closePreview() {
    modalEl.hidden = true;
    document.body.classList.remove('modal-open');
    modalEl.querySelector('.modal__dialog').classList.remove('modal__dialog--response');
    modalContent.innerHTML = '';
    modalFooter.innerHTML = '';
    resendDraft = null;
    previewState = null;
    if (!resending) {
      currentResendId = null;
    }
  }

  function cancelResend(andClose) {
    if (resending && currentResendId) {
      const id = currentResendId;
      currentResendId = null;
      resending = false;
      resendingItemId = null;
      abortResend(id, function () {
        renderList();
        if (andClose) {
          closePreview();
          showToast('已取消重发');
        }
      });
      return;
    }
    if (andClose) closePreview();
  }

  function normalizeResendDraftForEditor(draft) {
    const normalized = Object.assign({}, draft);
    if (normalized.query == null) normalized.query = {};

    if (
      normalized.bodyEncoding === 'none' ||
      normalized.bodyEncoding === 'empty'
    ) {
      normalized.bodyEncoding = 'json';
    }
    if (normalized.body == null) {
      if (normalized.bodyEncoding === 'text') {
        normalized.body = '';
      } else if (
        normalized.bodyEncoding === 'json' ||
        normalized.bodyEncoding === 'form'
      ) {
        normalized.body = {};
      }
    }
    return normalized;
  }

  function getBodyEditorInitial(draft) {
    if (draft.bodyEncoding === 'text') {
      return draft.body != null ? draft.body : '';
    }
    return draft.body != null ? draft.body : {};
  }

  function buildResendInputs(item) {
    const draft = normalizeResendDraftForEditor(
      previewState && previewState.itemId === item.id && isModalOpen()
        ? previewState.resendDraft
        : extractDraft(item.entry)
    );

    if (previewState && previewState.itemId === item.id && isModalOpen()) {
      const inputs = { queryText: previewState.queryEditor.getText() };
      if (previewState.bodyEditor) {
        if (draft.bodyEncoding === 'text') {
          inputs.bodyText = previewState.bodyEditor.getText();
        } else {
          inputs.bodyJson = previewState.bodyEditor.getText();
        }
      }
      return { draft, inputs };
    }

    const inputs = { query: draft.query };
    if (draft.bodyEncoding === 'form') {
      inputs.body = draft.body || {};
    } else if (draft.bodyEncoding === 'json') {
      inputs.bodyJson = JSON.stringify(draft.body != null ? draft.body : {});
    } else if (draft.bodyEncoding === 'text') {
      inputs.bodyText = draft.body || '';
    }
    return { draft, inputs };
  }

  function parseResponseForEditor(body) {
    if (body == null || body === '') return '(空响应体)';
    const trimmed = String(body).trim();
    if (!trimmed) return '(空响应体)';
    if (trimmed[0] === '{' || trimmed[0] === '[') {
      try {
        return JSON.parse(trimmed);
      } catch {
        return body;
      }
    }
    return body;
  }

  function statusToneClass(status) {
    const statusNum = Number(status);
    if (statusNum >= 500) return 'is-error';
    if (statusNum >= 400) return 'is-warn';
    return 'is-ok';
  }

  function appendResponseViewer(container, body, options) {
    const opts = options || {};
    const parsed = parseResponseForEditor(body);
    try {
      const responseEditor = createJsonResponseViewer({
        label: '响应数据',
        initial: parsed,
      });
      const viewerPane = document.createElement('div');
      viewerPane.className = 'modal__response-pane modal__response-pane--viewer';
      viewerPane.appendChild(responseEditor.el);
      container.appendChild(viewerPane);
      if (opts.withAi) {
        const aiPanel = createResponseAiPanel({
          viewer: responseEditor,
          responseData: typeof parsed === 'object' ? parsed : null,
        });
        const aiPane = document.createElement('div');
        aiPane.className = 'modal__response-pane modal__response-pane--ai';
        aiPane.appendChild(aiPanel.el);
        container.appendChild(aiPane);
        return { viewer: responseEditor, aiPanel: aiPanel };
      }
      return { viewer: responseEditor };
    } catch (e) {
      const fallback = createJsonEditor({
        label: '响应数据',
        initial: parsed,
        decode: false,
        size: 'large',
        readOnly: true,
      });
      container.appendChild(fallback.el);
      console.error('[API Forge] 响应查看器加载失败，已回退', e);
      return { viewer: null };
    }
  }

  function openModal() {
    modalEl.hidden = false;
    document.body.classList.add('modal-open');
  }

  function formatResultStatus(result) {
    const status = Number(result.status);
    const code = Number.isFinite(status) ? String(status) : '—';
    const text = result.statusText ? ' ' + result.statusText : '';
    return code + text;
  }

  function showResendResult(resendItem, result, spec) {
    modalContent.innerHTML = '';
    modalFooter.innerHTML = '';

    const entry = resendItem.entry;
    modalTitle.textContent = '重发结果 · ' + getRequestLabel(entry);

    const statusNum = Number(result.status);
    const statusCls = statusToneClass(result.status);

    const summary = document.createElement('div');
    summary.className = 'modal__summary modal__summary--result';
    summary.innerHTML = [
      '<span class="meta-url"><span class="label">URL </span>' + (spec.url || '—') + '</span>',
      '<span class="meta-rest">',
      '<span class="divider"></span>',
      '<span class="label">状态 </span>' +
        '<span class="result-status ' +
        statusCls +
        '">' +
        formatResultStatus(result) +
        '</span>',
      '<span class="divider"></span>',
      '<span class="label">耗时 </span>' +
        (result.elapsedMs != null ? result.elapsedMs + ' ms' : '—') +
        ' · 重发',
      '</span>',
    ].join('');
    modalContent.appendChild(summary);

    appendResponseViewer(modalContent, result.body);

    const btnClose = document.createElement('button');
    btnClose.type = 'button';
    btnClose.className = 'btn btn--fill';
    btnClose.textContent = '关闭';
    modalFooter.appendChild(btnClose);

    btnClose.addEventListener('click', function () {
      closePreview();
      renderList();
    });

    previewState = {
      mode: 'result',
      itemId: resendItem.id,
      item: resendItem,
      btnCancel: btnClose,
    };
  }

  function showResponseData(item) {
    if (!item) return;

    const entry = item.entry;
    const req = entry.request || {};
    const res = entry.response || {};
    const timings = extractTimings(entry);

    modalContent.innerHTML = '';
    modalFooter.innerHTML = '';
    modalTitle.textContent = '响应数据 · ' + getRequestLabel(entry);
    modalEl.querySelector('.modal__dialog').classList.add('modal__dialog--response');
    openModal();

    const summary = document.createElement('div');
    summary.className = 'modal__summary modal__summary--result';
    summary.innerHTML = [
      '<span class="meta-url"><span class="label">URL </span>' + (req.url || '—') + '</span>',
      '<span class="meta-rest">',
      '<span class="divider"></span>',
      '<span class="label">状态 </span>' +
        '<span class="result-status ' +
        statusToneClass(res.status) +
        '">' +
        (res.status != null ? String(res.status) : '—') +
        (res.statusText ? ' ' + res.statusText : '') +
        '</span>',
      '<span class="divider"></span>',
      '<span class="label">耗时 </span>' +
        (timings.totalMs != null ? timings.totalMs + ' ms' : '—') +
        (timings.wait != null ? ' · TTFB ' + timings.wait + ' ms' : '') +
        ' · ' +
        (getResourceType(entry) || 'unknown'),
      '</span>',
    ].join('');
    modalContent.appendChild(summary);

    const loading = document.createElement('div');
    loading.className = 'modal__loading';
    loading.textContent = '加载响应体…';
    modalContent.appendChild(loading);

    const btnClose = document.createElement('button');
    btnClose.type = 'button';
    btnClose.className = 'btn btn--fill';
    btnClose.textContent = '关闭';
    modalFooter.appendChild(btnClose);
    btnClose.addEventListener('click', function () {
      closePreview();
      renderList();
    });

    previewState = {
      mode: 'response',
      itemId: item.id,
      item: item,
      btnCancel: btnClose,
    };

    fetchResponseContent(entry, function (err, responseContent) {
      if (
        !previewState ||
        previewState.itemId !== item.id ||
        previewState.mode !== 'response'
      ) {
        return;
      }
      loading.remove();

      if (err) {
        appendResponseViewer(modalContent, '读取响应失败: ' + err.message);
        return;
      }

      const parsed = parseResponseContent(
        responseContent.content,
        responseContent.encoding
      );
      if (parsed.bodyNote && parsed.body != null) {
        const note = document.createElement('div');
        note.className = 'modal__note';
        note.textContent = parsed.bodyNote;
        modalContent.appendChild(note);
      }

      const layout = document.createElement('div');
      layout.className = 'modal__response-layout';
      modalContent.appendChild(layout);

      const pack = appendResponseViewer(
        layout,
        parsed.body != null
          ? parsed.body
          : parsed.bodyNote || '(无响应体)',
        { withAi: true }
      );
      if (pack && previewState) {
        previewState.viewer = pack.viewer;
        previewState.aiPanel = pack.aiPanel;
      }
    });
  }

  function triggerResend(item) {
    if (resending || !item) return;

    let pack;
    let spec;
    try {
      pack = buildResendInputs(item);
      spec = buildSpec(pack.draft, pack.inputs);
    } catch (e) {
      showResendValidationError(e.message);
      return;
    }
    clearResendValidationError();
    const resendId = 'ar_' + Date.now();
    currentResendId = resendId;
    resending = true;
    resendingItemId = item.id;
    if (previewState && previewState.itemId === item.id && previewState.mode !== 'result') {
      previewState.btnSend.disabled = true;
      previewState.btnSend.textContent = '发送中…';
      previewState.btnCancel.textContent = '取消重发';
    }
    renderList();

    executeResend(spec, resendId, function (err, result) {
      if (currentResendId !== resendId) return;

      resending = false;
      currentResendId = null;
      resendingItemId = null;

      if (err) {
        if (previewState && previewState.itemId === item.id && previewState.btnSend) {
          previewState.btnSend.disabled = false;
          previewState.btnSend.textContent = '发送';
          previewState.btnCancel.textContent = '关闭';
        }
        if (err.message !== 'ABORTED') {
          showToast('重发失败: ' + err.message, 'err');
        }
        renderList();
        return;
      }

      const resendItem = store.addResendEntry(
        item,
        spec,
        result,
        pack.draft.bodyEncoding
      );
      latestId = resendItem.id;
      selectedId = resendItem.id;
      showResendResult(resendItem, result, spec);
      showToast('重发完成 · ' + result.status);
      renderList();
    });
  }

  function updatePreview(item) {
    modalContent.innerHTML = '';
    modalFooter.innerHTML = '';
    if (!item) {
      closePreview();
      return;
    }

    const entry = item.entry;
    const req = entry.request || {};
    const res = entry.response || {};
    const timings = extractTimings(entry);
    resendDraft = normalizeResendDraftForEditor(extractDraft(entry));

    modalTitle.textContent = '重发 · ' + getRequestLabel(entry);
    openModal();

    const summary = document.createElement('div');
    summary.className = 'modal__summary';
    summary.innerHTML = [
      '<span class="meta-url"><span class="label">URL </span>' + (req.url || '—') + '</span>',
      '<span class="meta-rest">',
      '<span class="divider"></span>',
      '<span class="label">状态 </span>' +
        (res.status || '—') +
        ' ' +
        (res.statusText || ''),
      '<span class="divider"></span>',
      '<span class="label">耗时 </span>' +
        (timings.totalMs != null ? timings.totalMs + ' ms' : '—') +
        (timings.wait != null ? ' · TTFB ' + timings.wait + ' ms' : '') +
        ' · ' +
        (getResourceType(entry) || 'unknown'),
      '</span>',
    ].join('');
    modalContent.appendChild(summary);

    const queryEditor = createJsonEditor({
      label: 'Query 参数',
      initial: resendDraft.query,
      decode: true,
      size: 'compact',
    });
    modalContent.appendChild(queryEditor.el);

    const bodyEditor = createJsonEditor({
      label: '请求体',
      initial: getBodyEditorInitial(resendDraft),
      decode: true,
      size: 'large',
    });
    modalContent.appendChild(bodyEditor.el);

    [queryEditor.el, bodyEditor.el].forEach(function (editorEl) {
      const textarea = editorEl.querySelector('.json-editor__textarea');
      if (textarea) {
        textarea.addEventListener('input', clearResendValidationError);
      }
    });

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'btn btn--mute';
    btnCancel.textContent = resending ? '取消重发' : '关闭';
    const btnSend = document.createElement('button');
    btnSend.type = 'button';
    btnSend.className = 'btn btn--fill';
    btnSend.textContent =
      resending && resendingItemId === item.id ? '发送中…' : '发送';
    btnSend.disabled = resending;
    modalFooter.appendChild(btnCancel);
    modalFooter.appendChild(btnSend);

    btnCancel.addEventListener('click', function () {
      if (resending) {
        cancelResend(true);
      } else {
        closePreview();
        renderList();
      }
    });

    btnSend.addEventListener('click', function () {
      triggerResend(item);
    });

    previewState = {
      mode: 'edit',
      itemId: item.id,
      item: item,
      resendDraft: resendDraft,
      queryEditor: queryEditor,
      bodyEditor: bodyEditor,
      btnCancel: btnCancel,
      btnSend: btnSend,
    };
  }

  function updateButtons(hasSelection) {
    $('btnCopySlim').disabled = !hasSelection;
    $('btnCopyJson').disabled = !hasSelection;
    $('btnCopyMd').disabled = !hasSelection;
    $('btnCopyCurl').disabled = !hasSelection;
    $('btnDownload').disabled = !hasSelection;
    $('btnHar').disabled = !hasSelection;
  }

  function renderList() {
    const all = store.getOrderedItems();
    const filtered = getFilteredItems();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (pageIdx >= totalPages) pageIdx = totalPages - 1;
    if (pageIdx < 0) pageIdx = 0;

    const start = pageIdx * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);

    updateStats(all.length, filtered.length);
    pageInfoEl.textContent =
      '第 ' +
      (filtered.length ? pageIdx + 1 : 0) +
      ' / ' +
      totalPages +
      ' 页' +
      (filtered.length ? '（' + filtered.length + ' 条）' : '');
    $('btnPrev').disabled = pageIdx <= 0;
    $('btnNext').disabled = pageIdx >= totalPages - 1;

    requestList.innerHTML = '';

    if (!pageItems.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = all.length
        ? '无匹配请求，调整过滤或点击「同步 HAR」'
        : '暂无请求 — 请触发接口后点「同步 HAR」';
      requestList.appendChild(li);
      updateButtons(false);
      updatePreview(null);
      return;
    }

    pageItems.forEach(function (item) {
      const entry = item.entry;
      const req = entry.request || {};
      const res = entry.response || {};
      const li = document.createElement('li');
      li.className = 'item';
      if (item.id === selectedId) li.classList.add('selected');
      if (previewState && previewState.itemId === item.id) {
        li.classList.add('item--editing');
      }
      if (item.id === latestId) li.classList.add('latest');
      if (item.isResend) li.classList.add('item--resend');
      const sc = statusClass(res.status);
      if (sc) li.classList.add(sc);

      const method = document.createElement('span');
      method.className = 'method ' + methodClass(req.method);
      method.textContent = req.method || '?';

      const body = document.createElement('div');
      const urlEl = document.createElement('div');
      urlEl.className = 'url';
      if (item.isResend) {
        const tag = document.createElement('span');
        tag.className = 'tag-resend';
        tag.textContent = '重发';
        urlEl.appendChild(tag);
      }
      const urlText = document.createElement('span');
      urlText.className = 'url-text';
      urlText.textContent = req.url || '';
      urlEl.appendChild(urlText);
      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = formatItemMeta(entry);
      body.appendChild(urlEl);
      body.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'item__actions';

      const btnResponse = document.createElement('button');
      btnResponse.type = 'button';
      btnResponse.className = 'btn btn--response';
      btnResponse.textContent = '响应数据';
      btnResponse.addEventListener('click', function (e) {
        e.stopPropagation();
        if (resending) return;
        selectedId = item.id;
        showResponseData(item);
        renderList();
      });

      const btnResend = document.createElement('button');
      btnResend.type = 'button';
      btnResend.className = 'btn btn--resend';
      btnResend.textContent = '重发';
      btnResend.addEventListener('click', function (e) {
        e.stopPropagation();
        if (resending) return;
        selectedId = item.id;
        if (
          !previewState ||
          previewState.itemId !== item.id ||
          previewState.mode === 'result' ||
          previewState.mode === 'response'
        ) {
          updatePreview(item);
        }
        renderList();
      });

      actions.appendChild(btnResponse);
      actions.appendChild(btnResend);

      const badge = document.createElement('span');
      badge.className = 'status';
      badge.textContent = res.status != null ? String(res.status) : '—';

      li.appendChild(method);
      li.appendChild(body);
      li.appendChild(actions);
      li.appendChild(badge);

      li.addEventListener('click', function (e) {
        if (e.target.closest('.btn--resend')) return;
        if (e.target.closest('.btn--response')) return;
        selectedId = item.id;
        if (previewState && previewState.itemId !== item.id) {
          closePreview();
        }
        renderList();
      });

      li.addEventListener('dblclick', function () {
        selectedId = item.id;
        exportPayload('slim', true);
      });

      requestList.appendChild(li);
    });

    const sel = store.getItemById(selectedId);
    updateButtons(!!sel);
    if (previewState && previewState.mode === 'edit' && previewState.btnSend) {
      previewState.btnSend.textContent =
        resending && resendingItemId === previewState.itemId
          ? '发送中…'
          : '发送';
      previewState.btnSend.disabled = resending;
      previewState.btnCancel.textContent = resending ? '取消重发' : '关闭';
    }
  }

  function getPageUrl(callback) {
    chrome.devtools.inspectedWindow.eval(
      'window.location.href',
      function (result, isException) {
        callback(isException ? '' : result || '');
      }
    );
  }

  function buildPayloadForItem(item, callback) {
    const entry = item.entry;
    getPageUrl(function (pageUrl) {
      fetchResponseContent(entry, function (err, responseContent) {
        if (err) {
          callback(err);
          return;
        }
        const includeConsole = $('includeConsole').checked;
        if (!includeConsole) {
          callback(
            null,
            buildPayload(entry, responseContent, {
              pageUrl,
              includeConsole: false,
            })
          );
          return;
        }
        fetchLogs(function (logs) {
          const near = filterNearRequest(
            logs,
            entry.startedDateTime,
            CONSOLE_WINDOW_MS
          );
          callback(
            null,
            buildPayload(entry, responseContent, {
              pageUrl,
              includeConsole: true,
              consoleLogs: near,
            })
          );
        });
      });
    });
  }

  function copyText(text) {
    return navigator.clipboard.writeText(text).catch(function () {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    });
  }

  function exportPayload(format, silent) {
    const item = store.getItemById(selectedId);
    if (!item) {
      if (!silent) showToast('请先选择一条请求', 'err');
      return;
    }

    if (format === 'slim') {
      fetchResponseContent(item.entry, function (err, responseContent) {
        if (err) {
          showToast('读取响应失败', 'err');
          return;
        }
        try {
          const pack = buildSlim(item.entry, responseContent);
          copyText(pack.text)
            .then(function () {
              showToast('已复制关键信息');
            })
            .catch(function () {
              showToast('复制失败', 'err');
            });
        } catch (e) {
          showToast('组装失败: ' + e.message, 'err');
        }
      });
      return;
    }

    buildPayloadForItem(item, function (err, payload) {
      if (err) {
        showToast('组装失败: ' + err.message, 'err');
        return;
      }

      if (format === 'download') {
        downloadJsonReport(payload);
        showToast('已下载 JSON 文件');
        return;
      }
      if (format === 'har') {
        downloadHarEntry(item.entry);
        showToast('已下载 HAR 片段');
        return;
      }

      let text;
      if (format === 'json') text = toPrettyJson(payload);
      else if (format === 'md') text = toMarkdown(payload);
      else if (format === 'curl') text = payload.curl || '';
      else text = toPrettyJson(payload);

      copyText(text)
        .then(function () {
          const labels = {
            json: 'JSON',
            md: 'Markdown',
            curl: 'curl',
          };
          showToast('已复制 ' + (labels[format] || format));
        })
        .catch(function () {
          showToast('复制失败', 'err');
        });
    });
  }

  function onRequestArrived(entry) {
    const item = store.upsert(entry);
    latestId = item.id;
    renderList();
  }

  function refreshFromHar(callback) {
    chrome.devtools.network.getHAR(function (harLog) {
      const n = store.loadFromHar(harLog);
      const latest = store.getLatest();
      if (latest) latestId = latest.id;
      renderList();
      if (callback) callback(n);
    });
  }

  function copyLatest() {
    const item = store.getLatest();
    if (!item) {
      showToast('没有可复制的请求', 'err');
      return;
    }
    selectedId = item.id;
    renderList();
    exportPayload('json', true);
  }

  buildTypeFilters();

  chrome.devtools.network.onRequestFinished.addListener(onRequestArrived);

  chrome.devtools.network.onNavigated.addListener(function () {
    injectHook(function () {});
    setTimeout(function () {
      refreshFromHar();
    }, 400);
  });

  $('btnRefreshHar').addEventListener('click', function () {
    refreshFromHar(function (n) {
      showToast('已从 HAR 同步 ' + n + ' 条');
    });
  });

  $('btnCopyLatest').addEventListener('click', copyLatest);
  $('btnCopySlim').addEventListener('click', function () {
    exportPayload('slim');
  });
  $('btnCopyJson').addEventListener('click', function () {
    exportPayload('json');
  });
  $('btnCopyMd').addEventListener('click', function () {
    exportPayload('md');
  });
  $('btnCopyCurl').addEventListener('click', function () {
    exportPayload('curl');
  });
  $('btnDownload').addEventListener('click', function () {
    exportPayload('download');
  });
  $('btnHar').addEventListener('click', function () {
    exportPayload('har');
  });
  $('btnClear').addEventListener('click', function () {
    store.clear();
    selectedId = null;
    latestId = null;
    pageIdx = 0;
    renderList();
    showToast('已清空');
  });

  filterInput.addEventListener('input', function () {
    pageIdx = 0;
    renderList();
  });
  $('onlyFailed').addEventListener('change', function () {
    pageIdx = 0;
    renderList();
  });
  $('sanitizeToggle').addEventListener('change', function () {
    setSanitizeEnabled($('sanitizeToggle').checked);
  });
  $('btnPrev').addEventListener('click', function () {
    pageIdx--;
    renderList();
  });
  $('btnNext').addEventListener('click', function () {
    pageIdx++;
    renderList();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isModalOpen()) {
      if (resending) cancelResend(true);
      else {
        closePreview();
        renderList();
      }
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      exportPayload('slim');
      e.preventDefault();
    }
  });

  modalEl.querySelectorAll('[data-modal-close]').forEach(function (el) {
    el.addEventListener('click', function () {
      if (resending) cancelResend(true);
      else {
        closePreview();
        renderList();
      }
    });
  });

  setSanitizeEnabled($('sanitizeToggle').checked);
  injectHook(function () {});
  refreshFromHar(function () {
    renderList();
  });
})();
