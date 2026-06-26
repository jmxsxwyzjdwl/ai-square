/**
 * 带行号的 JSON 编辑器（展示时解码 URL 编码，编辑什么就发什么）
 */
(function (global) {
  function decodeDisplayValue(value) {
    if (value == null || typeof value !== 'string') return value;
    const str = String(value);
    if (!/%[0-9A-Fa-f]{2}/.test(str) && !str.includes('+')) return str;
    try {
      return decodeURIComponent(str.replace(/\+/g, ' '));
    } catch {
      return str;
    }
  }

  function decodeDeepForDisplay(value) {
    if (Array.isArray(value)) return value.map(decodeDeepForDisplay);
    if (value && typeof value === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        out[k] = decodeDeepForDisplay(v);
      }
      return out;
    }
    return decodeDisplayValue(value);
  }

  function toEditorText(value, decode) {
    if (value == null) return '';
    if (typeof value === 'string') {
      return decode ? decodeDisplayValue(value) : value;
    }
    const data = decode ? decodeDeepForDisplay(value) : value;
    return JSON.stringify(data, null, 2);
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function highlightJson(text) {
    const escaped = escapeHtml(text);
    return escaped.replace(
      /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
      function (match, quoted, colon) {
        if (quoted && colon) {
          return (
            '<span class="json-hl-key">' +
            quoted +
            '</span><span class="json-hl-punct">:</span>'
          );
        }
        if (quoted) return '<span class="json-hl-str">' + quoted + '</span>';
        if (/^(true|false|null)$/.test(match)) {
          return '<span class="json-hl-kw">' + match + '</span>';
        }
        return '<span class="json-hl-num">' + match + '</span>';
      }
    );
  }

  function createJsonEditor(options) {
    const opts = options || {};
    const decode = opts.decode !== false;
    const initialText = toEditorText(opts.initial, decode);

    const block = document.createElement('div');
    block.className = 'json-editor';
    if (opts.size === 'large') block.classList.add('json-editor--large');
    if (opts.size === 'compact') block.classList.add('json-editor--compact');

    const head = document.createElement('div');
    head.className = 'json-editor__head';
    head.innerHTML =
      '<span class="json-editor__bar"></span>' +
      '<span class="json-editor__title">' +
      escapeHtml(opts.label || '参数') +
      '</span>';
    block.appendChild(head);

    const wrap = document.createElement('div');
    wrap.className = 'json-editor__wrap';

    const gutter = document.createElement('div');
    gutter.className = 'json-editor__gutter';
    gutter.setAttribute('aria-hidden', 'true');

    const codeWrap = document.createElement('div');
    codeWrap.className = 'json-editor__code-wrap';

    const highlight = document.createElement('pre');
    highlight.className = 'json-editor__highlight';
    highlight.setAttribute('aria-hidden', 'true');

    const textarea = document.createElement('textarea');
    textarea.className = 'json-editor__textarea';
    textarea.spellcheck = false;
    textarea.value = initialText;
    textarea.wrap = 'off';
    if (opts.readOnly) {
      textarea.readOnly = true;
      block.classList.add('json-editor--readonly');
    }

    codeWrap.appendChild(highlight);
    codeWrap.appendChild(textarea);
    wrap.appendChild(gutter);
    wrap.appendChild(codeWrap);
    block.appendChild(wrap);

    function syncGutter() {
      const lineCount = Math.max(1, textarea.value.split('\n').length);
      let html = '';
      for (let i = 1; i <= lineCount; i++) {
        html += '<div class="json-editor__ln">' + i + '</div>';
      }
      gutter.innerHTML = html;
    }

    function syncHighlight() {
      highlight.innerHTML = highlightJson(textarea.value) + '\n';
    }

    function syncScroll() {
      gutter.scrollTop = textarea.scrollTop;
      highlight.style.transform =
        'translate(' + -textarea.scrollLeft + 'px,' + -textarea.scrollTop + 'px)';
    }

    /** 根据行数自适应高度 */
    function autoSize() {
      var lineCount = Math.max(1, textarea.value.split('\n').length);
      var lineH = parseFloat(getComputedStyle(textarea).lineHeight) || 15.4;
      var padTop = parseFloat(getComputedStyle(textarea).paddingTop) || 5;
      var padBot = parseFloat(getComputedStyle(textarea).paddingBottom) || 5;
      var h = Math.ceil(lineCount * lineH + padTop + padBot + 2);
      wrap.style.height = h + 'px';
    }

    function syncAll() {
      syncGutter();
      syncHighlight();
      autoSize();
      syncScroll();
    }

    textarea.addEventListener('input', syncAll);
    textarea.addEventListener('scroll', syncScroll);
    textarea.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value =
          textarea.value.slice(0, start) + '  ' + textarea.value.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 2;
        syncAll();
      }
    });

    syncAll();

    function getText() {
      return textarea.value;
    }

    function getParsed(requireObject) {
      const trimmed = textarea.value.trim();
      if (!trimmed) return requireObject ? {} : null;
      try {
        const parsed = JSON.parse(trimmed);
        if (requireObject) {
          if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('需为 JSON 对象');
          }
        }
        return parsed;
      } catch (e) {
        if (e.message === '需为 JSON 对象') throw e;
        throw new Error('JSON 格式错误');
      }
    }

    return { el: block, getText, getParsed };
  }

  global.ApiReporterJsonEditor = {
    decodeDisplayValue,
    decodeDeepForDisplay,
    createJsonEditor,
    toEditorText,
    escapeHtml,
    highlightJson,
  };
})(typeof window !== 'undefined' ? window : self);
