# AI Square — AI 聚合群聊平台



网页版 AI 聚合聊天平台：群聊室模式，一个房间可拉入多个 AI，支持 `@指定AI` / `@全部AI` 对话。需求详见 [agent.md](./agent.md)。



## 快速启动（推荐：无需 Docker）

sk-qXsLHNGNnNo1GEfcYaQuBeuatBh82RmqRLZgsDXrprAhUWFb

前置：**Node.js 22+**、**PostgreSQL 16+**（本机安装即可）



详细步骤见 **[docs/LOCAL_DEV.md](./docs/LOCAL_DEV.md)**。



```powershell

# 1. 初始化数据库（仅首次，需 psql）

psql -U postgres -f scripts/init-local-db.sql



# 2. 配置 backend/.env（首次）

cd backend

copy .env.example .env



# 3. 安装依赖 + 建表 + 种子数据

cd ..

npm install

npm run setup



# 4. 同时启动前后端

npm run dev

```



访问：



- 前端：http://localhost:3000

- 后端健康检查：http://localhost:3001/api/health



> **Redis 可选**：默认 `REDIS_URL=memory://local`，无需安装 Redis。生产环境请改用真实 Redis。



## Docker 启动（可选）



若已安装 Docker Desktop：



```bash

docker compose up --build

```



## 当前进度



- ✅ 数据库设计（10 张表，见 [docs/DATABASE.md](./docs/DATABASE.md)）

- ✅ 后端完整 MVP：Auth、聊天室、@ 解析、多 AI SSE、扣费、管理后台

- ✅ 前端完整 MVP：登录、聊天室、个人中心、管理后台

- ✅ 本地开发：Node + PostgreSQL，Redis 可内存替代



## 目录结构



```

ai-square/

├── package.json          # 根目录 npm run dev / setup

├── scripts/              # 本地 DB 初始化 SQL

├── docs/LOCAL_DEV.md     # 无 Docker 开发指南

├── docker-compose.yml    # 可选 Docker 编排

├── frontend/             # Next.js 前端

└── backend/              # NestJS 后端

```



## 预设账号（种子数据）


sk-IP2ly5ONjm79tsQPRZrMz6HzYRTLs7GwtrmtixhXbL5gkM7K
| 角色 | 邮箱 | 密码 |

| ---- | ---- | ---- |

| 管理员 | admin@ai-square.local | Admin@123456 |

| 测试用户 | test@ai-square.local | Test@123456 |



## 常用页面



- `/login` — 登录

- `/chat` — AI 聊天室

- `/profile` — 个人中心、订阅、私有模型

- `/admin` — 管理后台（管理员）



## 常用命令



| 命令 | 作用 |

| ---- | ---- |

| `npm run dev` | 根目录同时启动前后端 |

| `npm run setup` | 安装依赖 + 迁移 + 种子数据 |

| `cd backend && npm run start:dev` | 仅启动后端 |

| `cd frontend && npm run dev` | 仅启动前端 |



## 环境变量



见 `backend/.env.example`：



- `DATABASE_URL` — PostgreSQL 连接（必填）

- `REDIS_URL` — `memory://local` 或 `redis://localhost:6379`

- `ENCRYPTION_KEY` — 64 位 hex，加密模型 API Key

- `MOCK_PAYMENT=true` — 本地模拟订阅开通



## 注意事项



- 平台/私有模型调用需配置可用 API Key。

- `ENCRYPTION_KEY` 更换后旧 Key 无法解密。

- 生产部署请使用真实 Redis，勿用 `memory://local`。


