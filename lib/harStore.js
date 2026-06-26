/**
 * 请求仓库：合并 onRequestFinished 与 getHAR，支持 getContent 回退
 */
(function (global) {
  /** 0 表示不限制条数 */
  const DEFAULT_MAX = 0;

  function trimToMaxSize(store) {
    if (!store.maxSize || store.maxSize <= 0) return;
    while (store.order.length > store.maxSize) {
      const removedId = store.order.pop();
      for (const [k, v] of store.byKey.entries()) {
        if (v.id === removedId) {
          store.byKey.delete(k);
          break;
        }
      }
    }
  }

  function entryKey(entry) {
    const req = entry.request || {};
    return [entry.startedDateTime || '', req.method || '', req.url || ''].join(
      '\0'
    );
  }

  function getResourceType(entry) {
    return (
      entry._resourceType ||
      entry.request?._resourceType ||
      ''
    ).toLowerCase();
  }

  function RequestStore(maxSize) {
    this.maxSize =
      maxSize === undefined || maxSize === null ? DEFAULT_MAX : maxSize;
    this.byKey = new Map();
    this.order = [];
    this.idCounter = 0;
  }

  RequestStore.prototype.upsert = function (entry) {
    const key = entryKey(entry);
    let item = this.byKey.get(key);
    if (!item) {
      const id = ++this.idCounter;
      item = { id, key, entry, at: Date.now() };
      this.byKey.set(key, item);
      this.order.unshift(id);
    } else {
      if (typeof entry.getContent === 'function') {
        item.entry = entry;
      } else {
        Object.assign(item.entry, entry);
      }
      item.at = Date.now();
      const idx = this.order.indexOf(item.id);
      if (idx > 0) {
        this.order.splice(idx, 1);
        this.order.unshift(item.id);
      }
    }
    trimToMaxSize(this);
    return item;
  };

  RequestStore.prototype.loadFromHar = function (harLog) {
    const entries = (harLog && harLog.entries) || [];
    for (let i = 0; i < entries.length; i++) {
      this.upsert(entries[i]);
    }
    return entries.length;
  };

  RequestStore.prototype.getItemById = function (id) {
    for (const item of this.byKey.values()) {
      if (item.id === id) return item;
    }
    return null;
  };

  RequestStore.prototype.getOrderedItems = function () {
    return this.order
      .map((id) => {
        for (const item of this.byKey.values()) {
          if (item.id === id) return item;
        }
        return null;
      })
      .filter(Boolean);
  };

  RequestStore.prototype.clear = function () {
    this.byKey.clear();
    this.order.length = 0;
  };

  RequestStore.prototype.getLatest = function () {
    const id = this.order[0];
    if (id == null) return null;
    return this.getItemById(id);
  };

  function parseUrlQuery(url) {
    const query = [];
    try {
      new URL(url).searchParams.forEach(function (value, name) {
        query.push({ name, value });
      });
    } catch {
      /* ignore */
    }
    return query;
  }

  function headersObjectToHar(headers) {
    const arr = [];
    for (const [name, value] of Object.entries(headers || {})) {
      arr.push({ name, value: String(value) });
    }
    return arr;
  }

  function mimeForBodyEncoding(bodyEncoding) {
    if (bodyEncoding === 'form') return 'application/x-www-form-urlencoded';
    if (bodyEncoding === 'json') return 'application/json';
    return 'text/plain';
  }

  RequestStore.prototype.addResendEntry = function (sourceItem, spec, result, bodyEncoding) {
    const now = new Date().toISOString();
    const entry = {
      startedDateTime: now,
      time: result.elapsedMs,
      _resourceType: 'fetch',
      _isResend: true,
      request: {
        method: spec.method,
        url: spec.url,
        headers: headersObjectToHar(spec.headers),
        queryString: parseUrlQuery(spec.url),
      },
      response: {
        status: result.status,
        statusText: result.statusText || '',
        headers: [],
        content: {
          mimeType: 'text/plain',
          text: result.body || '',
        },
      },
    };

    if (spec.bodyText != null) {
      entry.request.postData = {
        mimeType: mimeForBodyEncoding(bodyEncoding),
        text: spec.bodyText,
      };
    }

    const id = ++this.idCounter;
    const key = entryKey(entry) + '\0resend\0' + id;
    const item = {
      id,
      key,
      entry,
      at: Date.now(),
      isResend: true,
      resendFromId: sourceItem ? sourceItem.id : null,
    };
    this.byKey.set(key, item);
    this.order.unshift(id);

    trimToMaxSize(this);
    return item;
  };

  /** 读取响应体：优先 getContent，否则 HAR 内嵌 content.text */
  function fetchResponseContent(entry, callback) {
    if (typeof entry.getContent === 'function') {
      entry.getContent(function (content, encoding) {
        callback(null, {
          content: content || '',
          encoding: encoding || '',
        });
      });
      return;
    }
    const c = entry.response && entry.response.content;
    callback(null, {
      content: (c && c.text) || '',
      encoding: (c && c.encoding) || '',
      fromHar: true,
    });
  }

  global.ApiReporterStore = {
    RequestStore,
    entryKey,
    getResourceType,
    fetchResponseContent,
    DEFAULT_MAX,
  };
})(typeof window !== 'undefined' ? window : self);
