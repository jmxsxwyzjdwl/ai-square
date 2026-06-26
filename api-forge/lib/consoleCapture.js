/**
 * 在页面注入 console 采集（关联接口排查时的 error/warn）
 */
(function (global) {
  const HOOK_SCRIPT = `(function(){
    if (window.__apiReporterConsole) return true;
    window.__apiReporterConsole = { logs: [], max: 200 };
    var store = window.__apiReporterConsole;
    function serialize(args) {
      return Array.prototype.map.call(args, function(a) {
        if (a instanceof Error) return a.message;
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch(e) { return String(a); }
        }
        return String(a);
      }).join(' ');
    }
    function push(level, args, stack) {
      store.logs.push({
        t: Date.now(),
        level: level,
        text: serialize(args),
        stack: stack || ''
      });
      if (store.logs.length > store.max) store.logs.shift();
    }
    ['log','info','warn','error','debug'].forEach(function(level) {
      var orig = console[level];
      if (!orig) return;
      console[level] = function() {
        var err = null;
        for (var i = 0; i < arguments.length; i++) {
          if (arguments[i] instanceof Error) { err = arguments[i]; break; }
        }
        push(level, arguments, err && err.stack);
        return orig.apply(console, arguments);
      };
    });
    window.addEventListener('error', function(e) {
      push('error', [e.message || 'Script error'], e.error && e.error.stack);
    });
    window.addEventListener('unhandledrejection', function(e) {
      push('error', [String(e.reason)], '');
    });
    return true;
  })();`;

  function injectHook(callback) {
    chrome.devtools.inspectedWindow.eval(HOOK_SCRIPT, function (result, isException) {
      callback(isException, !!result);
    });
  }

  function fetchLogs(callback) {
    chrome.devtools.inspectedWindow.eval(
      'window.__apiReporterConsole ? window.__apiReporterConsole.logs.slice() : []',
      function (result, isException) {
        callback(isException ? [] : result || []);
      }
    );
  }

  /**
   * @param {Array} logs
   * @param {string} startedDateTime ISO
   * @param {number} windowMs
   */
  function filterNearRequest(logs, startedDateTime, windowMs) {
    if (!startedDateTime || !logs.length) return [];
    const t0 = new Date(startedDateTime).getTime();
    if (Number.isNaN(t0)) return logs.filter((l) => l.level === 'error' || l.level === 'warn').slice(-20);
    return logs.filter(function (l) {
      if (l.level !== 'error' && l.level !== 'warn') return false;
      return Math.abs(l.t - t0) <= windowMs;
    });
  }

  global.ApiReporterConsole = {
    injectHook,
    fetchLogs,
    filterNearRequest,
  };
})(typeof window !== 'undefined' ? window : self);
