# 数据库设计说明

> 对应 `agent.md` 第 8 章数据模型，schema 源文件：`backend/prisma/schema.prisma`
> 数据库：PostgreSQL 16，ORM：Prisma

## 1 表清单（10 张）

| 表名 | 实体 | 说明 |
| ---- | ---- | ---- |
| `users` | User | 普通用户 / 管理员（`role` 区分） |
| `plans` | Plan | 会员套餐定义，固定 3 档（free / standard / pro），后台可改价格与额度 |
| `subscriptions` | Subscription | 用户订阅记录，含 Stripe 关联字段 |
| `quotas` | Quota | 当月剩余额度（User 1:1），每月 1 号 0 点重置 |
| `platform_models` | PlatformModel | 平台预设模型，Key 为 AES-256-GCM 密文 |
| `private_models` | PrivateModel | 用户私有模型，仅本人可见 |
| `chat_rooms` | ChatRoom | 聊天室 |
| `room_members` | RoomMember | 房间成员（本人 + 平台 AI + 私有 AI） |
| `messages` | Message | 聊天消息，每房间保留最近 500 条 |
| `usage_logs` | UsageLog | 调用与扣费日志（扣费状态机载体） |

## 2 ER 关系

```
User ──1:1── Quota
User ──1:N── Subscription ──N:1── Plan
User ──1:N── PrivateModel
User ──1:N── ChatRoom ──1:N── RoomMember
                       └─1:N── Message
User ──1:N── UsageLog ──N:1── PlatformModel（可空，私有模型调用无 FK）
```

## 3 关键设计决策

### 3.1 套餐与额度

- 价格以**美分（Int）**存储，避免浮点误差；`yearlyPriceCents` 为年付折后的「每月」价。
- `Plan` 单独建表而非硬编码，满足「后台可修改每档价格、折扣、次数上限」。
- `Quota.resetAt` 记录下次重置时间，cron 每月 1 号按当前生效套餐额度重置。

### 3.2 扣费防漏洞（对应 agent.md 第 11 章）

- `usage_logs.request_id` 唯一索引 → **幂等**，同一请求只扣一次。
- 扣减用条件 UPDATE 保证**原子性**：
  `UPDATE quotas SET normal_remaining = normal_remaining - 1 WHERE user_id = ? AND normal_remaining > 0`，影响行数为 0 则拒绝调用。
- 状态机：请求开始先建 `UsageLog(deducted=false)` → stream 成功结束 → 事务内扣 Quota 并置 `deducted=true`；失败 / 取消则 `success=false` 不扣减。
- 私有模型调用 `deducted` 恒为 false，`tier` 与 `platform_model_id` 为空。

### 3.3 @ 提及与重名约束（对应 agent.md 第 12 章）

- `room_members` 上 `@@unique([roomId, displayName])` → 数据库层兜底「同一房间禁止重名 AI」。
- `@@unique([roomId, memberType, memberId])` → 同一成员不可重复加入。
- `displayName` 是加入时的快照，@ 匹配（大小写不敏感）在业务层做。

### 3.4 消息快照

- `messages.sender_name` 冗余存发送方展示名：AI 被改名或移出房间后，历史气泡标注不受影响。
- 索引 `(room_id, created_at)` 支撑「取最近 20 条上下文」和「超 500 条删最旧」两个高频查询。

### 3.5 密钥安全（对应 agent.md 第 9 章）

- 平台模型与私有模型的 API Key 均以 AES-256-GCM 密文入库（`encrypted_api_key`），主密钥来自环境变量 `ENCRYPTION_KEY`。
- API 层只返回脱敏 Key（如 `sk-****abcd`），数据库不存明文。

### 3.6 订阅与 Stripe

- `subscriptions.stripe_session_id` 唯一索引 → Webhook `checkout.session.completed` 重复回调幂等。
- `expiresAt` 建索引，供「到期降级为免费版」的定时扫描使用。
- `MOCK_PAYMENT=true` 模式下 Stripe 字段为空。

## 4 枚举

| 枚举 | 取值 | 用途 |
| ---- | ---- | ---- |
| `UserRole` | USER / ADMIN | 角色权限 |
| `SubscriptionStatus` | ACTIVE / EXPIRED / CANCELED | 订阅状态 |
| `BillingCycle` | MONTHLY / YEARLY | 计费周期 |
| `ModelTier` | NORMAL / ADVANCED | 普通 / 高级模型，决定扣哪种额度 |
| `ProviderType` | OPENAI_COMPATIBLE / ANTHROPIC / CUSTOM_TEMPLATE | Model Adapter 类型 |
| `MemberType` | USER / PLATFORM_AI / PRIVATE_AI | 房间成员、消息发送方、调用日志模型类型共用 |

## 5 种子数据

`backend/prisma/seed.ts` 写入：

- 3 档套餐：免费版（$0，40 普通 + 2 高级）、标准版（$9.99 / 年付 $5.94，5000 + 400）、专业版（$24.80 / 年付 $9.92，15000 + 1800）
- 管理员：`admin@ai-square.local` / `Admin@123456`
- 测试用户：`test@ai-square.local` / `Test@123456`
- 两个账号均初始化免费版 Quota
