/**
 * 扫描 JSON 源码中的对象块，为每条匹配记录分配锚点并定位到对象行范围
 */
(function (global) {
  const LARGE_SOURCE_CHARS = 200000;
  const MAX_FULL_INDEX_RECORDS = 30;
  const MAX_LOCATE_RECORDS = 200;
  const MAX_ENUMERATE_BLOCKS = 1500;

  function valuesEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return false;
    if (typeof a === 'object' || typeof b === 'object') {
      return stableStringify(a) === stableStringify(b);
    }
    if (typeof a === 'number' || typeof b === 'number') {
      return Number(a) === Number(b) && !Number.isNaN(Number(a));
    }
    return String(a) === String(b);
  }

  function stableStringify(value) {
    if (value === undefined) return undefined;
    if (value === null || typeof value !== 'object') {
      return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
      return (
        '[' +
        value
          .map(function (item) {
            const part = stableStringify(item);
            return part === undefined ? 'null' : part;
          })
          .join(',') +
        ']'
      );
    }
    const keys = Object.keys(value).sort();
    const parts = [];
    keys.forEach(function (key) {
      const part = stableStringify(value[key]);
      if (part === undefined) return;
      parts.push(JSON.stringify(key) + ':' + part);
    });
    return '{' + parts.join(',') + '}';
  }

  function buildSearchPatterns(key, value) {
    const patterns = [];
    if (typeof value === 'string') {
      patterns.push('"' + key + '": "' + value + '"');
      patterns.push('"' + key + '":"' + value + '"');
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      patterns.push('"' + key + '": ' + value);
      patterns.push('"' + key + '":' + value);
    } else if (value != null) {
      patterns.push('"' + key + '": ' + JSON.stringify(value));
    }
    return patterns;
  }

  function buildBlockIndex(sourceText) {
    const blocks = enumerateObjectBlocks(sourceText);
    if (!blocks.length) return { bySignature: new Map(), entries: [] };
    // 块数过多时跳过全量索引，直接走快速路径
    if (blocks.length > MAX_ENUMERATE_BLOCKS) return { bySignature: new Map(), entries: [] };
    const bySignature = new Map();
    const entries = [];

    blocks.forEach(function (block) {
      const obj = tryParseObject(block.text);
      if (!obj) return;
      const entry = {
        startLine: block.startLine,
        endLine: block.endLine,
        text: block.text,
        record: obj,
        sig: stableStringify(obj),
        span: block.endLine - block.startLine,
      };
      entries.push(entry);
      var list = bySignature.get(entry.sig);
      if (!list) {
        list = [];
        bySignature.set(entry.sig, list);
      }
      list.push(entry);
    });

    bySignature.forEach(function (list) {
      list.sort(function (a, b) {
        if (a.span !== b.span) return a.span - b.span;
        return a.startLine - b.startLine;
      });
    });

    return { bySignature: bySignature, entries: entries };
  }

  function findBlockByAnchor(entries, record, seen) {
    const cleanRecord = stripUuid(record);
    let best = null;

    entries.forEach(function (entry) {
      const key = entry.startLine + '-' + entry.endLine;
      if (seen && seen.has(key)) return;
      if (!objectMatches(entry.record, cleanRecord)) return;
      if (!best || entry.span < best.span) {
        best = entry;
      }
    });

    return best;
  }

  function entryToBlock(entry) {
    return {
      startLine: entry.startLine,
      endLine: entry.endLine,
      record: entry.record,
    };
  }

  function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0,
        v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function assignUuids(records) {
    return records.map(function (record) {
      if (record && typeof record === 'object' && !record.__uuid) {
        var copy = Array.isArray(record) ? record.slice() : Object.assign({}, record);
        copy.__uuid = generateUUID();
        return copy;
      }
      return record;
    });
  }

  function stripUuid(record) {
    if (!record || !record.__uuid) return record;
    var copy = Object.assign({}, record);
    delete copy.__uuid;
    return copy;
  }

  function objectMatches(obj, criteria) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    for (const key of Object.keys(criteria)) {
      if (key === '__uuid') continue;
      if (!valuesEqual(obj[key], criteria[key])) return false;
    }
    return true;
  }

  function pickAnchorField(record) {
    const preferred = [
      'id',
      'jxbid',
      'kcid',
      'zcxspzid',
      'encodeId',
      'bh',
      'code',
      'name',
      'kcmc',
      'xqmc',
    ];
    for (let i = 0; i < preferred.length; i++) {
      const key = preferred[i];
      if (record[key] != null && record[key] !== '') {
        return { key: key, value: record[key] };
      }
    }
    const keys = Object.keys(record);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const val = record[key];
      if (val != null && typeof val !== 'object') {
        return { key: key, value: val };
      }
    }
    return null;
  }

  function buildRecordLabel(record, index) {
    const anchor = pickAnchorField(record);
    if (anchor) return anchor.key + '=' + anchor.value;
    const keys = Object.keys(record).slice(0, 2);
    if (keys.length) {
      return keys
        .map(function (k) {
          const v = record[k];
          if (v != null && typeof v !== 'object') return k + '=' + v;
          return k;
        })
        .join(', ');
    }
    return '记录 ' + index;
  }

  function lineNumberAt(text, charIndex) {
    let line = 1;
    for (let i = 0; i < charIndex && i < text.length; i++) {
      if (text[i] === '\n') line++;
    }
    return line;
  }

  function buildLineStarts(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') starts.push(i + 1);
    }
    return starts;
  }

  function charToLine(lineStarts, charIndex) {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= charIndex) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  }

  function buildStringMask(text) {
    const mask = new Uint8Array(text.length);
    let inStr = false;
    let esc = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        mask[i] = 1;
        if (esc) { esc = false; continue; }
        if (c === '\\') { esc = true; continue; }
        if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; mask[i] = 1; }
    }
    return mask;
  }

  function findOpenBraceBefore(text, pos, stringMask) {
    let depth = 0;
    for (let i = pos; i >= 0; i--) {
      if (stringMask && stringMask[i]) continue;
      const c = text[i];
      if (c === '}') { depth++; continue; }
      if (c === '{') {
        if (depth === 0) return i;
        depth--;
      }
    }
    return -1;
  }

  function locateRecordFast(sourceText, lineStarts, stringMask, record, startPosHint, seen) {
    const cleanRecord = stripUuid(record);
    const anchor = pickAnchorField(cleanRecord);
    if (!anchor) return null;

    const patterns = buildSearchPatterns(anchor.key, anchor.value);
    let searchFrom = typeof startPosHint === 'number' ? Math.max(0, startPosHint) : 0;
    let attempts = 0;
    const MAX_ATTEMPTS = 80;

    while (searchFrom < sourceText.length) {
      if (++attempts > MAX_ATTEMPTS) return null;
      let hit = -1;
      patterns.forEach(function (pattern) {
        const idx = sourceText.indexOf(pattern, searchFrom);
        if (idx !== -1 && (hit === -1 || idx < hit)) hit = idx;
      });
      if (hit === -1) return null;

      const openIdx = findOpenBraceBefore(sourceText, hit, stringMask);
      if (openIdx === -1) {
        searchFrom = hit + 1;
        continue;
      }

      const closeIdx = findMatchingBrace(sourceText, openIdx, '{', '}');
      if (closeIdx === -1) return null;

      const blockKey = charToLine(lineStarts, openIdx) + '-' + charToLine(lineStarts, closeIdx);
      if (seen && seen.has(blockKey)) {
        searchFrom = openIdx + 1;
        continue;
      }

      const obj = tryParseObject(sourceText.slice(openIdx, closeIdx + 1));
      if (obj) {
        if (objectMatches(obj, cleanRecord)) {
          return {
            startLine: charToLine(lineStarts, openIdx),
            endLine: charToLine(lineStarts, closeIdx),
            record: obj,
            startPos: openIdx,
          };
        }
      }

      searchFrom = hit + 1;
    }

    return null;
  }

  /** 暴力兜底：逐 { 扫描，确保不遗漏匹配记录 */
  function locateRecordBruteForce(sourceText, lineStarts, stringMask, record, startPos, seen) {
    const cleanRecord = stripUuid(record);
    let searchFrom = typeof startPos === 'number' ? Math.max(0, startPos) : 0;
    let attempts = 0;
    var MAX_SCAN = 3000;

    while (searchFrom < sourceText.length) {
      if (++attempts > MAX_SCAN) return null;
      const braceIdx = sourceText.indexOf('{', searchFrom);
      if (braceIdx === -1) return null;

      // 跳过字符串内的 {
      if (stringMask && stringMask[braceIdx]) {
        searchFrom = braceIdx + 1;
        continue;
      }

      const closeIdx = findMatchingBrace(sourceText, braceIdx, '{', '}');
      if (closeIdx === -1) {
        searchFrom = braceIdx + 1;
        continue;
      }

      const blockKey = charToLine(lineStarts, braceIdx) + '-' + charToLine(lineStarts, closeIdx);
      if (seen && seen.has(blockKey)) {
        searchFrom = braceIdx + 1;
        continue;
      }

      const obj = tryParseObject(sourceText.slice(braceIdx, closeIdx + 1));
      if (obj && objectMatches(obj, cleanRecord)) {
        return {
          startLine: charToLine(lineStarts, braceIdx),
          endLine: charToLine(lineStarts, closeIdx),
          record: obj,
          startPos: braceIdx,
        };
      }

      searchFrom = braceIdx + 1;
    }

    return null;
  }

  function resolveTargetsFromRecordsFast(sourceText, records) {
    const lineStarts = buildLineStarts(sourceText);
    const stringMask = buildStringMask(sourceText);
    const seen = new Set();
    const matchedBlocks = [];
    let lastPos = 0;

    records.forEach(function (record) {
      // 优先快速路径（锚点文本搜索），失败则暴力兜底
      var block = locateRecordFast(sourceText, lineStarts, stringMask, record, lastPos, seen);
      if (!block) {
        block = locateRecordBruteForce(sourceText, lineStarts, stringMask, record, lastPos, seen);
      }
      if (!block) return;
      const sig = block.startLine + '-' + block.endLine;
      seen.add(sig);
      lastPos = (block.startPos || 0) + 1;
      matchedBlocks.push({
        startLine: block.startLine,
        endLine: block.endLine,
        record: block.record,
        uuid: record.__uuid || null,
      });
    });

    matchedBlocks.sort(function (a, b) {
      return a.startLine - b.startLine;
    });

    return assignAnchors(matchedBlocks);
  }

  function findMatchingBrace(text, openIdx, openCh, closeCh) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = openIdx; i < text.length; i++) {
      const c = text[i];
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
      if (c === openCh) depth++;
      else if (c === closeCh) {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function enumerateObjectBlocks(sourceText) {
    const blocks = [];
    let pos = 0;
    // 对超大文本做安全检查，避免逐字符扫描卡死
    const scanLimit = Math.min(sourceText.length, 2000000);
    while (pos < scanLimit) {
      if (blocks.length >= MAX_ENUMERATE_BLOCKS) break;
      let inStr = false;
      let esc = false;
      let openIdx = -1;
      for (let i = pos; i < scanLimit; i++) {
        const c = sourceText[i];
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
        if (c === '{') {
          openIdx = i;
          break;
        }
      }
      if (openIdx === -1) break;

      const closeIdx = findMatchingBrace(sourceText, openIdx, '{', '}');
      if (closeIdx === -1) break;

      const text = sourceText.slice(openIdx, closeIdx + 1);
      blocks.push({
        startLine: lineNumberAt(sourceText, openIdx),
        endLine: lineNumberAt(sourceText, closeIdx),
        text: text,
      });
      pos = openIdx + 1;
    }
    return blocks;
  }

  function tryParseObject(text) {
    try {
      const obj = JSON.parse(text);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch {
      return null;
    }
    return null;
  }

  function filterInnermostBlocks(blocks) {
    // 块数过多时 O(n²) 太慢 → 直接返回去重后的前 N 个
    if (blocks.length > 600) {
      return blocks.slice(0, MAX_LOCATE_RECORDS);
    }
    return blocks.filter(function (a) {
      return !blocks.some(function (b) {
        return (
          b !== a &&
          b.startLine <= a.startLine &&
          b.endLine >= a.endLine &&
          (b.startLine < a.startLine || b.endLine > a.endLine)
        );
      });
    });
  }

  function findBlocksMatchingCriteria(sourceText, criteria) {
    const blocks = enumerateObjectBlocks(sourceText);
    const matched = [];

    blocks.forEach(function (block) {
      const obj = tryParseObject(block.text);
      if (obj && objectMatches(obj, criteria)) {
        matched.push({
          startLine: block.startLine,
          endLine: block.endLine,
          record: obj,
        });
      }
    });

    return filterInnermostBlocks(matched);
  }

  function parseCompoundCriteria(text) {
    const criteria = {};
    const re = /"([^"]+)"\s*:\s*("([^"]*)"|(-?\d+(?:\.\d+)?|true|false|null))/g;
    let m;
    while ((m = re.exec(text))) {
      const key = m[1];
      let val = m[3] != null ? m[3] : m[4];
      if (val === 'true') val = true;
      else if (val === 'false') val = false;
      else if (val === 'null') val = null;
      else if (!Number.isNaN(Number(val)) && val !== '') val = Number(val);
      criteria[key] = val;
    }
    return Object.keys(criteria).length ? criteria : null;
  }

  function assignAnchors(blocks) {
    return blocks.map(function (block, index) {
      const num = index + 1;
      const uuid = block.uuid || generateUUID();
      return {
        anchor: 'anchor-' + uuid,
        startLine: block.startLine,
        endLine: block.endLine,
        label: buildRecordLabel(block.record, num),
        record: block.record,
        uuid: uuid,
      };
    });
  }

  function resolveLocateTargets(data, sourceText, actions) {
    if (!sourceText || !actions) return [];

    const criteriaList = [];

    if (actions.match && typeof actions.match === 'object') {
      criteriaList.push(actions.match);
    }
    if (Array.isArray(actions.filters)) {
      actions.filters.forEach(function (f) {
        if (f && typeof f === 'object') criteriaList.push(f);
      });
    }
    if (Array.isArray(actions.records)) {
      actions.records.forEach(function (r) {
        if (r && typeof r === 'object') criteriaList.push(r);
      });
    }
    if (!criteriaList.length && Array.isArray(actions.searches)) {
      actions.searches.forEach(function (term) {
        if (!term) return;
        const compound = parseCompoundCriteria(String(term).trim());
        if (compound) criteriaList.push(compound);
      });
    }

    if (!criteriaList.length) return [];

    const seen = new Set();
    const allBlocks = [];

    criteriaList.forEach(function (criteria) {
      const blocks = findBlocksMatchingCriteria(sourceText, criteria);
      blocks.forEach(function (block) {
        const sig = block.startLine + '-' + block.endLine;
        if (seen.has(sig)) return;
        seen.add(sig);
        allBlocks.push(block);
      });
    });

    allBlocks.sort(function (a, b) {
      return a.startLine - b.startLine;
    });

    return assignAnchors(allBlocks);
  }

  function resolveTargetsFromRecords(sourceText, records) {
    if (!sourceText || !records || !records.length) return [];

    const capped =
      records.length > MAX_LOCATE_RECORDS ? records.slice(0, MAX_LOCATE_RECORDS) : records;
    const uuidRecords = assignUuids(capped);

    // 始终走快速路径：避免 enumerateObjectBlocks + stableStringify 对深层嵌套数据卡死
    return resolveTargetsFromRecordsFast(sourceText, uuidRecords);
  }

  function findTargetByAnchor(targets, anchorId) {
    if (!targets || !anchorId) return null;
    return (
      targets.find(function (t) {
        return t.anchor === anchorId || t.uuid === anchorId;
      }) || null
    );
  }

  global.ApiReporterJsonLocate = {
    resolveLocateTargets: resolveLocateTargets,
    resolveTargetsFromRecords: resolveTargetsFromRecords,
    findTargetByAnchor: findTargetByAnchor,
    parseCompoundCriteria: parseCompoundCriteria,
  };
})(typeof window !== 'undefined' ? window : self);
