# Docker 容器化部署 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用 Docker Compose 三服务（MySQL + FastAPI + Nginx 前端）一键部署 DeepSeek 聊天页面，并完成端到端冒烟验证。

**Architecture:** 根 `docker-compose.yml` 编排 `db`（mysql:8.0 + 命名卷）、`backend`（python:3.13-slim，启动时执行 `alembic upgrade head` 后运行 uvicorn）、`web`（Node 构建前端 → nginx:stable-alpine 托管静态并反代 `/api`）。只发布 `web` 端口（默认 `8080`），同站部署；所有密钥由根目录 `.env` 运行时注入，不进入镜像。

**Tech Stack:** Docker 29.10.2、Docker Compose v5.8.1、Python 3.13、FastAPI/uvicorn、MySQL 8.0、Node 24、Vite、Nginx。

**Spec:** `docs/superpowers/specs/2026-12-23-docker-deploy-design.md`

## Global Constraints

- 不改动任何业务代码、接口、数据库模型、前端交互；不改动本地开发流程（`5173` + `8000` + 本机 MySQL）。
- 只对外暴露 `web` 一个端口；`db`、`backend` 不映射宿主机端口。
- 镜像/仓库中不得出现真实 `.env`、`JWT_SECRET_KEY`、`DEEPSEEK_API_KEY`、数据库密码；根 `.env` 被 `.gitignore` 忽略，`.env.example` 只用占位符与空值。
- 同站部署：前端构建不设 `VITE_API_BASE_URL`（默认同源 `/api`）；`FRONTEND_ORIGINS` 默认同时包含 `http://localhost:8080,http://127.0.0.1:8080`。
- Nginx 代理 `/api/` 必须关闭缓冲（`proxy_buffering off; proxy_cache off;`）并放长读超时，保证 SSE 正常。
- 前端 SPA 路由（`/login`、`/register`、`/chat`）直接访问/刷新须回退到 `index.html`。
- 迁移在 `backend` 容器启动时自动执行 `alembic upgrade head`，失败则容器启动失败。
- 固定基础镜像标签：`python:3.13-slim`、`node:24-alpine`、`nginx:stable-alpine`、`mysql:8.0`。
- GitFlow：在 `feature/docker-deploy` 分支开发，提交格式 `<type>(<scope>): <中文摘要>` 并附 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。

## Review Focus

- 浏览器用 `http://127.0.0.1:8080` 访问时的 POST Origin 被拒（默认 `FRONTEND_ORIGINS` 同时含 localhost 与 127.0.0.1）——冒烟需覆盖两种 Origin 或至少验证配置。
- 修改 `APP_PORT` 后未同步 `FRONTEND_ORIGINS` 导致 POST 403 `FORBIDDEN_ORIGIN`——文档明确提示。
- `MYSQL_PASSWORD` 含 `@`/`:`/`/` 等 URL 保留字符破坏 `DATABASE_URL`——示例与文档要求使用 URL 安全字符。
- `backend` 在 MySQL 未就绪时启动导致 `alembic` 连接失败——由 `db` healthcheck + `depends_on: service_healthy` 保证。
- SSE 经 Nginx 被缓冲或长连接超时——Nginx 配置关闭缓冲并放长超时；冒烟验证 `/api/chat` 逐帧输出并返回 `done`。
- 直接访问/刷新 `/login` 等前端路由返回 404——`try_files ... /index.html` 回退并冒烟验证。
- `.env` 或密钥被复制进镜像——`.dockerignore` 排除 + 构建后检查镜像内不存在 `.env`。

---

### Task 1: 文档与后端镜像

**Files:**
- Create: `backend/Dockerfile`
- Create: `backend/.dockerignore`
- Create: `backend/docker-entrypoint.sh`
- Create: `docs/superpowers/specs/2026-12-23-docker-deploy-design.md`（已写）
- Create: `docs/superpowers/plans/2026-12-23-docker-deploy-plan.md`（本文件）

**Interfaces:**
- Produces: 镜像 `deepseek-chat-backend:test`，监听容器内 `8000`，入口 `sh /app/docker-entrypoint.sh`（先 `alembic upgrade head` 再 `exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips "*"`），以非 root 用户 `app` 运行。

- [ ] **Step 1: 提交设计文档与计划**

```bash
git add docs/superpowers/specs/2026-12-23-docker-deploy-design.md docs/superpowers/plans/2026-12-23-docker-deploy-plan.md
git commit -m "docs: 添加 Docker 容器化部署设计与实现计划"
```

- [ ] **Step 2: 写 `backend/Dockerfile`**

要求：`FROM python:3.13-slim`；`ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1`；`WORKDIR /app`；`RUN useradd --create-home --uid 10001 app`；先 `COPY requirements.txt ./` 再 `RUN pip install --no-cache-dir -r requirements.txt`；再 `COPY app ./app`、`COPY alembic ./alembic`、`COPY alembic.ini ./alembic.ini`、`COPY docker-entrypoint.sh ./docker-entrypoint.sh`；`USER app`；`EXPOSE 8000`；`ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]`。不复制 `tests/`、`.venv/`、`.env`。

- [ ] **Step 3: 写 `backend/docker-entrypoint.sh`**

```sh
#!/bin/sh
set -e
alembic upgrade head
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips "*"
```

- [ ] **Step 4: 写 `backend/.dockerignore`**

排除：`.venv/`、`__pycache__/`、`*.py[cod]`、`.pytest_cache/`、`.env`、`.env.*`、`tests/`、`.coverage`、`htmlcov/`、`*.db`、`*.sqlite3`、`*.log`。保留 `docker-entrypoint.sh`、`alembic.ini`、`alembic/`、`app/`、`requirements.txt`。

- [ ] **Step 5: 构建镜像验证**

Run: `docker build -t deepseek-chat-backend:test ./backend`
Expected: 构建成功（exit 0）。

- [ ] **Step 6: 提交**

```bash
git add backend/Dockerfile backend/.dockerignore backend/docker-entrypoint.sh
git commit -m "build(backend): 添加后端 Docker 镜像与启动入口"
```

---

### Task 2: 前端多阶段镜像与 Nginx

**Files:**
- Create: `frontend/Dockerfile`
- Create: `frontend/nginx.conf`
- Create: `frontend/.dockerignore`

**Interfaces:**
- Produces: 镜像 `deepseek-chat-frontend:test`，监听容器内 `80`；Nginx 以 `/usr/share/nginx/html` 提供 SPA，静态 `/assets/` 长缓存，`/api/` 反代到 `http://backend:8000`（保留 `/api` 前缀、关闭缓冲、读超时 3600s）。

- [ ] **Step 1: 写 `frontend/Dockerfile`**

```dockerfile
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:stable-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

- [ ] **Step 2: 写 `frontend/nginx.conf`**

要求：`listen 80; server_name _; root /usr/share/nginx/html; index index.html;`；`gzip on;`（文本类阈值 1024）；`location /api/` 配置 `proxy_pass http://backend:8000;`（不带尾斜杠）、`proxy_http_version 1.1`、`proxy_set_header Host $host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`、`Connection ""`、`proxy_buffering off`、`proxy_cache off`、`proxy_read_timeout 3600s`、`proxy_send_timeout 3600s`；`location /assets/` 设置 `expires 1y; add_header Cache-Control "public, immutable"; try_files $uri =404;`；`location /` 使用 `try_files $uri $uri/ /index.html;`。

- [ ] **Step 3: 写 `frontend/.dockerignore`**

排除：`node_modules/`、`dist/`、`coverage/`、`.env`、`.env.*`、`*.local`、`*.log`、`Dockerfile`、`.dockerignore`。

- [ ] **Step 4: 构建镜像验证**

Run: `docker build -t deepseek-chat-frontend:test ./frontend`
Expected: 构建成功（exit 0）；`docker run --rm --entrypoint cat deepseek-chat-frontend:test /etc/nginx/conf.d/default.conf` 能看到 `/api/` 反代与 `proxy_buffering off`。

- [ ] **Step 5: 提交**

```bash
git add frontend/Dockerfile frontend/nginx.conf frontend/.dockerignore
git commit -m "build(frontend): 添加前端多阶段镜像与 Nginx 配置"
```

---

### Task 3: Compose 编排、根环境变量示例与 README

**Files:**
- Create: `docker-compose.yml`
- Create: `.env.example`
- Modify: `README.md`（新增 Docker 部署章节与部署说明）

**Interfaces:**
- Consumes: `./backend`、`./frontend` 构建上下文与两个镜像约定（Task 1、Task 2）。
- Produces: `docker compose up -d --build` 一键启动 `db` + `backend` + `web`，访问 `http://localhost:${APP_PORT:-8080}`。

- [ ] **Step 1: 写根目录 `.env.example`**

包含（键与默认值）：`APP_PORT=8080`、`MYSQL_ROOT_PASSWORD=change-me-root-password`、`MYSQL_DATABASE=deepseek_chat`、`MYSQL_USER=deepseek`、`MYSQL_PASSWORD=change-me-db-password`、`JWT_SECRET_KEY=change-me-to-a-long-random-string-at-least-32-chars`、`JWT_ALGORITHM=HS256`、`ACCESS_TOKEN_EXPIRE_MINUTES=10080`、`COOKIE_NAME=access_token`、`COOKIE_SECURE=false`、`FRONTEND_ORIGINS=http://localhost:8080,http://127.0.0.1:8080`、`DEEPSEEK_API_KEY=`、`DEEPSEEK_BASE_URL=https://api.deepseek.com`、`DEEPSEEK_MODEL=deepseek-flash`、`DEEPSEEK_THINKING=disabled`、`MOCK_STREAM_DELAY_MS=25`、`SQL_ECHO=false`；附中文注释说明复制为根 `.env`、密码用 URL 安全字符、改 `APP_PORT` 需同步 `FRONTEND_ORIGINS`、HTTPS 时 `COOKIE_SECURE=true`。

- [ ] **Step 2: 写根 `docker-compose.yml`**

三个服务：
- `db`：`mysql:8.0`；`command: ["--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci"]`；环境变量来自 `${MYSQL_*}`（root 密码与业务密码用 `:?` 必填校验）；卷 `mysql_data:/var/lib/mysql`；healthcheck `mysqladmin ping -h 127.0.0.1 -u root -p"$$MYSQL_ROOT_PASSWORD" --silent`（interval 5s、timeout 5s、retries 20、start_period 30s）；`restart: unless-stopped`；仅加入 `app` 网络，不发布端口。
- `backend`：`build: ./backend`；`environment` 注入 `DATABASE_URL=mysql+pymysql://${MYSQL_USER:-deepseek}:${MYSQL_PASSWORD}@db:3306/${MYSQL_DATABASE:-deepseek_chat}?charset=utf8mb4` 以及 `JWT_SECRET_KEY`（`:?` 必填）、`JWT_ALGORITHM`、`ACCESS_TOKEN_EXPIRE_MINUTES`、`COOKIE_NAME`、`COOKIE_SECURE`、`FRONTEND_ORIGINS`、`DEEPSEEK_*`、`MOCK_STREAM_DELAY_MS`、`SQL_ECHO`；`depends_on: db: condition: service_healthy`；healthcheck 用 `python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"`（interval 10s、timeout 5s、retries 6、start_period 10s）；不发布端口；`restart: unless-stopped`。
- `web`：`build: ./frontend`；`depends_on: backend: condition: service_healthy`；`ports: ["${APP_PORT:-8080}:80"]`；`restart: unless-stopped`。
- 顶层 `volumes: mysql_data:` 与 `networks: app:`。

- [ ] **Step 3: 校验 Compose 配置**

Run: `docker compose --env-file .env.example config --quiet`
Expected: exit 0、无输出错误；`docker compose --env-file .env.example config` 可见三服务、`backend` 的 `DATABASE_URL` 指向 `db:3306`、`web` 端口 `8080:80`。

- [ ] **Step 4: 更新 README**

在「测试与构建」之后、「生产部署提示」之前新增「## Docker 部署」：前置要求、复制 `.env.example` 为 `.env`、生成 `JWT_SECRET_KEY`、修改数据库密码、可选填 `DEEPSEEK_API_KEY`、启动命令 `docker compose up -d --build`、访问 `http://localhost:8080`、验证 `curl http://localhost:8080/api/health`、查看日志 `docker compose logs -f backend`、停止 `docker compose down`（保留数据）/`down -v`（清空数据）、`APP_PORT` 与 `FRONTEND_ORIGINS` 同步注意事项、HTTPS 由宿主机反代/云负载均衡终止并设 `COOKIE_SECURE=true` 与 `FRONTEND_ORIGINS=https://域名`、数据库密码使用 URL 安全字符、Docker Hub 访问需代理时配置 Docker daemon/桌面代理。目录结构补充 docker 文件条目（可选）。

- [ ] **Step 5: 提交**

```bash
git add docker-compose.yml .env.example README.md
git commit -m "build(deploy): 添加 Docker Compose 编排、环境变量示例与部署文档"
```

---

### Task 4: 端到端验证与收尾

**Files:**
- Modify: 视验证结果修复上述新增文件

**Interfaces:**
- Consumes: Task 1–3 的全部文件。

- [ ] **Step 1: 准备被忽略的测试 `.env` 并构建启动**

生成随机 `JWT_SECRET_KEY` 与测试用数据库密码写入根目录 `.env`（不提交，注意 `FRONTEND_ORIGINS` 默认 8080）；执行 `docker compose up -d --build`，再 `docker compose ps` 确认 `db`、`backend` 均为 healthy、`web` 为 running。
Expected: 三服务正常，`docker compose logs backend` 显示迁移成功与 uvicorn 启动（mock 模式警告正常）。

- [ ] **Step 2: API 与 SPA 冒烟**

- `curl -s http://localhost:8080/api/health` → `{"status":"ok"}`。
- `curl -s http://localhost:8080/api/meta` → `llm_mode: "mock"`（未填 Key 时）。
- `curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/login` → `200`，响应为 HTML。
- 注册/登录/聊天冒烟：`POST /api/auth/register`（带 `Origin: http://localhost:8080`）→ `POST /api/auth/login`（`-c cookies.txt`）→ `GET /api/auth/me` → `POST /api/chat`（流式读取到 `event: meta`、`event: delta`、`event: done`）→ `GET /api/conversations` 含新会话。
- 错误 Origin 冒烟：带 `Origin: http://evil.example` 的 POST 返回 403 `FORBIDDEN_ORIGIN`。
Expected: 全部符合。

- [ ] **Step 3: 持久化与镜像安全检查**

- `docker compose restart` 后带 cookie 再查 `GET /api/conversations` 仍有数据。
- `docker compose down && docker compose up -d` 后数据仍在（卷保留）。
- 检查镜像层无 `.env`：`docker history --no-trunc`/`docker run --rm --entrypoint ls deepseek-chat-backend /app` 无 `.env`；`git status` 不包含根 `.env`。
- 验证完成后可 `docker compose down -v` 清理测试容器与卷（或保留供用户使用，按用户意愿；测试数据不应提交）。

- [ ] **Step 4: 回归测试与清理**

- 后端：`cd backend && .venv/Scripts/python.exe -m pytest -q` → 全部通过。
- 前端：`cd frontend && npm test -- --run` 与 `npm run build` → 全部通过。
- 移除测试用根 `.env`（或保留但确保被忽略）；`git status` 仅剩预期修改，必要时提交修复提交。

- [ ] **Step 5: 合并回 dev 并复验**

按 GitFlow：`git checkout dev` → `git merge --no-ff feature/docker-deploy` → 在 `dev` 上复跑 `docker compose --env-file .env.example config --quiet` 及后端/前端测试 → `git branch -d feature/docker-deploy` → 是否推送远端/提 PR 询问用户后再执行。
