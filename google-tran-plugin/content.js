(function () {
  const docEventsReady = !!window.__llmTranslateLoaded;
  if (!docEventsReady) window.__llmTranslateLoaded = true;

  const HOST_ID = 'llm-translate-host';
  let shadowRoot = null;
  let bubbleEl = null;
  let anchorRect = null;
  const TARGET_ATTR = 'data-llm-translate-target';
  const BLOCK_TAGS = new Set([
    'P', 'LI', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'BLOCKQUOTE', 'PRE', 'DD', 'DT', 'FIGCAPTION', 'SPAN', 'DIV', 'ARTICLE', 'SECTION'
  ]);
  const PREFERRED_BLOCK = new Set(['P', 'LI', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'DD', 'DT']);
  const NEVER_REPLACE_TAGS = new Set([
    'TABLE', 'TBODY', 'THEAD', 'TFOOT', 'TR', 'COLGROUP', 'COL',
    'UL', 'OL', 'HTML', 'BODY'
  ]);
  const BLOCK_SELECTOR = 'h1,h2,h3,h4,h5,h6,li,p,td,th,blockquote,dd,figcaption';

  let savedSelection = null;
  let savedTargetId = null;
  let savedReplaceBlocks = null;
  let savedOriginalText = '';
  let scrollListenersBound = false;

  const SHADOW_STYLES = `
    .lt-wrap { all: initial; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; }
    .lt-bubble {
      position: fixed;
      z-index: 2147483647;
      max-width: min(420px, calc(100vw - 24px));
      min-width: 120px;
      background: #fff;
      border: 1px solid #e0e4ef;
      border-radius: 10px;
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.14);
      pointer-events: auto;
      animation: lt-fade-in .18s ease-out;
    }
    .lt-bubble.lt-below::after,
    .lt-bubble.lt-above::after {
      content: '';
      position: absolute;
      left: var(--lt-arrow-left, 50%);
      transform: translateX(-50%);
      border: 7px solid transparent;
    }
    .lt-bubble.lt-above::after {
      bottom: -13px;
      border-top-color: #fff;
      filter: drop-shadow(0 2px 1px rgba(0,0,0,.06));
    }
    .lt-bubble.lt-below::after {
      top: -13px;
      border-bottom-color: #fff;
      filter: drop-shadow(0 -2px 1px rgba(0,0,0,.06));
    }
    .lt-bubble.lt-above::before,
    .lt-bubble.lt-below::before {
      content: '';
      position: absolute;
      left: var(--lt-arrow-left, 50%);
      transform: translateX(-50%);
      border: 8px solid transparent;
      z-index: -1;
    }
    .lt-bubble.lt-above::before {
      bottom: -15px;
      border-top-color: #e0e4ef;
    }
    .lt-bubble.lt-below::before {
      top: -15px;
      border-bottom-color: #e0e4ef;
    }
    @keyframes lt-fade-in {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .lt-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px 6px;
      border-bottom: 1px solid #f0f2f7;
    }
    .lt-head-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .lt-badge {
      font-size: 11px;
      color: #4f6ef7;
      background: #eef2ff;
      padding: 2px 6px;
      border-radius: 4px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .lt-head-actions { display: flex; gap: 2px; flex-shrink: 0; }
    .lt-icon-btn {
      border: none;
      background: transparent;
      border-radius: 4px;
      cursor: pointer;
      color: #666;
      font-size: 12px;
      line-height: 1;
      padding: 4px 6px;
    }
    .lt-icon-btn:hover { background: #f3f4f8; color: #333; }
    .lt-content {
      padding: 8px 12px 10px;
      font-size: 14px;
      line-height: 1.55;
      color: #1a1a1a;
      word-break: break-word;
      white-space: pre-wrap;
      max-height: 200px;
      overflow-y: auto;
    }
    .lt-content.lt-error { color: #d93025; font-size: 13px; }
    .lt-loading {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px;
      color: #666;
      font-size: 13px;
    }
    .lt-spinner {
      width: 16px;
      height: 16px;
      border: 2px solid #e8e8e8;
      border-top-color: #4f6ef7;
      border-radius: 50%;
      animation: lt-spin .7s linear infinite;
      flex-shrink: 0;
    }
    @keyframes lt-spin { to { transform: rotate(360deg); } }
    .lt-toast {
      position: fixed;
      left: 50%;
      bottom: 32px;
      transform: translateX(-50%);
      z-index: 2147483647;
      padding: 10px 18px;
      border-radius: 8px;
      font-size: 14px;
      color: #fff;
      box-shadow: 0 4px 16px rgba(0,0,0,.2);
      pointer-events: none;
      animation: lt-fade-in .2s ease-out;
      max-width: 90vw;
      text-align: center;
    }
    .lt-toast.lt-success { background: #2e7d32; }
    .lt-toast.lt-error { background: #c62828; }
  `;

  function getHost() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;';
      document.documentElement.appendChild(host);
      shadowRoot = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = SHADOW_STYLES;
      shadowRoot.appendChild(style);
    } else if (!shadowRoot) {
      shadowRoot = host.shadowRoot || host.attachShadow({ mode: 'closed' });
    }
    return { host, shadow: shadowRoot };
  }

  function captureSelectionRect() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

    const range = sel.getRangeAt(0);
    const rects = range.getClientRects();
    if (rects.length === 0) {
      const r = range.getBoundingClientRect();
      return r.width || r.height ? cloneRect(r) : null;
    }

    let top = Infinity;
    let left = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (!r.width && !r.height) continue;
      top = Math.min(top, r.top);
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    }
    if (top === Infinity) return null;
    return { top, left, right, bottom, width: right - left, height: bottom - top };
  }

  function cloneRect(r) {
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  }

  function normalizeText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function clearTargetMarks() {
    document.querySelectorAll(`[${TARGET_ATTR}]`).forEach((el) => {
      el.removeAttribute(TARGET_ATTR);
    });
  }

  function markTargetElement(el) {
    if (!el) return null;
    clearTargetMarks();
    const id = `lt-${Date.now()}`;
    el.setAttribute(TARGET_ATTR, id);
    return id;
  }

  function getMarkedElement() {
    if (savedTargetId) {
      const el = document.querySelector(`[${TARGET_ATTR}="${savedTargetId}"]`);
      if (el) return el;
    }
    return document.querySelector(`[${TARGET_ATTR}]`);
  }

  function toElement(node) {
    if (!node) return null;
    return node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  }

  function isBlockLike(el) {
    if (!el || !el.tagName) return false;
    if (BLOCK_TAGS.has(el.tagName)) return true;
    const display = window.getComputedStyle(el).display;
    return display === 'block' || display === 'list-item' || display === 'table-cell';
  }

  function canReplaceWholeElement(el) {
    if (!el || !el.tagName) return false;
    if (el.tagName === 'LI') return true;
    if (NEVER_REPLACE_TAGS.has(el.tagName)) return false;
    if (el.tagName === 'DIV' || el.tagName === 'SECTION' || el.tagName === 'ARTICLE') {
      if (el.querySelector('table, ul, ol, h1, h2, h3, h4, h5, h6')) return false;
    }
    return true;
  }

  function sortByDocumentOrder(elements) {
    return elements.sort((a, b) => {
      const pos = a.compareDocumentPosition(b);
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });
  }

  function dedupeNestedElements(els) {
    return els.filter(
      (el) => !els.some((other) => other !== el && other.contains(el))
    );
  }

  function getScopeForRange(range) {
    const el = toElement(range.commonAncestorContainer);
    return (
      el?.closest('article, main, section, [class*="prose"], [class*="content"], [role="main"]') ||
      document.body
    );
  }

  function getReplaceableBlocksInRange(range) {
    if (!range) return [];

    const tableCells = getSelectedTableCells(range);
    if (tableCells?.length) return tableCells;

    const scope = getScopeForRange(range);
    const found = [...scope.querySelectorAll(BLOCK_SELECTOR)].filter((el) => {
      if (el.closest(`#${HOST_ID}`)) return false;
      if (el.tagName === 'LI') {
        try {
          return range.intersectsNode(el);
        } catch (_) {
          return false;
        }
      }
      if (!canReplaceWholeElement(el)) return false;
      try {
        return range.intersectsNode(el);
      } catch (_) {
        return false;
      }
    });

    const blocks = sortByDocumentOrder(dedupeNestedElements(found));
    if (blocks.length >= 1) return blocks;
    return [];
  }

  function isMarkdownSeparatorLine(line) {
    const compact = line.replace(/\s/g, '');
    return compact.includes('|') && /^[\|\-:]+$/.test(compact);
  }

  function parseTableRow(line) {
    if (!line.includes('|')) return [];
    return line
      .split('|')
      .map((c) => c.trim().replace(/^\*\*|\*\*$/g, ''))
      .filter((c) => c.length > 0);
  }

  function parseMarkdownTableFromTranslation(translation) {
    const lines = translation.trim().split('\n').map((l) => l.trim()).filter(Boolean);
    const prose = [];
    const cells = [];

    for (const line of lines) {
      if (line.includes('|')) {
        if (isMarkdownSeparatorLine(line)) continue;
        cells.push(...parseTableRow(line));
      } else {
        prose.push(
          line
            .replace(/^#+\s*/, '')
            .replace(/^[\s•·\-\*]+\s*/, '')
            .trim()
        );
      }
    }
    return { prose: prose.filter(Boolean), cells };
  }

  function assignPartsToBlocks(blocks, prose, cells) {
    const result = [];
    let pi = 0;
    let ci = 0;
    const proseBlocks = blocks.filter((b) => b.tagName !== 'TD' && b.tagName !== 'TH');
    const tableBlocks = blocks.filter((b) => b.tagName === 'TD' || b.tagName === 'TH');

    for (const block of blocks) {
      if (block.tagName === 'TD' || block.tagName === 'TH') {
        result.push(cells[ci++] ?? '');
      } else {
        result.push(prose[pi++] ?? '');
      }
    }

    if (result.length !== blocks.length) return null;
    if (ci !== cells.length || pi !== prose.length) return null;
    if (tableBlocks.length && ci !== tableBlocks.length) return null;
    if (proseBlocks.length && pi !== proseBlocks.length) return null;
    return result;
  }

  function splitTranslationForBlocks(translation, blocks) {
    const n = blocks.length;
    const trimmed = translation.trim();
    if (!trimmed || n === 0) return null;
    if (n === 1) return [trimmed];

    const hasTableBlocks = blocks.some((b) => b.tagName === 'TD' || b.tagName === 'TH');

    if (hasTableBlocks || trimmed.includes('|')) {
      const { prose, cells } = parseMarkdownTableFromTranslation(trimmed);
      if (cells.length > 0) {
        const assigned = assignPartsToBlocks(blocks, prose, cells);
        if (assigned) return assigned;
        if (cells.length === n) return cells;
        const tableOnly = blocks.filter((b) => b.tagName === 'TD' || b.tagName === 'TH');
        if (cells.length === tableOnly.length) {
          return assignPartsToBlocks(blocks, prose, cells);
        }
      }
    }

    const isTable = blocks.every((b) => b.tagName === 'TD' || b.tagName === 'TH');
    if (isTable) {
      const tableParts = splitTranslationForCells(translation, n);
      if (tableParts) return tableParts;
    }

    let lines = trimmed
      .split(/\n+/)
      .map((l) => l.replace(/^[\s•·\-\*#|]+\s*/, '').replace(/\|/g, '').trim())
      .filter(Boolean);
    if (lines.length === n) return lines;

    if (trimmed.includes(' - ')) {
      const dashParts = trimmed
        .split(/\s+-\s+/)
        .map((s) => s.replace(/^[\s•·\-\*]+\s*/, '').trim())
        .filter(Boolean);
      if (dashParts.length === n) return dashParts;
    }

    return null;
  }

  function replaceBlocks(blocks, translation) {
    if (!blocks?.length) return false;

    const parts = splitTranslationForBlocks(translation, blocks);
    if (!parts) {
      if (blocks.length === 1) return replaceInElement(blocks[0], translation);
      return false;
    }

    blocks.forEach((el, i) => {
      el.textContent = parts[i];
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true }));
      highlightReplacedNode(el);
    });
    return true;
  }

  function clearBrowserSelection() {
    try {
      const sel = window.getSelection();
      if (sel) sel.removeAllRanges();
    } catch (_) { /* ignore */ }
  }

  function getTableFromRange(range) {
    const node = range.commonAncestorContainer;
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    return el?.closest?.('table') || null;
  }

  function getSelectedTableCells(range) {
    const table = getTableFromRange(range);
    if (!table) return null;

    const cells = [...table.querySelectorAll('td, th')].filter((cell) => {
      try {
        return range.intersectsNode(cell);
      } catch (_) {
        return false;
      }
    });
    return cells.length ? cells : null;
  }

  function splitTranslationForCells(translation, cellCount) {
    const trimmed = translation.trim();
    if (!trimmed) return null;

    if (trimmed.includes('|')) {
      const { cells } = parseMarkdownTableFromTranslation(trimmed);
      if (cells.length === cellCount) return cells;
    }

    const byGrid = trimmed
      .split('\n')
      .flatMap((row) => row.split('\t').map((s) => s.trim()))
      .filter(Boolean);
    if (byGrid.length === cellCount) return byGrid;

    const byLine = trimmed.split('\n').map((s) => s.trim()).filter(Boolean);
    if (byLine.length === cellCount) return byLine;

    if (cellCount === 1) return [trimmed];
    return null;
  }

  function replaceTableCells(cells, translation) {
    if (!cells?.length) return false;

    const parts = splitTranslationForCells(translation, cells.length);
    if (!parts) {
      if (cells.length === 1) {
        return replaceInElement(cells[0], translation);
      }
      return false;
    }

    cells.forEach((cell, i) => {
      cell.textContent = parts[i];
      cell.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true }));
      highlightReplacedNode(cell);
    });
    return true;
  }

  function findReplaceTargetElement(range, selectedText) {
    const selText = normalizeText(selectedText || range.toString());
    if (!selText) return null;

    const tableCells = getSelectedTableCells(range);
    if (tableCells?.length === 1) return tableCells[0];

    let startEl = toElement(range.startContainer);
    const candidates = [];
    let cur = startEl;
    while (cur && cur !== document.body) {
      if (isBlockLike(cur) && canReplaceWholeElement(cur)) candidates.push(cur);
      cur = cur.parentElement;
    }

    let best = null;
    let bestScore = 0;
    for (const el of candidates) {
      if (NEVER_REPLACE_TAGS.has(el.tagName)) continue;
      const blockText = normalizeText(el.innerText || el.textContent);
      if (!blockText) continue;
      let score = 0;
      if (blockText === selText) score = 100;
      else if (blockText.includes(selText)) score = 80 + (selText.length / blockText.length) * 20;
      else if (selText.includes(blockText)) score = 70;
      else {
        const ratio = selText.length / Math.max(blockText.length, 1);
        if (ratio > 0.6 && ratio < 1.4) score = 50;
      }
      if (el.tagName === 'TD' || el.tagName === 'TH') score += 40;
      if (el.tagName === 'LI') score += 35;
      if (PREFERRED_BLOCK.has(el.tagName)) score += 10;
      if (el.tagName === 'DIV' || el.tagName === 'SECTION') score -= 20;
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best && bestScore >= 50) return best;

    let node = toElement(range.commonAncestorContainer);
    while (node && node !== document.body) {
      if ((node.tagName === 'TD' || node.tagName === 'TH') && canReplaceWholeElement(node)) return node;
      if (PREFERRED_BLOCK.has(node.tagName) && canReplaceWholeElement(node)) return node;
      node = node.parentElement;
    }
    return canReplaceWholeElement(startEl) ? startEl : null;
  }

  function isTextInputElement(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    const type = (el.type || 'text').toLowerCase();
    return ['text', 'search', 'url', 'email', 'password', ''].includes(type);
  }

  function captureSelectionState() {
    const active = document.activeElement;

    if (active && (active.tagName === 'TEXTAREA' || isTextInputElement(active))) {
      const start = active.selectionStart;
      const end = active.selectionEnd;
      if (start != null && end != null && end > start) {
        return {
          type: 'input',
          element: active,
          start,
          end,
          text: active.value.slice(start, end)
        };
      }
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

    const range = sel.getRangeAt(0);
    const text = sel.toString();
    const tableCells = getSelectedTableCells(range);
    const target = findReplaceTargetElement(range, text);
    const replaceBlocks = getReplaceableBlocksInRange(range);
    return {
      type: 'range',
      range: range.cloneRange(),
      text,
      targetElement: target,
      replaceBlocks: replaceBlocks.length ? replaceBlocks : null
    };
  }

  function findAndMarkBlockByText(originalText) {
    const needle = normalizeText(originalText);
    if (!needle) return null;

    if (originalText.includes('\t')) {
      const tables = document.querySelectorAll('table');
      for (const table of tables) {
        const cells = [...table.querySelectorAll('td, th')].filter((cell) => {
          const t = normalizeText(cell.innerText || cell.textContent);
          return t && needle.includes(t);
        });
        if (cells.length >= 2) {
          savedReplaceBlocks = cells;
          savedTargetId = markTargetElement(cells[0]);
          return cells[0];
        }
      }
    }

    const lineCount = (originalText.match(/\n/g) || []).length;
    if (lineCount >= 1) {
      const lis = [...document.querySelectorAll('li')].filter((li) => {
        const t = normalizeText(li.innerText || li.textContent);
        return t && needle.includes(t);
      });
      if (lis.length >= 2) {
        savedReplaceBlocks = sortByDocumentOrder(dedupeNestedElements(lis));
      }
    }

    const blocks = document.querySelectorAll(
      'p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre, dd, dt, figcaption, article p, main p'
    );

    let best = null;
    let bestScore = 0;
    for (const el of blocks) {
      if (el.closest(`#${HOST_ID}`)) continue;
      const blockText = normalizeText(el.innerText || el.textContent);
      if (!blockText) continue;

      let score = 0;
      if (blockText === needle) score = 100;
      else if (blockText.includes(needle)) score = 90 + needle.length / blockText.length * 10;
      else if (needle.length > 30 && blockText.includes(needle.slice(0, 50))) score = 70;

      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best && bestScore >= 70) {
      savedTargetId = markTargetElement(best);
      return best;
    }
    return null;
  }

  function rememberSelection(originalText) {
    const rect = captureSelectionRect();
    if (rect) anchorRect = rect;

    const state = captureSelectionState();
    if (state) {
      savedSelection = state;
      savedOriginalText = state.text || originalText || savedOriginalText || '';
      savedReplaceBlocks = state.replaceBlocks || null;

      if (state.type === 'range' && state.targetElement && canReplaceWholeElement(state.targetElement)) {
        savedTargetId = markTargetElement(state.targetElement);
      }
    } else if (originalText) {
      savedOriginalText = originalText;
      if (!savedTargetId) findAndMarkBlockByText(originalText);
    }
    return savedSelection;
  }

  function isRangeValid(range) {
    try {
      const node = range.commonAncestorContainer;
      return document.contains(node.nodeType === Node.TEXT_NODE ? node.parentNode : node);
    } catch (_) {
      return false;
    }
  }

  function replaceInInput(state, translation) {
    const el = state.element;
    if (!document.contains(el)) return false;

    const start = state.start;
    const end = state.end;
    const value = el.value;
    el.value = value.slice(0, start) + translation + value.slice(end);
    const pos = start + translation.length;
    el.setSelectionRange(pos, pos);
    el.focus();
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function replaceInElement(el, translation) {
    if (!el || !document.contains(el) || !canReplaceWholeElement(el)) return false;

    el.textContent = translation;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    highlightReplacedNode(el);
    return true;
  }

  function replaceInRange(range, translation) {
    if (!isRangeValid(range)) return false;

    const editable = findContentEditableRoot(range.commonAncestorContainer);
    if (editable) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }

    try {
      range.deleteContents();
      const textNode = document.createTextNode(translation);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.setEndAfter(textNode);

      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      highlightReplacedNode(textNode);
      return true;
    } catch (_) {
      return false;
    }
  }

  function findContentEditableRoot(node) {
    let cur = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (cur && cur !== document.body) {
      if (cur.isContentEditable) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  function highlightReplacedNode(node) {
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!el || !el.style) return;
    const prev = el.style.backgroundColor;
    el.style.backgroundColor = 'rgba(79, 110, 247, 0.18)';
    el.style.transition = 'background-color .6s ease';
    setTimeout(() => {
      el.style.backgroundColor = prev || '';
    }, 1200);
  }

  function extractReplaceText(translation, modeId) {
    const raw = (translation || '').trim();
    if (!raw) return '';

    if (modeId === 'ai-translate-terms') {
      const match = raw.match(/【译文】\s*([\s\S]*?)(?=\n*【术语说明】|$)/);
      if (match) return match[1].trim();
    }
    return raw;
  }

  function replaceOriginalText(translation, originalText, modeId) {
    const text = extractReplaceText(translation, modeId);
    if (!text) return { ok: false, message: '译文为空' };

    const needle = normalizeText(originalText || savedOriginalText);
    const finish = (ok, message) => {
      if (ok) {
        clearTargetMarks();
        clearBrowserSelection();
      }
      savedReplaceBlocks = null;
      return ok ? { ok: true } : { ok: false, message };
    };

    if (savedSelection?.type === 'input') {
      if (replaceInInput(savedSelection, text)) return finish(true);
    }

    const blocks =
      savedReplaceBlocks ||
      (savedSelection?.range ? getReplaceableBlocksInRange(savedSelection.range) : null);

    if (blocks?.length >= 2) {
      if (replaceBlocks(blocks, text)) return finish(true);
      return finish(
        false,
        '译文格式无法匹配原文结构（模型可能返回了Markdown表格）。请重新翻译，或仅选中表格/单行'
      );
    }

    if (blocks?.length === 1 && replaceInElement(blocks[0], text)) return finish(true);

    if (blocks?.length === 0 && savedSelection?.type === 'range') {
      const target = findReplaceTargetElement(savedSelection.range, originalText);
      if (target && replaceInElement(target, text)) return finish(true);
    }

    if (savedSelection?.type === 'range') {
      if (replaceInRange(savedSelection.range, text)) return finish(true);
      const target = savedSelection.targetElement;
      if (target && document.contains(target) && replaceInElement(target, text)) {
        return finish(true);
      }
    }

    const marked = getMarkedElement();
    if (marked && replaceInElement(marked, text)) return finish(true);

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const rangeBlocks = getReplaceableBlocksInRange(range);
      if (rangeBlocks.length >= 2 && replaceBlocks(rangeBlocks, text)) return finish(true);
      if (rangeBlocks.length === 1 && replaceInElement(rangeBlocks[0], text)) return finish(true);
      if (replaceInRange(range, text)) return finish(true);
    }

    if (needle && replaceByBlockSearch(needle, text)) return finish(true);
    if (needle && replaceByTextSearch(needle, text)) return finish(true);

    return finish(false, '无法定位原文位置，请重新选中后翻译');
  }

  function replaceByBlockSearch(needle, translation) {
    const blocks = document.querySelectorAll(
      'p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre, dd, dt, figcaption, [class*="prose"] *, article p, main p, .markdown p, .md-content p'
    );

    let best = null;
    let bestScore = 0;
    for (const el of blocks) {
      if (el.closest(`#${HOST_ID}`)) continue;
      if (!canReplaceWholeElement(el)) continue;
      const blockText = normalizeText(el.innerText || el.textContent);
      if (!blockText) continue;

      let score = 0;
      if (blockText === needle) score = 100;
      else if (blockText.includes(needle)) score = 90;
      else if (needle.includes(blockText)) score = 80;
      else if (blockText.length > 20 && needle.length > 20) {
        const head = needle.slice(0, 40);
        if (blockText.includes(head)) score = 60;
      }
      if (el.tagName === 'TD' || el.tagName === 'TH') score += 15;

      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best && bestScore >= 60) {
      return replaceInElement(best, translation);
    }
    return false;
  }

  function replaceByTextSearch(needle, translation) {
    const normalizedNeedle = normalizeText(needle);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
          return NodeFilter.FILTER_REJECT;
        }
        if (parent.closest(`#${HOST_ID}`)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let node;
    while ((node = walker.nextNode())) {
      const content = node.textContent;
      const idx = content.indexOf(needle);
      if (idx !== -1) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + needle.length);
        if (replaceInRange(range, translation)) return true;
      }

      const normIdx = normalizeText(content).indexOf(normalizedNeedle);
      if (normIdx === -1) continue;

      const block = findReplaceTargetElement(
        (() => {
          const r = document.createRange();
          r.selectNodeContents(node);
          return r;
        })(),
        needle
      );
      if (block && canReplaceWholeElement(block) && normalizeText(block.innerText).includes(normalizedNeedle)) {
        if (replaceInElement(block, translation)) return true;
      }
    }
    return false;
  }

  if (!docEventsReady) {
    document.addEventListener('contextmenu', () => rememberSelection(), true);
    document.addEventListener('mouseup', () => rememberSelection(), true);
  }

  function showToast(message, type = 'success') {
    const { host, shadow } = getHost();
    if (host) host.style.pointerEvents = 'none';

    const old = shadow.querySelector('.lt-toast');
    if (old) old.remove();

    const toast = document.createElement('div');
    toast.className = `lt-toast lt-${type}`;
    toast.textContent = message;
    shadow.appendChild(toast);
    setTimeout(() => toast.remove(), type === 'error' ? 4000 : 2500);
  }

  function requestTranslation(mode, text) {
    return new Promise((resolve, reject) => {
      const port = chrome.runtime.connect({ name: 'llm-translate' });
      let settled = false;

      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { port.disconnect(); } catch (_) { /* ignore */ }
        fn(val);
      };

      const timer = setTimeout(() => {
        done(reject, new Error('翻译超时（60秒），请检查接口或刷新页面'));
      }, 65000);

      port.onMessage.addListener((res) => {
        if (res?.ok) done(resolve, res.translation);
        else done(reject, new Error(res?.error || '翻译失败'));
      });

      port.onDisconnect.addListener(() => {
        if (!settled) {
          done(reject, new Error(chrome.runtime.lastError?.message || '与后台连接断开，请刷新页面'));
        }
      });

      try {
        port.postMessage({ action: 'translate', mode, text });
      } catch (e) {
        done(reject, new Error(e?.message || '无法连接插件后台'));
      }
    });
  }

  async function handleTranslate(mode, text) {
    rememberSelection(text);
    if (!savedTargetId && text) findAndMarkBlockByText(text);

    showBubble({
      title: modeToLabel(mode),
      body: '',
      isLoading: true,
      originalText: text
    });

    try {
      const translation = await requestTranslation(mode, text);
      removeBubble();

      const result = replaceOriginalText(translation, text, mode);
      savedSelection = null;
      savedTargetId = null;
      savedReplaceBlocks = null;
      clearTargetMarks();
      clearBrowserSelection();

      if (result.ok) {
        showToast('翻译已替换原文');
      } else {
        showBubble({
          title: '替换失败',
          body: `${result.message}\n\n译文：${translation}`,
          isError: true,
          originalText: text
        });
        showToast(result.message, 'error');
      }
    } catch (e) {
      removeBubble();
      const msg = e?.message || '翻译失败';
      showBubble({ title: '错误', body: msg, isError: true, originalText: text });
      showToast(msg, 'error');
    }
  }

  function positionBubble() {
    if (!bubbleEl || !anchorRect) return;

    const gap = 10;
    const arrowPad = 14;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    bubbleEl.style.visibility = 'hidden';
    bubbleEl.style.left = '0';
    bubbleEl.style.top = '0';
    const bubbleW = bubbleEl.offsetWidth;
    const bubbleH = bubbleEl.offsetHeight;

    const anchorCenterX = anchorRect.left + anchorRect.width / 2;
    let left = anchorCenterX - bubbleW / 2;
    let placement = 'above';
    let top = anchorRect.top - bubbleH - gap - arrowPad;

    if (top < margin) {
      placement = 'below';
      top = anchorRect.bottom + gap + arrowPad;
    }
    if (top + bubbleH > vh - margin) {
      placement = 'above';
      top = Math.max(margin, anchorRect.top - bubbleH - gap - arrowPad);
    }

    left = Math.max(margin, Math.min(left, vw - bubbleW - margin));

    const arrowLeft = Math.max(16, Math.min(bubbleW - 16, anchorCenterX - left));

    bubbleEl.classList.remove('lt-above', 'lt-below');
    bubbleEl.classList.add(placement === 'below' ? 'lt-below' : 'lt-above');
    bubbleEl.style.setProperty('--lt-arrow-left', `${arrowLeft}px`);
    bubbleEl.style.left = `${left}px`;
    bubbleEl.style.top = `${top}px`;
    bubbleEl.style.visibility = 'visible';
  }

  function bindViewportListeners() {
    if (scrollListenersBound) return;
    scrollListenersBound = true;
    window.addEventListener('scroll', positionBubble, true);
    window.addEventListener('resize', positionBubble);
  }

  function unbindViewportListeners() {
    if (!scrollListenersBound) return;
    scrollListenersBound = false;
    window.removeEventListener('scroll', positionBubble, true);
    window.removeEventListener('resize', positionBubble);
  }

  function removeBubble() {
    const host = document.getElementById(HOST_ID);
    if (host) {
      host.remove();
      shadowRoot = null;
      bubbleEl = null;
    }
    unbindViewportListeners();
    document.removeEventListener('click', onOutsideClick, true);
    document.removeEventListener('keydown', onEscKey, true);
  }

  function onOutsideClick(e) {
    const host = document.getElementById(HOST_ID);
    if (host && !host.contains(e.target)) removeBubble();
  }

  function onEscKey(e) {
    if (e.key === 'Escape') removeBubble();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildBubbleHTML({ title, body, isError, isLoading }) {
    const badge = title ? `<span class="lt-badge">${escapeHtml(title)}</span>` : '<span class="lt-badge">翻译中</span>';
    const content = isLoading
      ? '<div class="lt-loading"><span class="lt-spinner"></span>正在翻译...</div>'
      : `<div class="lt-content${isError ? ' lt-error' : ''}">${escapeHtml(body)}</div>`;

    return `
      <div class="lt-bubble lt-above" role="tooltip" aria-label="翻译结果">
        <div class="lt-head">
          <div class="lt-head-left">${badge}</div>
          <div class="lt-head-actions">
            ${isLoading || isError ? '' : '<button class="lt-icon-btn" data-action="copy" title="复制译文">复制</button>'}
            <button class="lt-icon-btn" data-action="close" title="关闭">×</button>
          </div>
        </div>
        ${content}
      </div>`;
  }

  function showBubble(options) {
    removeBubble();
    rememberSelection(options.originalText);
    if (!anchorRect) {
      anchorRect = {
        top: 80,
        left: window.innerWidth / 2 - 100,
        right: window.innerWidth / 2 + 100,
        bottom: 100,
        width: 200,
        height: 20
      };
    }

    const { host, shadow } = getHost();
    host.style.pointerEvents = 'none';

    const wrap = document.createElement('div');
    wrap.className = 'lt-wrap';
    wrap.innerHTML = buildBubbleHTML(options);
    shadow.appendChild(wrap);

    bubbleEl = wrap.querySelector('.lt-bubble');
    positionBubble();
    bindViewportListeners();

    requestAnimationFrame(() => positionBubble());

    wrap.querySelector('[data-action="close"]')?.addEventListener('click', removeBubble);
    wrap.querySelector('[data-action="copy"]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(options.body || '');
        const btn = wrap.querySelector('[data-action="copy"]');
        if (btn) {
          btn.textContent = '已复制';
          setTimeout(() => { btn.textContent = '复制'; }, 1200);
        }
      } catch (_) { /* ignore */ }
    });

    setTimeout(() => {
      document.addEventListener('click', onOutsideClick, true);
      document.addEventListener('keydown', onEscKey, true);
    }, 0);
  }

  function updateBubbleContent(options) {
    if (!bubbleEl) {
      showBubble(options);
      return;
    }
    const wrap = bubbleEl.parentElement;
    wrap.innerHTML = buildBubbleHTML(options);
    bubbleEl = wrap.querySelector('.lt-bubble');

    wrap.querySelector('[data-action="close"]')?.addEventListener('click', removeBubble);
    wrap.querySelector('[data-action="copy"]')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(options.body || '');
        const btn = wrap.querySelector('[data-action="copy"]');
        if (btn) {
          btn.textContent = '已复制';
          setTimeout(() => { btn.textContent = '复制'; }, 1200);
        }
      } catch (_) { /* ignore */ }
    });

    positionBubble();
    requestAnimationFrame(() => positionBubble());
  }

  function onPageMessage(msg, _sender, sendResponse) {
    try {
      if (msg.action === 'ping') {
        sendResponse({ ok: true });
        return true;
      }
      if (msg.action === 'startTranslate') {
        handleTranslate(msg.mode, msg.text);
        sendResponse({ ok: true });
        return true;
      }
      if (msg.action === 'notify') {
        if (msg.type === 'error') {
          showBubble({ title: '错误', body: msg.message, isError: true, originalText: '' });
          showToast(msg.message, 'error');
        } else {
          showToast(msg.message, 'success');
        }
        sendResponse({ ok: true });
        return true;
      }
    } catch (e) {
      showToast(e?.message || '插件运行出错', 'error');
      sendResponse({ ok: false, error: e?.message });
      return true;
    }
    return false;
  }

  if (window.__llmTranslateOnMessage) {
    try { chrome.runtime.onMessage.removeListener(window.__llmTranslateOnMessage); } catch (_) { /* ignore */ }
  }
  window.__llmTranslateOnMessage = onPageMessage;
  chrome.runtime.onMessage.addListener(onPageMessage);

  function modeToLabel(mode) {
    const map = {
      'ai-translate-direct': '直译',
      'ai-translate-polish': '润色',
      'ai-translate-terms': '术语'
    };
    return map[mode] || '翻译';
  }
})();
