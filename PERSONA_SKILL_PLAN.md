# AI 角色名人蒸馏方案（第一版 · 实现指南）

> **读者**：本文档面向「接手实现的 AI 大模型 / 工程师」。请按 **步骤 1 → 步骤 N** 顺序实现，每步完成后再进入下一步。  
> **目标**：在「AI 角色」设置中增加高级功能——通过 `huashu-nvwa` 对名人/人物做蒸馏，生成可持久化的 PersonSkill；角色在群聊中基于 Skill 回答，第一版采用 **摘要层 + 结构化分段匹配**（不做向量 RAG）。  
> **版本**：v1.1  
> **状态**：已实现

---

## 目录

1. [背景与约束](#1-背景与约束)
2. [术语与数据流](#2-术语与数据流)
3. [数据模型（完整 Prisma）](#3-数据模型完整-prisma)
4. [API 契约（完整）](#4-api-契约完整)
5. [蒸馏管线（huashu-nvwa）](#5-蒸馏管线huashu-nvwa)
6. [聊天推理（Skill 注入）](#6-聊天推理skill-注入)
7. [前端 UI](#7-前端-ui)
8. [验收标准](#8-验收标准)
9. [风险与 Phase 2](#9-风险与-phase-2)
10. [分步实现指南（核心）](#10-分步实现指南核心)
11. [附录](#11-附录)

---

## 1. 背景与约束

### 1.1 项目现状（实现前必读）

| 模块 | 路径 | 现状 |
|------|------|------|
| AI 角色 CRUD | `backend/src/ai-roles/` | 仅有 `name / description / systemPrompt` 等字段 |
| 聊天上下文 | `backend/src/rooms/messages.service.ts` | `buildContext()` 注入 system；`CONTEXT_TOKEN_LIMIT = 8192` |
| AI 角色聊天 | `backend/src/chat/chat.service.ts` L305-384 | `MemberType.AI_ROLE` 时读取 `role.systemPrompt`、`role.description` |
| 前端角色设置 | `frontend/src/components/AppSettingsModal.tsx` | 抽屉表单，无「名人蒸馏」 |
| API 前缀 | `backend/src/main.ts` | 全局前缀 `api`，前端调用 `/api/...` |
| 认证 | `@UseGuards(JwtAuthGuard)` | 所有私有 API 需 JWT，`CurrentUser()` 取 `userId` |

当前 `AiRole` **没有** Skill 相关字段；项目 **没有** embedding / pgvector / RAG 基础设施。

### 1.2 要解决的问题

1. 手写 `systemPrompt` 难以还原名人说话方式与人设边界  
2. 蒸馏出的完整 Skill 可能有 3k～15k token，**不能**每次全量塞进 system  
3. 需要：**离线蒸馏存库** + **在线按需注入（summary 常驻 + 匹配 1～2 段 detail）**

### 1.3 第一版设计原则

| 原则 | 具体做法 |
|------|----------|
| 像真人 | summary 保证人设稳定；按用户问题追加相关 section |
| 不过度工程 | 不用 pgvector；用固定 schema 的 sections + 关键词匹配 |
| 可演进 | `fullContent` 留作 Phase 2 RAG 分块源 |
| 兼容现有逻辑 | Skill 与手写 `systemPrompt` 可并存；无 Skill 时行为不变 |

### 1.4 本版不做

- pgvector / embedding / RAG 检索  
- 公共名人 Skill 库（所有 Skill 按 `userId` 私有）  
- Skill 多版本 A/B 对比  
- WebSocket 推送蒸馏进度（用轮询即可）

---

## 2. 术语与数据流

### 2.1 核心概念

| 术语 | 含义 |
|------|------|
| **PersonSkill** | 蒸馏产物：`summaryContent` + `sectionsJson` + `fullContent` |
| **DistillJob** | 异步蒸馏任务，状态：`PENDING → RUNNING → DONE / FAILED` |
| **绑定** | `AiRole.personSkillId` 指向某 PersonSkill |
| **summary 层** | 聊天时**始终**注入 system 的压缩人设（约 800～1500 token） |
| **sections 层** | 按话题拆分的细节段，每次最多注入 **2 段** |
| **fullContent** | 完整 Markdown，用于预览、存档、未来 RAG |

### 2.2 端到端数据流

```mermaid
sequenceDiagram
  participant U as 用户
  participant FE as 前端 AppSettingsModal
  participant API as person-skills API
  participant W as DistillJobWorker
  participant LLM as 上游 LLM
  participant DB as PostgreSQL
  participant Chat as chat.service

  U->>FE: 输入「鲁迅」，点「开始蒸馏」
  FE->>API: POST /person-skills/distill
  API->>DB: 创建 Job (PENDING)
  API-->>FE: { jobId, status: PENDING }
  W->>DB: 取 PENDING Job，改 RUNNING
  W->>LLM: Pass-1 huashu-nvwa → fullContent
  W->>LLM: Pass-2 压缩 → summary + sectionsJson
  W->>DB: 写入 PersonSkill，Job DONE
  FE->>API: 轮询 GET /jobs/:id
  API-->>FE: { status: DONE, personSkillId }
  FE->>API: PATCH /ai-roles/:id/person-skill
  U->>Chat: 群聊 @鲁迅
  Chat->>DB: 读 role + personSkill
  Chat->>Chat: SkillContextBuilder 匹配 sections
  Chat->>LLM: buildContext(system 含 skill)
```

---

## 3. 数据模型（完整 Prisma）

### 3.1 在 `backend/prisma/schema.prisma` 新增枚举与模型

在 `enum` 区域追加：

```prisma
enum PersonSkillStatus {
  ACTIVE
  ARCHIVED
}

enum DistillJobStatus {
  PENDING
  RUNNING
  DONE
  FAILED
}
```

在 `User` model 的 relation 列表追加：

```prisma
  personSkills       PersonSkill[]
  personSkillJobs    PersonSkillDistillJob[]
```

新增 `PersonSkill` 与 `PersonSkillDistillJob`（见下），并修改 `AiRole`：

```prisma
model PersonSkill {
  id             String            @id @default(cuid())
  userId         String            @map("user_id")
  subjectName    String            @map("subject_name")
  title          String
  summaryContent String            @map("summary_content") @db.Text
  fullContent    String            @map("full_content") @db.Text
  sectionsJson   Json              @map("sections_json")
  metaJson       Json              @default("{}") @map("meta_json")
  status         PersonSkillStatus @default(ACTIVE)
  distilledAt    DateTime          @map("distilled_at")
  createdAt      DateTime          @default(now()) @map("created_at")
  updatedAt      DateTime          @updatedAt @map("updated_at")

  user  User                    @relation(fields: [userId], references: [id], onDelete: Cascade)
  roles AiRole[]
  jobs  PersonSkillDistillJob[]

  @@index([userId])
  @@index([userId, subjectName])
  @@map("person_skills")
}

model PersonSkillDistillJob {
  id            String           @id @default(cuid())
  userId        String           @map("user_id")
  personSkillId String?          @map("person_skill_id")
  subjectName   String           @map("subject_name")
  targetRoleId  String?          @map("target_role_id")
  status        DistillJobStatus @default(PENDING)
  progress      Int              @default(0)
  errorMessage  String?          @map("error_message") @db.Text
  optionsJson   Json             @default("{}") @map("options_json")
  startedAt     DateTime?        @map("started_at")
  finishedAt    DateTime?        @map("finished_at")
  createdAt     DateTime         @default(now()) @map("created_at")

  user        User         @relation(fields: [userId], references: [id], onDelete: Cascade)
  personSkill PersonSkill? @relation(fields: [personSkillId], references: [id], onDelete: SetNull)

  @@index([userId, status])
  @@map("person_skill_distill_jobs")
}
```

修改现有 `AiRole`（保留所有原有字段，仅追加）：

```prisma
model AiRole {
  // ... 原有字段不变 ...
  personSkillId String?      @map("person_skill_id")
  personSkill   PersonSkill? @relation(fields: [personSkillId], references: [id], onDelete: SetNull)

  @@index([personSkillId])
}
```

### 3.2 sectionsJson 固定 Schema（TypeScript 类型）

实现时在 `backend/src/person-skills/person-skill.types.ts` 定义：

```typescript
export interface PersonSkillSection {
  id: 'identity' | 'speech_style' | 'values' | 'knowledge' | 'boundaries' | 'examples';
  title: string;
  keywords: string[];
  content: string;
  priority: number; // 1 最高，数字越小越优先
}

export interface PersonSkillSectionsDoc {
  version: 1;
  sections: PersonSkillSection[];
}
```

**蒸馏产出必须包含 6 个固定 id**（顺序不限，但 id 必须齐全）：

| id | title | keywords 示例 | content 长度建议 |
|----|-------|---------------|------------------|
| identity | 身份与背景 | 是谁, 生平, 经历, 出身, 时代 | 200～600 字 |
| speech_style | 语言风格 | 怎么说, 口吻, 用词, 句式, 口头禅 | 200～600 字 |
| values | 价值观与立场 | 认为, 观点, 态度, 信仰, 原则 | 200～600 字 |
| knowledge | 擅长领域 | 专业, 擅长, 著作, 成就, 技术 | 200～600 字 |
| boundaries | 禁忌与边界 | 不会, 拒绝, 不涉及, 局限 | 200～400 字 |
| examples | 典型回答范例 | 举例, 比如, 示例 | 200～800 字 |

校验函数 `validateSectionsJson(doc)` 必须检查：

- `version === 1`
- `sections.length >= 4`（建议强制 6）
- 每个 section 有非空 `id / title / content`
- `keywords` 为非空字符串数组

### 3.3 metaJson 结构

```typescript
export interface PersonSkillMeta {
  pipeline: 'huashu-nvwa';
  pipelineVersion: string;
  modelUsed: string;
  providerId?: string;
  estimatedTokens?: { summary: number; full: number; sections: number };
  locale?: string;
  disclaimer: 'AI 扮演，非本人发言';
}
```

---

## 4. API 契约（完整）

所有接口：`@UseGuards(JwtAuthGuard)`，只能访问 `userId` 自己的数据。

### 4.1 POST `/api/person-skills/distill`

**作用**：创建蒸馏任务并异步执行。

**请求体**：

```typescript
{
  subjectName: string;      // 必填，1～80 字，trim
  targetRoleId?: string;    // 可选，完成后自动 bind 到该 AiRole
  providerId?: string;      // 可选，蒸馏用的 LLM 供应商；缺省用 targetRole 的 provider 或用户第一个 provider
  modelId?: string;         // 可选，与 providerId 配套
  options?: {
    locale?: 'zh-CN' | 'en-US';  // 默认 zh-CN
    depth?: 'standard' | 'deep'; // 默认 standard，影响 Pass-1 prompt 篇幅
  };
}
```

**成功响应** `201`：

```json
{
  "jobId": "clxxx",
  "status": "PENDING",
  "subjectName": "鲁迅"
}
```

**错误**：

| HTTP | 条件 |
|------|------|
| 400 | subjectName 为空；provider/model 无效 |
| 409 | 该用户已有 RUNNING 的蒸馏任务（单用户同时只允许 1 个） |
| 404 | targetRoleId 不存在或不属于当前用户 |

### 4.2 GET `/api/person-skills/jobs/:jobId`

**成功响应**：

```json
{
  "id": "clxxx",
  "status": "RUNNING",
  "progress": 45,
  "subjectName": "鲁迅",
  "personSkillId": null,
  "targetRoleId": "clrole",
  "errorMessage": null,
  "startedAt": "2026-06-14T10:00:00.000Z",
  "finishedAt": null,
  "createdAt": "2026-06-14T09:59:55.000Z"
}
```

`status === 'DONE'` 时 `personSkillId` 必有值；`FAILED` 时 `errorMessage` 必有值。

### 4.3 GET `/api/person-skills`

列表，按 `distilledAt desc`。

```json
[
  {
    "id": "clskill",
    "subjectName": "鲁迅",
    "title": "鲁迅",
    "summarySnippet": "以笔为戟，白话文运动先驱…（前 120 字）",
    "sectionTitles": ["身份与背景", "语言风格", "…"],
    "distilledAt": "2026-06-14T10:05:00.000Z",
    "status": "ACTIVE"
  }
]
```

### 4.4 GET `/api/person-skills/:id`

详情（含完整 summary，不含 fullContent 或 fullContent 可选 query `?includeFull=1`）。

```json
{
  "id": "clskill",
  "subjectName": "鲁迅",
  "title": "鲁迅",
  "summaryContent": "…完整摘要…",
  "sections": [ { "id": "identity", "title": "…", "content": "…" } ],
  "fullContent": "…仅 includeFull=1 时返回…",
  "metaJson": { "pipeline": "huashu-nvwa", "…": "…" },
  "distilledAt": "…",
  "boundRoleCount": 1
}
```

### 4.5 DELETE `/api/person-skills/:id`

- 若有 AiRole 仍绑定此 Skill → **400**「仍有角色绑定，请先解绑」  
- 成功 → `{ "ok": true }`  
- 删除时将该 Skill 的 `status` 设为 `ARCHIVED` 或物理删除（推荐物理删除 + 绑定字段 SetNull，与 schema 一致）

### 4.6 PATCH `/api/ai-roles/:id/person-skill`

**请求体**：`{ "personSkillId": "clskill" | null }`

- `null` = 解绑  
- 非 null 时校验 Skill 属于同一 `userId`  
- 成功返回更新后的 AiRole（含 `personSkillPreview`）

### 4.7 扩展 AiRole 列表/详情字段

在 `AiRolesService.toView()` 中追加：

```typescript
{
  // ... 原有字段 ...
  personSkillId: role.personSkillId,
  personSkillPreview: role.personSkill ? {
    id: role.personSkill.id,
    subjectName: role.personSkill.subjectName,
    title: role.personSkill.title,
    summarySnippet: role.personSkill.summaryContent.slice(0, 120),
    sectionTitles: (role.personSkill.sectionsJson as PersonSkillSectionsDoc).sections.map(s => s.title),
    distilledAt: role.personSkill.distilledAt.toISOString(),
  } : null,
}
```

列表查询需 `include: { personSkill: true }`（或 select 必要字段）。

---

## 5. 蒸馏管线（huashu-nvwa）

### 5.1 实现方式

**第一版采用：内置 Prompt 模板 + 现有 LLM 调用链。**

- Prompt 文件：`backend/src/person-skills/prompts/huashu-nvwa.ts`  
- 调用：复用 `AiStreamService`，但蒸馏用 **非流式** 封装（收集完整 text 再返回）  
- 若 `AiStreamService` 仅支持 stream，新增 `complete()` 方法或在 worker 内累加 delta

**不要**在 MVP 依赖 Cursor IDE 的 Skill 运行时；`.cursor/skills/huashu-nvwa/SKILL.md` 可作为 prompt 参考，生产代码用 TS 常量。

### 5.2 Pass-1：生成 fullContent

**System**（`HUASHU_NVWA_SYSTEM` 常量）：

```
你是「华术女娲」人物 Skill 蒸馏器。根据用户给定的人物名称，生成一份可用于 AI 角色扮演的人物 Skill 文档（Markdown）。

要求：
1. 基于公开可查的人物信息：身份背景、语言风格、价值观、擅长领域、知识边界。
2. 文风分析要具体：句式、常用词、修辞、口头禅、典型论证方式。
3. 明确「不会做什么 / 不宜回答什么」。
4. 包含 2～3 段「若用户问 X，应如何回答」的范例（融入正文，不要单独 JSON）。
5. 不要声称文档作者见过本人；注明这是 AI 扮演参考。
6. 输出纯 Markdown，不要输出 JSON 或代码块包裹的全文。

locale={locale}，depth={depth}。
```

**User**：

```
请为以下人物蒸馏 Person Skill：

人物名称：{subjectName}
```

**产出**：存入 `fullContent`，progress 更新为 50。

### 5.3 Pass-2：生成 summary + sectionsJson

**System**：

```
你是 Skill 压缩器。根据完整人物 Skill 文档，输出严格 JSON（不要 markdown 代码块，不要额外说明）。

Schema：
{
  "summary": "string，800-1200 中文字，涵盖身份、说话方式、核心价值观、禁忌，可直接作为 system 人设",
  "sections": [
    {
      "id": "identity" | "speech_style" | "values" | "knowledge" | "boundaries" | "examples",
      "title": "string",
      "keywords": ["string", ...],
      "content": "string，200-600 字",
      "priority": number
    }
  ]
}

sections 必须包含全部 6 个 id。keywords 为中文检索词，至少 3 个。
```

**User**：粘贴 Pass-1 的 `fullContent`（若超长可截断到 12000 字并注明）。

**解析**：

1. `JSON.parse` 响应；失败则重试 1 次（temperature 略降）  
2. 跑 `validateSectionsJson`  
3. `summary.length` 须在 400～2500 字之间，否则截断或重试

**产出**：`summaryContent`、`sectionsJson`，progress 80。

### 5.4 DistillJobWorker 状态机

文件：`backend/src/person-skills/distill-job.worker.ts`

```
PENDING  → 被调度
RUNNING  → startedAt=now, progress=10
         → Pass-1 → progress=50
         → Pass-2 → progress=80
         → 写 PersonSkill → progress=100, status=DONE, finishedAt=now
         → 若 targetRoleId：更新 AiRole.personSkillId
FAILED   → errorMessage, finishedAt=now
```

**调度方式**（任选其一，推荐 b）：

- a) `POST /distill` 返回后 `setImmediate(() => worker.run(jobId))`  
- b) `@nestjs/schedule` 每 5s 扫描 `PENDING` 取最早 1 条  

**约束**：

- 单用户同时最多 1 个 `RUNNING` job  
- 单次 job 超时 5 分钟（`PERSON_SKILL_JOB_TIMEOUT_MS`，默认 300000）→ FAILED  
- 蒸馏 LLM 配置：优先 `options` 传入的 provider；否则 `targetRoleId` 对应 role 的 provider；否则用户第一个 enabled 的 `ModelProvider`

### 5.5 写入 PersonSkill

```typescript
await prisma.personSkill.create({
  data: {
    userId,
    subjectName: job.subjectName,
    title: job.subjectName,
    summaryContent: summary,
    fullContent,
    sectionsJson: sectionsDoc,
    metaJson: { pipeline: 'huashu-nvwa', pipelineVersion: '1.0', modelUsed, locale, disclaimer: 'AI 扮演，非本人发言' },
    distilledAt: new Date(),
  },
});
```

---

## 6. 聊天推理（Skill 注入）

### 6.1 新增 SkillContextBuilder

文件：`backend/src/person-skills/skill-context.builder.ts`

```typescript
export const SKILL_TOKEN_BUDGET = 3000;

export class SkillContextBuilder {
  build(skill: PersonSkill, userMessage: string, budget = SKILL_TOKEN_BUDGET): string {
    // 1. 拼 summary（必含）
    // 2. matchSections(userMessage, sectionsJson) → 最多 2 段
    // 3. 拼【扮演须知】
    // 4. estimateTokens 超 budget 时从 section content 尾部截断
    // 返回一整段字符串 roleSkillContext
  }
}
```

### 6.2 Section 匹配算法（完整逻辑）

```typescript
function scoreSection(section: PersonSkillSection, userMessage: string): number {
  let score = 0;
  const text = userMessage.toLowerCase();
  for (const kw of section.keywords) {
    if (text.includes(kw.toLowerCase())) score += 2;
  }
  // 简单分词：按空格和中文标点切分，长度>=2 的词
  for (const word of tokenize(userMessage)) {
    if (word.length >= 2 && section.content.includes(word)) score += 0.5;
  }
  return score - section.priority * 0.1;
}

function pickSections(doc: PersonSkillSectionsDoc, userMessage: string): PersonSkillSection[] {
  const ranked = doc.sections
    .map(s => ({ s, score: scoreSection(s, userMessage) }))
    .sort((a, b) => b.score - a.score);

  const top = ranked.filter(r => r.score > 0).slice(0, 2).map(r => r.s);
  if (top.length > 0) return top;

  // 无匹配：默认 speech_style + boundaries
  const byId = new Map(doc.sections.map(s => [s.id, s]));
  return [byId.get('speech_style'), byId.get('boundaries')].filter(Boolean);
}
```

### 6.3 注入到 system 的最终格式

`SkillContextBuilder.build()` 返回的字符串格式（**不要**包含最外层「你是 XXX」那句，那句仍由 `buildContext` 原有逻辑生成）：

```
【人物核心设定】
{summaryContent}

【补充细节 · {section1.title}】
{section1.content}

【补充细节 · {section2.title}】
{section2.content}

【扮演须知】
你正在 AI 扮演「{subjectName}」，非本人真实发言。保持人设一致，不要跳出角色，不要声称自己是真实历史人物。
```

### 6.4 修改 messages.service.ts

**修改 `buildContext` 参数**：

```typescript
roleSkillContext?: string;
```

**修改 system 拼接顺序**（在 `roleDescription` 之后、`extraSystemPrompt` 之前插入）：

```typescript
let system = roleSystemPrompt?.trim()
  ? roleSystemPrompt.trim()
  : `你是 ${targetAiName}，正在与用户进行群聊。请直接回应，不要重复用户的问题。`;

if (roleDescription?.trim()) {
  system += `\n\n【角色描述】${roleDescription.trim()}`;
}

if (roleSkillContext?.trim()) {
  system += `\n\n${roleSkillContext.trim()}`;
}

// 若同时有 Skill 和 systemPrompt：Skill 已注入；systemPrompt 作为额外规则
// 注意：当 roleSkillContext 存在且 roleSystemPrompt 为空时，不要重复默认人设
```

**Token 预算**：`estimateTokens(system)` 已含 skill；skill 构建时内部预算约 3000，历史消息用剩余 budget。

**可选**：导出 `estimateTokens` 供 builder 复用（或复制同一算法到 builder 文件）。

### 6.5 修改 chat.service.ts

在 `MemberType.AI_ROLE` 分支，读取 role 时 **include personSkill**：

```typescript
const role = await this.prisma.aiRole.findFirst({
  where: { id: member.memberId, userId, enabled: true },
  include: { provider: true, personSkill: true },
});
```

组装 skill 上下文：

```typescript
let roleSkillContext: string | undefined;
if (role.personSkill && role.personSkill.status === 'ACTIVE') {
  const triggerText = content /* 当前用户发送的消息正文 */;
  roleSkillContext = this.skillContextBuilder.build(role.personSkill, triggerText);
}
```

传入 `buildContext`：

```typescript
const context = await this.messages.buildContext({
  // ...existing...
  roleSystemPrompt,
  roleDescription,
  roleSkillContext,
});
```

**userMessage 来源**：使用本轮触发 AI 回复的用户消息 `content`（chat.service 中已有变量）；若为空（如 @全员间接触发），fallback 读房间最近一条 USER 消息。

### 6.6 Skill 与 systemPrompt 并存规则

| personSkillId | systemPrompt | 行为 |
|---------------|--------------|------|
| 有 | 空 | 默认开场白 + Skill 块 |
| 有 | 有 | systemPrompt 作主开场 + Skill 块 + 可把 systemPrompt 标为【额外规则】 |
| 无 | 有 | 与现网一致 |
| 无 | 空 | 与现网一致 |

---

## 7. 前端 UI

### 7.1 新增组件 PersonSkillDistillPanel

路径：`frontend/src/components/PersonSkillDistillPanel.tsx`

**Props**：

```typescript
interface PersonSkillDistillPanelProps {
  roleId: string | null;           // 编辑中的角色 id，新建时为 null
  providerId: string;              // 当前表单选的 provider
  modelId: string;
  personSkillId: string | null;
  onBound: (skillId: string | null, preview: PersonSkillPreview | null) => void;
}
```

**UI 区块**：

1. 折叠标题「高级 · 名人蒸馏」  
2. 输入框：蒸馏人物名称  
3. 下拉：选择已有 Skill（调 `GET /person-skills`）或「新建蒸馏」  
4. 按钮「开始蒸馏」→ `POST /distill`（带 `targetRoleId: roleId`）  
5. 进度条 + 状态文案（轮询 `GET /jobs/:id`，间隔 2s，DONE/FAILED 停止）  
6. 预览区：summarySnippet、sectionTitles  
7. 按钮：「查看完整 Skill」（Modal 展示 summary + sections）  
8. 「重新蒸馏」「解绑 Skill」

**解绑**：`PATCH /ai-roles/:id/person-skill` body `{ personSkillId: null }`

**新建角色时**：允许先蒸馏（不传 targetRoleId），保存角色后再 bind；或禁用蒸馏直到角色保存成功（二选一，推荐后者简单）。

### 7.2 修改 AppSettingsModal.tsx

- 在角色抽屉表单中，`systemPrompt` 下方插入 `<PersonSkillDistillPanel />`  
- `roleForm` state 增加 `personSkillId`  
- `startEditRole` / 保存后同步 preview  
- 角色列表卡片：若 `personSkillPreview` 存在，显示 badge「Skill · {subjectName}」

### 7.3 修改 frontend/src/lib/types.ts

```typescript
export interface PersonSkillPreview {
  id: string;
  subjectName: string;
  title: string;
  summarySnippet: string;
  sectionTitles: string[];
  distilledAt: string;
}

export interface PersonSkillDetail extends PersonSkillPreview {
  summaryContent: string;
  sections: { id: string; title: string; content: string }[];
  fullContent?: string;
  metaJson: Record<string, unknown>;
}

export interface DistillJobView {
  id: string;
  status: 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';
  progress: number;
  subjectName: string;
  personSkillId: string | null;
  errorMessage: string | null;
}

// AiRole 扩展
export interface AiRole {
  // ...existing fields...
  personSkillId?: string | null;
  personSkillPreview?: PersonSkillPreview | null;
}
```

### 7.4 修改 frontend/src/lib/api.ts

```typescript
export const PersonSkillApi = {
  list: () => api<PersonSkillPreview[]>('/api/person-skills'),
  detail: (id: string, includeFull?: boolean) =>
    api<PersonSkillDetail>(`/api/person-skills/${id}${includeFull ? '?includeFull=1' : ''}`),
  remove: (id: string) => api<{ ok: true }>(`/api/person-skills/${id}`, { method: 'DELETE' }),
  distill: (body: {
    subjectName: string;
    targetRoleId?: string;
    providerId?: string;
    modelId?: string;
    options?: { locale?: string; depth?: string };
  }) => api<{ jobId: string; status: string; subjectName: string }>('/api/person-skills/distill', {
    method: 'POST',
    body: JSON.stringify(body),
  }),
  job: (jobId: string) => api<DistillJobView>(`/api/person-skills/jobs/${jobId}`),
};

// AiRoleApi 增加
bindPersonSkill: (id: string, personSkillId: string | null) =>
  api<AiRole>(`/api/ai-roles/${id}/person-skill`, {
    method: 'PATCH',
    body: JSON.stringify({ personSkillId }),
  }),
```

---

## 8. 验收标准

### 8.1 功能（必须全部通过）

- [ ] `POST /distill` 提交「鲁迅」→ Job 从 PENDING→RUNNING→DONE  
- [ ] DONE 后 DB 有 PersonSkill：`summaryContent`、`fullContent`、`sectionsJson`（6 段）非空  
- [ ] 角色绑定 Skill 后，群聊 `@` 该角色，回复体现文言/批判性等人设特征  
- [ ] 用户问「你是谁」→ 回复含身份背景（summary 或 identity 段）  
- [ ] 用户问「你会怎么说话」→ 更贴近 speech_style / examples  
- [ ] 解绑 Skill 后，行为回到仅 systemPrompt / 默认人设  
- [ ] 删除仍被绑定的 Skill → 400 错误  
- [ ] 用户 A 无法 `GET` 用户 B 的 Skill（404）

### 8.2 非功能

- [ ] 蒸馏 HTTP 请求立即返回，不阻塞 5 分钟  
- [ ] 单次聊天 skill 注入 token 估算 ≤ 3200  
- [ ] 同用户第二个 distill 在第一个 RUNNING 时返回 409  

### 8.3 建议人工测试用例

| 人物 | 测试问题 | 期望 |
|------|----------|------|
| 鲁迅 | 「你怎么看白话文？」 | 立场清晰，用语偏时代感 |
| 鲁迅 | 「你是谁？」 | 自我介绍，非现代网红腔 |
| 任意 | 解绑后再问 | 不再强行鲁迅口吻 |

---

## 9. 风险与 Phase 2

| 风险 | 缓解 |
|------|------|
| 假扮真人 | system 固定【扮演须知】+ UI disclaimer |
| Skill 超 token | builder 内截断 section |
| 蒸馏 JSON 失败 | Pass-2 重试 1 次；FAILED 展示 errorMessage |
| API 成本 | 单用户单 RUNNING job |

**Phase 2（不在本版）**：`fullContent` 分块 → pgvector → SkillContextBuilder 增加 vector top-k。

---

## 10. 分步实现指南（核心）

> 以下每一步：**目标 → 改哪些文件 → 具体做什么 → 如何自测**。  
> 请严格按顺序执行；后一步依赖前一步。

---

### 步骤 1：数据库 Schema 与迁移

**目标**：数据库能存储 PersonSkill、DistillJob，AiRole 能绑定 Skill。

**修改文件**：

- `backend/prisma/schema.prisma`（见 [§3](#3-数据模型完整-prisma)）

**具体操作**：

1. 添加枚举 `PersonSkillStatus`、`DistillJobStatus`  
2. 添加 model `PersonSkill`、`PersonSkillDistillJob`  
3. 给 `User` 增加 relation  
4. 给 `AiRole` 增加 `personSkillId` 可选外键  
5. 运行 `npx prisma migrate dev --name person_skill`  
6. 运行 `npx prisma generate`

**自测**：

- Prisma Studio 能看到新表  
- 现有 AiRole 数据不受影响，`person_skill_id` 为 NULL

---

### 步骤 2：PersonSkill 类型与校验

**目标**：后端有统一的 sections JSON 类型与校验函数。

**新建文件**：

- `backend/src/person-skills/person-skill.types.ts`  
- `backend/src/person-skills/person-skill.validation.ts`

**具体实现**：

- 导出 `PersonSkillSection`、`PersonSkillSectionsDoc`、`PersonSkillMeta`  
- 实现 `validateSectionsJson(input: unknown): PersonSkillSectionsDoc`  
- 实现 `parsePass2Response(text: string): { summary: string; sections: PersonSkillSectionsDoc }`（内调 JSON.parse + validate）

**自测**：

- 对 [§3.2](#32-sectionsjson-固定-schematypescript-类型) 示例 JSON 校验通过  
- 缺 id、空 content 时 throw 明确错误

---

### 步骤 3：PersonSkills 模块骨架

**目标**：注册 NestJS 模块，具备 CRUD 与 ownership 校验。

**新建文件**：

- `backend/src/person-skills/person-skills.module.ts`  
- `backend/src/person-skills/person-skills.service.ts`  
- `backend/src/person-skills/person-skills.controller.ts`  
- `backend/src/person-skills/dto/distill.dto.ts`  
- `backend/src/person-skills/dto/person-skill.dto.ts`

**修改文件**：

- `backend/src/app.module.ts` → imports 增加 `PersonSkillsModule`

**PersonSkillsService 方法**：

```typescript
list(userId: string)
getOwned(userId: string, id: string)  // 否则 NotFoundException
remove(userId: string, id: string)    // 检查 boundRoleCount
createFromDistill(userId, data)       // worker 调用
```

**PersonSkillsController 先实现**：

- `GET /person-skills`  
- `GET /person-skills/:id`  
- `DELETE /person-skills/:id`

**自测**：

- 启动后端无报错  
- 空列表 `GET /person-skills` 返回 `[]`（带 JWT）

---

### 步骤 4：huashu-nvwa Prompt 与非流式 LLM 调用

**目标**：能单次调用 LLM 拿到完整文本。

**新建文件**：

- `backend/src/person-skills/prompts/huashu-nvwa.ts`（`buildPass1Messages`、`buildPass2Messages`）  
- `backend/src/person-skills/distill-llm.client.ts`

**修改文件**（二选一）：

- 在 `backend/src/adapters/ai-stream.service.ts` 增加 `complete()` 方法；或  
- `distill-llm.client.ts` 内复制 fetch + adapter 逻辑，非流式读 body

**DistillLlmClient**：

```typescript
async complete(userId: string, providerId: string, modelId: string, messages: ChatMessage[]): Promise<string>
```

从 `ModelProvidersService` 取 provider，解密 apiKey，调用 `getAdapter(OPENAI_COMPATIBLE).buildRequest`。

**自测**：

- 写临时 script 或 e2e：对「测试人物」跑 Pass-1，返回 Markdown 长度 > 500

---

### 步骤 5：DistillJobWorker 与 distill API

**目标**：异步蒸馏完整跑通。

**新建文件**：

- `backend/src/person-skills/distill-job.service.ts`（创建 job、查 job、并发限制）  
- `backend/src/person-skills/distill-job.worker.ts`

**PersonSkillsController 追加**：

- `POST /person-skills/distill`  
- `GET /person-skills/jobs/:jobId`

**Worker 逻辑**：完整实现 [§5.4](#54-distilljobworker-状态机)。

**完成后**：

- 更新 job `personSkillId`  
- 若 `targetRoleId`：`prisma.aiRole.update({ personSkillId })`

**自测**：

- Postman：`POST /distill` → 轮询 job → DONE → `GET /person-skills/:id` 有数据  
- 连续发两个 distill，第二个返回 409

---

### 步骤 6：AiRole 绑定 API 与列表扩展

**目标**：角色可绑定/解绑 Skill，列表展示 preview。

**修改文件**：

- `backend/src/ai-roles/ai-roles.controller.ts` → `PATCH :id/person-skill`  
- `backend/src/ai-roles/dto/ai-role.dto.ts` → `BindPersonSkillDto`  
- `backend/src/ai-roles/ai-roles.service.ts` → `bindPersonSkill()`、`toView()` 含 preview；`list/create/update` 的 include `personSkill`

**自测**：

- `PATCH` bind 后 `GET /ai-roles` 返回 `personSkillPreview`  
- bind 不存在的 skillId → 404

---

### 步骤 7：SkillContextBuilder

**目标**：给定 skill + 用户消息，输出可注入 system 的字符串。

**新建文件**：

- `backend/src/person-skills/skill-context.builder.ts`

**导出**：

- `SkillContextBuilder`（`@Injectable()`）  
- 常量 `SKILL_TOKEN_BUDGET = 3000`  
- 复用与 `messages.service.ts` 相同的 `estimateTokens`（抽到 `backend/src/common/token.util.ts` 或复制）

**自测**：

- 单元测试：消息含「你是谁」→ pick 含 identity  
- 无关键词 → 默认 speech_style + boundaries  
- 超长 section → 截断后 tokens ≤ budget

---

### 步骤 8：接入聊天链路

**目标**：群聊 @ AI 角色时使用 Skill。

**修改文件**：

- `backend/src/rooms/messages.service.ts`（`roleSkillContext` 参数与拼接）  
- `backend/src/chat/chat.service.ts`（加载 personSkill、调用 builder）  
- `backend/src/chat/chat.module.ts` → imports `PersonSkillsModule`  
- `backend/src/rooms/rooms.module.ts`（若 messages 需注入 builder，按 Nest 依赖调整）

**注意**：

- `ChatModule` 需能注入 `SkillContextBuilder`  
- `personSkill.status !== 'ACTIVE'` 时不注入

**自测**：

- 绑定鲁迅 Skill 的角色进群，发「你好」→ 后端日志或 DB 无报错，回复口吻变化  
- 解绑后回复恢复

---

### 步骤 9：前端 API 与类型

**目标**：前端能调 distill / job / bind。

**修改文件**：

- `frontend/src/lib/types.ts`（见 [§7.3](#73-修改-frontendsrclibtypests)）  
- `frontend/src/lib/api.ts`（见 [§7.4](#74-修改-frontendsrclibapits)）

**自测**：

- 浏览器 Network 面板可调通各接口

---

### 步骤 10：PersonSkillDistillPanel 组件

**目标**：独立 UI 组件完成蒸馏与预览。

**新建文件**：

- `frontend/src/components/PersonSkillDistillPanel.tsx`

**实现**（见 [§7.1](#71-新增组件-personskilldistillpanel)）：

- 轮询 job  
- 错误态展示 `errorMessage`  
- 查看完整 Skill 用 Modal

**自测**：

- Storybook 或直接在设置里：蒸馏 → 进度 → 预览

---

### 步骤 11：接入 AppSettingsModal

**目标**：角色编辑抽屉中可见「高级 · 名人蒸馏」。

**修改文件**：

- `frontend/src/components/AppSettingsModal.tsx`

**具体操作**：

1. 引入 `PersonSkillDistillPanel`  
2. `EMPTY_ROLE_FORM` / `roleForm` 增加 `personSkillId`  
3. `startEditRole` 填充 `personSkillId`  
4. 列表卡片 badge  
5. **新建角色**：保存成功拿到 `id` 后才允许 distill 带 `targetRoleId`（或保存时一并 bind）

**自测**：

- 完整 UI 路径：设置 → AI 角色 → 编辑 → 蒸馏 → 保存 → 进群 @ 测试

---

### 步骤 12：端到端验收与文档同步

**目标**：满足 [§8 验收标准](#8-验收标准)。

**操作**：

1. 跑通 [§8.3](#83-建议人工测试用例) 用例  
2. 检查 token：临时 log `estimateTokens(roleSkillContext)`  
3. 更新本文档版本号（若有偏差）

**完成标志**：§8.1 全部 checkbox 可勾选。

---

## 11. 附录

### A. 模块依赖关系

```
AppModule
├── PersonSkillsModule
│   ├── PersonSkillsService
│   ├── DistillJobService
│   ├── DistillJobWorker
│   ├── DistillLlmClient
│   └── SkillContextBuilder
├── AiRolesModule (bind API)
└── ChatModule
    └── imports PersonSkillsModule → SkillContextBuilder
```

### B. buildContext 完整 system 示例

```
你是 鲁迅，正在与用户进行群聊。请直接回应，不要重复用户的问题。

【角色描述】
（若用户填了 description）

【人物核心设定】
（summaryContent）

【补充细节 · 语言风格】
（…）

【补充细节 · 禁忌与边界】
（…）

【扮演须知】
你正在 AI 扮演「鲁迅」，非本人真实发言。…

【协作指引】
（专家群等 extraSystemPrompt，若有）
```

### C. 环境变量

```env
PERSON_SKILL_JOB_TIMEOUT_MS=300000
# 可选：强制蒸馏使用指定模型
# PERSON_SKILL_DISTILL_PROVIDER_ID=
# PERSON_SKILL_DISTILL_MODEL_ID=
```

### D. 现有代码索引

| 文件 | 说明 |
|------|------|
| `backend/prisma/schema.prisma` L228-248 | 当前 AiRole |
| `backend/src/ai-roles/ai-roles.service.ts` | toView、CRUD |
| `backend/src/chat/chat.service.ts` L305-384 | AI_ROLE 分支 |
| `backend/src/rooms/messages.service.ts` L11-21 | token 估算 |
| `backend/src/rooms/messages.service.ts` L104-162 | buildContext |
| `frontend/src/components/AppSettingsModal.tsx` L802-920 | 角色抽屉 |
| `frontend/src/lib/api.ts` L169-190 | AiRoleApi |

### E. 变更记录

| 版本 | 日期 | 说明 |
|------|------|------|
| v1.0 | 2026-06-14 | 初稿 |
| v1.1 | 2026-06-14 | 去掉排期；改为 12 步实现指南；补充 API/类型/算法细节 |
