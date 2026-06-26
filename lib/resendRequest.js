/**
 * 在被检查页面上下文中重发请求（保留 Cookie / 登录态）
 */
(function (global) {
  const { parseQueryString, parsePostData } = global.CopyXhrParse;
  const { headersArrayToObject } = global.CopyXhrFormat;

  const SKIP_HEADERS = new Set([
    'host',
    'connection',
    'content-length',
    'transfer-encoding',
    'cookie',
    'accept-encoding',
  ]);

  function filterHeaders(raw) {
    const out = {};
    for (const [name, value] of Object.entries(raw || {})) {
      if (SKIP_HEADERS.has(name.toLowerCase())) continue;
      out[name] = value;
    }
    return out;
  }

  function buildUrlWithQuery(url, query) {
    const u = new URL(url);
    u.search = '';
    for (const [k, v] of Object.entries(query || {})) {
      u.searchParams.set(k, v == null ? '' : String(v));
    }
    return u.toString();
  }

  function serializeFormBody(obj) {
    const parts = [];
    for (const [k, v] of Object.entries(obj || {})) {
      parts.push(
        encodeURIComponent(k) + '=' + encodeURIComponent(v == null ? '' : String(v))
      );
    }
    return parts.join('&');
  }

  function serializeBody(body, bodyEncoding) {
    if (body == null) return null;
    if (bodyEncoding === 'json' && typeof body === 'object') {
      return JSON.stringify(body);
    }
    if (bodyEncoding === 'form' && typeof body === 'object') {
      return serializeFormBody(body);
    }
    if (typeof body === 'string') return body;
    return JSON.stringify(body);
  }

  function parseBodyInput(text, bodyEncoding) {
    const trimmed = (text || '').trim();
    if (!trimmed) return null;
    if (bodyEncoding === 'json') {
      try {
        return JSON.parse(trimmed);
      } catch (e) {
        throw new Error(
          '请求体 JSON 格式错误，键名需用双引号，例如 {"includeIds": [1010]}'
        );
      }
    }
    if (bodyEncoding === 'form') {
      try {
        return JSON.parse(trimmed);
      } catch (e) {
        throw new Error('表单参数需为 JSON 对象，键名需用双引号');
      }
    }
    return trimmed;
  }

  function parseQueryInput(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return {};
    try {
      const obj = JSON.parse(trimmed);
      if (obj == null || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new Error('Query 需为 JSON 对象');
      }
      return obj;
    } catch (e) {
      if (e.message === 'Query 需为 JSON 对象') throw e;
      throw new Error('Query JSON 格式错误，键名需用双引号');
    }
  }

  function ensureContentType(headers, bodyEncoding) {
    const out = Object.assign({}, headers || {});
    let ctKey = null;
    for (const k of Object.keys(out)) {
      if (k.toLowerCase() === 'content-type') {
        ctKey = k;
        break;
      }
    }
    const desiredMime =
      bodyEncoding === 'json'
        ? 'application/json'
        : bodyEncoding === 'form'
          ? 'application/x-www-form-urlencoded'
          : null;
    if (ctKey && desiredMime) {
      // Override mismatched Content-Type to match the body encoding
      if (out[ctKey] !== desiredMime) {
        delete out[ctKey];
        out['Content-Type'] = desiredMime;
      }
      return out;
    }
    if (ctKey) return out;
    if (desiredMime) {
      out['Content-Type'] = desiredMime;
    }
    return out;
  }

  function isEmptyBody(body) {
    if (body == null) return true;
    if (typeof body === 'object' && !Array.isArray(body)) {
      return Object.keys(body).length === 0;
    }
    if (typeof body === 'string') {
      return body.trim() === '' || body.trim() === '{}';
    }
    return false;
  }

  function extractDraft(entry) {
    const req = entry.request || {};
    const query = parseQueryString(req.queryString);
    const post = parsePostData(req.postData);
    return {
      method: (req.method || 'GET').toUpperCase(),
      baseUrl: req.url || '',
      query,
      body: post.body,
      bodyEncoding: post.bodyEncoding,
      headers: filterHeaders(headersArrayToObject(req.headers)),
    };
  }

  function buildSpec(draft, inputs) {
    const opts = inputs || {};
    const query =
      opts.query != null
        ? opts.query
        : parseQueryInput(opts.queryText || '');
    const url = buildUrlWithQuery(draft.baseUrl, query);
    const method = draft.method;
    let bodyTextOut = null;

    // Process body for all methods (including GET/HEAD) so that
    // user-added body params are actually sent.
    if (draft.bodyEncoding === 'form') {
      const body =
        opts.body != null
          ? opts.body
          : parseBodyInput(opts.bodyJson || '{}', 'form');
      if (!isEmptyBody(body)) {
        bodyTextOut = serializeBody(body, 'form');
      }
    } else if (opts.bodyJson != null) {
      const body = parseBodyInput(opts.bodyJson, draft.bodyEncoding);
      if (!isEmptyBody(body)) {
        bodyTextOut = serializeBody(body, draft.bodyEncoding);
      }
    } else if (opts.body != null) {
      if (!isEmptyBody(opts.body)) {
        bodyTextOut = serializeBody(opts.body, draft.bodyEncoding);
      }
    } else if (opts.bodyText != null) {
      if (!isEmptyBody(opts.bodyText)) {
        bodyTextOut = opts.bodyText;
      }
    }

    const headers =
      bodyTextOut != null
        ? ensureContentType(draft.headers, draft.bodyEncoding)
        : draft.headers;

    return {
      method,
      url,
      headers: headers,
      bodyText: bodyTextOut,
    };
  }

  function executeResend(spec, resendId, callback) {
    const payload = {
      method: spec.method,
      url: spec.url,
      headers: spec.headers,
      body: spec.bodyText,
    };
    const resultKey = '__apiReporterResult_' + resendId;

    const expr =
      '(function(){' +
      'var p=' +
      JSON.stringify(payload) +
      ';' +
      'var id=' +
      JSON.stringify(resendId) +
      ';' +
      'var rk=' +
      JSON.stringify(resultKey) +
      ';' +
      'window.__apiReporterResend=window.__apiReporterResend||{};' +
      'window.__apiReporterResults=window.__apiReporterResults||{};' +
      'window.__apiReporterResults[rk]={pending:true};' +
      'var ctrl=new AbortController();' +
      'window.__apiReporterResend[id]=ctrl;' +
      'var h=new Headers();' +
      'Object.keys(p.headers||{}).forEach(function(k){h.set(k,p.headers[k]);});' +
      'var init={method:p.method,credentials:"include",headers:h,signal:ctrl.signal};' +
      'if(p.body!=null)init.body=p.body;' +
      'var t0=performance.now();' +
      'fetch(p.url,init).then(function(r){' +
      'return r.text().then(function(text){' +
      'window.__apiReporterResults[rk]={' +
      'pending:false,status:r.status,statusText:r.statusText||"",ok:!!r.ok,' +
      'body:text==null?"":String(text),' +
      'elapsedMs:Math.round(performance.now()-t0)};' +
      '});' +
      '}).catch(function(e){' +
      'if(e&&e.name==="AbortError"){' +
      'window.__apiReporterResults[rk]={pending:false,aborted:true};' +
      '}else{' +
      'window.__apiReporterResults[rk]={pending:false,error:e.message||String(e)};' +
      '}' +
      '}).then(function(){delete window.__apiReporterResend[id];});' +
      'return true;' +
      '})()';

    function poll(attempt) {
      if (attempt > 600) {
        callback(new Error('重发超时'));
        return;
      }
      const readExpr =
        '(function(){var k=' +
        JSON.stringify(resultKey) +
        ';var r=window.__apiReporterResults&&window.__apiReporterResults[k];' +
        'if(!r||r.pending)return null;' +
        'delete window.__apiReporterResults[k];return r;})()';

      chrome.devtools.inspectedWindow.eval(readExpr, function (result, isException) {
        if (isException) {
          callback(new Error('页面内执行失败'));
          return;
        }
        if (result == null) {
          setTimeout(function () {
            poll(attempt + 1);
          }, 50);
          return;
        }
        if (result.aborted) {
          callback(new Error('ABORTED'));
          return;
        }
        if (result.error) {
          callback(new Error(result.error));
          return;
        }
        callback(null, normalizeResendResult(result));
      });
    }

    chrome.devtools.inspectedWindow.eval(expr, function (_started, isException) {
      if (isException) {
        callback(new Error('页面内执行失败'));
        return;
      }
      poll(0);
    });
  }

  function normalizeResendResult(raw) {
    const status = Number(raw.status);
    return {
      status: Number.isFinite(status) ? status : 0,
      statusText: raw.statusText != null ? String(raw.statusText) : '',
      ok: !!raw.ok,
      body: raw.body != null ? String(raw.body) : '',
      elapsedMs:
        typeof raw.elapsedMs === 'number' && raw.elapsedMs >= 0
          ? raw.elapsedMs
          : null,
    };
  }

  function abortResend(resendId, callback) {
    if (!resendId) {
      if (callback) callback();
      return;
    }
    const expr =
      '(function(){' +
      'var c=window.__apiReporterResend&&window.__apiReporterResend[' +
      JSON.stringify(resendId) +
      '];' +
      'if(c){c.abort();return true;}' +
      'return false;' +
      '})()';
    chrome.devtools.inspectedWindow.eval(expr, function () {
      if (callback) callback();
    });
  }

  function formatResendBodyPreview(text) {
    if (!text) return '(空响应体)';
    const trimmed = text.trim();
    if (trimmed[0] === '{' || trimmed[0] === '[') {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return text;
      }
    }
    if (text.length > 8000) return text.slice(0, 8000) + '\n…(已截断)';
    return text;
  }

  global.ApiReporterResend = {
    extractDraft,
    buildSpec,
    executeResend,
    abortResend,
    serializeBody,
    formatResendBodyPreview,
    normalizeResendResult,
  };
})(typeof window !== 'undefined' ? window : self);
