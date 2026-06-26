/**
 * 只读 JSON 响应查看器：VS Code 风格折叠 + 搜索定位
 */
(function (global) {
  const { toEditorText, escapeHtml, highlightJson } = global.ApiReporterJsonEditor;

  function computeFoldRegions(text) {
    const regions = [];
    const stack = [];
    let inStr = false;
    let esc = false;
    let line = 0;

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\n') {
        line++;
        continue;
      }
      if (inStr) {
        if (esc) {
          esc = false;
          continue;
        }
        if (c === '\\') {
          esc = true;
          continue;
        }
        if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') {
        inStr = true;
        continue;
      }
      if (c === '{' || c === '[') {
        stack.push({ line, char: c, depth: stack.length });
      } else if (c === '}' || c === ']') {
        const open = stack.pop();
        if (!open) continue;
        if ((c === '}' && open.char !== '{') || (c === ']' && open.char !== '[')) continue;
        if (line > open.line) {
          regions.push({
            startLine: open.line,
            endLine: line,
            openChar: open.char,
            closeChar: c,
            depth: open.depth,
          });
        }
      }
    }
    return regions;
  }

  function collapseLineText(line, region, sourceLines) {
    const closeTrim = (sourceLines[region.endLine] || '').trim();
    const trimmed = line.replace(/\s+$/, '');

    const tailOpen = trimmed.match(/^(.+?)([\{\[])\s*$/);
    if (tailOpen) {
      return tailOpen[1] + tailOpen[2] + ' ... ' + closeTrim;
    }
    if (/^\s*[\{\[]\s*$/.test(trimmed)) {
      return trimmed + ' ... ' + closeTrim;
    }
    return trimmed + ' ... ' + closeTrim;
  }

  function findLineMatches(lines, query) {
    if (!query) return [];
    const q = query.toLowerCase();
    const matches = [];
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      const lower = line.toLowerCase();
      let pos = 0;
      while (pos < lower.length) {
        const idx = lower.indexOf(q, pos);
        if (idx === -1) break;
        matches.push({ line: lineIdx, col: idx, len: query.length });
        pos = idx + Math.max(query.length, 1);
      }
    }
    return matches;
  }

  function createJsonResponseViewer(options) {
    const opts = options || {};
    const sourceText = toEditorText(opts.initial, false);
    const sourceLines = sourceText.split('\n');
    const foldRegions = computeFoldRegions(sourceText);
    const regionByStart = new Map();
    foldRegions.forEach(function (r) {
      regionByStart.set(r.startLine, r);
    });
    const collapsed = new Set();

    let searchQuery = '';
    let searchMatches = [];
    let activeMatch = 0;
    let anchorRange = null;

    const gutterWidth = Math.max(
      60,
      24 + 14 + 14 + String(sourceLines.length).length * 8 + 16
    );

    function renderLineHtml(lineText, lineIdx, skipSearch) {
      if (skipSearch || !searchQuery) {
        return highlightJson(lineText);
      }
      const lineMatches = searchMatches.filter(function (m) {
        return m.line === lineIdx;
      });
      if (!lineMatches.length) {
        return highlightJson(lineText);
      }

      lineMatches.sort(function (a, b) {
        return a.col - b.col;
      });

      let html = '';
      let last = 0;
      lineMatches.forEach(function (m) {
        html += escapeHtml(lineText.slice(last, m.col));
        const matchIndex = searchMatches.indexOf(m);
        html +=
          '<mark class="json-search' +
          (matchIndex === activeMatch ? ' is-current' : '') +
          '">' +
          escapeHtml(lineText.slice(m.col, m.col + m.len)) +
          '</mark>';
        last = m.col + m.len;
      });
      html += escapeHtml(lineText.slice(last));
      return html;
    }

    const block = document.createElement('div');
    block.className = 'json-viewer json-editor json-editor--large';

    const head = document.createElement('div');
    head.className = 'json-editor__head';
    head.innerHTML =
      '<span class="json-editor__bar"></span>' +
      '<span class="json-editor__title">' +
      escapeHtml(opts.label || '响应数据') +
      '</span>' +
      '<button type="button" class="btn btn--mini btn--mute json-viewer__toggle" title="展开/收起">收起</button>';
    block.appendChild(head);

    const toggleBtn = head.querySelector('.json-viewer__toggle');
    toggleBtn.addEventListener('click', function () {
      block.classList.toggle('json-viewer--collapsed');
      toggleBtn.textContent = block.classList.contains('json-viewer--collapsed')
        ? '展开'
        : '收起';
    });

    const toolbar = document.createElement('div');
    toolbar.className = 'json-viewer__toolbar';
    toolbar.innerHTML =
      '<input type="search" class="json-viewer__search input" placeholder="搜索键名或值…" autocomplete="off" />' +
      '<span class="json-viewer__count">0 / 0</span>' +
      '<button type="button" class="btn btn--mini" data-search-prev disabled>↑</button>' +
      '<button type="button" class="btn btn--mini" data-search-next disabled>↓</button>' +
      '<button type="button" class="btn btn--mini btn--mute" data-expand-all>全部展开</button>';
    block.appendChild(toolbar);

    const searchInput = toolbar.querySelector('.json-viewer__search');
    const countEl = toolbar.querySelector('.json-viewer__count');
    const btnPrev = toolbar.querySelector('[data-search-prev]');
    const btnNext = toolbar.querySelector('[data-search-next]');
    const btnExpandAll = toolbar.querySelector('[data-expand-all]');

    const wrap = document.createElement('div');
    wrap.className = 'json-editor__wrap json-viewer__wrap';

    const scroller = document.createElement('div');
    scroller.className = 'json-viewer__scroller';

    const virtualEl = document.createElement('div');
    virtualEl.className = 'json-viewer__virtual';

    const rowsEl = document.createElement('div');
    rowsEl.className = 'json-viewer__rows';
    rowsEl.style.setProperty('--gutter-width', gutterWidth + 'px');

    virtualEl.appendChild(rowsEl);
    scroller.appendChild(virtualEl);
    wrap.appendChild(scroller);
    block.appendChild(wrap);

    const VIRTUAL_OVERSCAN = 12;
    let lineHeight = 17;
    let visibleLineIndices = [];
    let scrollRaf = null;
    let flashTimer = null;

    function measureLineHeight() {
      const probe = document.createElement('div');
      probe.className = 'json-viewer__row json-view-line';
      probe.innerHTML =
        '<div class="json-viewer__gutter-cell"><span class="json-fold-spacer"></span>' +
        '<span class="json-viewer__ln">1</span></div>' +
        '<div class="json-viewer__line-cell"> </div>';
      rowsEl.appendChild(probe);
      lineHeight = probe.offsetHeight || 17;
      rowsEl.removeChild(probe);
      block.style.setProperty('--json-line-height', lineHeight + 'px');
    }

    function rebuildVisibleLineIndices() {
      const indices = [];
      for (let i = 0; i < sourceLines.length; i++) {
        if (!isLineHidden(i)) indices.push(i);
      }
      visibleLineIndices = indices;
      virtualEl.style.height = visibleLineIndices.length * lineHeight + 12 + 'px';
    }

    function buildRowHtml(i) {
      const region = regionByStart.get(i);
      const canFold = !!region;
      const isCollapsed = collapsed.has(i);
      let lineText = sourceLines[i];
      if (isCollapsed && region) {
        lineText = collapseLineText(lineText, region, sourceLines);
      }

      const depthPad = Math.min(region ? region.depth * 6 : 0, 24);
      const inAnchor =
        anchorRange && i >= anchorRange.start && i <= anchorRange.end;
      const rowClass =
        'json-viewer__row json-view-line' +
        (inAnchor ? ' json-view-line--anchor' : '');

      return (
        '<div class="' +
        rowClass +
        '" data-line="' +
        i +
        '">' +
        '<div class="json-viewer__gutter-cell">' +
        (depthPad
          ? '<span class="json-gutter-depth" style="width:' + depthPad + 'px"></span>'
          : '') +
        (canFold
          ? '<button type="button" class="json-fold' +
            (isCollapsed ? ' is-collapsed' : '') +
            '" data-fold="' +
            i +
            '" title="折叠/展开">' +
            (isCollapsed ? '▸' : '▾') +
            '</button>'
          : '<span class="json-fold-spacer"></span>') +
        '<span class="json-viewer__ln">' +
        (i + 1) +
        '</span></div>' +
        '<div class="json-viewer__line-cell">' +
        renderLineHtml(lineText, i, isCollapsed) +
        '</div></div>'
      );
    }

    function renderViewport() {
      if (!visibleLineIndices.length) {
        rowsEl.innerHTML = '';
        rowsEl.style.transform = 'translateY(0px)';
        return;
      }

      const scrollTop = Math.max(0, scroller.scrollTop - 6);
      const viewHeight = scroller.clientHeight || 0;
      let start = Math.floor(scrollTop / lineHeight) - VIRTUAL_OVERSCAN;
      let end = Math.ceil((scrollTop + viewHeight) / lineHeight) + VIRTUAL_OVERSCAN;
      if (start < 0) start = 0;
      if (end >= visibleLineIndices.length) end = visibleLineIndices.length - 1;
      if (start > end) start = end;

      let rowsHtml = '';
      for (let vi = start; vi <= end; vi++) {
        rowsHtml += buildRowHtml(visibleLineIndices[vi]);
      }

      rowsEl.innerHTML = rowsHtml;
      rowsEl.style.transform = 'translateY(' + start * lineHeight + 'px)';
    }

    function render() {
      rebuildVisibleLineIndices();
      renderViewport();
    }

    function scheduleRenderViewport() {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(function () {
        scrollRaf = null;
        renderViewport();
      });
    }

    rowsEl.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-fold]');
      if (!btn) return;
      e.stopPropagation();
      const ln = Number(btn.getAttribute('data-fold'));
      if (collapsed.has(ln)) collapsed.delete(ln);
      else collapsed.add(ln);
      render();
    });

    scroller.addEventListener('scroll', scheduleRenderViewport);

    function isLineHidden(lineIdx) {
      for (const start of collapsed) {
        const region = regionByStart.get(start);
        if (region && lineIdx > start && lineIdx <= region.endLine) return true;
      }
      return false;
    }

    function uncollapseLine(lineIdx) {
      let changed = true;
      while (changed) {
        changed = false;
        for (const start of Array.from(collapsed)) {
          const region = regionByStart.get(start);
          if (region && lineIdx > start && lineIdx <= region.endLine) {
            collapsed.delete(start);
            changed = true;
          }
        }
      }
    }

    function uncollapseRange(startIdx, endIdx) {
      for (let i = startIdx; i <= endIdx; i++) {
        uncollapseLine(i);
      }
    }

    function scrollToLine(lineIdx, smooth) {
      const virtualIdx = visibleLineIndices.indexOf(lineIdx);
      if (virtualIdx === -1) return;

      const targetTop =
        virtualIdx * lineHeight - scroller.clientHeight / 2 + lineHeight / 2;
      if (smooth) {
        scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        // smooth scroll 时跳过立即渲染（scroll 事件监听会自动更新）
      } else {
        scroller.scrollTop = Math.max(0, targetTop);
        renderViewport();
      }

      const delay = smooth ? 500 : 0;
      clearTimeout(flashTimer);
      setTimeout(function () {
        renderViewport();
        const row = rowsEl.querySelector('[data-line="' + lineIdx + '"]');
        if (!row) return;
        row.classList.add('json-view-line--flash');
        flashTimer = setTimeout(function () {
          row.classList.remove('json-view-line--flash');
        }, 1200);
      }, delay);
    }

    function flashLineRange(startIdx, endIdx) {
      // 延迟到 smooth scroll 结束后再高亮
      setTimeout(function () {
        renderViewport();
        for (let i = startIdx; i <= endIdx; i++) {
          const row = rowsEl.querySelector('[data-line="' + i + '"]');
          if (row) row.classList.add('json-view-line--flash');
        }
        clearTimeout(flashTimer);
        flashTimer = setTimeout(function () {
          for (let i = startIdx; i <= endIdx; i++) {
            const row = rowsEl.querySelector('[data-line="' + i + '"]');
            if (row) row.classList.remove('json-view-line--flash');
          }
        }, 1500);
      }, 500);
    }

    function updateSearchCount() {
      const total = searchMatches.length;
      countEl.textContent =
        total === 0 ? '0 / 0' : activeMatch + 1 + ' / ' + total;
      btnPrev.disabled = total === 0;
      btnNext.disabled = total === 0;
    }

    function gotoMatch(idx) {
      if (!searchMatches.length) return;
      activeMatch =
        ((idx % searchMatches.length) + searchMatches.length) % searchMatches.length;
      const m = searchMatches[activeMatch];
      uncollapseLine(m.line);
      render();
      scrollToLine(m.line, true);
      updateSearchCount();
    }

    function runSearch() {
      searchQuery = searchInput.value.trim();
      searchMatches = findLineMatches(sourceLines, searchQuery);
      activeMatch = 0;
      anchorRange = null;
      updateSearchCount();
      if (searchMatches.length) gotoMatch(0);
      else render();
    }

    searchInput.addEventListener('input', runSearch);
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) gotoMatch(activeMatch - 1);
        else gotoMatch(activeMatch + 1);
      }
    });
    btnPrev.addEventListener('click', function () {
      gotoMatch(activeMatch - 1);
    });
    btnNext.addEventListener('click', function () {
      gotoMatch(activeMatch + 1);
    });
    btnExpandAll.addEventListener('click', function () {
      collapsed.clear();
      render();
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(function () {
        scheduleRenderViewport();
      });
      ro.observe(scroller);
    }

    measureLineHeight();
    render();
    updateSearchCount();

    function setSearch(query, matchIndex) {
      searchInput.value = query || '';
      runSearch();
      if (searchMatches.length && matchIndex !== undefined) {
        gotoMatch(matchIndex);
      }
      return searchMatches.length;
    }

    function searchPatterns(patterns, matchIndex) {
      if (!patterns || !patterns.length) return 0;
      for (let i = 0; i < patterns.length; i++) {
        const count = setSearch(patterns[i], matchIndex);
        if (count > 0) return count;
      }
      return 0;
    }

    function gotoLine(lineNum) {
      const idx = Math.max(0, Math.floor(Number(lineNum)) - 1);
      if (idx < 0 || idx >= sourceLines.length) return false;
      uncollapseLine(idx);
      anchorRange = null;
      render();
      scrollToLine(idx);
      return true;
    }

    function gotoAnchor(target) {
      if (!target || target.startLine == null) return false;

      const startIdx = Math.max(0, Math.floor(Number(target.startLine)) - 1);
      const endIdx = Math.max(
        startIdx,
        Math.floor(Number(target.endLine || target.startLine)) - 1
      );

      searchInput.value = '';
      searchQuery = '';
      searchMatches = [];
      activeMatch = 0;
      updateSearchCount();

      uncollapseRange(startIdx, endIdx);
      anchorRange = {
        start: startIdx,
        end: endIdx,
        id: target.anchor || '',
      };
      render();
      scrollToLine(startIdx, true);  // smooth scroll
      flashLineRange(startIdx, endIdx);

      return true;
    }

    function getMatchCount() {
      return searchMatches.length;
    }

    return {
      el: block,
      search: setSearch,
      searchPatterns: searchPatterns,
      gotoMatch: gotoMatch,
      gotoLine: gotoLine,
      gotoAnchor: gotoAnchor,
      getMatchCount: getMatchCount,
      getText: function () {
        return sourceText;
      },
      getData: function () {
        try {
          return JSON.parse(sourceText);
        } catch {
          return null;
        }
      },
    };
  }

  global.ApiReporterJsonViewer = {
    createJsonResponseViewer,
  };
})(typeof window !== 'undefined' ? window : self);
