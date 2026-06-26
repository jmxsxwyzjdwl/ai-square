/**
 * 在完整 JSON 数据上安全解析并执行 filterFn（无 eval，兼容扩展 CSP）
 */
(function (global) {
  function collectArrayItemRecords(data) {
    var records = [];

    // 顶层是数组 → 直接收集其中所有对象元素
    if (Array.isArray(data)) {
      data.forEach(function (item) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          records.push(item);
        }
      });
      return records;
    }

    // 顶层是对象 → 收集其直接属性中的数组元素（不再递归进入子对象）
    if (data && typeof data === 'object') {
      Object.keys(data).forEach(function (key) {
        var val = data[key];
        if (Array.isArray(val)) {
          val.forEach(function (item) {
            if (item && typeof item === 'object' && !Array.isArray(item)) {
              records.push(item);
            }
          });
        }
      });
    }

    return records;
  }

  function summarizeArrayItemRecords(data) {
    var count = 0;
    var sample = null;

    function addFromArray(arr) {
      arr.forEach(function (item) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          count++;
          if (!sample) sample = item;
        }
      });
    }

    // 顶层是数组 → 直接统计
    if (Array.isArray(data)) {
      addFromArray(data);
      return { count: count, sample: sample };
    }

    // 顶层是对象 → 统计其直接属性中的数组元素
    if (data && typeof data === 'object') {
      Object.keys(data).forEach(function (key) {
        var val = data[key];
        if (Array.isArray(val)) {
          addFromArray(val);
        }
      });
    }

    return { count: count, sample: sample };
  }

  function normalizeFilterExpression(source) {
    if (!source || typeof source !== 'string') return '';
    let expr = source.trim();

    const arrowMatch = expr.match(/^\(\s*obj\s*\)\s*=>\s*([\s\S]+)$/);
    if (arrowMatch) expr = arrowMatch[1].trim();

    const shortArrowMatch = expr.match(/^obj\s*=>\s*([\s\S]+)$/);
    if (shortArrowMatch) expr = shortArrowMatch[1].trim();

    if (expr.startsWith('{') && expr.indexOf('return') !== -1) {
      const bodyMatch = expr.match(/return\s+([\s\S]+?);?\s*}$/);
      if (bodyMatch) expr = bodyMatch[1].trim();
    }

    return expr.replace(/;\s*$/, '').trim();
  }

  function tokenize(input) {
    const tokens = [];
    let i = 0;

    function twoChar(op) {
      if (input.slice(i, i + 2) === op) {
        i += 2;
        return true;
      }
      return false;
    }

    while (i < input.length) {
      const c = input[i];

      if (/\s/.test(c)) {
        i++;
        continue;
      }

      if (input.slice(i, i + 3) === '===') {
        tokens.push({ type: 'op', value: '===' });
        i += 3;
        continue;
      }
      if (input.slice(i, i + 3) === '!==') {
        tokens.push({ type: 'op', value: '!==' });
        i += 3;
        continue;
      }
      if (twoChar('&&')) {
        tokens.push({ type: 'op', value: '&&' });
        continue;
      }
      if (twoChar('||')) {
        tokens.push({ type: 'op', value: '||' });
        continue;
      }
      if (twoChar('==')) {
        tokens.push({ type: 'op', value: '==' });
        continue;
      }
      if (twoChar('!=')) {
        tokens.push({ type: 'op', value: '!=' });
        continue;
      }
      if (twoChar('>=')) {
        tokens.push({ type: 'op', value: '>=' });
        continue;
      }
      if (twoChar('<=')) {
        tokens.push({ type: 'op', value: '<=' });
        continue;
      }

      if (c === '!' || c === '>' || c === '<') {
        tokens.push({ type: 'op', value: c });
        i++;
        continue;
      }
      if (c === '(') {
        tokens.push({ type: 'lparen' });
        i++;
        continue;
      }
      if (c === ')') {
        tokens.push({ type: 'rparen' });
        i++;
        continue;
      }
      if (c === '.') {
        tokens.push({ type: 'dot' });
        i++;
        continue;
      }

      if (c === '"' || c === "'") {
        const quote = c;
        i++;
        let str = '';
        while (i < input.length && input[i] !== quote) {
          if (input[i] === '\\' && i + 1 < input.length) {
            str += input[i + 1];
            i += 2;
            continue;
          }
          str += input[i];
          i++;
        }
        if (input[i] !== quote) throw new Error('字符串未闭合');
        i++;
        tokens.push({ type: 'string', value: str });
        continue;
      }

      if (/[0-9]/.test(c) || (c === '-' && /[0-9]/.test(input[i + 1]))) {
        let num = c;
        i++;
        while (i < input.length && /[0-9.]/.test(input[i])) {
          num += input[i];
          i++;
        }
        tokens.push({ type: 'number', value: Number(num) });
        continue;
      }

      if (/[a-zA-Z_$]/.test(c)) {
        let ident = c;
        i++;
        while (i < input.length && /[a-zA-Z0-9_$]/.test(input[i])) {
          ident += input[i];
          i++;
        }
        if (ident === 'true') tokens.push({ type: 'bool', value: true });
        else if (ident === 'false') tokens.push({ type: 'bool', value: false });
        else if (ident === 'null') tokens.push({ type: 'null' });
        else if (ident === 'String') tokens.push({ type: 'ident', value: 'String' });
        else if (ident === 'obj') tokens.push({ type: 'obj' });
        else tokens.push({ type: 'ident', value: ident });
        continue;
      }

      throw new Error('无法解析字符: ' + c);
    }

    tokens.push({ type: 'eof' });
    return tokens;
  }

  function Parser(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  Parser.prototype.peek = function () {
    return this.tokens[this.pos];
  };

  Parser.prototype.consume = function (type, value) {
    const tok = this.peek();
    if (tok.type !== type || (value != null && tok.value !== value)) {
      throw new Error('语法错误，意外符号: ' + (tok.value || tok.type));
    }
    this.pos++;
    return tok;
  };

  Parser.prototype.parse = function () {
    const node = this.parseOr();
    if (this.peek().type !== 'eof') {
      throw new Error('表达式后有多余内容');
    }
    return node;
  };

  Parser.prototype.parseOr = function () {
    let node = this.parseAnd();
    while (this.peek().type === 'op' && this.peek().value === '||') {
      this.consume('op', '||');
      node = { type: 'binary', op: '||', left: node, right: this.parseAnd() };
    }
    return node;
  };

  Parser.prototype.parseAnd = function () {
    let node = this.parseEquality();
    while (this.peek().type === 'op' && this.peek().value === '&&') {
      this.consume('op', '&&');
      node = { type: 'binary', op: '&&', left: node, right: this.parseEquality() };
    }
    return node;
  };

  Parser.prototype.parseEquality = function () {
    let node = this.parseRelational();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '==' ||
        this.peek().value === '!=' ||
        this.peek().value === '===' ||
        this.peek().value === '!==')
    ) {
      const op = this.consume('op').value;
      node = { type: 'binary', op: op, left: node, right: this.parseRelational() };
    }
    return node;
  };

  Parser.prototype.parseRelational = function () {
    let node = this.parseUnary();
    while (
      this.peek().type === 'op' &&
      (this.peek().value === '>' ||
        this.peek().value === '<' ||
        this.peek().value === '>=' ||
        this.peek().value === '<=')
    ) {
      const op = this.consume('op').value;
      node = { type: 'binary', op: op, left: node, right: this.parseUnary() };
    }
    return node;
  };

  Parser.prototype.parseUnary = function () {
    if (this.peek().type === 'op' && this.peek().value === '!') {
      this.consume('op', '!');
      return { type: 'unary', op: '!', arg: this.parseUnary() };
    }
    return this.parsePrimary();
  };

  Parser.prototype.parsePrimary = function () {
    const tok = this.peek();

    if (tok.type === 'ident' && tok.value === 'JSON') {
      this.consume('ident', 'JSON');
      this.consume('dot');
      this.consume('ident', 'stringify');
      this.consume('lparen');
      const inner = this.parseOr();
      this.consume('rparen');
      this.consume('dot');
      this.consume('ident', 'includes');
      this.consume('lparen');
      const patternTok = this.peek();
      if (patternTok.type !== 'string') throw new Error('includes 需要字符串参数');
      const pattern = this.consume('string').value;
      this.consume('rparen');
      return { type: 'includes', target: inner, pattern: pattern, jsonSerialize: true };
    }

    if (tok.type === 'ident' && tok.value === 'String') {
      this.consume('ident', 'String');
      this.consume('lparen');
      const inner = this.parseOr();
      this.consume('rparen');
      this.consume('dot');
      this.consume('ident', 'includes');
      this.consume('lparen');
      const patternTok = this.peek();
      if (patternTok.type !== 'string') throw new Error('includes 需要字符串参数');
      const pattern = this.consume('string').value;
      this.consume('rparen');
      return { type: 'includes', target: inner, pattern: pattern };
    }

    if (tok.type === 'lparen') {
      this.consume('lparen');
      const node = this.parseOr();
      this.consume('rparen');
      return node;
    }

    if (tok.type === 'number') {
      this.consume('number');
      return { type: 'literal', value: tok.value };
    }
    if (tok.type === 'string') {
      this.consume('string');
      return { type: 'literal', value: tok.value };
    }
    if (tok.type === 'bool') {
      this.consume('bool');
      return { type: 'literal', value: tok.value };
    }
    if (tok.type === 'null') {
      this.consume('null');
      return { type: 'literal', value: null };
    }

    if (tok.type === 'obj') {
      this.consume('obj');
      const path = [];
      while (this.peek().type === 'dot') {
        this.consume('dot');
        const prop = this.consume('ident').value;
        path.push(prop);
      }
      if (!path.length) throw new Error('obj 后需要字段名，如 obj.xq');
      return { type: 'member', path: path };
    }

    throw new Error('无法解析表达式起始: ' + (tok.value || tok.type));
  };

  function getMember(obj, path) {
    let val = obj;
    for (let i = 0; i < path.length; i++) {
      if (val == null) return undefined;
      val = val[path[i]];
    }
    return val;
  }

  function evaluate(node, obj) {
    switch (node.type) {
      case 'literal':
        return node.value;
      case 'member':
        return getMember(obj, node.path);
      case 'unary':
        return !evaluate(node.arg, obj);
      case 'includes': {
        const val = evaluate(node.target, obj);
        var str;
        if (val == null) {
          str = '';
        } else if (typeof val === 'object') {
          str = JSON.stringify(val);
        } else {
          str = String(val);
        }
        return str.indexOf(node.pattern) !== -1;
      }
      case 'binary': {
        const left = evaluate(node.left, obj);
        const right = evaluate(node.right, obj);
        switch (node.op) {
          case '||':
            return left || right;
          case '&&':
            return left && right;
          case '==':
            return left == right;
          case '!=':
            return left != right;
          case '===':
            return left === right;
          case '!==':
            return left !== right;
          case '>':
            return left > right;
          case '<':
            return left < right;
          case '>=':
            return left >= right;
          case '<=':
            return left <= right;
          default:
            return false;
        }
      }
      default:
        return false;
    }
  }

  function compileFilterFn(filterFnSource) {
    const expr = normalizeFilterExpression(filterFnSource);
    if (!expr) throw new Error('filterFn 为空');

    let ast;
    try {
      ast = new Parser(tokenize(expr)).parse();
    } catch (e) {
      throw new Error('filterFn 语法错误: ' + e.message);
    }

    return function (record) {
      try {
        return !!evaluate(ast, record);
      } catch {
        return false;
      }
    };
  }

  function runFilterOnData(data, filterFnSource) {
    const predicate = compileFilterFn(filterFnSource);
    const records = collectArrayItemRecords(data);
    const matched = [];

    records.forEach(function (record) {
      if (predicate(record)) matched.push(record);
    });

    return {
      totalRecords: records.length,
      matched: matched,
      count: matched.length,
      filterFn: normalizeFilterExpression(filterFnSource),
    };
  }

  // ---- Web Worker 异步筛选（避免大数据量阻塞主线程）----

  var _filterWorker = null;
  var _filterWorkerFailed = false;
  var _pendingOps = []; // { resolve, type, timer }
  var WORKER_TIMEOUT_MS = 60000; // 60秒超时

  function rejectAllPending(reason) {
    var ops = _pendingOps.slice();
    _pendingOps = [];
    ops.forEach(function (op) {
      if (op.timer) clearTimeout(op.timer);
      op.resolve(op.type === 'filter'
        ? { totalRecords: 0, matched: [], count: 0, filterFn: '', error: reason }
        : []);
    });
  }

  function getFilterWorker() {
    if (_filterWorker) return _filterWorker;
    if (_filterWorkerFailed) return null;
    try {
      var url = chrome && chrome.runtime && chrome.runtime.getURL
        ? chrome.runtime.getURL('lib/dataWorker.js')
        : null;
      if (!url) { _filterWorkerFailed = true; return null; }
      _filterWorker = new Worker(url);
      _filterWorker.onerror = function (err) {
        // Worker 崩溃（OOM等）→ reject 所有挂起的 Promise，允许后续重建
        _filterWorker = null;
        _filterWorkerFailed = false; // 允许下次重建
        rejectAllPending('Worker 崩溃: ' + (err && err.message ? err.message : '未知错误'));
      };
      return _filterWorker;
    } catch (e) {
      _filterWorkerFailed = true;
      return null;
    }
  }

  /**
   * 在 Web Worker 中异步执行筛选（非阻塞）
   * 返回 Promise<{totalRecords, matched, count, filterFn}>
   * 若 Worker 不可用，自动回退到同步 runFilterOnData
   */
  function runFilterOnDataAsync(data, filterFnSource) {
    var worker = getFilterWorker();

    if (!worker) {
      // Worker 不可用 → 回退同步
      return new Promise(function (resolve) {
        try {
          resolve(runFilterOnData(data, filterFnSource));
        } catch (e) {
          resolve({
            totalRecords: 0,
            matched: [],
            count: 0,
            filterFn: normalizeFilterExpression(filterFnSource),
            error: e.message,
          });
        }
      });
    }

    return new Promise(function (resolve) {
      var resolved = false;
      var op = { resolve: resolve, type: 'filter', timer: null };

      function cleanup() {
        if (op.timer) clearTimeout(op.timer);
        worker.removeEventListener('message', handleMessage);
        var idx = _pendingOps.indexOf(op);
        if (idx !== -1) _pendingOps.splice(idx, 1);
      }

      function handleMessage(e) {
        if (resolved) return;
        var msg = e.data || {};
        if (msg.type === 'result') {
          resolved = true;
          cleanup();
          resolve({
            totalRecords: msg.totalRecords,
            matched: msg.matched,
            count: msg.count,
            filterFn: msg.filterFn,
          });
        } else if (msg.type === 'error') {
          resolved = true;
          cleanup();
          resolve({
            totalRecords: 0,
            matched: [],
            count: 0,
            filterFn: normalizeFilterExpression(filterFnSource),
            error: msg.message,
          });
        }
      }

      // 超时保护
      op.timer = setTimeout(function () {
        if (resolved) return;
        resolved = true;
        cleanup();
        resolve({
          totalRecords: 0,
          matched: [],
          count: 0,
          filterFn: normalizeFilterExpression(filterFnSource),
          error: '筛选超时（' + (WORKER_TIMEOUT_MS / 1000) + 's）',
        });
      }, WORKER_TIMEOUT_MS);

      worker.addEventListener('message', handleMessage);
      _pendingOps.push(op);

      worker.postMessage({
        type: 'filter',
        data: data,
        filterFnSource: filterFnSource,
      });
    });
  }

  /**
   * 在 Web Worker 中异步执行锚点定位（非阻塞）
   * 返回 Promise<targets[]>
   * 若 Worker 不可用，自动回退到同步 resolveTargetsFromRecords
   */
  function runLocateAsync(sourceText, records) {
    var worker = getFilterWorker();

    if (!worker) {
      // Worker 不可用 → 回退同步
      return new Promise(function (resolve) {
        try {
          var targets = global.ApiReporterJsonLocate
            ? global.ApiReporterJsonLocate.resolveTargetsFromRecords(sourceText, records)
            : [];
          resolve(targets);
        } catch (e) {
          resolve([]);
        }
      });
    }

    return new Promise(function (resolve) {
      var resolved = false;
      var op = { resolve: resolve, type: 'locate', timer: null };

      function cleanup() {
        if (op.timer) clearTimeout(op.timer);
        worker.removeEventListener('message', handleMessage);
        var idx = _pendingOps.indexOf(op);
        if (idx !== -1) _pendingOps.splice(idx, 1);
      }

      function handleMessage(e) {
        if (resolved) return;
        var msg = e.data || {};
        if (msg.type === 'locate-result') {
          resolved = true;
          cleanup();
          resolve(msg.targets || []);
        } else if (msg.type === 'locate-error') {
          resolved = true;
          cleanup();
          resolve([]);
        }
      }

      // 超时保护
      op.timer = setTimeout(function () {
        if (resolved) return;
        resolved = true;
        cleanup();
        resolve([]); // 超时返回空锚点
      }, WORKER_TIMEOUT_MS);

      worker.addEventListener('message', handleMessage);
      _pendingOps.push(op);

      worker.postMessage({
        type: 'locate',
        sourceText: sourceText,
        records: records,
      });
    });
  }

  function summarizeRecord(record, maxKeys) {
    maxKeys = maxKeys || 4;
    const keys = Object.keys(record || {}).slice(0, maxKeys);
    const parts = keys.map(function (key) {
      const val = record[key];
      if (val != null && typeof val === 'object') return key + '={...}';
      return key + '=' + val;
    });
    return parts.join(', ');
  }

  function buildExecutionSummary(result, withAnchors) {
    if (result.error) {
      return '【筛选异常】' + result.error + '\n筛选条件：' + result.filterFn;
    }
    const lines = [
      '【本地全量筛选】在完整响应中共扫描 ' +
        result.totalRecords +
        ' 条对象记录，匹配 ' +
        result.count +
        ' 条。',
      '筛选条件：' + result.filterFn,
    ];

    if (result.count > 0 && withAnchors) {
      lines.push('可点击下方锚点逐条定位。');
    }

    return lines.join('\n');
  }

  function buildSchemaHint(data, isTruncated) {
    const summary = summarizeArrayItemRecords(data);
    const keys = summary.sample ? Object.keys(summary.sample).slice(0, 20) : [];
    return (
      '数据结构提示：完整数据中约有 ' +
      summary.count +
      ' 条数组内对象记录。' +
      (keys.length ? '常见字段：' + keys.join(', ') + '。' : '') +
      (isTruncated
        ? '注意：下方 JSON 样例可能已截断，统计/筛选请输出 filterFn，由客户端在完整数据上执行。'
        : '统计/筛选类问题也请输出 filterFn，由客户端在完整数据上执行。')
    );
  }

  global.ApiReporterJsonDataFilter = {
    collectArrayItemRecords: collectArrayItemRecords,
    summarizeArrayItemRecords: summarizeArrayItemRecords,
    compileFilterFn: compileFilterFn,
    runFilterOnData: runFilterOnData,
    runFilterOnDataAsync: runFilterOnDataAsync,
    runLocateAsync: runLocateAsync,
    buildExecutionSummary: buildExecutionSummary,
    buildSchemaHint: buildSchemaHint,
  };
})(typeof window !== 'undefined' ? window : self);
