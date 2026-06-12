# 1 项目整体目标

做一个网页版 AI 聚合聊天平台，核心两点：

- 模型分两类：平台预设模型（必须开通会员才能调用，按月分配调用次数）、用户自有 API 模型（用户自己填 Key，永久免费，不计平台次数）
- 聊天不是一对一单聊，是群聊聊天室模式，一个房间可拉入多个 AI，支持 @指定 AI 单独回复、批量 @全部 AI 共同发言，支持多 AI 互相对话、联机文字游戏

# 2 角色定义

- **管理员**：登录后台，新增 / 编辑 / 禁用平台预设大模型、配置会员套餐、查看调用统计
- **普通用户**：注册登录网页前端，创建聊天室、添加 AI、发消息 @AI 对话、管理自己的私有模型、开通会员

# 3 管理后台 MVP 需求（仅 3 个核心页面）

## 3.1 会员套餐配置页（固定 3 套，可编辑）

复刻截图三档套餐，仅保留和聊天室相关额度，剔除画图 / 视频等无关项：

| 套餐   | 月付原价 | 年付优惠价           | 每月普通预设模型调用次数 | 每月高级预设模型调用次数 |
| ------ | -------- | -------------------- | ------------------------ | ------------------------ |
| 免费版 | $0       | $0                   | 40 次                    | 2 次                     |
| 标准版 | $9.99    | $5.94（立减 40%）    | 5000 次                  | 400 次                   |
| 专业版 | $24.80   | $9.92（立减 60%）    | 15000 次                 | 1800 次                  |

**规则：**

- 自然月 1 号 0 点自动重置所有用户当月剩余调用次数
- 后台可修改每一档套餐价格、折扣、次数上限
- 套餐标记：普通模型 / 高级模型，用于扣次数区分

## 3.2 平台预设模型管理页

管理员表单录入模型，填入字段：

- 展示名称（GPT-5.5、Claude Haiku 4.5 等前端显示名）
- 模型唯一标识（后端路由用）
- Provider 类型（`openai-compatible` / `anthropic` / `custom-template`）
- API 请求地址、请求头模板、请求体模板（custom-template 时使用）
- 平台统一托管的 API Key（AES-256-GCM 加密存储，前端不可见）
- 分类：普通模型 / 高级模型（绑定套餐次数）
- 模型图标、排序权重、启用 / 禁用开关

**操作功能：** 新增、编辑、禁用、删除；禁用后前端用户无法选择该模型。

## 3.3 用户 & 调用日志页

- **用户列表：** 展示用户名、当前套餐、套餐到期时间、剩余普通 / 高级模型次数
- **调用日志：** 每条记录：用户 ID、调用时间、模型名称、扣减次数、调用是否成功
- 仅做查询，无复杂统计导出

# 4 用户前端 MVP 需求

## 4.1 侧边导航（仅保留 2 个入口）

- AI 聊天室（首页默认进入）
- 个人中心（套餐订阅、私有模型管理）

## 4.2 模型管理两大入口（核心权限隔离）

### 入口 A：平台预设模型

- **免费用户：** 可使用平台预设模型，每月享有 40 次普通 + 2 次高级额度；额度用完后置灰并弹窗引导升级套餐
- **付费会员：** 可勾选加入聊天室，调用一次就扣对应类型 1 次额度
- 实时展示当月剩余可用次数，次数耗尽无法继续调用预设模型

### 入口 B：我的私有模型（用户自建）

用户自助填写表单新增自有模型，字段：

- 自定义模型昵称、API Base 地址、自己的 API Key、模型 ID、是否启用

**功能：** 增、删、改、查看（Key 脱敏隐藏）

**硬性规则：**

- 调用私有模型不消耗平台任何会员次数，不走平台托管密钥
- 平台仅做接口转发，token、费用全部由用户自己承担
- 用户私有模型仅自己可见，其他用户无法调用

## 4.3 聊天室核心功能（MVP 重中之重）

### 4.3.1 房间结构

- 用户可新建多个独立聊天室，每个房间互不干扰
- 单个房间支持同时加入「N 个平台预设 AI + N 个用户私有 AI」（MVP 上限：每房间最多 10 个 AI）
- 房间顶部成员列表：显示本人 + 所有已加入 AI 头像，可随时移除某个 AI、新增 AI

### 4.3.2 @提及交互规则（输入框支持智能联想）

输入框输入 `@`，自动下拉展示当前房间内所有 AI 名称，一键插入 `@` 标记，三种指令规则：

1. **`@AI名称 你的问题`**：仅被 @ 的这一个 AI 单独回复，单独气泡展示
   - 若该 AI 是平台预设模型：扣 1 次对应类型额度
2. **`@全部AI 你的问题`**：房间内所有 AI 依次轮流独立回复，每个 AI 单独气泡
   - 每一个回复的 AI 各自扣 1 次对应类型额度
   - 发送前弹窗二次确认，展示「将调用 N 个 AI，预计扣减 N 次额度」
3. **链式对话**：`@GPT 反驳上一条 Claude 的观点`，指定 AI 点评另一个 AI 输出内容

**未 @ 任何 AI 时：** 不触发 AI 回复，前端提示「请 @ 至少一个 AI」

### 4.3.3 消息展示规则

- 聊天气泡左侧标注发送方：【我】、【GPT-5.5】、【Claude Haiku】
- 多 AI 并发回复排队流式输出，不互相覆盖
- 历史消息保存在对应房间内，每房间保留最近 **500 条**（MVP 固定值，超出自动删除最旧记录）

### 4.3.4 游戏场景兼容（无需额外开发逻辑，现有 @ 能力原生支持）

用户仅靠输入指令就能和多个 AI 玩文字游戏，示例：

- `@全部AI 我们一局狼人杀，自动分配身份，轮流发言`
- `@Claude 扮演法官，@GPT 扮演凶手，我们玩剧本杀`

无需新增任何代码，`@` 体系天然支撑多 AI 联机互动。

## 4.4 额度扣费硬性逻辑（不能出现漏洞）

- 用户主动终止流式回复、AI 接口报错：**不扣减次数**
- 完整接收 AI 全部回复内容：**一次性扣减 1 次**对应模型类型额度
- 私有模型全程无任何扣费逻辑，无次数上限
- 月度额度用完后，再次调用预设模型弹窗引导升级套餐

## 4.5 订阅套餐弹窗

- 三栏卡片并排：免费版、标准版、专业版
- 原价划横线，展示年付折扣价，勾选年付自动展示优惠金额
- 付费成功后立即更新用户套餐、剩余调用次数，即时生效
- MVP 支付渠道：**Stripe Checkout**（国际）；本地演示可切换「模拟支付」模式跳过真实扣款

# 5 接口规范极简约定（AI 开发直接沿用）

- 所有平台预设模型统一封装 **Model Adapter** 工厂，新增模型不用改后端代码，后台配置即可接入
- 用户私有模型请求做中转代理，请求源 IP、密钥全部隔离，平台不留存完整明文 Key
- 聊天室消息支持 SSE 流式返回打字效果（单 SSE 连接，多 `event` 区分不同 AI 的 stream）
- `@` 解析逻辑：前端识别标记并提交结构化 payload，后端拆分请求对应不同 AI 并行调用

**Model Adapter 接口约定：**

```typescript
interface ModelProvider {
  id: string;
  buildRequest(messages, config): RequestInit;
  parseStream(chunk): string;
  isComplete(chunk): boolean;
}
```

内置 Provider：`openai-compatible` | `anthropic` | `custom-template`

# 6 MVP 排除清单（明确告诉 AI 不用做）

以下功能全部暂缓开发，一行代码都不用写：

- AI 画图、AI 视频、AI 占卜、AI 恋爱、文档总结、PDF 解析、表格处理
- 积分体系、邀请好友、优惠券、分销、多端适配（只做 PC 网页端）
- 私聊、用户之间好友系统、AI 角色预设、模板话术库
- 数据大盘、复杂导出、多语言、深色模式美化（基础 UI 能用即可）
- Vibe Coding、Skill 插件、MCP 扩展、代码工程化辅助能力

# 7 交付要求（写给 AI 开发者）

- 前后端分离完整可运行代码，附带启动说明
- 后台管理员账号、测试用户账号预设好
- 可本地部署，前端访问即可完整走完：注册登录 → 新建聊天室 → 添加预设 / 私有 AI → @ 对话 → 会员扣费全套闭环
- 代码注释清晰，模块拆分明确，后续可快速迭代新增其他附属功能

# 8 数据模型

## 8.1 核心实体

| 实体 | 主要字段 | 说明 |
| ---- | -------- | ---- |
| User | id, email, password_hash, role, created_at | 普通用户 / 管理员 |
| Subscription | user_id, plan_id, status, expires_at, billing_cycle | 当前生效套餐 |
| Quota | user_id, normal_remaining, advanced_remaining, reset_at | 当月剩余次数 |
| PlatformModel | id, display_name, provider_type, config, tier, enabled | 后台配置的预设模型 |
| PrivateModel | id, user_id, nickname, base_url, encrypted_key, model_id, enabled | 用户自有模型 |
| ChatRoom | id, user_id, name, created_at | 聊天室 |
| RoomMember | room_id, member_type, member_id | 成员：用户 / 平台 AI / 私有 AI |
| Message | id, room_id, sender_type, sender_id, content, created_at | 聊天消息 |
| UsageLog | id, user_id, model_id, request_id, success, deducted, created_at | 调用与扣费日志 |

## 8.2 实体关系

```
User ──1:1── Quota
User ──1:N── Subscription
User ──1:N── PrivateModel
User ──1:N── ChatRoom
ChatRoom ──1:N── RoomMember
ChatRoom ──1:N── Message
User ──1:N── UsageLog
PlatformModel ──1:N── UsageLog
```

# 9 认证与权限

- **注册登录：** 邮箱 + 密码（MVP）；JWT Access Token（15min）+ Refresh Token（7d）
- **角色：** `admin` / `user`，后台路由强制 admin 鉴权
- **Key 存储：**
  - 平台 API Key、用户私有 Key 均 AES-256-GCM 加密存库
  - 环境变量 `ENCRYPTION_KEY` 管理主密钥
  - API 仅返回脱敏 Key（如 `sk-****abcd`），永不返回明文
- **私有模型代理：** 仅允许调用者本人 user_id 匹配，禁止跨用户调用

# 10 支付与订阅

- **MVP 渠道：** Stripe Checkout + Webhook
- **Webhook 事件：** `checkout.session.completed` → 更新 Subscription + 重置 Quota
- **到期降级：** 订阅到期后自动降为免费版，Quota 重置为免费额度
- **年付 / 月付：** 用户切换计费周期时，按 Stripe  proration 规则处理（MVP 可简化为「下次续费生效」）
- **退款：** MVP 不处理，后台管理员可手动调整套餐
- **本地演示：** 环境变量 `MOCK_PAYMENT=true` 时跳过 Stripe，直接模拟开通

# 11 扣费细则（状态机）

## 11.1 扣费触发条件（须同时满足）

1. HTTP 200 且 stream 正常结束（收到 `[DONE]` 或 `finish_reason`）
2. 非用户主动 cancel
3. 非 timeout / 5xx 错误

## 11.2 扣费流程

```
请求开始 → 创建 UsageLog（deducted=false, request_id=uuid）
         → 调用 AI stream
         → stream 成功结束 → DB 事务：扣减 Quota + UsageLog.deducted=true
         → stream 失败/cancel → UsageLog.success=false，不扣减
```

## 11.3 防漏洞规则

- **幂等：** 同一 `request_id` 只扣一次，重复回调忽略
- **原子扣减：** `UPDATE quota SET normal_remaining = normal_remaining - 1 WHERE user_id=? AND normal_remaining > 0`，影响行数 0 则拒绝调用
- **in-flight 追踪：** Redis 记录进行中的 request_id，防止并发超扣
- **私有模型：** 全程跳过扣费逻辑，仅记录 UsageLog（deducted 恒为 false）

# 12 @ 解析规则补充

| 规则 | 约定 |
| ---- | ---- |
| 匹配方式 | 精确匹配房间内 AI 展示名称，大小写不敏感 |
| `@全部AI` | 固定关键字，匹配房间内所有已启用 AI |
| 重名处理 | 同一房间禁止添加展示名称相同的 AI，前端校验 + 后端拒绝 |
| 多 @ | 一条消息可 @ 多个 AI，各自独立回复 |
| 链式对话上下文 | 后端自动将被引用 AI 的**上一条回复**注入 system prompt，格式：`以下是 {AI名} 的上一条回复，请基于此回应：{content}` |
| 未 @ AI | 不触发任何 AI 调用，前端 inline 提示 |

# 13 上下文与 Token 策略

- 每次 AI 调用携带该房间**最近 20 条消息**作为上下文
- Token 上限：**8192 tokens**（含 system prompt），超出时从最早消息截断
- 平台模型与私有模型共用同一 context 构建逻辑
- system prompt 模板（MVP 固定）：`你是 {AI展示名}，正在与用户进行群聊。请直接回应，不要重复用户的问题。`

# 14 非功能需求

| 类别 | MVP 要求 |
| ---- | -------- |
| 并发 | 单用户同时最多 **3 路** AI stream |
| 平台模型限流 | 全站单模型 **60 req/min**（Redis 滑动窗口） |
| 私有模型代理限流 | 单用户 **30 req/min** |
| 超时 | 单次 AI 调用最长 **120s**，超时视为失败不扣费 |
| 错误码 | 401 未登录 / 403 额度不足 / 429 限流 / 502 上游 AI 失败 |
| 部署 | Docker Compose 一键本地启动（frontend + backend + postgres + redis） |

# 15 技术选型

## 15.1 推荐栈（全栈 TypeScript，小团队友好）

| 层级 | 选型 | 理由 |
| ---- | ---- | ---- |
| 前端 | Next.js 14 (App Router) + React | SSR 可选、生态成熟、API Routes 可同源 |
| UI | shadcn/ui + Tailwind | 后台表格、弹窗、侧边栏开发快 |
| 状态 | Zustand + TanStack Query | 聊天本地状态 + 服务端缓存 |
| 后端 | NestJS（独立服务）或 Next.js API Routes | 复杂业务用 Nest；同 repo 快速 MVP 用 Next API |
| 数据库 | PostgreSQL + Prisma | 关系型数据 + 类型安全迁移 |
| 缓存/队列 | Redis | Session、限流、in-flight 追踪 |
| 流式 | SSE（单连接多 event） | 比 WebSocket 简单，单向流够用 |
| 定时任务 | node-cron 或 BullMQ | 每月 1 号重置 Quota |
| 支付 | Stripe | 订阅 + Webhook |
| 部署 | Docker Compose 本地；生产 Vercel + Railway/Render | 本地一条命令跑通 |

## 15.2 备选栈（Python 后端）

- 后端：FastAPI + `StreamingResponse`（SSE）
- 任务：Celery + Redis
- 其余：PostgreSQL + React/Next 前端不变

## 15.3 架构示意

```
Frontend (Next.js)
  ├── @ 解析 + 多路 SSE 客户端
  └── 聊天 UI / 个人中心 / 订阅弹窗
        ↓
Backend API
  ├── @ 路由 / 并行调度
  ├── Model Adapter 工厂
  ├── 扣费服务（Quota + UsageLog）
  └── 私有模型代理
        ↓
PostgreSQL + Redis
```

# 16 实施优先级

| 阶段 | 周期 | 交付物 |
| ---- | ---- | ------ |
| Phase 1 | 2 周 | Auth + 房间 CRUD + 单 AI 单聊 + 私有模型代理 |
| Phase 2 | 2 周 | @ 解析 + 多 AI 并行 SSE + 消息持久化 |
| Phase 3 | 1–2 周 | 会员套餐 + 扣费状态机 + 管理后台 3 页 |
| Phase 4 | 1 周 | Stripe 集成 + 额度重置 cron + 全链路联调 |
