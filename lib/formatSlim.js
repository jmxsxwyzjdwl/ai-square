/**
 * 精简复制：URL、Status Code、传参、接口响应
 */
(function (global) {
  const { parseQueryString, parsePostData, parseResponseContent } =
    global.CopyXhrParse;
  const { sanitizeBodyDeep } = global.CopyXhrSanitize;

  function buildSlim(entry, responseContent) {
    const req = entry.request || {};
    const res = entry.response || {};
    const query = parseQueryString(req.queryString);
    const post = parsePostData(req.postData);
    const parsed = parseResponseContent(
      responseContent.content,
      responseContent.encoding
    );

    const slim = {
      requestUrl: req.url || '',
      statusCode: res.status ?? 0,
      params: {
        query: query,
        body: sanitizeBodyDeep(post.body),
      },
      response: sanitizeBodyDeep(parsed.body),
    };

    if (parsed.bodyNote && slim.response == null) {
      slim.responseNote = parsed.bodyNote;
    }

    return {
      slim: slim,
      text: toSlimText(slim),
    };
  }

  function toSlimText(slim) {
    return [
      '【Request URL】',
      slim.requestUrl,
      '',
      '【Status Code】',
      String(slim.statusCode),
      '',
      '【传参】',
      JSON.stringify(slim.params, null, 2),
      '',
      '【接口响应】',
      slim.response != null
        ? JSON.stringify(slim.response, null, 2)
        : slim.responseNote || '(无响应体)',
    ].join('\n');
  }

  global.ApiReporterSlim = {
    buildSlim,
    toSlimText,
  };
})(typeof window !== 'undefined' ? window : self);
