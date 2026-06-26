/**
 * 响应数据 · 大模型问答与定位
 */
(function (global) {
  const BASE_URL = 'http://192.168.40.113:8088';
  const STORAGE_KEY = 'copyXhr_llm_config';
  const MAX_DATA_CHARS = 120000;
  const MAX_ANCHOR_CHIPS = 50;

  const SYSTEM_PROMPT =
    '你是 API 响应数据分析助手。用户会提供接口返回的 JSON 数据并提出分析问题。\n' +
    '重要：发给模型的 JSON 样例可能被截断，你不能自行声称已统计全量数据。\n' +
    '请用中文简洁回答，并在回答末尾附加一个 json-actions 块（仅此一处代码块）。\n' +
    '```json-actions\n' +
    '{"mode":"chat"}\n' +
    '```\n' +
    'mode 取值（必须三选一）：\n' +
    '- chat：纯对话分析。用于总结共性、解释字段含义、推测业务、结构说明等。只输出文字，不要 filterFn，不要联动页面。\n' +
    '- stats：全量统计。用于「有多少条/计数」类问题。需附 filterFn，客户端统计条数但不生成定位锚点。\n' +
    '- locate：筛选定位。用于「找出/定位/查看满足条件的记录」类问题。需附 filterFn，客户端统计并生成页面锚点。\n' +
    'filterFn 规则（stats/locate 时使用）：\n' +
    '- 针对单条对象记录的布尔表达式，参数名必须是 obj，只用样例里出现过的字段名。\n' +
    '- 支持 ==、!=、>、<、>=、<=、&&、||，以及 String(obj.field).includes("文本") 和 JSON.stringify(obj.field).includes("文本")。\n' +
        '- 当字段值为数组或对象时（如 teacherList、classList），必须使用 JSON.stringify(obj.field).includes("文本") 进行文本匹配，不能用 String()。\n' +
    '- 示例：xq 为 5 且 jc 为 2 → obj.xq==5 && obj.jc==2\n' +
    '- 示例：teacherList 中包含 tid=0000925 → JSON.stringify(obj.teacherList).includes("0000925")\n' +
    '示例 json-actions：\n' +
    '- 用户问「这些数据有什么共性」→ {"mode":"chat"}\n' +
    '- 用户问「xq=6 且 jc=9 有多少条」→ {"mode":"stats","filterFn":"obj.xq==6 && obj.jc==9"}\n' +
    '- 用户问「找出 xq=6 且 jc=9 的记录」→ {"mode":"locate","filterFn":"obj.xq==6 && obj.jc==9"}\n' +
    '- 用户问「找出 teacherList 含 tid=0000925 的记录」→ {"mode":"locate","filterFn":"JSON.stringify(obj.teacherList).includes(\"0000925\")"}\n' +
    '- 用户问某条具体记录在哪 → {"mode":"locate","match":{"jxbid":"xxx"}}';

  function loadConfig() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveConfig(partial) {
    const cfg = Object.assign(loadConfig(), partial);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    return cfg;
  }

  function prepareDataForLlm(data) {
    if (data == null) return '(无结构化 JSON 数据)';
    if (typeof data !== 'object') return String(data);

    let text = JSON.stringify(data, null, 2);
    if (text.length <= MAX_DATA_CHARS) return text;

    const truncated = truncateLargeJson(data, MAX_DATA_CHARS);
    return (
      JSON.stringify(truncated, null, 2) +
      '\n\n/* 数据已截断：原始约 ' +
      text.length +
      ' 字符，仅保留部分数组元素供分析 */'
    );
  }

  function truncateLargeJson(value, maxChars, depth) {
    depth = depth || 0;
    if (Array.isArray(value)) {
      const out = [];
      const limit = depth === 0 ? 15 : depth === 1 ? 8 : 4;
      const take = Math.min(value.length, limit);
      for (let i = 0; i < take; i++) {
        out.push(truncateLargeJson(value[i], maxChars, depth + 1));
      }
      if (value.length > take) {
        out.push('/* ... 省略 ' + (value.length - take) + ' 项 */');
      }
      return out;
    }
    if (value && typeof value === 'object') {
      const out = {};
      const keys = Object.keys(value);
      const limit = depth === 0 ? 30 : 12;
      const take = Math.min(keys.length, limit);
      for (let i = 0; i < take; i++) {
        const key = keys[i];
        out[key] = truncateLargeJson(value[key], maxChars, depth + 1);
      }
      if (keys.length > take) {
        out['/*truncated*/'] = '... 还有 ' + (keys.length - take) + ' 个字段';
      }
      return out;
    }
    return value;
  }

  function parseActions(content) {
    const match = content.match(/```json-actions\s*([\s\S]*?)```/);
    if (match) {
      try {
        return JSON.parse(match[1].trim());
      } catch {
        return null;
      }
    }
    return null;
  }

  function stripActionsBlock(content) {
    return content.replace(/```json-actions\s*[\s\S]*?```/g, '').trim();
  }

  function hasLocatePayload(actions) {
    if (!actions) return false;
    return !!(
      actions.filterFn ||
      actions.match ||
      (Array.isArray(actions.filters) && actions.filters.length) ||
      (Array.isArray(actions.records) && actions.records.length) ||
      (Array.isArray(actions.searches) && actions.searches.length) ||
      (Array.isArray(actions.lines) && actions.lines.length)
    );
  }

  function inferModeFromQuestion(question) {
    const q = String(question || '').trim();
    if (!q) return 'chat';

    if (/多少|有几|几条|计数|统计|count/i.test(q)) return 'stats';
    if (/找出|查找|定位|筛选|匹配|列出|哪些记录|在哪|跳转|查看满足/.test(q)) {
      return 'locate';
    }
    if (/总结|共性|分析|含义|结构|解释|什么|哪些字段|概况|概述|特点|规律|推测|业务/.test(q)) {
      return 'chat';
    }
    return 'chat';
  }

  function resolveInteractionMode(actions, userQuestion) {
    if (!actions) {
      return inferModeFromQuestion(userQuestion);
    }

    const mode = actions.mode;
    if (mode === 'chat' || mode === 'stats' || mode === 'locate') {
      return mode;
    }

    if (actions.locate === false) return hasLocatePayload(actions) ? 'stats' : 'chat';
    if (actions.locate === true) return 'locate';

    if (actions.filterFn || actions.match) {
      const inferred = inferModeFromQuestion(userQuestion);
      if (inferred === 'chat') return 'chat';
      return inferred;
    }

    return inferModeFromQuestion(userQuestion);
  }

  function shouldShowAnchors(mode) {
    return mode === 'locate';
  }

  function shouldRunLocalFilter(mode, actions) {
    return (mode === 'stats' || mode === 'locate') && !!(actions && actions.filterFn);
  }

  function fetchModels() {
    return fetch(BASE_URL + '/api/pricing')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        if (!json.success || !Array.isArray(json.data)) {
          throw new Error('接口返回格式异常');
        }
        return json.data
          .map(function (item) {
            return item.model_name;
          })
          .filter(Boolean);
      });
  }

  function chatCompletion(apiKey, model, messages, signal) {
    return fetch(BASE_URL + '/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model: model,
        messages: messages,
        temperature: 0.2,
      }),
      signal: signal,
    }).then(function (res) {
      return res.text().then(function (body) {
        if (!res.ok) {
          throw new Error('HTTP ' + res.status + ': ' + body.slice(0, 300));
        }
        let json;
        try {
          json = JSON.parse(body);
        } catch {
          throw new Error('响应解析失败');
        }
        const content = json.choices && json.choices[0] && json.choices[0].message;
        if (!content || content.content == null) {
          throw new Error('模型未返回内容');
        }
        return content.content;
      });
    });
  }

  function navigateToTarget(viewer, target) {
    if (!viewer || !target) return false;
    if (viewer.gotoAnchor) return viewer.gotoAnchor(target);
    if (viewer.gotoLine) return viewer.gotoLine(target.startLine);
    return false;
  }

  function applyTargetsList(viewer, targets) {
    const applied = [];
    if (!viewer || !targets.length) return applied;

    targets.forEach(function (target, idx) {
      applied.push({
        type: 'target',
        label: target.label,
        anchor: target.anchor,
        line: target.startLine,
        target: target,
      });
      if (idx === 0) {
        navigateToTarget(viewer, target);
      }
    });

    return applied;
  }

  function applyViewerActions(viewer, actions, data, sourceText, withAnchors) {
    if (!viewer || !actions || !withAnchors) return [];

    const resolveLocateTargets = global.ApiReporterJsonLocate.resolveLocateTargets;
    const resolveTargetsFromRecords = global.ApiReporterJsonLocate.resolveTargetsFromRecords;
    const runFilterOnData = global.ApiReporterJsonDataFilter.runFilterOnData;
    const text = sourceText || (viewer.getText ? viewer.getText() : '');
    const jsonData = data != null ? data : viewer.getData ? viewer.getData() : null;

    if (actions.filterFn && jsonData) {
      try {
        const result = runFilterOnData(jsonData, actions.filterFn);
        const targets = resolveTargetsFromRecords(text, result.matched);
        return applyTargetsList(viewer, targets);
      } catch {
        /* 回退到 match 定位 */
      }
    }

    const targets = resolveLocateTargets(jsonData, text, actions);
    return applyTargetsList(viewer, targets);
  }

  var MAX_LOCATE_MATCHED = 100; // 传给 locate 步骤的最大记录数

  function processAssistantReply(reply, viewer, responseData, userQuestion) {
    const actions = parseActions(reply);
    const narrative = stripActionsBlock(reply) || reply;
    const mode = resolveInteractionMode(actions, userQuestion);
    let display = narrative;
    let applied = [];
    let locateActions = null;

    const sourceText = viewer && viewer.getText ? viewer.getText() : '';

    // 无需本地筛选 → 同步返回
    if (!shouldRunLocalFilter(mode, actions) || !responseData) {
      if (actions && viewer && shouldShowAnchors(mode)) {
        applied = applyViewerActions(viewer, actions, responseData, sourceText, true);
        locateActions = Object.assign({ mode: 'locate' }, actions);
      }
      return Promise.resolve({
        display: display,
        actions: locateActions,
        applied: applied,
        mode: mode,
      });
    }

    // 使用 Web Worker 异步筛选（回退到同步）
    const runFilter = global.ApiReporterJsonDataFilter.runFilterOnDataAsync ||
      function (data, fn) {
        return Promise.resolve(global.ApiReporterJsonDataFilter.runFilterOnData(data, fn));
      };

    return runFilter(responseData, actions.filterFn).then(function (result) {
      const withAnchors = shouldShowAnchors(mode);
      const summary = global.ApiReporterJsonDataFilter.buildExecutionSummary(
        result,
        withAnchors
      );
      display = summary + (narrative ? '\n\n' + narrative : '');

      if (viewer && withAnchors && result.matched && result.matched.length) {
        // 锚点定位也移到 Worker 异步执行，避免大数据量阻塞主线程
        const runLocate = global.ApiReporterJsonDataFilter.runLocateAsync ||
          function (text, records) {
            return Promise.resolve(
              global.ApiReporterJsonLocate.resolveTargetsFromRecords(text, records)
            );
          };

        // 截断匹配结果，避免深层嵌套大量记录传给 locate 导致卡死
        var locateRecords = result.matched.length > MAX_LOCATE_MATCHED
          ? result.matched.slice(0, MAX_LOCATE_MATCHED)
          : result.matched;

        return runLocate(sourceText, locateRecords).then(function (targets) {
          applied = applyTargetsList(viewer, targets);
          locateActions = {
            mode: 'locate',
            filterFn: actions.filterFn,
            targets: targets,
          };

          return {
            display: display,
            actions: locateActions,
            applied: applied,
            mode: mode,
          };
        });
      }

      return {
        display: display,
        actions: locateActions,
        applied: applied,
        mode: mode,
      };
    }).catch(function (e) {
      return {
        display:
          narrative +
          (narrative ? '\n\n' : '') +
          '【本地筛选失败】' +
          (e && e.message ? e.message : '未知错误') +
          '，请检查 filterFn 表达式。',
        actions: null,
        applied: [],
        mode: mode,
      };
    });
  }

  function resolveTargetsFromFilter(viewer, responseData, filterFn) {
    if (!viewer || !responseData || !filterFn) return [];
    const sourceText = viewer.getText ? viewer.getText() : '';
    if (!sourceText) return [];
    try {
      const result = global.ApiReporterJsonDataFilter.runFilterOnData(
        responseData,
        filterFn
      );
      return global.ApiReporterJsonLocate.resolveTargetsFromRecords(
        sourceText,
        result.matched
      );
    } catch {
      return [];
    }
  }

  function buildLocateChips(actions, applied, viewer, data) {
    const chips = [];
    if (!actions || actions.mode === 'chat') return chips;

    const resolveLocateTargets = global.ApiReporterJsonLocate.resolveLocateTargets;
    const sourceText = viewer && viewer.getText ? viewer.getText() : '';
    const jsonData = data != null ? data : viewer && viewer.getData ? viewer.getData() : null;

    let targetItems =
      applied && applied.length
        ? applied.filter(function (a) {
            return a.type === 'target';
          })
        : [];

    if (!targetItems.length && actions && actions.filterFn && jsonData && viewer) {
      resolveTargetsFromFilter(viewer, jsonData, actions.filterFn).forEach(function (target) {
        targetItems.push({
          type: 'target',
          label: target.label,
          anchor: target.anchor,
          target: target,
        });
      });
    }

    if (!targetItems.length && Array.isArray(actions && actions.targets)) {
      targetItems = actions.targets.map(function (target) {
        return {
          type: 'target',
          label: target.label,
          anchor: target.anchor,
          target: target,
        };
      });
    }

    if (!targetItems.length) {
      targetItems = resolveLocateTargets(jsonData, sourceText, actions || {}).map(function (target) {
        return {
          type: 'target',
          label: target.label,
          anchor: target.anchor,
          target: target,
        };
      });
    }

    targetItems.forEach(function (item, idx) {
      const seqNum = idx + 1;
      const total = targetItems.length;
      const chipLabel = total > 1
        ? '符合的第' + seqNum + '条(' + seqNum + '/' + total + ')'
        : '符合的记录';
      chips.push({
        type: 'anchor',
        label: chipLabel,
        onClick: function () {
          navigateToTarget(viewer, item.target);
        },
      });
    });

    if (Array.isArray(actions && actions.lines)) {
      actions.lines.forEach(function (lineNum) {
        chips.push({
          type: 'line',
          label: '第 ' + lineNum + ' 行',
          onClick: function () {
            if (viewer) viewer.gotoLine(lineNum);
          },
        });
      });
    }

    return chips;
  }

  function createResponseAiPanel(options) {
    const opts = options || {};
    const viewer = opts.viewer;
    const responseData =
      opts.responseData != null
        ? opts.responseData
        : viewer && viewer.getData
          ? viewer.getData()
          : null;

    const config = loadConfig();
    let models = [];
    let messages = [];
    let sending = false;

    const block = document.createElement('div');
    block.className = 'response-ai';

    const head = document.createElement('div');
    head.className = 'response-ai__head';
    head.innerHTML =
      '<span class="json-editor__bar"></span>' +
      '<span class="response-ai__title">数据分析 · 大模型</span>' +
      '<button type="button" class="btn btn--mini btn--mute response-ai__toggle" title="展开/收起">收起</button>';
    block.appendChild(head);

    const configRow = document.createElement('div');
    configRow.className = 'response-ai__config';
    configRow.innerHTML =
      '<label class="response-ai__field">' +
      '<span class="response-ai__label">API Key</span>' +
      '<input type="password" class="input response-ai__apikey" placeholder="请输入 API Key" autocomplete="off" />' +
      '</label>' +
      '<label class="response-ai__field response-ai__field--model">' +
      '<span class="response-ai__label">模型</span>' +
      '<div class="dd response-ai__model" tabindex="0">' +
        '<div class="dd__trigger"><span class="dd__text">加载中…</span><span class="dd__arrow">&#9662;</span></div>' +
        '<div class="dd__menu"></div>' +
      '</div>' +
      '</label>' +
      '<button type="button" class="btn btn--mini response-ai__reload" title="刷新模型列表">刷新</button>';
    block.appendChild(configRow);

    const apiKeyInput = configRow.querySelector('.response-ai__apikey');
    const modelSelect = configRow.querySelector('.response-ai__model');
    const btnReload = configRow.querySelector('.response-ai__reload');

    // --- 自定义下拉框逻辑 ---
    var ddTrigger = modelSelect.querySelector('.dd__trigger');
    var ddText = modelSelect.querySelector('.dd__text');
    var ddMenu = modelSelect.querySelector('.dd__menu');
    var ddValue = '';
    var ddItems = [];

    function ddClose() {
      modelSelect.classList.remove('dd--open');
    }

    ddTrigger.addEventListener('click', function (e) {
      e.stopPropagation();
      modelSelect.classList.toggle('dd--open');
    });

    document.addEventListener('click', function (e) {
      if (!modelSelect.contains(e.target)) ddClose();
    });

    ddMenu.addEventListener('click', function (e) {
      var item = e.target.closest('.dd__item');
      if (!item) return;
      ddValue = item.getAttribute('data-value');
      ddText.textContent = item.textContent;
      ddItems.forEach(function (el) { el.classList.remove('dd__item--active'); });
      item.classList.add('dd__item--active');
      ddClose();
      saveConfig({ model: ddValue });
    });

    // 暴露与 <select> 兼容的 API
    Object.defineProperty(modelSelect, 'value', {
      get: function () { return ddValue; },
      set: function (v) {
        ddValue = v || '';
        var found = false;
        ddItems.forEach(function (el) {
          var isActive = el.getAttribute('data-value') === ddValue;
          el.classList.toggle('dd__item--active', isActive);
          if (isActive) { ddText.textContent = el.textContent; found = true; }
        });
        if (!found && ddItems.length) {
          ddText.textContent = ddItems[0].textContent;
          ddValue = ddItems[0].getAttribute('data-value');
          ddItems[0].classList.add('dd__item--active');
        }
      },
      configurable: true,
    });

    apiKeyInput.value = config.apiKey || '';
    apiKeyInput.addEventListener('change', function () {
      saveConfig({ apiKey: apiKeyInput.value.trim() });
    });

    const chatEl = document.createElement('div');
    chatEl.className = 'response-ai__chat';
    block.appendChild(chatEl);

    const inputRow = document.createElement('div');
    inputRow.className = 'response-ai__input-row';
    inputRow.innerHTML =
      '<textarea class="input response-ai__input" rows="2" placeholder="例如：xqmc 为「慈溪技师测试」的记录有多少条？"></textarea>' +
      '<button type="button" class="btn btn--fill response-ai__send">发送</button>';
    block.appendChild(inputRow);

    const inputEl = inputRow.querySelector('.response-ai__input');
    const btnSend = inputRow.querySelector('.response-ai__send');

    const toggleBtn = head.querySelector('.response-ai__toggle');
    toggleBtn.addEventListener('click', function () {
      block.classList.toggle('response-ai--collapsed');
      toggleBtn.textContent = block.classList.contains('response-ai--collapsed')
        ? '展开'
        : '收起';
    });

    function appendMessage(role, text, actions, applied) {
      const msg = document.createElement('div');
      msg.className = 'response-ai__msg response-ai__msg--' + role;

      const bubble = document.createElement('div');
      bubble.className = 'response-ai__bubble';
      bubble.textContent = text;
      msg.appendChild(bubble);

      const chips = buildLocateChips(actions, applied, viewer, responseData);
      var anchorChips = chips.filter(function (c) { return c.type === 'anchor'; });
      var lineChips = chips.filter(function (c) { return c.type !== 'anchor'; });

      if (anchorChips.length || lineChips.length) {
        var actionBar = document.createElement('div');
        actionBar.className = 'response-ai__actions';

        var expanded = false;

        function renderChips() {
          actionBar.innerHTML = '';
          if (expanded) {
            actionBar.classList.add('response-ai__actions--expanded');
          } else {
            actionBar.classList.remove('response-ai__actions--expanded');
          }

          var visibleAnchors = expanded
            ? anchorChips
            : anchorChips.slice(0, MAX_ANCHOR_CHIPS);

          visibleAnchors.forEach(function (chip) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'response-ai__chip';
            btn.textContent = chip.label;
            btn.addEventListener('click', chip.onClick);
            actionBar.appendChild(btn);
          });

          if (anchorChips.length > MAX_ANCHOR_CHIPS) {
            var toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'response-ai__chip response-ai__chip--toggle';
            if (expanded) {
              toggleBtn.textContent = '收起';
              toggleBtn.addEventListener('click', function () {
                expanded = false;
                renderChips();
              });
            } else {
              toggleBtn.textContent =
                '展开全部（共 ' + anchorChips.length + ' 条）';
              toggleBtn.addEventListener('click', function () {
                expanded = true;
                renderChips();
              });
            }
            actionBar.appendChild(toggleBtn);
          }

          lineChips.forEach(function (chip) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'response-ai__chip';
            btn.textContent = chip.label;
            btn.addEventListener('click', chip.onClick);
            actionBar.appendChild(btn);
          });
        }

        renderChips();
        msg.appendChild(actionBar);
      }

      chatEl.appendChild(msg);
      chatEl.scrollTop = chatEl.scrollHeight;
      return msg;
    }

    function setModels(list, err) {
      ddMenu.innerHTML = '';
      ddItems = [];
      if (err) {
        ddText.textContent = '加载失败';
        return;
      }
      if (!list.length) {
        ddText.textContent = '无可用模型';
        return;
      }
      list.forEach(function (name) {
        var item = document.createElement('div');
        item.className = 'dd__item';
        item.setAttribute('data-value', name);
        item.textContent = name;
        ddMenu.appendChild(item);
        ddItems.push(item);
      });
      var saved = loadConfig().model;
      if (saved && list.indexOf(saved) !== -1) {
        modelSelect.value = saved;
      } else if (list.length) {
        modelSelect.value = list[0];
      }
    }

    function loadModelList() {
      ddMenu.innerHTML = '';
      ddItems = [];
      ddText.textContent = '加载中…';
      fetchModels()
        .then(function (list) {
          models = list;
          setModels(list);
        })
        .catch(function (e) {
          setModels([], e.message);
        });
    }

    btnReload.addEventListener('click', loadModelList);
    loadModelList();

    let contextReady = !responseData || typeof responseData !== 'object';
    const systemMsg = appendMessage(
      'system',
      responseData && typeof responseData === 'object'
        ? '正在准备数据摘要，请稍候…'
        : '已载入响应数据。'
    );

    function finishContextInit() {
      if (!responseData || typeof responseData !== 'object') {
        contextReady = true;
        return;
      }

      const dataContext = prepareDataForLlm(responseData);
      const isTruncated = dataContext.indexOf('数据已截断') !== -1;
      const schemaHint = global.ApiReporterJsonDataFilter.buildSchemaHint(
        responseData,
        isTruncated
      );

      messages.push({
        role: 'user',
        content:
          schemaHint +
          '\n\n以下是接口响应 JSON 样例，请基于此理解字段结构并回答后续问题：\n\n```json\n' +
          dataContext +
          '\n```',
      });
      messages.push({
        role: 'assistant',
        content: '已加载响应数据，请提出你的分析问题。',
      });

      if (systemMsg) {
        const bubble = systemMsg.querySelector('.response-ai__bubble');
        if (bubble) {
          bubble.textContent = isTruncated
            ? '已载入响应数据（样例可能已截断）。计数/筛选类问题由本地在全量数据执行；仅「定位/查找」类问题会生成锚点。'
            : '已载入响应数据。总结/解释类问题直接对话；计数用 stats；查找定位才会生成锚点。';
        }
      }

      contextReady = true;
    }

    const deferInit =
      typeof requestIdleCallback === 'function'
        ? requestIdleCallback
        : function (fn) {
            setTimeout(fn, 0);
          };

    deferInit(function () {
      try {
        finishContextInit();
      } catch (e) {
        contextReady = true;
        appendMessage('error', '数据摘要准备失败：' + (e.message || '未知错误'));
      }
    });

    var currentAbort = null;
    var _aborted = false; // 标记用户是否在 fetch 完成后点了终止

    function setSending(on) {
      sending = on;
      if (on) {
        _aborted = false;
        btnSend.textContent = '终止';
        btnSend.classList.add('response-ai__send--abort');
      } else {
        btnSend.textContent = '发送';
        btnSend.classList.remove('response-ai__send--abort');
        currentAbort = null;
      }
    }

    function abortCurrent() {
      if (currentAbort) {
        currentAbort.abort();   // 终止尚未完成的 fetch
      }
      // 无论 fetch 是否已完成，立即重置 UI 状态
      _aborted = true;
      setSending(false);
    }

    function handleSendClick() {
      if (sending) {
        abortCurrent();
      } else {
        sendQuestion();
      }
    }

    function sendQuestion() {
      const question = inputEl.value.trim();
      const apiKey = apiKeyInput.value.trim();
      const model = modelSelect.value;

      if (!question) return;
      if (!apiKey) {
        appendMessage('error', '请先填写 API Key');
        apiKeyInput.focus();
        return;
      }
      if (!model) {
        appendMessage('error', '请选择模型，或点击刷新加载模型列表');
        return;
      }
      if (sending) return;
      if (!contextReady) {
        appendMessage('error', '数据摘要仍在准备中，请稍候再发送');
        return;
      }

      inputEl.value = '';
      appendMessage('user', question);
      messages.push({ role: 'user', content: question });

      currentAbort = new AbortController();
      setSending(true);
      const currentQuestion = question;

      chatCompletion(apiKey, model, [{ role: 'system', content: SYSTEM_PROMPT }].concat(messages), currentAbort.signal)
        .then(function (reply) {
          if (_aborted) {
            // fetch 完成但用户已点终止 → 丢弃结果
            appendMessage('error', '已终止该次提问（请求已完成，处理已取消）');
            return;
          }
          messages.push({ role: 'assistant', content: reply });
          deferInit(function () {
            processAssistantReply(reply, viewer, responseData, currentQuestion)
              .then(function (processed) {
                if (_aborted) return; // 处理完成但用户已点终止 → 不追加消息
                appendMessage('assistant', processed.display, processed.actions, processed.applied);
              })
              .catch(function (e) {
                if (_aborted) return;
                appendMessage('error', '本地处理失败：' + (e.message || '未知错误'));
                messages.pop();
              })
              .then(function () {
                if (!_aborted) setSending(false);
              });
          });
        })
        .catch(function (e) {
          if (_aborted) {
            appendMessage('error', '已终止该次提问');
            messages.pop();
            return;
          }
          if (e && e.name === 'AbortError') {
            appendMessage('error', '已终止该次提问');
            messages.pop();
            setSending(false);
            return;
          }
          appendMessage('error', e.message || '请求失败');
          messages.pop();
          setSending(false);
        });
    }

    btnSend.addEventListener('click', handleSendClick);
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendQuestion();
      }
    });

    return {
      el: block,
      destroy: function () {
        block.remove();
      },
    };
  }

  global.ApiReporterResponseAi = {
    BASE_URL: BASE_URL,
    createResponseAiPanel: createResponseAiPanel,
    fetchModels: fetchModels,
  };
})(typeof window !== 'undefined' ? window : self);
