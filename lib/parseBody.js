/**
 * 解析请求/响应体：优先 JSON，保留原始文本。
 */
(function (global) {
  function tryParseJson(text) {
    if (!text || typeof text !== 'string') return null;
    const trimmed = text.trim();
    if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return null;
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  function parseQueryString(queryArr) {
    const query = {};
    if (!Array.isArray(queryArr)) return query;
    for (const item of queryArr) {
      if (item && item.name != null) {
        query[item.name] = item.value ?? '';
      }
    }
    return query;
  }

  function parseUrlEncodedText(text) {
    const body = {};
    try {
      new URLSearchParams(text).forEach(function (v, k) {
        body[k] = v;
      });
    } catch {
      return null;
    }
    return Object.keys(body).length ? body : null;
  }

  function parsePostData(postData) {
    if (!postData) return { body: null, bodyEncoding: 'none' };

    if (postData.params && postData.params.length > 0) {
      const body = {};
      for (const p of postData.params) {
        if (p.name != null) body[p.name] = p.value ?? '';
      }
      return { body, bodyEncoding: 'form' };
    }

    const text = postData.text ?? '';
    if (!text) return { body: null, bodyEncoding: 'none' };

    const mime = (postData.mimeType || '').toLowerCase();
    if (
      mime.includes('form-urlencoded') ||
      mime.includes('x-www-form-urlencoded')
    ) {
      const formBody = parseUrlEncodedText(text);
      if (formBody) return { body: formBody, bodyEncoding: 'form' };
    }

    if (!mime || mime.includes('form')) {
      const formBody = parseUrlEncodedText(text);
      if (formBody && text.includes('=')) {
        return { body: formBody, bodyEncoding: 'form' };
      }
    }

    const json = tryParseJson(text);
    if (json !== null) {
      if (
        typeof json === 'object' &&
        json !== null &&
        !Array.isArray(json) &&
        (mime.includes('form') || mime.includes('urlencoded'))
      ) {
        return { body: json, bodyEncoding: 'form' };
      }
      return { body: json, bodyEncoding: 'json' };
    }

    const formBody = parseUrlEncodedText(text);
    if (formBody) return { body: formBody, bodyEncoding: 'form' };

    return { body: text, bodyEncoding: 'text' };
  }

  /**
   * @param {string} content - getContent 返回的文本
   * @param {string} encoding - 如 base64
   */
  function parseResponseContent(content, encoding) {
    if (encoding === 'base64') {
      return {
        body: null,
        bodyEncoding: 'base64',
        bodyNote: '二进制响应，未展开内容',
        rawSize: content ? content.length : 0,
      };
    }

    if (!content) {
      return { body: null, bodyEncoding: 'empty' };
    }

    let text = content;

    const json = tryParseJson(text);
    return {
      body: json !== null ? json : text,
      bodyEncoding: json !== null ? 'json' : 'text',
    };
  }

  global.CopyXhrParse = {
    tryParseJson,
    parseQueryString,
    parsePostData,
    parseResponseContent,
  };
})(typeof window !== 'undefined' ? window : self);
