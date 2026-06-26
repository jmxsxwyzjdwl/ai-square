/**
 * Web Worker for data filtering & locating —— 在独立线程中执行筛选和锚点定位，不阻塞主 UI
 * 由 responseAi.js 中的 runFilterOnDataAsync() / runLocateAsync() 创建和调用
 */
importScripts('jsonDataFilter.js', 'jsonLocate.js');

self.onmessage = function (e) {
  var msg = e.data || {};

  if (msg.type === 'filter') {
    var data = msg.data;
    var filterFnSource = msg.filterFnSource;

    try {
      var result = self.ApiReporterJsonDataFilter.runFilterOnData(data, filterFnSource);
      self.postMessage({
        type: 'result',
        totalRecords: result.totalRecords,
        matched: result.matched,
        count: result.count,
        filterFn: result.filterFn,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: err && err.message ? err.message : 'Worker filter error',
      });
    }
  } else if (msg.type === 'locate') {
    var sourceText = msg.sourceText;
    var records = msg.records;

    try {
      var targets = self.ApiReporterJsonLocate.resolveTargetsFromRecords(sourceText, records);
      self.postMessage({
        type: 'locate-result',
        targets: targets,
      });
    } catch (err) {
      self.postMessage({
        type: 'locate-error',
        message: err && err.message ? err.message : 'Worker locate error',
      });
    }
  }
};
