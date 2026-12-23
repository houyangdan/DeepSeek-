# Docker 容器化部署 — 设计文档

- 日期：2026-12-23
- 状态：待确认
- 关联规格：`docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`
- 选定方案：方案 A（Docker Compose 三服务：MySQL + FastAPI + Nginx 前端）

## 1. 意图与背景

项目功能开发已完成（后端 FastAPI + SQLAlchemy + Alembic + MySQL，前端 React + Vite 静态构建）。本次任务是在不改动业务代码与本地开发流程的前提下，为项目补齐**一键 Docker 容器化部署**能力：

```bash
cp .env.example .env   # 填写密钥与配置（仓库根目录）
docker compose up -d --build
```

启动后通过单一入口端口（默认 `http://localhost:8080`）访问完整应用：Nginx 托管前端构建产物，并把 `/api/*` 反向代理到 FastAPI，后端连接同 Compose 网络内的 MySQL 容器。

原规格把“生产部署编排（Docker/Nginx/CI）”列为 v1 非目标，本次由用户明确追加该范围。

## 2. 目标

1. 在仓库根目录提供 `docker-compose.yml`，一条命令拉起 `db`（MySQL 8.0）、`backend`（FastAPI/uvicorn）、`web`（Nginx + 前端静态资源）三个服务。
2. 同站部署：只对外暴露 `web` 一个端口；前端以同源 `/api` 访问后端；Cookie（HttpOnly + SameSite=Lax）天然同站可用。
3. 保留现有安全与运行语义：
   - 密码哈希、JWT Cookie、Origin 校验等应用逻辑不做修改。
   - `DEEPSEEK_API_KEY`、`JWT_SECRET_KEY`、数据库密码等只通过运行时环境变量注入，不进入镜像层、不写入镜像、不提交版本库。
   - 未配置 `DEEPSEEK_API_KEY` 时自动保持 mock 演示模式。
4. 数据持久化：MySQL 数据存放在命名卷，`docker compose down` 后数据保留。
5. 迁移自动化：`backend` 容器启动时先执行 `alembic upgrade head`，成功后再启动 uvicorn。
6. SSE 流式聊天经 Nginx 代理不被缓冲（`/api/chat` 正常逐段到达前端）。
7. 健康检查：`db` 与 `backend` 配置健康检查，`backend` 等待 `db` 健康后启动，`web` 等待 `backend` 启动；提供 `GET /api/health` 冒烟方式。
8. 更新 README，给出部署步骤、环境变量说明、数据持久化/重置、日志查看、HTTPS 接入说明；本机实际构建并起容器完成端到端冒烟验证。
9. 遵守项目 GitFlow：在 `feature/docker-deploy` 分支开发，提交后 `--no-ff` 合并回 `dev`。

## 3. 非目标

- 不改动任何业务功能、接口契约、数据库模型或前端交互。
- 不做 CI/CD 流水线、镜像仓库推送、Kubernetes、多副本/水平扩展、蓝绿发布。
- 不在 Compose 内自动签发/续期 TLS 证书；HTTPS 由宿主机反向代理或云负载均衡终止，文档给出配置方法（见 5.7）。
- 不改变现有本地开发方式（`5173` + `8000` + 本机 MySQL），开发用 `backend/.env` 与 Docker 部署用根目录 `.env` 相互独立。
- 不引入 Redis/消息队列等额外组件；不改造为异步驱动或 Gunicorn 多 worker 调优（单 uvicorn 进程满足当前部署形态）。

## 4. 方案比较

| 方案 | 描述 | 取舍 |
|---|---|---|
| **A（已选）** | Compose 三服务：`db` + `backend` + `web`（Nginx 托管静态并反代 `/api`） | 贴近生产、同站部署、SSE 反代语义清晰；多一个 Nginx 容器 |
| B | Compose 两服务：`db` + 单应用容器（FastAPI 直接托管前端 dist） | 更少组件，但需改动后端加静态托管与 SPA 回退，静态缓存/压缩/TLS 终止以后还得补 |
| C | 只容器化应用，数据库用外部 MySQL | 适合已有云数据库，但 Compose 不自包含、换环境需另行准备数据库 |

选择 A 的原因：符合原规格中“生产建议同站反向代理、Nginx 托管静态并反代 `/api`、SSE 关闭代理缓冲”的部署建议，且无需改动应用代码。

## 5. 设计详述

### 5.1 新增/修改文件

```text
.
├── docker-compose.yml            # 新增：三服务编排
├── .env.example                  # 新增：Docker 部署环境变量示例（提交）
├── backend/
│   ├── Dockerfile                # 新增：Python 3.13 后端镜像
│   ├── .dockerignore             # 新增
│   └── docker-entrypoint.sh      # 新增：迁移 + 启动 uvicorn（不依赖可执行位，由 sh 调用）
├── frontend/
│   ├── Dockerfile                # 新增：Node 构建 + Nginx 运行时多阶段镜像
│   ├── nginx.conf                # 新增：SPA 回退 + /api 反代 + SSE 关闭缓冲
│   └── .dockerignore             # 新增
└── README.md                     # 修改：新增“Docker 部署”章节
```

根目录 `.env` 已被现有 `.gitignore` 忽略；`.env.example` 被 `!.env.example` 放行，可正常提交。

### 5.2 服务编排（`docker-compose.yml`）

三个服务位于 Compose 默认网络，`db` 与 `backend` 不映射宿主机端口，仅 `web` 对外发布 `${APP_PORT:-8080}:80`。

#### `db`
- 镜像：`mysql:8.0`。
- 启动参数：`--character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci`，保证建库与表默认字符集符合规格。
- 环境变量：`MYSQL_ROOT_PASSWORD`、`MYSQL_DATABASE`（默认 `deepseek_chat`）、`MYSQL_USER`、`MYSQL_PASSWORD`（均来自根 `.env`）。官方镜像在首次初始化空数据卷时创建库与业务账号。
- 数据卷：命名卷 `mysql_data:/var/lib/mysql`，`docker compose down` 保留数据，`down -v` 才清空。
- 健康检查：`mysqladmin ping -h 127.0.0.1 -u root -p"$$MYSQL_ROOT_PASSWORD"`，间隔约 5s，带启动宽限期。
- `restart: unless-stopped`。

#### `backend`
- 构建：`./backend`。
- 环境变量：`DATABASE_URL=mysql+pymysql://${MYSQL_USER}:${MYSQL_PASSWORD}@db:3306/${MYSQL_DATABASE}?charset=utf8mb4`，以及 `JWT_SECRET_KEY`、`JWT_ALGORITHM`、`ACCESS_TOKEN_EXPIRE_MINUTES`、`COOKIE_NAME`、`COOKIE_SECURE`、`FRONTEND_ORIGINS`、`DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`、`DEEPSEEK_THINKING`、`MOCK_STREAM_DELAY_MS`、`SQL_ECHO`。全部由 Compose 运行时注入，镜像内不含 `.env`。
- 依赖：`depends_on: db: condition: service_healthy`。
- 健康检查：容器内用 Python 标准库请求 `http://127.0.0.1:8000/api/health`，不依赖额外安装 curl。
- 不映射宿主机端口（仅 Compose 网络内可达，由 `web` 反代）。
- `restart: unless-stopped`。

#### `web`
- 构建：`./frontend`。
- 依赖：`depends_on: backend: condition: service_healthy`（或 `service_started`，优先健康）。
- 端口：`"${APP_PORT:-8080}:80"`。
- `restart: unless-stopped`。

### 5.3 后端镜像（`backend/Dockerfile`）

- 基础镜像：`python:3.13-slim`（与项目 Python 3.13 一致）。
- 环境变量：`PYTHONDONTWRITEBYTECODE=1`、`PYTHONUNBUFFERED=1`。
- 先复制 `requirements.txt` 并 `pip install --no-cache-dir -r requirements.txt`（利用层缓存，仅安装运行时依赖，不含 `requirements-dev.txt`）。
- 复制 `app/`、`alembic/`、`alembic.ini`、`docker-entrypoint.sh` 到 `/app`。
- 创建非 root 用户（如 `app`）并以该用户运行。
- 入口：`ENTRYPOINT ["sh", "/app/docker-entrypoint.sh"]`，脚本内容：
  1. `alembic upgrade head`（失败则退出非 0，容器不会在未迁移的库上启动）；
  2. `exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="*"`（后端只在内部网络，信任来自 Nginx 的转发头）。
- 不复制 `tests/`、`.venv/`、`.env`、`.pytest_cache/`、`__pycache__/`。

### 5.4 前端镜像与 Nginx（`frontend/Dockerfile` + `frontend/nginx.conf`）

- 多阶段构建：
  1. `node:24-alpine`：先复制 `package.json` / `package-lock.json` 执行 `npm ci`，再复制源码执行 `npm run build`（`tsc -b && vite build`）。不设置 `VITE_API_BASE_URL`，构建产物默认同源 `/api`。
  2. `nginx:stable-alpine`：复制构建产物 `dist/` 到 `/usr/share/nginx/html`，复制 `nginx.conf` 到 `/etc/nginx/conf.d/default.conf`。
- Nginx 配置要点：
  - `listen 80;`，`root /usr/share/nginx/html;`
  - `location /api/`：`proxy_pass http://backend:8000;`（不带 URI 尾缀，保留 `/api` 前缀）；`proxy_http_version 1.1`；`Connection ""`；转发 `Host`、`X-Real-IP`、`X-Forwarded-For`、`X-Forwarded-Proto`；**`proxy_buffering off;` 与 `proxy_cache off;`** 保证 SSE 逐段下发；`proxy_read_timeout` 放长（如 3600s）避免长连接被中断。
  - 静态资源（Vite 带哈希的 `/assets/`）：长缓存 `Cache-Control: public, max-age=31536000, immutable`。
  - `location /`：`try_files $uri $uri/ /index.html;`，支持 React Router 的 `/login`、`/register`、`/chat` 直接刷新。
  - 可选 `gzip on;`（文本类资源）；不改变 Cookie/安全头语义。
- 前端镜像不包含源码与 node_modules 依赖树（仅产物 + Nginx）。

### 5.5 根目录 `.env` 与 `.env.example`

根 `.env.example` 提供占位符（真实 `.env` 不入库），由 Compose 自动读取并用于变量插值：

| 变量 | 默认/示例 | 说明 |
|---|---|---|
| `APP_PORT` | `8080` | `web` 对外发布的宿主机端口 |
| `MYSQL_ROOT_PASSWORD` | 占位符 | MySQL root 密码 |
| `MYSQL_DATABASE` | `deepseek_chat` | 数据库名 |
| `MYSQL_USER` | `deepseek` | 业务数据库账号 |
| `MYSQL_PASSWORD` | 占位符 | 业务账号密码（建议仅用 URL 安全字符，会被拼进 `DATABASE_URL`） |
| `JWT_SECRET_KEY` | 占位符（≥32 字符） | 必填；示例中给出生成命令 |
| `JWT_ALGORITHM` | `HS256` | |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` | |
| `COOKIE_NAME` | `access_token` | |
| `COOKIE_SECURE` | `false` | HTTPS 部署时改为 `true` |
| `FRONTEND_ORIGINS` | `http://localhost:8080,http://127.0.0.1:8080` | 必须包含浏览器实际访问的 Origin（含端口/协议），否则 POST 会被 Origin 校验拒绝 |
| `DEEPSEEK_API_KEY` | 空 | 为空即 mock 演示模式 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | |
| `DEEPSEEK_MODEL` | `deepseek-flash` | |
| `DEEPSEEK_THINKING` | `disabled` | |
| `MOCK_STREAM_DELAY_MS` | `25` | |
| `SQL_ECHO` | `false` | |

- 若修改 `APP_PORT`，需同步把 `FRONTEND_ORIGINS` 改成对应端口，否则浏览器 POST 请求会 403 `FORBIDDEN_ORIGIN`。
- `DATABASE_URL` 不需要在 `.env` 中手填，由 Compose 用 `MYSQL_*` 拼装并指向服务名 `db`。
- 所有敏感值仅存在于宿主机 `.env` 与容器运行时环境；`docker compose config` 可预览渲染结果（勿提交输出）。

### 5.6 启动流程、持久化与运维

1. `docker compose up -d --build`：
   - `db` 初始化数据卷并建库 → 健康检查通过；
   - `backend` 启动 → `alembic upgrade head` → uvicorn 就绪 → 健康检查通过；
   - `web` 启动，Nginx 开始提供服务。
2. 冒烟：`curl http://localhost:8080/api/health` 返回 `{"status":"ok"}`；浏览器访问 `http://localhost:8080` 可见登录页；未配置 Key 时 `/api/meta` 返回 `llm_mode: "mock"`。
3. 查看日志：`docker compose logs -f backend`（数据库、web 同理）。
4. 停止：`docker compose down`（保留 `mysql_data` 卷）；彻底清空：`docker compose down -v`。
5. 重新构建：`docker compose up -d --build`（代码更新后）。

### 5.7 HTTPS 与域名（文档说明，不在本次自动化范围）

- 默认形态为单端口 HTTP（默认 `8080`，可通过 `APP_PORT=80` 改为 80）。
- 生产使用域名时：在宿主机（Caddy/Nginx）或云负载均衡终止 TLS，反向代理到本 Compose 的 `web` 端口；随后在根 `.env` 设置 `COOKIE_SECURE=true`、`FRONTEND_ORIGINS=https://实际域名`。文档提示：`COOKIE_SECURE=true` 时经纯 HTTP 访问浏览器不会保存登录 Cookie。
- 不在本设计内引入自动证书流程，避免额外依赖与配置复杂度。

### 5.8 边界与已知取舍

- 单 `uvicorn` 进程、单后端副本：满足当前个人/演示部署；高并发可后续加 worker 或副本（需注意迁移并发）。
- MySQL 业务密码会拼进 `DATABASE_URL`，若含 `@`、`:`、`/` 等 URL 保留字符会破坏连接串；示例与文档建议使用 URL 安全字符（或后续扩展 `DATABASE_URL` 覆盖变量，本次从简）。
- `backend` 每次启动都会执行 `alembic upgrade head`（幂等）；单实例下无并发迁移问题。
- 镜像使用官方标签（`python:3.13-slim`、`node:24-alpine`、`nginx:stable-alpine`、`mysql:8.0`），需要本机可访问 Docker Hub（必要时由用户配置代理）。
- 与现有 `backend/.env`（本地开发）互不影响；Docker 部署不读取 `backend/.env`（`.dockerignore` 排除且不挂载）。

## 6. 验收标准

1. `docker compose config` 校验通过，无语法错误。
2. `docker compose up -d --build` 三个服务均启动，`db`、`backend` 健康。
3. 冒烟通过：
   - `GET http://localhost:8080/api/health` 返回 `{"status":"ok"}`；
   - `GET http://localhost:8080/api/meta` 返回运行模式；
   - 通过 `web` 端口 `POST /api/auth/register` → `login` → `POST /api/chat`（mock 模式）能收到 SSE 事件并落库；带 Cookie 调用 `GET /api/conversations` 可见会话；
   - `/login`、`/chat` 直接 GET 返回前端 `index.html`（SPA 回退）；
   - `docker compose restart` 后数据仍在。
4. 现有后端 `pytest`、前端 `npm test -- --run` 与 `npm run build` 不回归。
5. 仓库内无真实 `.env`/密钥被提交；`git status` 干净。

## 7. 实施顺序与 GitFlow

1. 在 `feature/docker-deploy` 分支：新增 Docker/Nginx/Compose 文件与根 `.env.example`，更新 README。
2. 本地实际构建并起容器完成第 6 节全部验证，修问题并小步提交。
3. 切回 `dev`，`git merge --no-ff feature/docker-deploy`，在 `dev` 上复跑后端/前端测试与 `docker compose config`，删除 feature 分支。
4. 是否推送 `dev` 并创建 PR 合并到 `main`（`main` 已有 PR 保护规则）在完成后按用户指示执行。
