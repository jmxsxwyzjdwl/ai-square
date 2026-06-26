/**
 * 下载与 HAR 片段导出
 */
(function (global) {
  function downloadText(filename, text, mime) {
    const blob = new Blob([text], {
      type: mime || 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 2000);
  }

  function downloadJsonReport(payload) {
    const name =
      'api-report-' +
      (payload.request.method || 'req').toLowerCase() +
      '-' +
      Date.now() +
      '.json';
    downloadText(name, JSON.stringify(payload, null, 2));
  }

  function buildSingleHarEntry(entry) {
    return {
      log: {
        version: '1.2',
        creator: { name: 'API Forge', version: '2.0.0' },
        entries: [entry],
      },
    };
  }

  function downloadHarEntry(entry) {
    const har = buildSingleHarEntry(entry);
    const name = 'har-entry-' + Date.now() + '.har';
    downloadText(name, JSON.stringify(har, null, 2), 'application/json');
  }

  global.ApiReporterExport = {
    downloadText,
    downloadJsonReport,
    downloadHarEntry,
    buildSingleHarEntry,
  };
})(typeof window !== 'undefined' ? window : self);
