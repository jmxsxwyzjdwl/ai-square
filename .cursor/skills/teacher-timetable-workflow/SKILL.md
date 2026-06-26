---
name: teacher-timetable-workflow
description: Query teacher timetables in this project by extracting a teacher name, calling getJsyxList to locate the teacher, calling ajaxListCustom to get encodeId and xqm, and opening the ckjskb page through the local iframe proxy. Use when the user asks to query a teacher timetable, embed a timetable, or extend the current teacher timetable flow.
---

# Teacher Timetable Workflow

Use this skill for the workflow already implemented in this project.

## Scope

- Backend entry: `server.js`
- Frontend UI: `public/app.js`, `public/index.html`, `public/styles.css`
- Local iframe route: `/frontend/ckjskb`

## Current flow

1. Parse the user request and extract the teacher name.
2. Call `getJsyxList(xnxq)` to get the lightweight teacher index.
3. Rank matches by name and exactness.
4. For each candidate, call `ajaxListCustom({ xnxq, id, xm, jsbh })`.
5. From the detail row, read `encodeId` and `xqm`.
6. Build:
   - upstream URL: `/admin/pkgl/pkgljskb/ckjskb?id=...&xnxq=...&xqm=...`
   - local iframe URL: `/frontend/ckjskb?id=...&xnxq=...&xqm=...`
7. Return either:
   - no match message
   - multiple candidates for user selection
   - timetable payload with iframe URL

## Important project conventions

- Keep natural language parsing in `parseIntent()` with `parseIntentWithMimo()` first and rule fallback second.
- Keep teacher resolution as a two-step lookup:
  - `getJsyxList`
  - `ajaxListCustom`
- Do not skip `ajaxListCustom`; `encodeId` and `xqm` come from there.
- For embedded display, prefer the local route `/frontend/ckjskb` instead of the upstream `ckjskb` URL.
- If the page inside iframe needs upstream assets or AJAX, keep `/admin/...` and `/static/...` proxied by the local Express server.

## When extending this workflow

Follow this checklist:

```text
Task Progress:
- [ ] Confirm the new user intent
- [ ] Decide whether it reuses teacher lookup or needs a new entity lookup
- [ ] Identify the upstream endpoint(s)
- [ ] Preserve local proxy behavior if iframe or upstream page rendering is involved
- [ ] Return a UI shape that matches existing chat patterns
- [ ] Verify syntax and recent lints after edits
```

## Response patterns

- Single teacher found: return `type: 'timetable'`
- Multiple teachers found: return `type: 'choices'`
- Unsupported request: return `type: 'text'`
- Upstream failure: return `type: 'error'`

## Quick references

- Teacher index: `getJsyxList()`
- Teacher detail: `ajaxListCustom()`
- Intent parsing: `parseIntent()`
- Iframe URL builder: `buildProxyIframeUrl()`
- Local iframe proxy route: `app.get('/frontend/ckjskb', ...)`
