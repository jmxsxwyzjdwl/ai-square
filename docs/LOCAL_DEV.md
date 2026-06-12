# 本地开发启动（无需 Docker）

## 前置条件

| 依赖 | 版本 | 说明 |
| ---- | ---- | ---- |
| Node.js | 22+ | 运行前后端 |
| PostgreSQL | 16+ | **必须**，数据持久化 |
| Redis | 7+ | **可选**，不装则用内存替代 |

> Redis 可不安装：在 `backend/.env` 中设置 `REDIS_URL=memory://local` 即可本地开发（限流计数重启后清零）。

## 1. 安装 PostgreSQL（仅首次）

**Windows（winget）：**

```powershell
winget install PostgreSQL.PostgreSQL.16
```

安装完成后，用 pgAdmin 或 psql 创建数据库：

```powershell
# 进入 PostgreSQL 安装目录的 bin（路径按实际安装位置调整）
psql -U postgres -f scripts/init-local-db.sql
```

默认连接串（与 `backend/.env.example` 一致）：

```
postgresql://aisquare:aisquare@localhost:5432/ai_square?schema=public
```

若使用其他用户名/密码，修改 `backend/.env` 中的 `DATABASE_URL` 即可。

## 2. 配置环境变量

```powershell
cd backend
copy .env.example .env   # 首次
```

推荐本地 `.env` 关键项：

```env
DATABASE_URL="postgresql://aisquare:aisquare@localhost:5432/ai_square?schema=public"
REDIS_URL="memory://local"
MOCK_PAYMENT=true
```

## 3. 安装依赖 + 建表 + 种子数据

在项目根目录：

```powershell
npm install
npm run setup
```

或分步：

```powershell
cd backend
npm install
npx prisma migrate deploy
npx prisma db seed
cd ../frontend
npm install
```

## 4. 启动前后端

**一条命令（根目录）：**

```powershell
npm run dev
```

**或分两个终端：**

```powershell
# 终端 1
cd backend
npm run start:dev

# 终端 2
cd frontend
npm run dev
```

## 访问地址

| 服务 | 地址 |
| ---- | ---- |
| 前端 | http://localhost:3000 |
| 后端 API | http://localhost:3001/api |
| 健康检查 | http://localhost:3001/api/health |

## 预设账号

| 角色 | 邮箱 | 密码 |
| ---- | ---- | ---- |
| 管理员 | admin@ai-square.local | Admin@123456 |
| 测试用户 | test@ai-square.local | Test@123456 |

## 可选：安装真实 Redis

若需要与生产一致的限流行为，可本地安装 Redis 后把 `.env` 改回：

```env
REDIS_URL="redis://localhost:6379"
```

Windows 可用 [Memurai](https://www.memurai.com/) 或 WSL 中的 Redis。

## Docker 启动（可选）

若已安装 Docker Desktop，仍可使用：

```powershell
docker compose up --build
```

详见根目录 [README.md](../README.md)。
