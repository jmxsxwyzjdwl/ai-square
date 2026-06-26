/**
 * 敏感字段脱敏
 */
(function (global) {
  const SENSITIVE_HEADER_NAMES = new Set([
    'authorization',
    'cookie',
    'set-cookie',
    'x-auth-token',
    'x-api-key',
    'proxy-authorization',
    'x-csrf-token',
    'x-xsrf-token',
  ]);

  const SENSITIVE_BODY_KEYS = [
    'password',
    'passwd',
    'token',
    'access_token',
    'refresh_token',
    'secret',
    'api_key',
    'apikey',
  ];

  let sanitizeEnabled = true;

  function setSanitizeEnabled(enabled) {
    sanitizeEnabled = !!enabled;
  }

  function isSanitizeEnabled() {
    return sanitizeEnabled;
  }

  function maskValue(value) {
    if (value == null || value === '') return value;
    return '***';
  }

  function sanitizeHeaders(headers) {
    if (!sanitizeEnabled || !headers) return headers;
    const out = {};
    for (const [name, value] of Object.entries(headers)) {
      const lower = name.toLowerCase();
      out[name] = SENSITIVE_HEADER_NAMES.has(lower) ? maskValue(value) : value;
    }
    return out;
  }

  function sanitizeBodyDeep(obj, depth = 0) {
    if (!sanitizeEnabled || obj == null || depth > 8) return obj;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) {
      return obj.map((item) => sanitizeBodyDeep(item, depth + 1));
    }
    const out = {};
    for (const [key, value] of Object.entries(obj)) {
      const lower = key.toLowerCase();
      const sensitive = SENSITIVE_BODY_KEYS.some((k) => lower.includes(k));
      if (sensitive && (typeof value === 'string' || typeof value === 'number')) {
        out[key] = '***';
      } else if (value && typeof value === 'object') {
        out[key] = sanitizeBodyDeep(value, depth + 1);
      } else {
        out[key] = value;
      }
    }
    return out;
  }

  global.CopyXhrSanitize = {
    sanitizeHeaders,
    sanitizeBodyDeep,
    setSanitizeEnabled,
    isSanitizeEnabled,
  };
})(typeof window !== 'undefined' ? window : self);
