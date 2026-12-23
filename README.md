# DeepSeek 聊天页面

DeepSeek 风格的 AI 聊天 Web 应用：React 前端 + FastAPI 后端 + MySQL 数据库。

- 完整的邮箱注册、登录、退出与登录态恢复（JWT 存放在 HttpOnly Cookie）
- DeepSeek 风格聊天界面与流式回复，支持 Markdown / 代码高亮 / 代码复制 / 停止生成 / 会话历史
- 会话与消息持久化到 MySQL；未配置 DeepSeek API Key 时自动使用演示模式（mock）回复
- 响应式布局：桌面双栏，移动端侧边栏抽屉

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | React 19、TypeScript、Vite、React Router、Tailwind CSS v4、react-markdown + remark-gfm + rehype-highlight、lucide-react |
| 后端 | FastAPI、同步 SQLAlchemy 2、Alembic、PyMySQL、PyJWT、pwdlib[argon2]、httpx、pydantic-settings |
| 数据库 | MySQL 8.0（`deepseek_chat`，`utf8mb4` / `utf8mb4_unicode_ci`） |
| 测试 | 后端 pytest + FastAPI TestClient（SQLite 临时库、假 LLM）；前端 Vitest + React Testing Library + jsdom |
| 部署形态 | 开发期 Vite 代理 `/api` 到后端；生产建议同站反向代理；支持 Docker Compose 一键部署（MySQL + FastAPI + Nginx） |

## 目录结构

```text
.
├── backend/
│   ├── alembic/                  # Alembic env.py 与 0001_initial 迁移
│   ├── app/
│   │   ├── api/routes/           # auth / meta / conversations / chat 路由
│   │   ├── core/                 # 配置、错误、时间与安全工具
│   │   ├── db/                   # Base、engine / SessionLocal / get_db
│   │   ├── models/               # User / Conversation / Message
│   │   ├── schemas/              # Pydantic 请求与响应模型
│   │   ├── services/             # 认证、会话、LLM 提供层（DeepSeek + mock）
│   │   └── main.py               # create_app：CORS、Origin 校验、异常处理、路由注册
│   ├── tests/                    # pytest 测试
│   ├── requirements.txt / requirements-dev.txt
│   ├── Dockerfile / docker-entrypoint.sh
│   └── .env.example
├── frontend/
│   ├── Dockerfile / nginx.conf
│   ├── src/
│   │   ├── api/                  # API 客户端、SSE 解析、auth/chat 接口
│   │   ├── auth/                 # AuthContext、路由守卫、safeRedirect
│   │   ├── components/           # BrandMark、Toast、ConfirmDialog、聊天与表单组件
│   │   ├── pages/                # LoginPage / RegisterPage / ChatPage / NotFoundPage
│   │   ├── lib/                  # cn、表单校验
│   │   ├── test/                 # Vitest 测试与 renderApp 辅助
│   │   └── types.ts
│   ├── vite.config.ts / vitest.config.ts
│   └── .env.example
├── docs/superpowers/             # 规格设计与实现计划
├── docker-compose.yml            # Docker Compose 编排（db + backend + web）
├── .env.example                  # Docker 部署环境变量示例
├── CLAUDE.md
└── README.md
```

## 环境要求

- Node.js ≥ 20.19（本机验证使用 Node 24.x）与 npm
- Python 3.13（本机验证使用 3.13.13）
- MySQL 8.0（本机验证使用 8.0.12），默认连接 `127.0.0.1:3306`
- 端口：前端开发服务 `5173`、后端 `8000`、MySQL `3306`
- 不需要外部字体/CDN/图片资源

## 快速开始

### 1. 初始化数据库（仅首次）

确保本机 MySQL 已启动：

```bash
mysql -h 127.0.0.1 -P 3306 -u root -proot -e "CREATE DATABASE IF NOT EXISTS deepseek_chat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

> `root/root` 为本地开发凭据，如你的 MySQL 不同请自行替换，并同步修改 `backend/.env` 的 `DATABASE_URL`。

### 2. 启动后端

```bash
cd backend

# 创建虚拟环境并安装依赖
python -m venv .venv
# Git Bash / macOS / Linux：
source .venv/Scripts/activate
# PowerShell：
# .\.venv\Scripts\Activate.ps1

pip install -r requirements-dev.txt
```

`.env` 说明：**本机已生成真实 `backend/.env`，直接使用，不要用 `.env.example` 覆盖**。全新克隆仓库时：

```bash
# Git Bash / macOS / Linux
cp .env.example .env
# PowerShell
# Copy-Item .env.example .env
```

然后填写 `DATABASE_URL` 与随机 `JWT_SECRET_KEY`（≥32 字符，可用 `python -c "import secrets; print(secrets.token_hex(32))"` 生成）。

执行迁移并启动：

```bash
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m alembic current   # 期望：0001_initial (head)
.venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
```

### 3. 启动前端（新终端）

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Vite 将 `/api` 代理到 `http://127.0.0.1:8000`（可通过 `VITE_PROXY_TARGET` 覆盖）。可选复制 `frontend/.env.example` 为 `frontend/.env`：

```bash
# Git Bash / macOS / Linux
cp .env.example .env
# PowerShell
# Copy-Item .env.example .env
```

> Windows PowerShell 中路径分隔符为 `\`，激活脚本为 `.venv\Scripts\Activate.ps1`；后续也可直接使用 `.venv\Scripts\python.exe` 而无需激活。Git Bash 中使用 `/` 路径与 `source .venv/Scripts/activate`。

## 环境变量

### 后端（`backend/.env`）

| 变量 | 默认值 / 示例 | 说明 |
|---|---|---|
| `DATABASE_URL` | `mysql+pymysql://root:root@127.0.0.1:3306/deepseek_chat?charset=utf8mb4` | 必填；测试时自动覆盖为 SQLite 临时库 |
| `JWT_SECRET_KEY` | 随机长字符串（≥32 字符） | 必填；缺失或过短则启动失败 |
| `JWT_ALGORITHM` | `HS256` | JWT 签名算法 |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` | 登录有效期（分钟，默认 7 天） |
| `COOKIE_NAME` | `access_token` | 认证 Cookie 名 |
| `COOKIE_SECURE` | `false` | 生产 HTTPS 环境应设为 `true` |
| `FRONTEND_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | CORS 与 Origin 校验白名单（逗号分隔） |
| `DEEPSEEK_API_KEY` | 空 | 为空时使用演示模式（mock）回复；不要提交真实 Key |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | 可指向兼容网关/测试桩 |
| `DEEPSEEK_MODEL` | `deepseek-flash` | DeepSeek 模型名 |
| `DEEPSEEK_THINKING` | `disabled` | `disabled` / `enabled`（为 `enabled` 时忽略 `reasoning_content` 不展示） |
| `MOCK_STREAM_DELAY_MS` | `25` | 演示模式流式分片间隔（毫秒） |
| `SQL_ECHO` | `false` | 是否打印 SQL 日志 |

### 前端（`frontend/.env`，可选）

| 变量 | 默认值 / 示例 | 说明 |
|---|---|---|
| `VITE_API_BASE_URL` | 空 | 留空表示同源 `/api`；如填 `http://127.0.0.1:8000` 则直接跨源访问后端（需后端 CORS 白名单匹配） |
| `VITE_PROXY_TARGET` | `http://127.0.0.1:8000` | Vite 开发代理 `/api` 的目标地址 |

## 接入真实 DeepSeek 与演示模式

- **演示模式（默认）**：`DEEPSEEK_API_KEY` 为空时后端自动使用 mock 流式回复，启动日志会打印一次警告，`GET /api/meta` 返回 `{"llm_mode":"mock","model":"deepseek-flash"}`，前端顶部显示“演示模式 · 未配置 API Key”。回复内容仅用于演示流式输出、Markdown 渲染与会话保存。
- **接入真实模型**：在 `backend/.env` 填入：

  ```dotenv
  DEEPSEEK_API_KEY=sk-你的真实密钥
  DEEPSEEK_MODEL=deepseek-flash   # 可选，如 deepseek-v4-pro
  DEEPSEEK_THINKING=disabled      # 可选：disabled / enabled
  ```

  重启后端后访问 `GET /api/meta`，`llm_mode` 变为 `"deepseek"`，前端徽标改为模型名。Key 不会出现在前端、响应或日志中。

> 说明：本仓库交付时本机未配置真实 `DEEPSEEK_API_KEY`，因此真实 DeepSeek 调用路径未在真实 Key 下端到端验证；已通过假客户端单元测试覆盖请求体、SSE 解析与错误映射。

## 测试与构建

```bash
# 后端测试（SQLite 临时库，不依赖 MySQL）
cd backend
.venv/Scripts/python.exe -m pytest -q

# 前端测试与生产构建
cd frontend
npm test -- --run
npm run build
```

后端测试覆盖注册/登录/退出/会话恢复、会话列表/详情/删除与越权、流式聊天各分支、LLM 提供层解析与错误映射、CORS/Origin 防护等；前端测试覆盖表单校验、SSE 解析、API 客户端、路由守卫、登录/注册页、Markdown 渲染、输入区、侧边栏与聊天页状态编排。

## API 一览

统一前缀 `/api`。错误统一格式：

```json
{ "detail": { "code": "EMAIL_TAKEN", "message": "该邮箱已被注册" } }
```

| 方法 | 路径 | 鉴权 | 成功响应 | 说明 |
|---|---|---|---|---|
| GET | `/api/health` | 否 | `200 {"status":"ok"}` | 健康检查（不查库） |
| GET | `/api/meta` | 否 | `200 {"llm_mode":"mock"\|"deepseek","model":"..."}` | 运行模式与模型 |
| POST | `/api/auth/register` | 否 | `201 {"user"}` + Set-Cookie | `{username,email,password}`；邮箱/用户名冲突 409 |
| POST | `/api/auth/login` | 否 | `200 {"user"}` + Set-Cookie | `{email,password}`；失败 401 `INVALID_CREDENTIALS` |
| POST | `/api/auth/logout` | 否 | `204` | 清除 Cookie（幂等） |
| GET | `/api/auth/me` | 是 | `200 {"user"}` | 登录态恢复 |
| GET | `/api/conversations` | 是 | `200 {"items":[ConversationOut]}` | 仅当前用户，按 `updated_at DESC, id DESC` |
| GET | `/api/conversations/{id}` | 是 | `200 ConversationDetail` | 含 `messages`（按 `id ASC`）；非本人/不存在 404 |
| DELETE | `/api/conversations/{id}` | 是 | `204` | 级联删除消息；非本人/不存在 404 |
| POST | `/api/chat` | 是 | `200 text/event-stream` | `{conversation_id: int\|null, content}`；SSE 流式回复 |

错误码包括：`VALIDATION_ERROR`、`EMAIL_TAKEN`、`USERNAME_TAKEN`、`INVALID_CREDENTIALS`、`NOT_AUTHENTICATED`、`CONVERSATION_NOT_FOUND`、`FORBIDDEN_ORIGIN`、`INTERNAL_ERROR`，以及聊天流错误 `LLM_AUTH_ERROR`、`LLM_INSUFFICIENT_BALANCE`、`LLM_RATE_LIMIT`、`LLM_BAD_REQUEST`、`LLM_CONTENT_FILTER`、`LLM_UPSTREAM_ERROR`、`LLM_CONNECTION_ERROR`、`LLM_EMPTY_RESPONSE`、`STREAM_INTERRUPTED`。

### SSE 事件（`POST /api/chat`）

每个事件格式为 `event: <name>\ndata: <JSON>\n\n`：

| 事件 | data | 时机 |
|---|---|---|
| `meta` | `{conversation: ConversationOut, user_message: MessageOut}` | 流开始第一帧；新会话携带新会话 id 与标题 |
| `delta` | `{content: "增量文本"}` | 每个非空模型增量 |
| `done` | `{conversation: ConversationOut, assistant_message: MessageOut}` | 助手消息已落库且流正常结束 |
| `error` | `{code, message, assistant_message?: MessageOut}` | 上游失败/限流/中断等；已有部分内容时附带已保存的部分消息 |

响应头包含 `Cache-Control: no-cache`、`X-Accel-Buffering: no`。`content` 去除首尾空白后需为 1–8000 字符。

## 安全设计与已知边界

- 密码仅保存 Argon2id 哈希（`pwdlib.PasswordHash.recommended()`），登录校验使用 `verify_and_update`，算法升级时自动重哈希；日志不输出密码或 token。
- JWT（HS256，含 `sub/iat/exp`）只放在 `HttpOnly` + `SameSite=Lax` Cookie 中，不写入 `localStorage`，前端无法读取 token；前端登录态仅保存在内存中，刷新页面通过 `GET /api/auth/me` 恢复。
- 跨站请求防护：`CORSMiddleware` 仅允许 `FRONTEND_ORIGINS` 白名单且 `allow_credentials=True`；自定义中间件对 `POST/PUT/PATCH/DELETE` 携带非白名单 `Origin` 的请求返回 403 `FORBIDDEN_ORIGIN`；无 `Origin` 的请求（如 curl）放行；接口仅接受 JSON 请求体，结合 `SameSite=Lax` 降低 CSRF 风险。
- 会话与消息归属校验：列表仅返回本人会话；访问/删除非本人会话统一返回 404，不泄露资源是否存在。
- Markdown 渲染禁用原始 HTML（`skipHtml`，不启用 `rehype-raw`，不使用 `dangerouslySetInnerHTML`）；外链固定 `target="_blank" rel="noopener noreferrer"`。
- 流式失败边界：已生成的部分内容会尽量保存并随 `error` 事件返回；若在 `meta` 到达前失败，前端恢复输入并刷新侧边栏，**不自动重试**（避免消息重复落库）。
- **已知边界**：
  - 退出后 JWT 在过期前无状态有效（浏览器删除 Cookie，但若旧 token 被保留仍可用至 `exp`；v1 接受此取舍）。
  - 不处理同一会话的并发发送交错（前端流式期间禁用发送；v1 依赖用户正常使用）。
  - 不做消息级本地缓存，页面刷新后以服务端数据为准。
  - 本机 MySQL 8.0.12 不强制执行 `CHECK` 约束（MySQL 8.0.16 才支持），`messages.role` 的合法取值由应用层保证；迁移文件中保留了 `ck_messages_role` 声明，在 SQLite 测试及升级后的 MySQL 中生效。
  - 真实 DeepSeek Key 调用与人工浏览器视觉检查尚未执行（见上方说明）。

## Docker 部署

需要本机已安装并启动 Docker（含 Docker Compose v2+）。部署形态为 MySQL 8.0 + FastAPI + Nginx 三容器，只对外暴露 `web` 一个端口（默认 `8080`），同站访问，无需额外配置 CORS。

### 1. 准备环境变量（仅首次）

```bash
cp .env.example .env
```

编辑仓库根目录 `.env`：

- 修改 `MYSQL_ROOT_PASSWORD`、`MYSQL_PASSWORD` 为强密码（`MYSQL_PASSWORD` 请只用 URL 安全字符，避免 `@ : / ? # %`，它会被拼进 `DATABASE_URL`）。
- 生成并填入 `JWT_SECRET_KEY`（至少 32 字符）：

  ```bash
  python -c "import secrets; print(secrets.token_hex(32))"
  ```

- 可选：填入 `DEEPSEEK_API_KEY` 接入真实模型；留空则使用 mock 演示模式。
- 如修改 `APP_PORT`，务必同步修改 `FRONTEND_ORIGINS`（例如 `APP_PORT=9000` 时改为 `http://localhost:9000,http://127.0.0.1:9000`），否则 POST 请求会返回 403 `FORBIDDEN_ORIGIN`。

> 根目录 `.env` 已被 `.gitignore` 忽略，不会被提交；`backend/.env` 仅用于本地开发，Docker 部署不读取它。

### 2. 启动

```bash
docker compose up -d --build
```

首次启动会拉取 `mysql:8.0`、`python:3.13-slim`、`node:24-alpine`、`nginx:stable-alpine` 并构建镜像。`db` 健康后 `backend` 自动执行 `alembic upgrade head` 并启动 uvicorn，`backend` 健康后启动 `web`。启动完成后访问：

- 应用：http://localhost:8080
- 健康检查：`curl http://localhost:8080/api/health`，期望返回 `{"status":"ok"}`

### 3. 常用运维命令

```bash
docker compose ps                 # 查看服务与健康状态
docker compose logs -f backend    # 查看后端日志（web / db 同理）
docker compose up -d --build      # 更新代码后重新构建并启动
docker compose restart            # 重启（保留数据）
docker compose down               # 停止并移除容器，保留 MySQL 数据卷
docker compose down -v            # 停止并删除数据卷（清空数据库，慎用）
```

MySQL 数据保存在命名卷 `mysql_data` 中，`docker compose down` 不会删除数据；仅 `down -v` 会清空。

### 4. HTTPS / 域名

默认提供 HTTP 单端口。生产环境请由宿主机反向代理（Nginx/Caddy）或云负载均衡终止 TLS 后转发到本 Compose 的 `web` 端口，并在根 `.env` 中设置：

```dotenv
COOKIE_SECURE=true
FRONTEND_ORIGINS=https://你的域名
```

修改后执行 `docker compose up -d` 使配置生效。注意 `COOKIE_SECURE=true` 时通过纯 HTTP 访问浏览器不会保存登录 Cookie。若本机访问 Docker Hub 需要代理，请先在 Docker Desktop 中配置代理后再构建/拉取镜像。

## 生产部署提示

- 推荐将前端构建产物（`frontend/dist`）与后端 API 部署在**同一站点**（例如 Nginx 托管静态文件并反向代理 `/api` 到 Uvicorn），这样 Cookie 天然同站，无需跨域。
- 启用 HTTPS 并将 `COOKIE_SECURE=true`；设置强随机 `JWT_SECRET_KEY`，配置正式的 `FRONTEND_ORIGINS`，使用独立的最小权限数据库账号。
- Nginx 代理 `/api/chat` 时请关闭代理缓冲（如 `proxy_buffering off;`），以免 SSE 被缓冲；后端已返回 `X-Accel-Buffering: no`。
- **跨站部署**（前端与后端不同站点）需要 `SameSite=None; Secure` 并配合 CSRF 令牌；当前版本不支持，按设计仅支持同站部署。
- 部署前执行 `.venv/Scripts/python.exe -m alembic upgrade head`，并确保目标库已按 `utf8mb4 / utf8mb4_unicode_ci` 创建。

## 常见问题

- **MySQL 未启动 / 连接失败**：确认 MySQL 服务运行且端口 `3306` 可访问；核对 `backend/.env` 中 `DATABASE_URL` 的账号密码与库名。`mysql` 命令不在 PATH 时使用完整路径（如本机 phpstudy 的 MySQL 客户端）。
- **端口被占用**：前端默认 `5173`、后端默认 `8000`。释放占用进程，或改用其他端口启动；若后端端口变化，请同步修改 `frontend/.env` 的 `VITE_PROXY_TARGET`。
- **Alembic 报目标库不存在（Unknown database）**：先执行上文建库 SQL；确认 `backend/.env` 已加载（`alembic` 需在 `backend/` 目录下执行，或使用 `-c backend/alembic.ini` 并确保配置了 `DATABASE_URL`）。
- **Cookie 不携带 / 登录后仍 401**：开发环境请通过 `http://localhost:5173` 访问并保持 `/api` 代理同源；`COOKIE_SECURE=true` 时 HTTP 下浏览器不会保存 Cookie；跨源直连需保证 `FRONTEND_ORIGINS` 正确且请求带 `credentials: "include"`（前端已内置），以及后端 CORS 放行。用 curl 冒烟时请使用 `-c/-b` 保存与携带 Cookie，并在 `logout` 时同时 `-b/-c` 更新 cookie 文件。
- **为什么顶部显示“演示模式 · 未配置 API Key”**：`backend/.env` 中 `DEEPSEEK_API_KEY` 为空，属于正常演示模式；配置 Key 并重启后端后刷新页面即可。
- **测试需要 MySQL 吗**：不需要，后端测试使用临时 SQLite 文件库，且启用了 SQLite 外键约束以模拟 MySQL 级联行为。

## GitFlow 摘要

- `main`：只读基线（不修改、不提交、不合并、不推送、不打标签）
- `dev`：集成分支，只接受 `feature/*` 经 `--no-ff` 合并
- `feature/*`：每个阶段从最新 `dev` 切出，开发、测试、提交后合并回 `dev` 并删除分支
- 本次交付不配置远端、不 push、不做 `dev` → `main` 合并、不打标签

## 文档链接

- 规格设计：`docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`
- 实现计划：`docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md`
