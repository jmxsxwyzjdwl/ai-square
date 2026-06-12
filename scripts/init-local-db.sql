-- 本地 PostgreSQL 初始化（无需 Docker）
-- 执行：psql -U postgres -f scripts/init-local-db.sql
-- 若用户/库已存在，可忽略报错继续。

CREATE USER aisquare WITH PASSWORD 'aisquare';
CREATE DATABASE ai_square OWNER aisquare;
GRANT ALL PRIVILEGES ON DATABASE ai_square TO aisquare;
