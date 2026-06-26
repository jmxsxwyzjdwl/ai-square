/**
 * 组装排查报告：JSON / Markdown / curl / HAR 字段
 */
(function (global) {
  const { parseQueryString, parsePostData, parseResponseContent } =
    global.CopyXhrParse;
  const { sanitizeHeaders, sanitizeBodyDeep } = global.CopyXhrSanitize;
  const { getResourceType } = global.ApiReporterStore;

  const API_TYPES = new Set(['xhr', 'fetch', 'xmlhttprequest']);

  function headersArrayToObject(headers) {
    const obj = {};
    if (!Array.isArray(headers)) return obj;
    for (const h of headers) {
      if (h && h.name != null) obj[h.name] = h.value ?? '';
    }
    return obj;
  }

  function isXhrOrFetch(resourceType) {
    return API_TYPES.has((resourceType || '').toLowerCase());
  }

  const KNOWN_TYPES = new Set([
    'xhr',
    'fetch',
    'xmlhttprequest',
    'preflight',
    'websocket',
    'script',
    'document',
    'stylesheet',
    'image',
    'media',
    'font',
    'ping',
    'other',
  ]);

  function matchesResourceTypes(entry, types) {
    if (!types || types.length === 0) return true;
    let t = getResourceType(entry);
    if (t === 'xmlhttprequest') t = 'xhr';
    if (types.includes(t)) return true;
    if (types.includes('other') && (!t || !KNOWN_TYPES.has(t))) return true;
    return false;
  }

  function extractTimings(entry) {
    const t = entry.timings || {};
    const pick = (k) => (typeof t[k] === 'number' && t[k] >= 0 ? Math.round(t[k]) : null);
    return {
      blocked: pick('blocked'),
      dns: pick('dns'),
      ssl: pick('ssl'),
      connect: pick('connect'),
      send: pick('send'),
      wait: pick('wait'),
      receive: pick('receive'),
      totalMs:
        typeof entry.time === 'number' ? Math.round(entry.time) : pick('wait'),
    };
  }

  function extractInitiator(entry) {
    const init = entry._initiator || entry.initiator;
    if (!init) return null;
    const out = {
      type: init.type || '',
      url: init.url || '',
      lineNumber: init.lineNumber ?? null,
      columnNumber: init.columnNumber ?? null,
    };
    if (init.stack && init.stack.callFrames) {
      out.stack = init.stack.callFrames.slice(0, 8).map(function (f) {
        return {
          functionName: f.functionName || '(anonymous)',
          url: f.url || '',
          lineNumber: f.lineNumber,
          columnNumber: f.columnNumber,
        };
      });
    }
    return out;
  }

  /**
   * @param {object} options - { pageUrl, consoleLogs, includeConsole, consoleWindowMs }
   */
  function buildPayload(networkEntry, responseContent, options) {
    const opts = options || {};
    const req = networkEntry.request || {};
    const res = networkEntry.response || {};
    const query = parseQueryString(req.queryString);
    const reqHeaders = sanitizeHeaders(headersArrayToObject(req.headers));
    const { body: reqBody, bodyEncoding: reqBodyEncoding } = parsePostData(
      req.postData
    );
    const resHeaders = sanitizeHeaders(headersArrayToObject(res.headers));
    const parsed = parseResponseContent(
      responseContent.content,
      responseContent.encoding
    );
    const resBody = sanitizeBodyDeep(parsed.body);
    const timings = extractTimings(networkEntry);
    const initiator = extractInitiator(networkEntry);

    const payload = {
      meta: {
        copiedAt: new Date().toISOString(),
        pageUrl: opts.pageUrl || '',
        tabId: chrome.devtools?.inspectedWindow?.tabId ?? null,
        resourceType: getResourceType(networkEntry) || 'unknown',
        startedDateTime: networkEntry.startedDateTime || null,
        reporterVersion: '2.0.0',
      },
      request: {
        method: req.method || 'GET',
        url: req.url || '',
        query,
        headers: reqHeaders,
        body: sanitizeBodyDeep(reqBody),
        bodyEncoding: reqBodyEncoding,
      },
      response: {
        status: res.status ?? 0,
        statusText: res.statusText || '',
        headers: resHeaders,
        body: resBody,
        bodyEncoding: parsed.bodyEncoding || 'empty',
        timingMs: timings.totalMs,
        timings,
      },
      initiator,
      curl: '',
    };

    if (parsed.bodyNote) payload.response.bodyNote = parsed.bodyNote;
    if (parsed.rawSize != null) payload.response.rawSize = parsed.rawSize;
    if (responseContent.fromHar && !responseContent.content) {
      payload.response.bodyNote =
        (payload.response.bodyNote ? payload.response.bodyNote + '；' : '') +
        '响应体未缓存在 HAR 中，请在 Network 选中该条后重新复制';
    }

    if (opts.includeConsole && opts.consoleLogs && opts.consoleLogs.length) {
      payload.console = opts.consoleLogs;
    }

    payload.curl = buildCurl(payload);
    return payload;
  }

  function shellEscape(str) {
    if (str == null) return "''";
    return "'" + String(str).replace(/'/g, "'\\''") + "'";
  }

  function buildCurl(payload) {
    const { method, url, headers, body, bodyEncoding } = payload.request;
    const parts = ['curl', '-X', method, shellEscape(url)];

    for (const [name, value] of Object.entries(headers || {})) {
      parts.push('-H', shellEscape(name + ': ' + value));
    }

    if (body != null && method !== 'GET' && method !== 'HEAD') {
      let data;
      if (bodyEncoding === 'json' && typeof body === 'object') {
        data = JSON.stringify(body);
      } else if (typeof body === 'string') {
        data = body;
      } else if (bodyEncoding === 'form' && typeof body === 'object') {
        data = new URLSearchParams(body).toString();
      } else {
        data = JSON.stringify(body);
      }
      parts.push('--data-raw', shellEscape(data));
    }

    return parts.join(' ');
  }

  function toPrettyJson(payload) {
    return JSON.stringify(payload, null, 2);
  }

  function toMarkdown(payload) {
    const { meta, request, response, initiator, console: logs } = payload;
    const lines = [
      '# 接口排查报告',
      '',
      '- **复制时间**: ' + meta.copiedAt,
      '- **页面**: ' + (meta.pageUrl || '(未知)'),
      '- **类型**: ' + (meta.resourceType || ''),
      '- **方法**: ' + request.method,
      '- **URL**: ' + request.url,
      '- **状态**: ' + response.status + ' ' + response.statusText,
      response.timingMs != null ? '- **总耗时**: ' + response.timingMs + ' ms' : '',
      response.timings
        ? '- **TTFB (wait)**: ' + (response.timings.wait ?? '—') + ' ms'
        : '',
      '',
      '## 请求 Query',
      '```json',
      JSON.stringify(request.query, null, 2),
      '```',
      '',
      '## 请求头',
      '```json',
      JSON.stringify(request.headers, null, 2),
      '```',
      '',
      '## 请求体',
      '```json',
      JSON.stringify(request.body, null, 2),
      '```',
      '',
      '## 响应头',
      '```json',
      JSON.stringify(response.headers, null, 2),
      '```',
      '',
      '## 响应体',
      '```json',
      JSON.stringify(response.body, null, 2),
      '```',
      '',
      response.bodyNote ? '> ' + response.bodyNote : '',
      '',
    ];

    if (response.timings) {
      lines.push('## 耗时分解 (ms)', '```json', JSON.stringify(response.timings, null, 2), '```', '');
    }

    if (initiator) {
      lines.push('## Initiator', '```json', JSON.stringify(initiator, null, 2), '```', '');
    }

    if (logs && logs.length) {
      lines.push('## 关联控制台 (error/warn)', '```json', JSON.stringify(logs, null, 2), '```', '');
    }

    lines.push(
      '## curl',
      '```bash',
      payload.curl || '',
      '```',
      '',
      '## 排查建议',
      '- 核对请求参数、登录态与环境是否一致',
      '- 结合 response.body 业务 code 与控制台报错定位'
    );

    return lines.filter(Boolean).join('\n');
  }

  function getRequestLabel(networkEntry) {
    const req = networkEntry.request || {};
    try {
      return (req.method || '?') + ' ' + new URL(req.url).pathname;
    } catch {
      return (req.method || '?') + ' ' + (req.url || '');
    }
  }

  global.CopyXhrFormat = {
    buildPayload,
    buildCurl,
    toPrettyJson,
    toMarkdown,
    getRequestLabel,
    isXhrOrFetch,
    matchesResourceTypes,
    headersArrayToObject,
    extractTimings,
    extractInitiator,
    API_TYPES,
  };
})(typeof window !== 'undefined' ? window : self);
