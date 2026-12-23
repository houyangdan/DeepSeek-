# DeepSeek 风格 AI 聊天页面 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付一套可运行的 DeepSeek 风格全栈聊天应用：React 前端 + FastAPI 后端 + MySQL，支持注册/登录/退出/登录态恢复，以及接入 DeepSeek 流式对话并保存会话历史（无 API Key 时自动使用模拟回复）。

**Architecture:** 单仓库两个独立工程：`frontend/`（React + Vite + TypeScript + Tailwind v4，开发期把 `/api` 代理到后端）与 `backend/`（FastAPI + 同步 SQLAlchemy 2 + Alembic + MySQL，JWT 存放在 HttpOnly Cookie 中，后端代理 DeepSeek `chat/completions` 流并通过自定义 SSE 协议转发）。全过程严格执行 `main` / `dev` / `feature/*` 的 GitFlow：`main` 是只读基线、Agent 永不触碰；所有任务从 `dev` 新建对应 `feature/*`，在 feature 分支开发、测试、提交，再 `--no-ff` 合并回 `dev`，最终交付物位于 `dev`。

**Tech Stack:** React + TypeScript、Vite、React Router、Tailwind CSS v4、react-markdown + remark-gfm + rehype-highlight、lucide-react、Vitest + React Testing Library；Python 3.13、FastAPI、Uvicorn、SQLAlchemy 2、Alembic、PyMySQL、Pydantic v2、PyJWT、pwdlib[argon2]、httpx、pytest；MySQL 8.0.12。

**Spec:** `docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`（执行前必须完整阅读；本计划与规格冲突时以规格为准并停下来说明）。

## Global Constraints

- 环境：Windows 11 + Git Bash；Node v24.21.0 / npm 11.19.0；Python 3.13.13；MySQL 8.0.12 已在 `127.0.0.1:3306` 运行，本地开发账号 `root/root`（只写入被忽略的 `backend/.env`，绝不入库）。
- 数据库：新建 `deepseek_chat`（`utf8mb4` / `utf8mb4_unicode_ci` / InnoDB）；不得改动已有库 `book`、`books`、`shu` 等。时间存 UTC 无时区 `DATETIME`，API 输出 ISO 8601 带 `Z`。
- 后端：所有接口前缀 `/api`；应用错误统一 `{"detail": {"code": "...", "message": "..."}}`；除 `/api/health`、`/api/meta`、`/api/auth/*` 外均需登录。
- 认证：Argon2id（`pwdlib.PasswordHash.recommended()`）哈希密码；JWT HS256（密钥 ≥32 字符，默认有效期 10080 分钟）；Cookie 名 `access_token`，`HttpOnly=True`、`SameSite="lax"`、`Secure=COOKIE_SECURE`（开发 false）、`Path="/"`；禁止把 token 存进 localStorage/sessionStorage。
- 跨域/CSRF：`FRONTEND_ORIGINS` 默认 `http://localhost:5173,http://127.0.0.1:5173`；CORS `allow_credentials=True`；中间件对带 `Origin` 且不在白名单的 POST/PUT/PATCH/DELETE 返回 403 `FORBIDDEN_ORIGIN`；无 `Origin`（curl/pytest）放行。
- 输入上限：用户名去空格后 2–24 字符且匹配 `^[A-Za-z0-9_\u4e00-\u9fff]+$`（展示保留大小写，唯一性不区分大小写）；邮箱 ≤254 字符、转小写存储；密码 8–64 字符；聊天内容去首尾空白后 1–8000 字符；会话列表暂不分页；会话标题取首条消息折叠空白后前 30 字符，超出加 `…`，空则 `新对话`。
- LLM：`DEEPSEEK_BASE_URL=https://api.deepseek.com`，`DEEPSEEK_MODEL=deepseek-flash`（可配 `deepseek-v4-pro`，禁用旧名 `deepseek-chat` / `deepseek-reasoner`），请求体固定含 `stream: true` 与 `thinking: {"type": "<DEEPSEEK_THINKING>"}`（默认 `disabled`）；Key 为空时自动走 mock 流式回复。API Key 绝不出现在前端、响应或日志中。
- 上下文与落库：发送给模型的上下文最多 40 条消息、累计 ≤24000 字符，按时间升序，窗口首条必须是 `user`；正常结束后才保存助手消息，错误/中断时若有部分内容也保存；标题、会话、消息均按用户隔离，他人资源一律 404 `CONVERSATION_NOT_FOUND`。
- 前端：界面文案中文、浅色主题、品牌蓝 `#4D6BFE`；不使用外部字体/图片/CDN；不启用 `rehype-raw`、不使用 `dangerouslySetInnerHTML`；默认走同源 `/api`（Vite 代理），`VITE_API_BASE_URL` 可选。前端开发端口 5173，后端 8000。
- 提交：Conventional Commits + 末尾 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。禁止提交 `backend/.env`、真实密钥、`.venv/`、`node_modules/`、`dist/`、`__pycache__/`、`.pytest_cache/`、本地数据库文件。
- GitFlow（强制，见规格 §14）：`main` 是只读基线，**禁止对 `main` 做任何修改、提交、合并、打标签、推送或 checkout**，Agent 全程不触碰 `main`；所有 task 必须基于 `dev` 新建对应 `feature/<kebab-name>`，在 feature 分支开发/测试/提交后 `--no-ff` 合并回 `dev`、复测并删除 feature 分支。`dev` 除任务 1 的引导空提交外只接受 feature 合并，禁止直接提交功能代码；本次不做 `dev` → `main` 合并、不打标签、不 push。改任何文件前先 `git branch --show-current` 自检。

## Review Focus

以下是最容易出错、规格隐含但单个组件测试未必覆盖的输入/场景，每个都在对应任务中写了测试：

1. **中文输入法组合输入按 Enter**：正在用拼音选词时按 Enter 不得发送消息 — Composer 测试（任务 12）。
2. **新会话首条消息收到 `meta` 后更新 URL**：`/` → `/c/:id` 的路由变化不得触发会话重新加载、清空正在流式输出的消息 — ChatPage 测试（任务 13）。
3. **SSE 跨 chunk 拆分与多字节/CRLF**：事件在任意字节/字符边界被拆包、`\r\n\r\n` 分隔、多行 `data:` 都不能丢字或漏事件 — SSE 解析器测试（任务 10）。
4. **停止生成 / 切换会话中断流**：前端保留已显示的部分文本且不报错；后端尽力把已生成部分落库，下次加载能看到 — 任务 8 生成器关闭测试 + 任务 13 停止生成测试。
5. **注册的大小写与首尾空格**：`Alice` 与 `alice`、` a@b.com ` 与 `A@B.com` 不能注册出两个账号；前端提交前 trim，后端再次规范化 — 任务 5 测试。

## GitFlow 执行协议（每个任务必须遵守）

- **绝对禁止**：`git checkout main`、`git switch main`，或任何在 `main` 上 `commit`/`merge`/`tag`/`push`/`reset`/`rebase` 的操作。`main` 只在任务 1 用 `git branch main` 创建一次，之后永远不碰；不配置远端、不 push。若 `main` 意外变化，立即停止并如实报告。
- **任务开始前**：`git status` 必须干净；`git branch --show-current` 必须等于该任务标注的分支；若不在，停下来先按阶段命令切分支，禁止在 `main`/`dev` 上直接改代码。
- **阶段分支**：每个阶段第一次出现时创建 `git checkout dev && git checkout -b feature/<name>`；同一阶段内的后续任务继续在该分支提交，不另起分支。
- **任务结束**：相关测试通过 → 只暂存本任务文件（`git add <files>`）→ 检查 `git status --short` 与 `git diff --cached --name-only` 无敏感/无关文件 → 按计划给出的提交信息提交（多行用 `-m "标题" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"`）。
- **阶段结束**：在 feature 分支跑完整门禁 → `git checkout dev` → `git merge --no-ff feature/<name> -m "merge: 合并 feature/<name> 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"` → 在 `dev` 复跑测试 → `git branch -d feature/<name>`。禁止 `rebase`/`reset --hard`。本次没有也不允许 `dev` → `main` 的发布步骤或标签。
- 命令约定：后端在 `backend/` 下用 `.venv/Scripts/python.exe -m pytest`、`.venv/Scripts/python.exe -m alembic`；前端在 `frontend/` 下用 `npm test -- --run`、`npm run build`。

## 文件结构总览

```text
DeepSeek的聊天页面/
├── .gitignore, CLAUDE.md, README.md
├── docs/superpowers/specs/2026-12-23-deepseek-chat-design.md   （已有）
├── docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md     （本文件）
├── backend/
│   ├── .env.example / .env（本地，忽略） / requirements.txt / requirements-dev.txt
│   ├── alembic.ini, alembic/env.py, alembic/script.py.mako, alembic/versions/0001_initial.py
│   ├── app/main.py                     # create_app、CORS、Origin 中间件、异常处理、路由注册
│   ├── app/core/{config,time,errors,security}.py
│   ├── app/db/{base,session}.py
│   ├── app/models/{__init__,user,conversation,message}.py
│   ├── app/schemas/{common,auth,chat}.py
│   ├── app/api/deps.py
│   ├── app/api/routes/{meta,auth,conversations,chat}.py
│   ├── app/services/{auth_service,chat_service,llm}.py
│   └── tests/{conftest,test_foundation,test_security,test_auth,test_app,test_conversations,test_llm,test_chat}.py
└── frontend/
    ├── package.json, vite.config.ts, vitest.config.ts, tsconfig*.json, index.html, .env.example
    ├── src/main.tsx, src/App.tsx, src/index.css, src/types.ts
    ├── src/lib/{validation,cn}.ts
    ├── src/api/{client,sse,auth,chat}.ts
    ├── src/auth/{AuthContext,ProtectedRoute,PublicOnlyRoute,redirect}.tsx/.ts
    ├── src/components/{BrandMark,FullPageLoader}.tsx, ui/{Toast,ConfirmDialog}.tsx, auth/{AuthLayout,FormField}.tsx,
    │   chat/{Sidebar,EmptyState,ChatHeader,MarkdownContent,MessageItem,MessageList,Composer}.tsx
    ├── src/pages/{LoginPage,RegisterPage,ChatPage,NotFoundPage}.tsx
    ├── src/test/setup.ts
    └── 测试：src/lib/validation.test.ts, src/api/{sse,client,chat}.test.ts, src/test/ui.test.tsx,
        src/auth/auth.test.tsx, src/test/{markdown,composer,sidebar}.test.tsx, src/chat/chat.test.tsx
```

---

### Task 1: 仓库引导、文档基线与强制协作规范（`feature/docs`）

**Files:**
- Create: `.gitignore`
- Create: `CLAUDE.md`
- Create: `README.md`（骨架：项目简介、技术栈、目录、指向规格/计划的链接、“完整启动步骤见后续完善”）
- Track: `docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`、`docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md`（已写好，本任务提交）

**Interfaces:**
- Consumes: 无
- Produces: Git 仓库（`main`、`dev` 分支）；根目录 `.gitignore` 保证后续 `backend/.env` 等永不入库

- [ ] **Step 1: 初始化仓库并创建分支**

```bash
git init -b dev
git commit --allow-empty -m "chore: 初始化仓库" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
git branch main             # 只读主分支指向引导基线；此后永不 checkout/commit/merge/tag/push main
git checkout -b feature/docs
git branch --show-current   # 期望 feature/docs
git branch                  # 期望 main、dev、* feature/docs（main 与 dev 均指向引导空提交）
```

- [ ] **Step 2: 编写 `.gitignore`、`CLAUDE.md`、`README.md` 骨架**

`.gitignore` 必须包含：`.env`、`.env.*`、`!.env.example`、`__pycache__/`、`*.py[cod]`、`.venv/`、`.pytest_cache/`、`.coverage`、`htmlcov/`、`*.db`、`*.sqlite3`、`node_modules/`、`dist/`、`coverage/`、`*.local`、`.vscode/`、`.idea/`、`.DS_Store`、`Thumbs.db`。

`CLAUDE.md` 用中文写明：先读规格与计划；GitFlow 三分支规则（同规格 §14 摘要：`main` 只读，禁止修改/提交/合并/打标签/推送/checkout；所有任务从 `dev` 新建 `feature/*`，开发后 `--no-ff` 合并回 `dev` 并删除；本次不做 `dev` → `main` 合并；分支命名、门禁、Conventional Commits + 署名尾注）；禁止提交密钥；常用命令（后端 venv/pytest/alembic/uvicorn，前端 npm test/build/dev，端口 5173/8000，MySQL 库 `deepseek_chat`）；前后端目录约定；文档链接。

- [ ] **Step 3: 核对暂存内容并提交**

```bash
git add .gitignore CLAUDE.md README.md docs/superpowers/specs/2026-12-23-deepseek-chat-design.md docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md
git status --short          # 只应出现上述 5 个文件，不含 .env
git commit -m "docs: 初始化项目文档与协作规范" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 4: 合并到 `dev` 并删除功能分支**

```bash
git checkout dev
git merge --no-ff feature/docs -m "merge: 合并 feature/docs 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
git branch -d feature/docs
git log --graph --oneline --decorate --all
```

Expected: `main` 停在引导空提交（`git rev-parse main` 等于引导提交，全程未动）；`dev` 指向 `merge: 合并 feature/docs 到 dev`；`feature/docs` 的文档提交已合并并被删除；`main` 上没有任何文档或代码提交。

---

### Task 2: 后端工程骨架、配置、数据库会话与模型（`feature/backend-foundation`）

**Files:**
- Create: `backend/requirements.txt`、`backend/requirements-dev.txt`、`backend/.env.example`、`backend/.env`（本地生成，被忽略）
- Create: `backend/app/__init__.py`、`backend/app/core/__init__.py`、`backend/app/core/config.py`、`backend/app/core/time.py`、`backend/app/core/errors.py`
- Create: `backend/app/db/__init__.py`、`backend/app/db/base.py`、`backend/app/db/session.py`
- Create: `backend/app/models/__init__.py`、`user.py`、`conversation.py`、`message.py`
- Create: `backend/tests/__init__.py`、`backend/tests/conftest.py`、`backend/tests/test_foundation.py`

**Interfaces:**
- Consumes: 无
- Produces（后续任务依赖的精确签名）:
  - `app.core.config`: `Settings`（字段见下）、`get_settings() -> Settings`、模块级 `settings: Settings`；`Settings.cors_origins -> list[str]`、`Settings.llm_mode -> Literal["deepseek","mock"]`
  - `app.core.time`: `utcnow() -> datetime`（无时区 UTC）、`to_iso_utc(dt: datetime) -> str`（以 `Z` 结尾）
  - `app.core.errors`: `AppError(status_code: int, code: str, message: str)`、`register_exception_handlers(app: FastAPI) -> None`
  - `app.db.base`: `Base`
  - `app.db.session`: `engine`、`SessionLocal`（`sessionmaker`，`expire_on_commit=False`）、`get_db() -> Iterator[Session]`
  - `app.models`: `User`、`Conversation`、`Message`（表名 `users` / `conversations` / `messages`，字段严格按规格 §6）

- [ ] **Step 1: 创建阶段分支并安装依赖**

```bash
git checkout dev && git checkout -b feature/backend-foundation
cd backend
python -m venv .venv
.venv/Scripts/python.exe -m pip install --upgrade pip
```

`requirements.txt` 写入并安装：`fastapi`、`uvicorn[standard]`、`sqlalchemy`、`alembic`、`pymysql`、`cryptography`、`pydantic-settings`、`email-validator`、`pwdlib[argon2]`、`PyJWT`、`httpx`。`requirements-dev.txt` 写入 `-r requirements.txt` 与 `pytest`，随后 `.venv/Scripts/python.exe -m pip install -r requirements-dev.txt`，用 `pip freeze` 把两文件中的版本固定为已安装的精确版本（移除与本项目无关的间接包也可，但两文件必须可直接安装复现）。

- [ ] **Step 2: 写 `.env.example` 并生成本地 `.env`**

`.env.example` 逐行给出：`DATABASE_URL`、`JWT_SECRET_KEY=change-me-to-a-long-random-string-at-least-32-chars`、`JWT_ALGORITHM=HS256`、`ACCESS_TOKEN_EXPIRE_MINUTES=10080`、`COOKIE_NAME=access_token`、`COOKIE_SECURE=false`、`FRONTEND_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`、`DEEPSEEK_API_KEY=`、`DEEPSEEK_BASE_URL=https://api.deepseek.com`、`DEEPSEEK_MODEL=deepseek-flash`、`DEEPSEEK_THINKING=disabled`、`MOCK_STREAM_DELAY_MS=25`、`SQL_ECHO=false`。

本地生成真实 `backend/.env`：`DATABASE_URL=mysql+pymysql://root:root@127.0.0.1:3306/deepseek_chat?charset=utf8mb4`，`JWT_SECRET_KEY` 用 `python -c "import secrets; print(secrets.token_hex(32))"` 生成，其余同示例。验证 `git check-ignore backend/.env` 输出路径。

- [ ] **Step 3: 先写失败测试**

`tests/conftest.py` 必须在导入 `app` 之前设置环境变量：`DATABASE_URL` 指向临时目录下的 SQLite 文件（`sqlite+pysqlite:///<as_posix>`），`JWT_SECRET_KEY=test-secret-key-at-least-32-characters-long`，`MOCK_STREAM_DELAY_MS=0`，`FRONTEND_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`，`DEEPSEEK_API_KEY=`。提供 `client` fixture：每个用例 `Base.metadata.drop_all(engine)` → `create_all(engine)` → `with TestClient(app) as client: yield client`。

`tests/test_foundation.py` 用例名与断言：
- `test_settings_defaults_and_derived_properties`: `settings.llm_mode == "mock"`；`"http://localhost:5173"` 与 `"http://127.0.0.1:5173"` 都在 `settings.cors_origins`；把 `settings.DEEPSEEK_API_KEY` monkeypatch 为 `"sk-test"` 后 `llm_mode == "deepseek"`。
- `test_utc_helpers`: `utcnow().tzinfo is None`；`to_iso_utc(datetime(2026,1,2,3,4,5)) == "2026-01-02T03:04:05Z"`。
- `test_model_relationships_and_cascade`: 建 user → conversation → 两条 message，提交后删 conversation 再提交，`messages` 计数为 0、`users` 计数为 1；`user.conversations`、`conversation.messages` 可正常访问；`Message` 接受 50000 字符内容。
- `test_password_hash_column_is_long_enough`: `User.__table__.c.password_hash.type.length >= 255`；`email` 长度 255、`username` 长度 32、`title` 长度 100。

- [ ] **Step 4: 运行测试确认失败**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_foundation.py -q`
Expected: FAIL（`ModuleNotFoundError: app.core.config` 等）

- [ ] **Step 5: 实现配置、时间、错误模块**

- `config.py`：`BACKEND_DIR = Path(__file__).resolve().parents[2]`；`SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")`；`JWT_SECRET_KEY: str = Field(min_length=32)`；`DEEPSEEK_THINKING: Literal["disabled","enabled"] = "disabled"`；`cors_origins` 用逗号切分、strip、去空；`llm_mode` 按 `DEEPSEEK_API_KEY.strip()` 是否为空返回。
- `time.py` 按接口实现。
- `errors.py`：`AppError` 带三个属性；`register_exception_handlers` 注册：`AppError` → 对应状态码 + `{"detail":{"code":exc.code,"message":exc.message}}`；`RequestValidationError` → 422 `VALIDATION_ERROR` / `请求参数不合法`；`StarletteHTTPException` → 若 `detail` 已是 `{code,message}` 字典则原样，否则 `{"detail":{"code":"HTTP_ERROR","message":str(detail)}}`；`Exception` → 记录日志并返回 500 `INTERNAL_ERROR` / `服务器内部错误，请稍后重试`。

- [ ] **Step 6: 实现 Base、Session、模型**

- `session.py`：`create_engine(settings.DATABASE_URL, pool_pre_ping=True, echo=settings.SQL_ECHO, connect_args={"check_same_thread": False} if DATABASE_URL 以 sqlite 开头 else {})`；`SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)`；`get_db` 生成器 `try: yield db finally: db.close()`。
- 模型按规格 §6：`Integer` 主键；`User.email` unique + index、`User.username` unique；`Conversation.user_id` FK `users.id` `ondelete="CASCADE"`，索引 `(user_id, updated_at)`；`Message.conversation_id` FK `conversations.id` `ondelete="CASCADE"`，索引 `(conversation_id, id)`，`content` 使用 `Text().with_variant(MEDIUMTEXT, "mysql")`（`from sqlalchemy.dialects.mysql import MEDIUMTEXT`），`role` `String(16)` 并加 `CheckConstraint("role IN ('user','assistant')", name="ck_messages_role")`；关系配置 `cascade="all, delete-orphan"`、`passive_deletes=True`。`created_at`/`updated_at` 默认用 `utcnow`，`onupdate=utcnow`。
- 所有包目录含空 `__init__.py`；`models/__init__.py` 导出三个模型。

- [ ] **Step 7: 运行测试并提交**

Run: `cd backend && .venv/Scripts/python.exe -m pytest -q`
Expected: 4 passed（或全部用例通过）

```bash
git add backend/requirements.txt backend/requirements-dev.txt backend/.env.example backend/app backend/tests
git status --short          # 不得出现 backend/.env 或 backend/.venv
git commit -m "chore(backend): 初始化 FastAPI 工程配置与数据模型" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 3: Alembic 初始迁移与真实 MySQL 建库（`feature/backend-foundation`）

**Files:**
- Create: `backend/alembic.ini`、`backend/alembic/env.py`、`backend/alembic/script.py.mako`、`backend/alembic/versions/0001_initial.py`
- Modify: `README.md`（补充建库与迁移命令草稿）

**Interfaces:**
- Consumes: Task 2 的 `settings.DATABASE_URL`、`Base.metadata`、`app.models`
- Produces: MySQL 数据库 `deepseek_chat` 与三张表；`alembic upgrade head` / `alembic downgrade base` 可用；revision id `"0001_initial"`

- [ ] **Step 1: 创建数据库并确认当前分支**

```bash
git branch --show-current   # feature/backend-foundation
mysql -h 127.0.0.1 -P 3306 -u root -proot -e "CREATE DATABASE IF NOT EXISTS deepseek_chat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

- [ ] **Step 2: 初始化 Alembic 并配置 `env.py`**

在 `backend/` 执行 `.venv/Scripts/python.exe -m alembic init alembic`。修改：
- `alembic.ini`：`script_location = alembic`，保留 `sqlalchemy.url` 占位（env.py 覆盖）。
- `alembic/env.py`：把 `backend/` 加入 `sys.path`；导入 `from app.core.config import settings`、`from app.db.base import Base`、`import app.models  # noqa: F401`；`config.set_main_option("sqlalchemy.url", settings.DATABASE_URL.replace("%", "%%"))`；`target_metadata = Base.metadata`；`context.configure(..., target_metadata=target_metadata, compare_type=True)`。

- [ ] **Step 3: 生成并检查迁移**

```bash
.venv/Scripts/python.exe -m alembic revision --autogenerate -m "initial schema"
```

把生成的 `alembic/versions/<hash>_initial_schema.py` 重命名为 `0001_initial.py`，`revision = "0001_initial"`、`down_revision = None`。检查 `upgrade()` 必须创建 `users`、`conversations`、`messages` 三表，含所有唯一约束、索引、`ondelete="CASCADE"` 外键、`messages.content` 的 MySQL `MEDIUMTEXT` 变体、`ck_messages_role` 检查约束；`downgrade()` 按 `messages` → `conversations` → `users` 顺序删除。

- [ ] **Step 4: 在真实 MySQL 上执行升级、回滚、再升级并核对结构**

```bash
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m alembic downgrade base
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m alembic current        # 期望 0001_initial (head)
mysql -h 127.0.0.1 -P 3306 -u root -proot deepseek_chat -e "SHOW TABLES; SHOW CREATE TABLE users\\G SHOW CREATE TABLE conversations\\G SHOW CREATE TABLE messages\\G"
```

Expected: 3 张表；`users` 有 `uq`/唯一索引于 email、username；`conversations` 有 `(user_id, updated_at)` 索引；`messages` 有 `(conversation_id, id)` 索引、外键 `ON DELETE CASCADE`、`content` 为 `mediumtext`；字符集 `utf8mb4`。

- [ ] **Step 5: 复跑测试并提交**

Run: `cd backend && .venv/Scripts/python.exe -m pytest -q` → 全部通过。

```bash
git add backend/alembic.ini backend/alembic README.md
git commit -m "feat(db): 添加 Alembic 初始迁移并建库" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 6: 合并 `feature/backend-foundation` 到 `dev`**

```bash
git checkout dev
git merge --no-ff feature/backend-foundation -m "merge: 合并 feature/backend-foundation 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd backend && .venv/Scripts/python.exe -m pytest -q
cd .. && git branch -d feature/backend-foundation
```

### Task 4: 密码哈希与 JWT/Cookie 工具（`feature/backend-auth`）

**Files:**
- Create: `backend/app/core/security.py`
- Create: `backend/tests/test_security.py`

**Interfaces:**
- Consumes: `app.core.config.settings`
- Produces（`app.core.security`）:
  - `hash_password(password: str) -> str`
  - `verify_password(password: str, password_hash: str) -> tuple[bool, str | None]`（成功返回 `(True, 新哈希或 None)`，失败 `(False, None)`）
  - `create_access_token(user_id: int, expires_minutes: int | None = None) -> str`（HS256；claims `sub=str(user_id)`、`iat`、`exp`；`expires_minutes` 为空取 `settings.ACCESS_TOKEN_EXPIRE_MINUTES`）
  - `decode_access_token(token: str) -> int | None`（任何签名/过期/格式/sub 非整数错误都返回 `None`）
  - `set_auth_cookie(response: Response, token: str) -> None`；`clear_auth_cookie(response: Response) -> None`（`max_age=有效期秒数`、`httponly=True`、`samesite="lax"`、`secure=settings.COOKIE_SECURE`、`path="/"`；清除用 `delete_cookie` 同 path/samesite/secure）

- [ ] **Step 1: 切分支并写失败测试**

```bash
git checkout dev && git checkout -b feature/backend-auth
```

`tests/test_security.py`（不依赖 client 的纯单元测试）：
- `test_hash_password_uses_argon2_and_verifies`: 哈希不等于明文、以 `$argon2` 开头；正确密码返回 `(True, None)` 或更新哈希；错误密码 `(False, None)`。
- `test_access_token_roundtrip`: `create_access_token(42)` 解码为 `42`；`decode_access_token("not-a-token") is None`；把 token 末位字符改掉后为 `None`。
- `test_expired_token_is_rejected`: `create_access_token(42, expires_minutes=-1)` 解码为 `None`。
- `test_auth_cookie_attributes`: 用 `starlette.responses.Response` 调 `set_auth_cookie(resp, "tok")`，`resp.headers["set-cookie"]` 同时含 `access_token=tok`、`HttpOnly`、`SameSite=lax`、`Path=/`、`Max-Age=604800`；`clear_auth_cookie` 产生 `Max-Age=0`。

- [ ] **Step 2: 运行确认失败**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_security.py -q` → FAIL（模块不存在）

- [ ] **Step 3: 实现 `app/core/security.py`**

`password_hash = PasswordHash.recommended()`（pwdlib）；哈希用 `password_hash.hash`，校验用 `password_hash.verify_and_update(password, hashed)`；JWT 用 `jwt.encode` / `jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])`（`aud`/`iss` 不设）；`sub` 必须是字符串，解析时 `int(sub)` 失败返回 `None`。日志中不得输出密码或 token。

- [ ] **Step 4: 运行通过并提交**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_security.py -q` → 4 passed

```bash
git add backend/app/core/security.py backend/tests/test_security.py
git commit -m "feat(auth): 添加密码哈希与 JWT 工具" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 5: 注册/登录/退出/me 接口、应用装配与防护（`feature/backend-auth`）

**Files:**
- Create: `backend/app/schemas/__init__.py`、`backend/app/schemas/common.py`、`backend/app/schemas/auth.py`
- Create: `backend/app/services/__init__.py`、`backend/app/services/auth_service.py`
- Create: `backend/app/api/__init__.py`、`backend/app/api/deps.py`、`backend/app/api/routes/__init__.py`、`backend/app/api/routes/auth.py`、`backend/app/api/routes/meta.py`
- Create: `backend/app/main.py`
- Modify: `backend/tests/conftest.py`（增加注册辅助函数/多客户端工厂）
- Create: `backend/tests/test_auth.py`、`backend/tests/test_app.py`

**Interfaces:**
- Consumes: Task 2/4 的 `settings`、`AppError`、`get_db`、`User`、`security` 函数、`to_iso_utc`
- Produces:
  - `schemas/common.py`: `UtcDatetime = Annotated[datetime, PlainSerializer(...)]`，JSON 序列化为以 `Z` 结尾的 ISO 8601 字符串
  - `schemas/auth.py`: `RegisterRequest(username, email, password)`、`LoginRequest(email, password)`、`UserOut(id, email, username, created_at)`（`from_attributes=True`）、`AuthResponse(user: UserOut)`
  - `services/auth_service.py`: `register_user(db, *, username: str, email: str, password: str) -> User`；`authenticate_user(db, *, email: str, password: str) -> User | None`
  - `api/deps.py`: `get_current_user(request: Request, db: Session = Depends(get_db)) -> User`（失败抛 `AppError(401, "NOT_AUTHENTICATED", "请先登录或登录已过期")`）
  - `api/routes/auth.py`: `router = APIRouter(prefix="/auth", tags=["auth"])`，端点 `POST /register`(201)、`POST /login`(200)、`POST /logout`(204)、`GET /me`(200)
  - `api/routes/meta.py`: `router = APIRouter(tags=["meta"])`，`GET /health` → `{"status":"ok"}`；`GET /meta` → `{"llm_mode": settings.llm_mode, "model": settings.DEEPSEEK_MODEL}`
  - `main.py`: `create_app() -> FastAPI` 与模块级 `app = create_app()`；路由以 `prefix="/api"` 注册 meta 与 auth 路由

- [ ] **Step 1: 写失败测试**

`tests/test_auth.py`（使用 `client` fixture；可加 `register_user(client, ...)` 辅助返回 response）：
- `test_register_success_sets_httponly_cookie_and_returns_user`: 201；`user` 只含 `id/email/username/created_at` 且无 `password_hash`；`created_at` 以 `Z` 结尾；响应头 `set-cookie` 含 `HttpOnly`、`SameSite=lax`、`Path=/`；随后 `GET /api/auth/me` 200 且 email 为小写。
- `test_register_normalizes_and_hashes_password`: 用 `" Alice@Example.com "`、`" Alice "` 注册后，库里 `email == "alice@example.com"`、`username == "Alice"`；`password_hash != 明文` 且以 `$argon2` 开头。
- `test_register_duplicate_email_case_insensitive`: 先 `alice@example.com` 再 `ALICE@example.com`（不同用户名）→ 409，`detail == {"code":"EMAIL_TAKEN","message":"该邮箱已被注册"}`。
- `test_register_duplicate_username_case_insensitive`: `Alice` 后再用 `alice`、不同邮箱 → 409 `USERNAME_TAKEN`；中文用户名 `小明` 可注册。
- `test_register_validation_errors`: 非法邮箱、7 位密码、65 位密码、`a`、含空格的用户名 `"a b"`、缺字段分别 → 422 且 `detail.code == "VALIDATION_ERROR"`，`message == "请求参数不合法"`。
- `test_login_success_and_failure`: 正确凭据 200 + 新 Cookie；错误密码与不存在邮箱都返回 401 且 `detail == {"code":"INVALID_CREDENTIALS","message":"邮箱或密码错误"}`；登录邮箱大小写与首尾空格不敏感（`" ALICE@example.com "` 成功）。
- `test_me_requires_valid_cookie`: 无 Cookie 401 `NOT_AUTHENTICATED`；伪造 token 401；`create_access_token(user_id, expires_minutes=-1)` 写入 cookie 后 401；退出后再访问 401。
- `test_logout_clears_cookie`: 注册后 `POST /api/auth/logout` → 204，`set-cookie` 含 `Max-Age=0`；之后 `/me` 401。

`tests/test_app.py`：
- `test_health_and_meta`: `/api/health` 200 `{"status":"ok"}`；`/api/meta` 200 且 `llm_mode=="mock"`、`model=="deepseek-flash"`；monkeypatch `settings.DEEPSEEK_API_KEY="sk-x"` 后 `llm_mode=="deepseek"`。
- `test_origin_guard_blocks_untrusted_post`: `POST /api/auth/login` 带 `Origin: http://evil.example` → 403，`detail.code == "FORBIDDEN_ORIGIN"`；带 `Origin: http://localhost:5173` 的非法登录请求返回 401（未被拦截）；无 Origin 的 POST 正常进入业务（401）。
- `test_cors_preflight_and_headers`: `OPTIONS /api/auth/login` 带 `Origin: http://localhost:5173`、`Access-Control-Request-Method: POST`、`Access-Control-Request-Headers: content-type` → 200，响应 `access-control-allow-origin == http://localhost:5173` 且 `access-control-allow-credentials == true`；不在白名单的 Origin 预检不带 `access-control-allow-origin`。
- `test_unknown_api_route_uses_error_envelope`: `GET /api/nope` → 404，`detail` 为 `{code,message}` 对象（`HTTP_ERROR`）。

- [ ] **Step 2: 运行确认失败**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_auth.py tests/test_app.py -q` → FAIL（`app.main` 不存在）

- [ ] **Step 3: 实现 schemas、service、deps 与路由**

- `schemas/auth.py`：`RegisterRequest` 用 `field_validator("username")` 执行 strip 后校验 2–24 字符及 `^[A-Za-z0-9_\u4e00-\u9fff]+$`（失败抛 `ValueError("用户名格式不正确")`）；`email` 的规范化必须用 `@field_validator("email", mode="before")` 在 `EmailStr` 校验**之前**执行 `strip().lower()`，长度 >254 直接抛 `ValueError`；`password: str = Field(min_length=8, max_length=64)`。`LoginRequest` 的 email 同样用 `mode="before"` validator 做 strip/lower/≤254 后再交给 `EmailStr`，`password` 长度 1–128。响应 schema 用 `UtcDatetime`。
- `auth_service.py`：`register_user` 先规范化，`select(User).where(User.email == email)` 与 `select(User).where(func.lower(User.username) == username.lower())` 预查并抛 `AppError(409, "EMAIL_TAKEN", "该邮箱已被注册")` / `AppError(409, "USERNAME_TAKEN", "该用户名已被使用")`；写入后 `db.commit()`，捕获 `IntegrityError` → `rollback()` 并重新检查映射 409（兜底 `AppError(409, "EMAIL_TAKEN", "该邮箱已被注册")`）。`authenticate_user` 按规范化 email 查用户；不存在返回 `None`；`verify_password` 失败返回 `None`；`verify_and_update` 返回新哈希时更新 `password_hash` 并提交。
- `api/routes/auth.py`：注册/登录成功用 `create_access_token(user.id)` + `set_auth_cookie(response, token)`（注册响应 `status_code=201`；登录用同一 `AuthResponse`）；`/me` 返回 `{"user": current_user}`；`/logout` 用 `Response(status_code=204)` + `clear_auth_cookie`。登录失败抛 `AppError(401, "INVALID_CREDENTIALS", "邮箱或密码错误")`，不得区分账号是否存在。
- `deps.py` 按接口实现：读 `request.cookies.get(settings.COOKIE_NAME)` → `decode_access_token` → 查库，任一失败或用户不存在抛 401。
- `main.py`：`create_app()` 创建 `FastAPI(title="DeepSeek Chat API", version="0.1.0")`；`app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True, allow_methods=["GET","POST","DELETE","OPTIONS"], allow_headers=["Content-Type"])`；随后注册 HTTP 中间件：若 `request.method in {"POST","PUT","PATCH","DELETE"}` 且存在 `Origin` 头且 `origin not in settings.cors_origins` → 返回 `JSONResponse(403, {"detail":{"code":"FORBIDDEN_ORIGIN","message":"请求来源不被允许"}})`，否则 `await call_next(request)`；调用 `register_exception_handlers(app)`；`include_router(meta_router, prefix="/api")`、`include_router(auth_router, prefix="/api")`。启动日志在无 Key 时打印一次警告（不含密钥）。

- [ ] **Step 4: 运行通过并提交**

Run: `cd backend && .venv/Scripts/python.exe -m pytest -q` → 全部通过（含 Task 2/4 用例）

```bash
git add backend/app backend/tests
git commit -m "feat(auth): 实现注册、登录、退出与会话恢复接口" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 5: 合并阶段分支到 `dev`**

```bash
git checkout dev
git merge --no-ff feature/backend-auth -m "merge: 合并 feature/backend-auth 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd backend && .venv/Scripts/python.exe -m pytest -q
cd .. && git branch -d feature/backend-auth
```

---

### Task 6: 会话列表/详情/删除接口与标题、归属校验（`feature/backend-chat`）

**Files:**
- Create: `backend/app/schemas/chat.py`
- Create: `backend/app/services/chat_service.py`（本任务实现标题/归属/列表/详情/删除；Task 8 追加聊天函数）
- Create: `backend/app/api/routes/conversations.py`
- Modify: `backend/app/main.py`（注册 conversations 路由）
- Create: `backend/tests/test_conversations.py`

**Interfaces:**
- Consumes: Task 5 的 `get_current_user`、`AppError`、`UtcDatetime`、`get_db`、模型
- Produces:
  - `schemas/chat.py`: `MessageOut(id, role, content, created_at)`、`ConversationOut(id, title, created_at, updated_at)`、`ConversationDetail(ConversationOut)` 含 `messages: list[MessageOut]`、`ConversationListOut(items: list[ConversationOut])`（全部 `from_attributes=True`）
  - `services/chat_service.py`:
    - `make_title(content: str) -> str`
    - `get_owned_conversation(db: Session, user_id: int, conversation_id: int) -> Conversation`（不存在或非本人抛 `AppError(404, "CONVERSATION_NOT_FOUND", "对话不存在或已被删除")`）
    - `list_conversations(db: Session, user_id: int) -> list[Conversation]`
    - `get_conversation_detail(db: Session, user_id: int, conversation_id: int) -> Conversation`（消息按 `id ASC`）
    - `delete_conversation(db: Session, user_id: int, conversation_id: int) -> None`
  - `api/routes/conversations.py`: `router = APIRouter(prefix="/conversations", tags=["conversations"])`；`GET ""` → `ConversationListOut`；`GET "/{conversation_id}"` → `ConversationDetail`；`DELETE "/{conversation_id}"` → 204

- [ ] **Step 1: 写失败测试**

```bash
git checkout dev && git checkout -b feature/backend-chat
```

`tests/test_conversations.py`（用 `SessionLocal` 直接造数；每个测试准备用户 A、B，各自通过 `client` 注册获得 Cookie；用独立 `TestClient` 或清 cookie 区分身份）：
- `test_make_title_rules`: `"  你好\\n\\n  世界  "` → `"你好 世界"`；30 个字符不截断；31 个 `"a"` → 30 个 `"a" + "…"`；空白 → `"新对话"`。
- `test_list_only_own_conversations_sorted_desc`: A 有 3 个会话（`updated_at` 分别为 1/3/2 天前）、B 有 1 个；A 的 `items` 长度为 3、顺序正确、不含 B 的 id。
- `test_detail_returns_messages_ascending_and_blocks_other_user`: A 的会话含 2 条消息返回顺序正确；B 请求 A 的会话 → 404 `CONVERSATION_NOT_FOUND`；未知 id → 404。
- `test_delete_own_conversation_cascades_messages`: A 删除自己的 → 204；库中会话与其消息均不存在；B 删除 A 的 → 404 且 A 的数据仍在。
- `test_requires_authentication`: 未登录 `GET /api/conversations` → 401。

- [ ] **Step 2: 运行确认失败**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_conversations.py -q` → FAIL（模块/路由不存在）

- [ ] **Step 3: 实现**

- `make_title`：`re.sub(r"\\s+", " ", content).strip()`，空 → `"新对话"`，`len > 30` 时 `text[:30] + "…"`。
- 列表查询 `select(Conversation).where(Conversation.user_id == user_id).order_by(Conversation.updated_at.desc(), Conversation.id.desc())`；详情用 `selectinload(Conversation.messages)` 并在查询中按 `Message.id.asc()` 排序（或 `relationship(order_by=Message.id)`）；删除 `db.delete(conv)` + `db.commit()`（ORM 级联 + 数据库外键双保险）。
- 路由全部用 `Depends(get_db)`、`Depends(get_current_user)`，响应模型用上述 schema；`delete` 返回 `Response(status_code=204)`。
- `main.py` include `conversations_router, prefix="/api"`。

- [ ] **Step 4: 运行通过并提交**

Run: `cd backend && .venv/Scripts/python.exe -m pytest -q` → 全部通过

```bash
git add backend/app/schemas/chat.py backend/app/services/chat_service.py backend/app/api/routes/conversations.py backend/app/main.py backend/tests/test_conversations.py
git commit -m "feat(chat): 添加会话列表、详情与删除接口" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

### Task 7: LLM 提供层（DeepSeek 流解析 + 模拟回复 + 错误映射）（`feature/backend-chat`）

**Files:**
- Create: `backend/app/services/llm.py`
- Create: `backend/tests/test_llm.py`

**Interfaces:**
- Consumes: `settings`（`DEEPSEEK_API_KEY/BASE_URL/MODEL/THINKING`、`MOCK_STREAM_DELAY_MS`）
- Produces（`app.services.llm`）:
  - `class LLMError(Exception)`，属性 `code: str`、`message: str`
  - `stream_chat(messages: list[dict[str, str]]) -> Iterator[str]`：Key 为空走 `_stream_mock`，否则走 `_stream_deepseek`
  - `_stream_mock(messages: list[dict[str, str]]) -> Iterator[str]`
  - `_stream_deepseek(messages: list[dict[str, str]]) -> Iterator[str]`
  - `_parse_deepseek_stream(lines: Iterable[str]) -> Iterator[str]`（纯函数，便于单测）
  - `_error_for_status(status_code: int) -> LLMError`

- [ ] **Step 1: 写失败测试 `tests/test_llm.py`**

- `test_mock_reply_content_and_streaming`: 调用 `stream_chat([{"role":"user","content":"你好  DeepSeek"}])`（Key 为空）并拼接结果，结果以 `"当前未配置 DeepSeek API Key，正在使用演示模式回复。"` 开头，包含 `“你好 DeepSeek”` 与 `"点击“停止生成”可以中断回复"`；分片数量 > 1；无用户消息时不抛异常。
- `test_mock_snippet_is_truncated_to_60_chars`: 用户内容 80 个 `"字"`，完整回复包含 60 个 `"字"` + `"…"`，不包含 61 个连续 `"字"`。
- `test_error_for_status_mapping`: 401→`LLM_AUTH_ERROR`，402→`LLM_INSUFFICIENT_BALANCE`，429→`LLM_RATE_LIMIT`，400→`LLM_BAD_REQUEST`，500/503/418→`LLM_UPSTREAM_ERROR`；每个 `message` 为非空中文。
- `test_parse_deepseek_stream`: 输入含 `data: {"choices":[{"delta":{"role":"assistant","content":""}}]}`、三条 `content` 增量（`"你"`, `"好"`, `"，世界"`）、含 `reasoning_content` 的 chunk（应被忽略）、空行、`data: [DONE]` → 产出 `["你","好","，世界"]`；无法解析的 `data: {oops` 被跳过且不抛异常；`finish_reason: "content_filter"` 且无任何内容时抛 `LLMError(code="LLM_CONTENT_FILTER")`；`finish_reason: "insufficient_system_resource"` 且无内容时抛 `LLMError(code="LLM_UPSTREAM_ERROR")`。
- `test_stream_chat_selects_provider`: Key 为空时结果含演示模式字样；monkeypatch `settings.DEEPSEEK_API_KEY="sk-test"` 且 monkeypatch `llm._stream_deepseek` 为返回 `iter(["A","B"])` 的假函数时，`list(stream_chat([...])) == ["A","B"]`。
- `test_deepseek_request_shape`（用 monkeypatch 替换 `llm.httpx.Client` 为假客户端，记录 `stream(method, url, json=..., headers=...)` 参数并提供上下文管理器返回 200 与 SSE 行）：断言 URL 为 `https://api.deepseek.com/chat/completions`，`Authorization == "Bearer sk-test"`，`json["model"] == "deepseek-flash"`，`json["stream"] is True`，`json["thinking"] == {"type":"disabled"}`，`json["messages"] == [{"role":"user","content":"hi"}]`，且产出解析后的文本。
- `test_deepseek_http_error_and_connection_error`: 假客户端返回 401 → 抛 `LLMError` 且 `code == "LLM_AUTH_ERROR"`；`httpx.ConnectError("boom")` → `LLM_CONNECTION_ERROR`；`httpx.ReadTimeout("slow")` → `LLM_CONNECTION_ERROR`；日志不含 `sk-test`。

- [ ] **Step 2: 运行确认失败**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_llm.py -q` → FAIL（模块不存在）

- [ ] **Step 3: 实现 `app/services/llm.py`**

- `_stream_mock` 回复文案（固定）：
  `"当前未配置 DeepSeek API Key，正在使用演示模式回复。\n\n你刚才说的是：“{snippet}”\n\n在 `backend/.env` 中配置 `DEEPSEEK_API_KEY` 并重启后端后，这里就会由 DeepSeek 模型真实回答。现在你仍然可以体验流式输出、Markdown 渲染和会话历史保存：\n\n- 左侧会话列表会保存这次对话\n- 刷新页面后历史仍然存在\n- 点击“停止生成”可以中断回复\n\n配置好 Key 后，再来和我聊聊吧！"`
  其中 `snippet` 取最后一条 `role=="user"` 的内容，`re.sub(r"\s+", " ", content).strip()` 后截前 60 字符，超出加 `…`；无用户消息时 snippet 为 `"（空消息）"`。按每 6 个字符切片 yield，每片前若 `MOCK_STREAM_DELAY_MS > 0` 则 `time.sleep(ms/1000)`。
- `_stream_deepseek`：`httpx.Client(timeout=httpx.Timeout(connect=10.0, read=120.0, write=10.0, pool=10.0))`，`with client.stream("POST", url, headers={...}, json=payload) as resp:`；`resp.status_code != 200` 时读取 `resp.read()`/`resp.text`，`logger.error("DeepSeek API error status=%s body=%s", status, body[:500])`（严禁记录 headers/Key），抛 `_error_for_status(status)`；200 时 `yield from _parse_deepseek_stream(resp.iter_lines())`。捕获 `httpx.TimeoutException`/`httpx.NetworkError`/`httpx.RequestError` → `LLMError("LLM_CONNECTION_ERROR", "无法连接 DeepSeek 服务，请检查网络后重试")`。
- `_parse_deepseek_stream`：逐行 `strip()`；忽略空行与非 `data:` 行；取 `line[5:].strip()`；`[DONE]` 结束；`json.loads` 失败记录 warning 并跳过；遍历 `choices[0]`，忽略 `reasoning_content`，仅 yield 非空 `delta.content`；记录 `finish_reason`；若流结束（或遇到非空 finish_reason）且累计内容为空：`content_filter` → 抛 `LLMError("LLM_CONTENT_FILTER", "模型回复被安全策略拦截，请调整问题后重试")`；`insufficient_system_resource` → 抛 `LLMError("LLM_UPSTREAM_ERROR", "DeepSeek 服务暂时不可用，请稍后再试")`。
- `_error_for_status` 映射表同规格 §7.5；未知状态归 `LLM_UPSTREAM_ERROR`。

- [ ] **Step 4: 运行通过并提交**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_llm.py -q` → 全部通过

```bash
git add backend/app/services/llm.py backend/tests/test_llm.py
git commit -m "feat(chat): 实现 DeepSeek 与模拟回复提供层" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 8: 流式聊天接口 `POST /api/chat` 与消息落库（`feature/backend-chat`）

**Files:**
- Modify: `backend/app/schemas/chat.py`（新增 `ChatRequest`）
- Modify: `backend/app/services/chat_service.py`（新增 `build_llm_context`、`prepare_chat`、`save_assistant_message`）
- Create: `backend/app/api/routes/chat.py`
- Modify: `backend/app/main.py`（注册 chat 路由）
- Create: `backend/tests/test_chat.py`

**Interfaces:**
- Consumes: Task 6 的 `make_title`、`get_owned_conversation`、`ConversationOut`、`MessageOut`；Task 7 的 `stream_chat`、`LLMError`
- Produces:
  - `ChatRequest(conversation_id: int | None = Field(default=None, ge=1), content: str)`；`content` validator：`strip()` 后 1–8000 字符，否则 `ValueError`
  - `build_llm_context(messages: Sequence[Message], max_messages: int = 40, max_chars: int = 24000) -> list[dict[str, str]]`
  - `prepare_chat(db: Session, user_id: int, conversation_id: int | None, content: str) -> tuple[Conversation, Message, list[dict[str, str]]]`（校验归属/新建会话/存 user 消息/更新 `updated_at`/提交；返回 ORM 对象与上下文）
  - `save_assistant_message(conversation_id: int, content: str) -> tuple[dict, dict] | None`（内部新建 `SessionLocal()`；会话不存在返回 `None`；否则存 `assistant` 消息、更新会话 `updated_at`、提交，返回 `(message_dict, conversation_dict)`，均为 JSON 模式已序列化字典）
  - `app/api/routes/chat.py`: `router = APIRouter(tags=["chat"])`；`sse_event(event: str, data: dict) -> str`；`stream_chat_response(*, conversation_id: int, meta_payload: dict, llm_messages: list[dict[str, str]]) -> Iterator[str]`；端点 `@router.post("/chat")` 返回 `StreamingResponse(..., media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})`

- [ ] **Step 1: 写失败测试 `tests/test_chat.py`**

测试辅助：`parse_sse(text) -> list[tuple[str, dict]]` 按空行切分并解析 `event:`/`data:`；`fake_llm(monkeypatch, factory)` 把 `app.api.routes.chat.stream_chat` 替换为可控生成器（`yield` 给定分片，或在分片后 `raise LLMError(...)` / `RuntimeError`）；`register_user(client, ...)`。

- `test_build_llm_context_window_and_limits`（纯单元）：构造 45 条交替消息（user 开头）→ 结果长度 40、第一条 `role=="user"`、最后一条是第 45 条；构造 8 条每条 5000 字符的消息 → 结果累计字符 ≤24000、按原顺序、首条为用户、包含最新消息；即使窗口最前面是 assistant 也会被丢弃直到以 user 开头。
- `test_chat_new_conversation_streams_and_persists`: 发送 `{"conversation_id": null, "content": "请介绍一下自己"}`，假 LLM 产出 `["你好", "，我是 ", "DeepSeek"]`；事件顺序 `meta` → 3×`delta` → `done`；`meta.conversation.title == "请介绍一下自己"`，`meta.user_message.role == "user"`；`done.assistant_message.content == "你好，我是 DeepSeek"` 且 `role == "assistant"`；`done.conversation.id == meta.conversation.id`；数据库中存在 1 个会话、2 条消息（user 在前 assistant 在后）。
- `test_chat_continues_existing_and_sends_context`: 先建会话并发送第一条；第二次带 `conversation_id` 发送 `"继续"`；假 LLM 记录收到的 `messages`：最后一次调用最后一条为 `{"role":"user","content":"继续"}`，前面包含首轮 user 与 assistant 消息；数据库助手消息数 +1，会话列表仍只有 1 个会话；响应头 `content-type` 以 `text/event-stream` 开头。
- `test_chat_validation_errors`: `content` 为 `""`、`"   \\n  "`、8001 个 `"a"`、缺字段 → 422 `VALIDATION_ERROR`；`conversation_id: 0` → 422；均不产生会话/消息。
- `test_chat_rejects_other_users_or_missing_conversation`: 用户 B 带用户 A 的 `conversation_id` → 404 `CONVERSATION_NOT_FOUND`；未知 id 同样 404；不写入新消息；未登录 → 401。
- `test_chat_provider_error_before_content`: 假 LLM 立刻 `raise LLMError("LLM_RATE_LIMIT", "DeepSeek 请求过于频繁，请稍后再试")`；事件为 `meta`、`error`；`error` 含 `code/message` 且不含 `assistant_message`；数据库中只有 user 消息、没有 assistant 消息，会话保留。
- `test_chat_provider_error_after_partial_saves_partial`: 假 LLM 先 yield `"部分"`、`"内容"` 再抛 `LLMError("LLM_UPSTREAM_ERROR", "DeepSeek 服务暂时不可用，请稍后再试")`；事件 `meta`、2×`delta`、`error`；`error.assistant_message.content == "部分内容"`；数据库中保存了该部分 assistant 消息；会话 `updated_at` 已更新。
- `test_chat_unexpected_provider_exception_is_wrapped`: 假 LLM 抛 `RuntimeError("boom")`；得到 `error.code == "LLM_UPSTREAM_ERROR"` 与固定中文提示，不泄露 `"boom"` 或堆栈。
- `test_chat_empty_provider_output_returns_error`: 假 LLM 产出为空迭代 → `meta`、`error.code == "LLM_EMPTY_RESPONSE"`、不保存 assistant 消息。
- `test_chat_generator_close_persists_partial`: 用假 LLM 分片 `["第一段", "第二段", "第三段"]`；直接构造 `gen = stream_chat_response(conversation_id=conv_id, meta_payload=meta, llm_messages=msgs)`；`next(gen)` 取 meta，`next(gen)` 取第一段 delta 后 `gen.close()`；数据库中 conversation 下有且仅有一条 assistant 消息且 `content == "第一段"`。
- `test_chat_mock_mode_end_to_end`: 不替换 provider，发送 `"测试演示模式"`；事件顺序以 `meta` 开始、以 `done` 结束，拼接 delta 含 `"演示模式"`；列表接口可看到新会话。

- [ ] **Step 2: 运行确认失败**

Run: `cd backend && .venv/Scripts/python.exe -m pytest tests/test_chat.py -q` → FAIL（`chat` 路由不存在）

- [ ] **Step 3: 实现上下文、准备与保存**

- `build_llm_context`：按传入顺序（应为 id 升序）从末尾向前累加，满足 `len < max_messages` 且 `total + len(m.content) <= max_chars` 才纳入；随后恢复升序并丢弃开头连续的 `assistant`，返回 `[{"role": m.role, "content": m.content}]`。
- `prepare_chat`：`content` 已在 schema 中 strip；`conversation_id is None` 时新建 `Conversation(user_id=user_id, title=make_title(content))` 并 `db.add` + `db.flush()`；否则 `get_owned_conversation`；创建 `Message(conversation_id=conv.id, role="user", content=content)`；更新 `conv.updated_at = utcnow()`；`db.commit()`；`db.refresh(conv)`、`db.refresh(user_msg)`；查询该会话全部消息按 `id ASC`，`build_llm_context` 后返回。
- `save_assistant_message`：`with SessionLocal() as db:` 取 `db.get(Conversation, conversation_id)`，为 `None` 返回 `None`；`now = utcnow()`；插入 `Message(role="assistant", content=content, created_at=now)`、`conv.updated_at = now`、`db.commit()`、`db.refresh(msg)`/`db.refresh(conv)`；返回 `(MessageOut.model_validate(msg).model_dump(mode="json"), ConversationOut.model_validate(conv).model_dump(mode="json"))`。`content` 为空不得调用此函数。

- [ ] **Step 4: 实现路由与生成器**

端点流程：`payload: ChatRequest`、`current_user`、`db` → `conv, user_msg, llm_messages = prepare_chat(...)` → `meta_payload = {"conversation": ConversationOut.model_validate(conv).model_dump(mode="json"), "user_message": MessageOut.model_validate(user_msg).model_dump(mode="json")}` → 返回 `StreamingResponse(stream_chat_response(conversation_id=conv.id, meta_payload=meta_payload, llm_messages=llm_messages), ...)`。

`stream_chat_response` 行为（严格遵守）：
1. 先 `yield sse_event("meta", meta_payload)`。
2. `provider = stream_chat(llm_messages)`，在 `try/finally` 内迭代并在 `finally` 调用 `provider.close()`（若有），收集 `parts` 并 `yield sse_event("delta", {"content": delta})`。
3. 正常结束：`full = "".join(parts)`；为空 → `yield sse_event("error", {"code":"LLM_EMPTY_RESPONSE","message":"模型没有返回内容，请稍后重试"})` 并返回；否则 `result = save_assistant_message(conversation_id, full)`；`None` → `yield` error `CONVERSATION_NOT_FOUND`；成功 → `yield sse_event("done", {"conversation": result[1], "assistant_message": result[0]})`。
4. `except LLMError as exc`：若有部分内容，`result = save_assistant_message(conversation_id, partial)`，payload 加 `"assistant_message": result[0]`（仅当 result 非 None）；`yield sse_event("error", payload)`。
5. `except GeneratorExit`：若尚未保存且 `partial` 非空 → `save_assistant_message(conversation_id, partial)`（包在 try/except 中只记日志）；然后 `raise`；不得在 `GeneratorExit` 处理中 `yield`。
6. 其他 `Exception`：`logger.exception(...)`，按 `LLMError("LLM_UPSTREAM_ERROR", "生成回复时出现异常，请稍后重试")` 同样处理（有部分则先保存并附带）。
`save_assistant_message` 用独立 Session，不得复用请求级 `db`。

- [ ] **Step 5: 运行后端全量测试**

Run: `cd backend && .venv/Scripts/python.exe -m pytest -q` → 全部通过

```bash
git add backend/app/schemas/chat.py backend/app/services/chat_service.py backend/app/api/routes/chat.py backend/app/main.py backend/tests/test_chat.py
git commit -m "feat(chat): 实现流式聊天接口与会话持久化" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 6: 真实 MySQL 冒烟（mock 模式）**

启动后端：`cd backend && .venv/Scripts/python.exe -m uvicorn app.main:app --port 8000`（后台运行），然后在 Git Bash 用临时 cookie 文件执行并核对输出：

```bash
curl -s http://127.0.0.1:8000/api/health                       # {"status":"ok"}
curl -s http://127.0.0.1:8000/api/meta                         # llm_mode: "mock"
curl -s -c /tmp/ds.cookies -H "Content-Type: application/json" -d '{"username":"smoke","email":"smoke@example.com","password":"password123"}' http://127.0.0.1:8000/api/auth/register
curl -s -b /tmp/ds.cookies http://127.0.0.1:8000/api/auth/me
curl -sN -b /tmp/ds.cookies -H "Content-Type: application/json" -d '{"conversation_id":null,"content":"你好，冒烟测试"}' http://127.0.0.1:8000/api/chat   # 依次出现 meta/delta/done
curl -s -b /tmp/ds.cookies http://127.0.0.1:8000/api/conversations              # 含刚创建的会话
mysql -h 127.0.0.1 -P 3306 -u root -proot deepseek_chat -e "SELECT COUNT(*) AS users FROM users; SELECT COUNT(*) AS msgs FROM messages;"
curl -s -b /tmp/ds.cookies -X POST http://127.0.0.1:8000/api/auth/logout -o /dev/null -w "%{http_code}\\n"   # 204
```

Expected: 注册 201、`/me` 返回用户、SSE 三阶段事件完整、会话列表含标题“你好，冒烟测试”、MySQL 中有 1 个用户和 2 条消息、退出 204。完成后停止该后端进程（仅停止本次启动的进程）。

- [ ] **Step 7: 合并阶段分支到 `dev`**

```bash
git checkout dev
git merge --no-ff feature/backend-chat -m "merge: 合并 feature/backend-chat 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd backend && .venv/Scripts/python.exe -m pytest -q
cd .. && git branch -d feature/backend-chat
```

### Task 9: 前端工程初始化、Tailwind 主题与基础 UI 组件（`feature/frontend-foundation`）

**Files:**
- Create（脚手架）: `frontend/`（Vite React-TS 模板）
- Modify: `frontend/package.json`、`frontend/vite.config.ts`、`frontend/index.html`、`frontend/src/main.tsx`、`frontend/src/App.tsx`（占位）、`frontend/src/index.css`
- Create: `frontend/vitest.config.ts`、`frontend/src/test/setup.ts`、`frontend/.env.example`
- Create: `frontend/src/components/BrandMark.tsx`、`FullPageLoader.tsx`、`src/components/ui/Toast.tsx`、`src/components/ui/ConfirmDialog.tsx`、`src/lib/cn.ts`
- Delete: 模板自带 `src/App.css`、`src/assets/react.svg`、`public/vite.svg`（及未使用的模板样式）
- Test: `frontend/src/test/ui.test.tsx`

**Interfaces:**
- Consumes: 无
- Produces:
  - `BrandMark({ size?: number; className?: string })`：自绘鲸鱼风格 SVG（`aria-hidden="true"`，品牌蓝/渐变，不引用外部资源）
  - `FullPageLoader()`：全屏加载（品牌标记 + 旋转指示 + 文案“正在加载…”）
  - `src/lib/cn.ts`: `cn(...parts: Array<string | false | null | undefined>): string`
  - `ToastProvider({ children })`、`useToast(): { showToast(message: string, type?: "success" | "error" | "info"): void }`（约 3 秒自动消失，右上角固定，可手动关闭）
  - `ConfirmDialog(props: { open: boolean; title: string; description?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; loading?: boolean; onConfirm(): void; onCancel(): void })`

- [ ] **Step 1: 切分支并脚手架初始化**

```bash
git checkout dev && git checkout -b feature/frontend-foundation
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install
npm install react-router lucide-react react-markdown remark-gfm rehype-highlight highlight.js tailwindcss @tailwindcss/vite
npm install -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

- [ ] **Step 2: 配置 Vite、Tailwind、Vitest 与环境变量**

- `vite.config.ts`：`defineConfig(({ mode }) => { const env = loadEnv(mode, process.cwd(), ""); return { plugins: [react(), tailwindcss()], server: { port: 5173, proxy: { "/api": { target: env.VITE_PROXY_TARGET || "http://127.0.0.1:8000", changeOrigin: true } } } }; })`。
- `vitest.config.ts`：`plugins: [react()]`，`test: { environment: "jsdom", setupFiles: "./src/test/setup.ts" }`。
- `src/test/setup.ts`：导入 `@testing-library/jest-dom/vitest`；`afterEach(() => cleanup())`。
- `package.json` 保持/添加脚本：`"dev": "vite"`、`"build": "tsc -b && vite build"`、`"test": "vitest"`。
- `frontend/.env.example`：`VITE_API_BASE_URL=`、`VITE_PROXY_TARGET=http://127.0.0.1:8000`。
- `index.html`：`<html lang="zh-CN">`，`<title>DeepSeek</title>`，viewport meta，description。
- `src/index.css`：顶部 `@import "tailwindcss";`；`@theme` 定义 `--color-brand: #4D6BFE`、`--color-brand-hover`（更深一档）、`--color-sidebar`（浅灰）、`--color-border-soft` 与中文系统字体栈；全局 `html, body, #root { height: 100% }`、`body` 背景/文字色/抗锯齿；自定义工具样式 `.markdown-body`（标题、段落、列表、引用、表格、行内代码、链接）、`.code-block`、`.stream-cursor`（闪烁光标）、`.typing-dots`、隐藏滚动条辅助类；`@media (prefers-reduced-motion: reduce)` 关闭动画。颜色值以规格 §9.3 为准。
- `src/main.tsx`：导入 `highlight.js/styles/github-dark.css` 与 `./index.css`，渲染 `<App />`；此时 `App.tsx` 为最小占位（仅品牌标记 + “DeepSeek”），任务 11 重写。

- [ ] **Step 3: 写失败测试 `src/test/ui.test.tsx`**

- `cn`：过滤 false/null/undefined 并拼接。
- `Toast`：测试组件内按钮调用 `showToast("保存成功", "success")` 后出现文本“保存成功”；使用 `vi.useFakeTimers()` 推进 3100ms 后消失（配合 `act`）。
- `ConfirmDialog`：`open` 时 `getByRole("dialog")` 存在且有 `aria-modal="true"`；点“删除”调用 `onConfirm`；点“取消”与按 `Escape` 调用 `onCancel`；`loading` 时两个按钮 disabled 且 Escape 不触发取消；`open=false` 不渲染对话框。
- `BrandMark`：渲染 `<svg aria-hidden="true">`。

- [ ] **Step 4: 实现组件并让测试通过**

- `ConfirmDialog`：遮罩 + 居中卡片；`useEffect` 监听 `keydown` Escape（`open && !loading` 时调 `onCancel`）；点击遮罩（`e.target === e.currentTarget` 且 `!loading`）调 `onCancel`；确认按钮使用 `danger` 红色样式；`aria-labelledby` 指向标题、`aria-describedby` 指向描述。
- `Toast`：`aria-live="polite"` 容器；每条 toast `role="alert"`（错误）或 `status`；用 `setTimeout` 自动移除并在卸载/手动关闭时清理定时器；用 `crypto.randomUUID()` 或递增计数器作 id。
- `BrandMark`：在 `viewBox="0 0 48 48"` 内用 path/circle 画简洁鲸鱼/浪花造型，不复制官方 logo 文件。

Run: `cd frontend && npm test -- --run && npm run build` → 全部通过。

```bash
git add frontend
git status --short          # 不应出现 node_modules、dist
git commit -m "chore(frontend): 初始化 React 工程与设计基础" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

---

### Task 10: 类型、校验工具、API 客户端与 SSE 解析（`feature/frontend-foundation`）

**Files:**
- Create: `frontend/src/types.ts`、`frontend/src/lib/validation.ts`
- Create: `frontend/src/api/client.ts`、`sse.ts`、`auth.ts`、`chat.ts`
- Test: `frontend/src/lib/validation.test.ts`、`frontend/src/api/sse.test.ts`、`frontend/src/api/client.test.ts`、`frontend/src/api/chat.test.ts`

**Interfaces:**
- Consumes: 无（仅浏览器 fetch / ReadableStream）
- Produces:
  - `types.ts`: `User{id,email,username,created_at}`、`Conversation{id,title,created_at,updated_at}`、`Message{id,role:"user"|"assistant",content,created_at}`、`ConversationDetail extends Conversation{messages: Message[]}`、`Meta{llm_mode:"deepseek"|"mock";model:string}`、`ChatMeta{conversation:Conversation;user_message:Message}`、`ChatDone{conversation:Conversation;assistant_message:Message}`、`ChatErrorPayload{code:string;message:string;assistant_message?:Message}`、`ChatMessageUI{key:string;id:number|null;role:"user"|"assistant";content:string;createdAt:string|null;status?:"streaming"}`、`LoginInput`、`RegisterInput`
  - `validation.ts`: `validateUsername(v): string | null`、`validateEmail(v): string | null`、`validatePassword(v): string | null`、`validateConfirmPassword(pw, confirm): string | null`、`validateLoginForm({email,password})`、`validateRegisterForm({username,email,password,confirmPassword})`、`hasErrors(errors: object): boolean`、`safeRedirect(value: unknown): string`
  - `client.ts`: `class ApiError extends Error { status: number; code: string }`、`extractErrorMessage(body: unknown, fallback: string): { code: string; message: string }`、`apiFetch<T>(path: string, options?: { method?: string; json?: unknown; signal?: AbortSignal }): Promise<T>`
  - `sse.ts`: `createSseParser(onEvent: (event: string, data: unknown) => void): { push(chunk: string): void; flush(): void }`
  - `auth.ts`: `register(input: RegisterInput): Promise<User>`、`login(input: LoginInput): Promise<User>`、`logout(): Promise<void>`、`fetchMe(): Promise<User>`
  - `chat.ts`: `listConversations(): Promise<Conversation[]>`、`getConversation(id: number): Promise<ConversationDetail>`、`deleteConversation(id: number): Promise<void>`、`fetchMeta(): Promise<Meta>`、`StreamChatCallbacks{onMeta;onDelta;onDone;onError}`、`streamChat(input: { conversation_id: number | null; content: string }, callbacks: StreamChatCallbacks, signal?: AbortSignal): Promise<void>`

- [ ] **Step 1: 写失败测试**

`validation.test.ts`（精确文案）：
- 用户名：`"a"` → `"用户名需为 2–24 位中文、字母、数字或下划线"`；`"ab"`、24 个字符、`"小明_01"` → `null`；25 个字符、`"a b"`、`"a-b"` → 错误文案；`"  ab  "` → `null`。
- 邮箱：`""` → `"请输入邮箱"`；`"abc"`、`"a@b"`、`"a b@c.com"` → `"请输入有效的邮箱地址"`；`" user@example.com "` → `null`；长度 255 → 错误。
- 密码：`""` → `"请输入密码"`；7 位与 65 位 → `"密码长度需为 8–64 位"`；8 位与 64 位 → `null`。
- 确认密码：`""` → `"请再次输入密码"`；不一致 → `"两次输入的密码不一致"`；一致 → `null`。
- `validateLoginForm` / `validateRegisterForm` 返回字段级错误对象；`hasErrors({}) === false`，`hasErrors({email:"x"}) === true`。
- `safeRedirect`：`"/c/3"` → `"/c/3"`；`"https://evil.com"`、`"//evil.com"`、`undefined`、`null` → `"/"`。

`sse.test.ts`：
- 单 chunk 内两个事件 `event: meta` + `data: {...}` 按空行分隔 → 回调两次且名称/对象正确。
- 对同一段包含中文、`\r\n\r\n` 分隔、两事件的文本，在每一个字符位置切成两段分别 push，最终顺序与内容完全正确（覆盖 `\r\n` 被切开与多字节语义）。
- 多行 `data:` 合并为含 `\n` 的字符串再 JSON.parse（或按规范拼接后解析）。
- 非法 JSON 的 data 被静默跳过，后续事件仍触发。
- 注释行 `: keep-alive` 与无 data 的块被忽略；未指定 `event:` 时默认 `"message"`。
- `flush()` 处理末尾没有空行的残留事件。

`client.test.ts`：
- `extractErrorMessage`：`{detail:{code:"EMAIL_TAKEN",message:"该邮箱已被注册"}}` → 同值；`{detail:"Not Found"}` → `{code:"HTTP_ERROR",message:"Not Found"}`；`{detail:[{msg:"bad"}]}` → 回退 fallback；`null`/字符串 → 回退（字符串可作 message）。
- `apiFetch`（stub `globalThis.fetch`）：拼出 `"/api/auth/me"`、带 `credentials: "include"`；`json` 时带 `Content-Type: application/json` 与序列化 body；204 返回 `undefined`；非 2xx 抛 `ApiError`（`status/code/message` 正确）；`fetch` reject（TypeError）抛 `ApiError(0, "NETWORK_ERROR", "网络连接失败，请检查网络后重试")`。
- `auth.ts` 各函数解析 `{user}` 包装并返回 `user`、`logout` 用 POST。

`chat.test.ts`（stub `globalThis.fetch` 返回 `new Response(ReadableStream, {status:200})`）：
- `streamChat` 正确按顺序触发 `onMeta`、`onDelta("你")`、`onDelta("好")`、`onDone`；请求为 POST `/api/chat`、`credentials: "include"`、body 正确。
- 非 2xx（401 + 错误 JSON）→ reject 为 `ApiError(status=401, code="NOT_AUTHENTICATED")`。
- 流在 `done`/`error` 之前结束 → 调用 `onError`，`code == "STREAM_INTERRUPTED"`；已 abort 时不调用。
- `signal` 被 abort 时以 `AbortError` reject（`fetch` 收到同一 signal）。

- [ ] **Step 2: 运行确认失败**

Run: `cd frontend && npm test -- --run` → FAIL（模块不存在）

- [ ] **Step 3: 实现**

- `validation.ts`：规则同规格 §7.2；所有值先 `trim()`（密码不 trim，但长度按原值）；错误文案逐字按测试。邮箱正则 `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`（空值单独提示“请输入邮箱”）。
- `client.ts`：`API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "")`；`apiFetch` 发往 `${API_BASE}/api${path}`；`credentials: "include"`，`Accept: application/json`；204 直接返回 `undefined`；错误先 `res.json().catch(() => null)` 再 `extractErrorMessage`；网络异常（非 AbortError）统一 `NETWORK_ERROR`；`AbortError` 原样抛出。
- `sse.ts`：缓冲区累加并 `replace(/\r\n/g, "\n")`；按 `\n\n` 切块（保留最后不完整块）；每块解析 `event`（默认 `message`）与多行 `data`（`\n` 连接），`JSON.parse` 失败跳过；`flush()` 将剩余非空块按同规则处理。
- `chat.ts`：`streamChat` 用 `fetch` 直接调用（不要经 `apiFetch`，需要原始流），非 2xx 复用错误解析逻辑抛 `ApiError`；`res.body` 为空 → `onError({code:"STREAM_INTERRUPTED", message:"连接中断，回复可能不完整，请重试"})` 并返回；用 `createSseParser` 映射 `meta/delta/done/error`；`delta` 读取 `data.content`；记录 `sawTerminal`（收到 `done` 或 `error`）；循环结束 `parser.flush()` 后若 `!sawTerminal && !signal?.aborted` 调 `onError` 同上；`finally` 释放 reader（`reader.releaseLock()` 可省，需 `cancel` 时可加）；未知事件忽略。

- [ ] **Step 4: 运行通过并提交**

Run: `cd frontend && npm test -- --run && npm run build` → 全部通过

```bash
git add frontend/src/types.ts frontend/src/lib/validation.ts frontend/src/api frontend/src/lib/validation.test.ts
git commit -m "feat(frontend): 添加校验工具、API 客户端与 SSE 解析" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 5: 合并阶段分支到 `dev`**

```bash
git checkout dev
git merge --no-ff feature/frontend-foundation -m "merge: 合并 feature/frontend-foundation 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd frontend && npm test -- --run && npm run build
cd .. && git branch -d feature/frontend-foundation
```

### Task 11: 登录态上下文、路由守卫、登录/注册/404 页面（`feature/frontend-auth`）

**Files:**
- Create: `frontend/src/auth/redirect.ts`、`frontend/src/auth/AuthContext.tsx`、`frontend/src/auth/ProtectedRoute.tsx`、`frontend/src/auth/PublicOnlyRoute.tsx`
- Create: `frontend/src/components/auth/AuthLayout.tsx`、`frontend/src/components/auth/FormField.tsx`
- Create: `frontend/src/pages/LoginPage.tsx`、`RegisterPage.tsx`、`NotFoundPage.tsx`
- Create: `frontend/src/pages/ChatPage.tsx`（占位：居中显示与最终空状态一致的标题“我是 DeepSeek，很高兴见到你！”，任务 13 替换为完整页面）
- Modify: `frontend/src/App.tsx`、`frontend/src/main.tsx`
- Create: `frontend/src/test/helpers.tsx`
- Test: `frontend/src/auth/auth.test.tsx`

**Interfaces:**
- Consumes: `api/auth`、`api/client.ApiError`、`lib/validation`、`BrandMark`、`FullPageLoader`、`Toast`
- Produces:
  - `redirect.ts`: `safeRedirect(value: unknown): string`（仅接受以单个 `/` 开头的站内路径，否则 `"/"`）
  - `AuthContext.tsx`: `type AuthStatus = "loading" | "authenticated" | "unauthenticated"`；`AuthContextValue { user: User | null; status: AuthStatus; login(input: LoginInput): Promise<User>; register(input: RegisterInput): Promise<User>; logout(): Promise<void>; refresh(): Promise<void>; clearSession(): void }`；`AuthProvider({ children })`；`useAuth(): AuthContextValue`（Provider 外调用抛错）
  - `ProtectedRoute()` / `PublicOnlyRoute()`：返回 `<Outlet />` 或 `<Navigate />`
  - `FormField(props: { id: string; label: string; type?: string; value: string; onChange(v: string): void; error?: string; placeholder?: string; autoComplete?: string; disabled?: boolean; autoFocus?: boolean; rightSlot?: ReactNode })`
  - `AuthLayout({ title, subtitle, children, footer })`
  - `App.tsx`: 导出 `AppRoutes`（路由表）与默认 `App`（`AuthProvider` + `ToastProvider` + `BrowserRouter`）；`main.tsx` 渲染 `<App />`
  - `test/helpers.tsx`: `renderApp(initialEntries?: Array<string | { pathname: string; state?: unknown }>)`，内部为 `MemoryRouter → AuthProvider → ToastProvider → AppRoutes + LocationProbe`；`LocationProbe` 用 `data-testid="location"` 输出当前 `pathname`

- [ ] **Step 1: 切分支并写失败测试**

```bash
git checkout dev && git checkout -b feature/frontend-auth
```

`src/auth/auth.test.tsx` 顶部 `vi.mock("../api/auth", () => ({ login: vi.fn(), register: vi.fn(), logout: vi.fn(), fetchMe: vi.fn() }))`；`beforeEach` 设 `fetchMe` 拒绝 `new ApiError(401, "NOT_AUTHENTICATED", "请先登录")`；可用 `await screen.findByLabelText("邮箱")` 等异步查询。

- `test_unauthenticated_root_redirects_to_login`: `renderApp(["/"])` → 出现标题“欢迎回来”，`location` 文本为 `/login`。
- `test_authenticated_visitor_on_login_redirects_to_chat`: `fetchMe` 解析为测试用户；`renderApp(["/login"])` → 出现“我是 DeepSeek，很高兴见到你！”，`location` 为 `/`。
- `test_login_validation_blocks_request`: 在 `/login` 直接点击“登录” → 出现“请输入邮箱”“请输入密码”，`login` 未被调用；输入 `abc` + `123` 再提交 → 出现“请输入有效的邮箱地址”，`login` 未被调用。
- `test_login_success_returns_to_protected_route`: 从 `renderApp(["/"])` 进入登录页（state.from 为 `/`）；填 `user@example.com` / `password123`，`login` 解析为用户；点击“登录” → `location` 为 `/`，页面出现“我是 DeepSeek，很高兴见到你！”。
- `test_login_failure_shows_server_message`: `login` 拒绝 `new ApiError(401, "INVALID_CREDENTIALS", "邮箱或密码错误")`；提交后出现 `role="alert"` 文案“邮箱或密码错误”，按钮恢复可点击且文案为“登录”。
- `test_login_button_disabled_while_pending`: `login` 返回未决 Promise；点击后按钮文案“登录中…”且 disabled。
- `test_register_password_mismatch`: 在 `/register` 填合法用户名/邮箱/密码 `password123`、确认密码 `password456` → 出现“两次输入的密码不一致”，`register` 未被调用。
- `test_register_trims_and_submits`: 填 `"  alice  "`、`" Alice@Example.com "`、密码与确认密码，`register` 解析为用户；断言调用参数为 `{username: "alice", email: "Alice@Example.com", password: "password123"}`（邮箱 trim 由前端做，小写化交给后端）；成功后 `location` 为 `/`。
- `test_register_server_error_shown`: `register` 拒绝 `new ApiError(409, "EMAIL_TAKEN", "该邮箱已被注册")`；出现该文案。
- `test_not_found_page`: `renderApp(["/nope"])` → 出现“页面不存在”和“返回首页”链接（`href="/"`）。

- [ ] **Step 2: 运行确认失败**

Run: `cd frontend && npm test -- --run src/auth/auth.test.tsx` → FAIL（模块不存在）

- [ ] **Step 3: 实现 AuthContext 与守卫**

- `AuthProvider`：`useState<User | null>(null)`、`status` 初始 `"loading"`；`refresh` 调 `fetchMe()`：成功设 `user/authenticated`，失败设 `user=null/unauthenticated`；`useEffect` 挂载时调用一次，卸载后不再 setState（用 `cancelled` 标志，并把 `fetchMe` 返回的 Promise 统一 catch）。`login`/`register` 调 API 成功后设 user 与 authenticated 并返回 user（失败原样抛出，不改变状态）；`logout` 用 `try { await logoutApi() } catch { /* 忽略网络错误 */ } finally { clearSession() }`；`clearSession` 设 `user=null`、`status="unauthenticated"`。Context value 用 `useMemo`/`useCallback` 稳定引用。
- `ProtectedRoute`：`status === "loading"` → `<FullPageLoader />`；`unauthenticated` → `<Navigate to="/login" replace state={{ from: location.pathname + location.search + location.hash }} />`；否则 `<Outlet />`（当 `from` 就是 `/login` 或 `/register` 时 state.from 传 `/`）。
- `PublicOnlyRoute`：loading → `<FullPageLoader />`；authenticated → `<Navigate to="/" replace />`；否则 `<Outlet />`。
- `safeRedirect` 在 `redirect.ts` 实现并由页面使用（`from` 为 `location.state?.from`，state 类型 `{ from?: unknown } | null`）。

- [ ] **Step 4: 实现布局、表单组件与页面**

- `AuthLayout`：`min-h-screen lg:grid lg:grid-cols-[1.05fr_1fr]`；左侧品牌区 `hidden lg:flex` 深蓝渐变（`#4D6BFE` 到更深的蓝，可叠加装饰性光斑），含 `BrandMark`、`DeepSeek`、“探索未至之境”、3 条简短特性（如“深度思考，流畅对话”“历史会话，随时继续”“安全登录，数据隔离”）；右侧白色区域居中显示标题 `h1`（title）、副标题、`children`、底部 `footer`；移动端隐藏左侧。
- `FormField`：`<label htmlFor={id}>`、输入框（`id`、`name`、`type`、`value`、`onChange`、`placeholder`、`autoComplete`、`disabled`、`autoFocus`、`aria-invalid={!!error}`、`aria-describedby={error ? id + "-error" : undefined}`），外层相对定位放 `rightSlot`（密码显隐按钮，`aria-label` 为“显示密码”/“隐藏密码”，使用 lucide `Eye`/`EyeOff`），错误文案 `<p id={id + "-error"} role="alert" className="...text-red-600...">`。
- `LoginPage`：`useAuth().login`、`useNavigate`、`useLocation`；字段状态 + `errors` + `serverError` + `submitting`；提交时 `validateLoginForm`，有错则设错并聚焦首个错误（可选）；调用 `login({ email: email.trim(), password })` → `navigate(safeRedirect((location.state as {from?: unknown} | null)?.from), { replace: true })`；捕获 `ApiError` 用 `err.message`，其他用“登录失败，请稍后重试”；提交中按钮 disabled 文案“登录中…”。页脚：“还没有账号？” + `<Link to="/register">立即注册</Link>`。
- `RegisterPage`：标题“创建账号”、副标题“注册 DeepSeek，开启你的智能对话”；字段“用户名”“邮箱”“密码”“确认密码”（两个密码输入各自显隐按钮，`autoComplete="new-password"`）；`validateRegisterForm`；提交 `register({ username: username.trim(), email: email.trim(), password })` → `navigate("/", { replace: true })`；错误处理同登录页（提交中文案“注册中…”）；密码框下方提示“密码需为 8–64 位”；页脚：“已有账号？” + `<Link to="/login">立即登录</Link>`。根节点用 `AuthLayout`。
- `NotFoundPage`：居中显示“404”“页面不存在”和 `<Link to="/">返回首页</Link>`。
- `App.tsx`：`<Routes>`：`<Route element={<PublicOnlyRoute />}>` 下挂 `/login`、`/register`；`<Route element={<ProtectedRoute />}>` 下挂 `/` 与 `/c/:conversationId`（均渲染 `ChatPage`）；`<Route path="*" element={<NotFoundPage />} />`。`App` 默认导出完整 Provider + `BrowserRouter` 结构。`main.tsx` 引入 `App` 与样式后 `createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>)`（`index.css` 与高亮样式已在任务 9 引入）。

- [ ] **Step 5: 运行测试、构建并提交**

Run: `cd frontend && npm test -- --run && npm run build` → 全部通过

```bash
git add frontend/src
git commit -m "feat(frontend): 实现登录注册页面与路由鉴权" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 6: 合并阶段分支到 `dev`**

```bash
git checkout dev
git merge --no-ff feature/frontend-auth -m "merge: 合并 feature/frontend-auth 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd frontend && npm test -- --run && npm run build
cd .. && git branch -d feature/frontend-auth
```

### Task 12: 聊天页展示组件（侧边栏、空状态、Markdown、消息列表、输入区）（`feature/frontend-chat`）

**Files:**
- Create: `frontend/src/components/chat/EmptyState.tsx`、`ChatHeader.tsx`、`Sidebar.tsx`、`MarkdownContent.tsx`、`MessageItem.tsx`、`MessageList.tsx`、`Composer.tsx`
- Test: `frontend/src/test/markdown.test.tsx`、`composer.test.tsx`、`sidebar.test.tsx`

**Interfaces:**
- Consumes: `types.ts`、`BrandMark`、`FullPageLoader`（可选）、`cn`、lucide-react 图标
- Produces:
  - `EmptyState({ onPick }: { onPick(prompt: string): void })`：标题“我是 DeepSeek，很高兴见到你！”、副标题、3 张建议卡片（按钮）。三条固定提示词：
    1. 编程：`帮我写一个 Python 函数，判断字符串是否为回文`
    2. 概念解释：`用通俗的话解释什么是 JWT，以及它为什么适合放在 HttpOnly Cookie 里`
    3. 写作：`帮我写一段简洁的自我介绍，适合用在技术社区`
  - `ChatHeader({ onMenuClick, llmMode, model, title }: { onMenuClick(): void; llmMode: Meta["llm_mode"] | null; model?: string; title?: string })`：汉堡按钮 `aria-label="打开侧边栏"`（`md:hidden`）；`llmMode === "mock"` 显示徽标“演示模式 · 未配置 API Key”（`title` 提示配置 `DEEPSEEK_API_KEY`）；`llmMode === "deepseek"` 且 `model` 存在时显示模型名小徽标；`title` 存在时中间单行截断显示（移动端可隐藏）
  - `Sidebar(props: { open: boolean; onClose(): void; conversations: Conversation[]; listLoading: boolean; listError: string | null; activeId: number | null; onSelect(id: number): void; onNewChat(): void; onDeleteRequest(conv: Conversation): void; onRetryList(): void; user: User; onLogout(): void })`
  - `MarkdownContent({ content }: { content: string })`
  - `MessageItem({ message, isStreaming }: { message: ChatMessageUI; isStreaming: boolean })`
  - `MessageList({ messages, streamingKey, errorMessage }: { messages: ChatMessageUI[]; streamingKey: string | null; errorMessage?: string | null })`
  - `Composer(props: { value: string; onChange(value: string): void; onSend(): void; onStop(): void; isStreaming: boolean; disabled?: boolean; inputRef?: RefObject<HTMLTextAreaElement | null> })`

- [ ] **Step 1: 切分支并写失败测试**

```bash
git checkout dev && git checkout -b feature/frontend-chat
```

`src/test/markdown.test.tsx`：
- 渲染标题、加粗、无序列表、GFM 表格（`table`、`th` 文本）与链接：链接 `href` 正确且 `target="_blank"`、`rel` 含 `noopener` 与 `noreferrer`。
- 原始 HTML `<script>alert(1)</script>` 与 `<img src=x onerror=alert(1)>` 不产生 `script`/`img` 元素；同段 Markdown 的 `**安全内容**` 正常显示。
- 代码块 ```` ```python\nprint("hi")\n``` ````：出现语言标签 `python`、按钮“复制”；点击后 `navigator.clipboard.writeText` 被调用且参数为 `print("hi")`（末尾换行可有可无但内容必须含 `print("hi")`），按钮文案变为“已复制”。行内代码 `` `npm test` `` 不出现复制按钮。
- 消息为空字符串时组件不抛错。

`src/test/composer.test.tsx`（`vi.stubGlobal` / `Object.defineProperty(navigator, "clipboard", ...)` 在需要时）：
- 输入框 placeholder 为“给 DeepSeek 发送消息”；值为空或纯空格时“发送消息”按钮 disabled；输入 `"你好"` 后可点击，点击调用 `onSend`。
- 键盘：`Enter` 调用 `onSend`；`Shift+Enter` 不调用；`Enter` 且 `isComposing: true` 不调用；`Enter` 且 `keyCode: 229` 不调用。
- `isStreaming` 为 true 时显示按钮“停止生成”，点击调用 `onStop`，且不显示“发送消息”；点击后不触发 `onSend`。
- `disabled` 为 true 时 textarea 与按钮均 disabled（即使 `isStreaming` 为 false 也不可发送）。
- 页面底部显示“内容由 AI 生成，请仔细甄别”；输入 7000 个字符时出现字符计数（含 `7000` 与 `8000`）；textarea 有 `maxLength=8000`。

`src/test/sidebar.test.tsx`：
- 顶部显示品牌文字 `DeepSeek`，按钮“开启新对话”调用 `onNewChat`。
- 会话列表：显示两个标题按钮；`activeId` 对应按钮带 `aria-current="true"`；点击标题调用 `onSelect(id)`；`aria-label="删除对话：会话一"` 的按钮调用 `onDeleteRequest(conv)`（用 `userEvent.click` 并注意不要触发 `onSelect`）。
- `listLoading` 为 true 显示加载状态（如“加载中…”）且不显示“还没有对话”；空列表显示“还没有对话”；`listError` 显示错误文本和“重试”按钮（调用 `onRetryList`）。
- 底部显示用户名、邮箱与按钮“退出登录”（调用 `onLogout`）。
- 移动端遮罩：`open` 为 true 时点击 `data-testid="sidebar-overlay"` 调用 `onClose`。

- [ ] **Step 2: 运行确认失败**

Run: `cd frontend && npm test -- --run src/test/markdown.test.tsx src/test/composer.test.tsx src/test/sidebar.test.tsx` → FAIL（模块不存在）

- [ ] **Step 3: 实现 `MarkdownContent`、`MessageItem`、`MessageList`**

- `MarkdownContent`：`<ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} skipHtml components={{...}}>{content}</ReactMarkdown>`。**禁止**加入 `rehype-raw` 或 `dangerouslySetInnerHTML`。
  - `a`：`target="_blank" rel="noopener noreferrer"`，品牌蓝样式。
  - `table`：包一层 `overflow-x-auto` 容器。
  - `pre`：取出唯一的 `code` 子元素，解析 `className` 中的 `language-xxx` 作为语言标签（无则显示 `code`）；用递归函数把子节点里的字符串拼成原始代码用于复制；渲染 `.code-block`：顶部栏（语言标签 + 复制按钮，按钮文案“复制”/“已复制”，2 秒后复位，调用 `navigator.clipboard?.writeText(raw)` 并 catch）；下方 `<pre><code className={原 className}>{原子节点}</code></pre>` 保留高亮 span。
  - `code`（行内）：无复制按钮的样式化 `<code>`。
- `MessageItem`：`role === "user"` → 右对齐气泡（`bg-[#eff4ff]`/品牌浅蓝、圆角、`whitespace-pre-wrap break-words`）；`role === "assistant"` → 左对齐，左侧小号 `BrandMark`，右侧内容容器 `min-w-0 flex-1`：若 `isStreaming && content === ""` 显示 `正在思考` 三点动画（`.typing-dots`）；否则 `MarkdownContent` + 当 `isStreaming && content !== ""` 时末尾渲染 `<span className="stream-cursor" aria-hidden="true" />`。设 `data-testid="message-user"` / `data-testid="message-assistant"` 便于测试与布局。
- `MessageList`：可滚动容器 `flex-1 overflow-y-auto`，内部内容最大宽度居中（如 `max-w-3xl mx-auto px-4 py-6 space-y-6`）；`atBottomRef` 初始 `true`；`onScroll` 计算 `scrollHeight - scrollTop - clientHeight < 80` 更新；`useEffect` 在 `[messages, streamingKey]` 变化时：若最后一条为新用户消息或 `atBottomRef.current` 为真则 `el.scrollTop = el.scrollHeight`（用 `requestAnimationFrame` 时需存在性保护，jsdom 无布局也不得报错）；用户上滑后 `atBottom` 为 false，显示悬浮按钮“回到底部”（`aria-label="回到底部"`），点击滚到底并恢复。`errorMessage` 非空时在列表末尾渲染 `<div role="alert">` 显示错误文案。

- [ ] **Step 4: 实现 `Composer`、`EmptyState`、`ChatHeader`、`Sidebar`**

- `Composer`：外层固定于底部（由父级 flex 布局约束，非 `position: fixed`），圆角 24px 白底/细边框/轻阴影容器；内部 `<textarea ref={inputRef} rows={1} maxLength={8000} placeholder="给 DeepSeek 发送消息" ... />` + 右下角按钮区；键盘处理 `onKeyDown`：`e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229` 时 `e.preventDefault()` 并在 `value.trim()` 非空且 `!isStreaming && !disabled` 时调用 `onSend()`。`onChange` 自动增高：先设 `height="auto"`，再设 `Math.min(scrollHeight, 200) + "px"`（effect 依赖 `value`）。`isStreaming` 时显示停止按钮（`Square` 图标，`aria-label="停止生成"`，点击 `onStop`），否则显示发送按钮（`ArrowUp` 图标，`aria-label="发送消息"`，`disabled={disabled || !value.trim()}`）；`disabled` 同时禁用 textarea。计数 `value.length >= 7000` 时显示 `{value.length} / 8000`；容器下方居中“内容由 AI 生成，请仔细甄别”。
- `EmptyState`：垂直居中；`BrandMark size={56}`；`h2` 文本“我是 DeepSeek，很高兴见到你！”；副标题“我可以帮你写代码、写作、学习与解答问题，请把你的任务交给我吧”；三张建议卡片按 `sm:grid-cols-3` 排列（图标 `Code2`/`Lightbulb`/`PenLine`，小标签 编程 / 概念解释 / 写作，下方为提示词摘要）；整个卡片为 `<button type="button">`，点击 `onPick(完整提示词)`。
- `ChatHeader`：`h-14` 顶栏，左侧汉堡按钮，中间标题截断，右侧徽标；mock 徽标文字精确为“演示模式 · 未配置 API Key”。
- `Sidebar`：根元素 `fixed inset-y-0 left-0 z-40 w-[260px] ... md:static md:translate-x-0`，受 `open` 控制 `-translate-x-full`/`translate-x-0` 与过渡；移动端遮罩 `<div data-testid="sidebar-overlay" className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={onClose} />` 仅在 `open` 时渲染（桌面端 `md:hidden`）。顶部品牌行（`BrandMark` + `DeepSeek`），下方全宽“开启新对话”按钮（`SquarePen` 或 `Plus` 图标）；中部会话列表 `flex-1 overflow-y-auto`：加载态“加载中…”，错误态文案 + “重试”按钮，空态“还没有对话”，列表项为按钮 + 删除图标按钮（`group` hover 显示，移动端始终可见或 `opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100`；删除按钮 `onClick={(e) => { e.stopPropagation(); onDeleteRequest(conv); }}`，`aria-label={"删除对话：" + conv.title}`）。底部用户卡：圆形头像（用户名首字符大写）、用户名、邮箱截断、图标按钮“退出登录”（`LogOut`，`aria-label="退出登录"` 且带可见/可读的提示）。

- [ ] **Step 5: 运行测试、构建并提交**

Run: `cd frontend && npm test -- --run && npm run build` → 全部通过

```bash
git add frontend/src/components/chat frontend/src/test/markdown.test.tsx frontend/src/test/composer.test.tsx frontend/src/test/sidebar.test.tsx
git commit -m "feat(frontend): 实现聊天页展示组件与 Markdown 渲染" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

### Task 13: 聊天页状态编排（流式发送、停止、加载/删除会话、移动端抽屉）（`feature/frontend-chat`）

**Files:**
- Modify: `frontend/src/pages/ChatPage.tsx`（替换任务 11 的占位实现）
- Test: `frontend/src/chat/chat.test.tsx`

**Interfaces:**
- Consumes: 任务 9–12 的全部聊天组件；`api/chat` 的 `listConversations/getConversation/deleteConversation/fetchMeta/streamChat`；`api/client.ApiError`；`useAuth`（`user/logout/clearSession`）；`useToast`；`ConfirmDialog`
- Produces: 路由 `/` 与 `/c/:conversationId` 的完整聊天页

**关键状态与不变量（实现必须满足）：**
- `messages: ChatMessageUI[]`、`streamingKey: string | null`、`streamError: string | null`、`conversations: Conversation[]`、`activeId: number | null`、`input: string`、`sidebarOpen`、`deleteTarget: Conversation | null`、`deleting`；引用 `abortRef`、`requestIdRef`、`skipLoadIdRef`、`inputRef`。
- **防重载**：新对话收到 `meta` 后先 `skipLoadIdRef.current = conv.id` 再 `navigate("/c/" + conv.id, { replace: true })`；路由加载 effect 看到 `routeId === skipLoadIdRef.current` 时仅清空该标记并返回，**不中止流、不请求 `getConversation`**。
- **请求隔离**：每次发送/加载会话/切换会话递增 `requestIdRef.current`；所有流回调与 Promise 结果先比对本次请求 id，不一致直接忽略；切换会话/新对话/删除当前会话/退出登录前调用 `abortRef.current?.abort()` 并递增 id。
- **中止与错误区分**：用户停止（`AbortError`）保留已显示的部分文本、不显示错误提示；`meta` 前的失败恢复输入并刷新侧边栏；`meta` 后的错误/中断保留部分文本或移除空占位并显示错误。

- [ ] **Step 1: 写失败测试 `src/chat/chat.test.tsx`**

顶部 mock：`vi.mock("../api/auth", ...)`、`vi.mock("../api/chat", ...)`。`beforeEach`：`fetchMe` 解析为 `{id:1,email:"alice@example.com",username:"alice",created_at:"2026-01-01T00:00:00Z"}`；`fetchMeta` 解析 `{llm_mode:"mock", model:"deepseek-flash"}`；`listConversations` 解析 `[]`；`deleteConversation` 解析 `undefined`；`streamChat` 默认按测试配置。渲染用 `renderApp(initialEntries)`（来自 `src/test/helpers.tsx`），用 `screen.findByTestId("location")` 断言路由。

- `test_empty_chat_shows_welcome_and_suggestion_fills_composer`: `renderApp(["/"])` → 出现“我是 DeepSeek，很高兴见到你！”；点击建议卡片“编程”（按提示词文本或 `getByRole("button", { name: /判断字符串是否为回文/ })`）→ textarea 的值等于对应完整提示词。
- `test_send_new_message_streams_and_updates_route_without_reload`: 配置 `listConversations` 首次解析 `[]`、之后解析 `[conv7]`（`mockResolvedValueOnce([]).mockResolvedValue([conv7])`，`conv7 = {id:7,title:"你好",...}`），这样完成后的刷新与侧边栏状态一致；`streamChat` mock 记录参数并依次调用 `onMeta({conversation:{id:7,title:"你好",created_at:"...",updated_at:"..."},user_message:{id:11,role:"user",content:"你好",created_at:"..."}})`、`onDelta("你好，")`、`onDelta("我是 DeepSeek")`、`onDone({conversation:{id:7,title:"你好",...updated_at:"2026-...Z"},assistant_message:{id:12,role:"assistant",content:"你好，我是 DeepSeek",created_at:"..."}})`。输入“你好”并按 Enter → 用户消息出现、输入框清空、`streamChat` 调用参数为 `{conversation_id: null, content: "你好"}`；等待流完成后助手文本“你好，我是 DeepSeek”出现；`location` 为 `/c/7`；`getConversation` 未被调用（未触发重载）；侧边栏出现“你好”；发送按钮恢复（“停止生成”消失）；`listConversations` 在完成后被再次调用。
- `test_load_existing_conversation`: `getConversation(5)` 解析为 `{id:5,title:"旧对话",...,messages:[{id:1,role:"user",content:"问题",...},{id:2,role:"assistant",content:"**回答**",...}]}`；`renderApp(["/c/5"])` → 显示“问题”与加粗的“回答”；侧边栏“旧对话”带 `aria-current="true"`。
- `test_load_not_found_redirects_home`: `getConversation(999)` 拒绝 `new ApiError(404, "CONVERSATION_NOT_FOUND", "对话不存在或已被删除")`；`renderApp(["/c/999"])` → 最终 `location` 为 `/` 并出现欢迎标题。
- `test_stream_error_event_keeps_input_usable_and_shows_message`: `streamChat` mock 调 `onMeta(...)` 后调 `onError({code:"LLM_RATE_LIMIT", message:"DeepSeek 请求过于频繁，请稍后再试"})`；发送后出现该错误文案（`role="alert"`）、不残留空的助手占位、“发送消息”按钮恢复可用。
- `test_pre_meta_failure_restores_input_and_refreshes_list`: `streamChat` 拒绝 `new ApiError(500, "INTERNAL_ERROR", "服务器内部错误，请稍后重试")`；发送“你好”后 textarea 的值恢复为“你好”，出现错误文案，`listConversations` 调用次数 ≥ 2，助手占位被移除，用户气泡仍保留。
- `test_401_clears_session_and_redirects_to_login`: `streamChat` 拒绝 `new ApiError(401, "NOT_AUTHENTICATED", "请先登录或登录已过期")`；发送后 `location` 最终为 `/login` 并出现“欢迎回来”。
- `test_stop_generation_keeps_partial_text`: `streamChat` 返回未决 Promise 并在 `signal` abort 时以 `DOMException("Aborted", "AbortError")` 拒绝；发送后通过捕获的 `callbacks.onDelta("部分回复")` 注入增量，点击“停止生成” → “部分回复”仍显示、无错误 `alert`、“发送消息”按钮恢复。
- `test_delete_conversation_confirm_flow`: 在 `/c/5` 加载“旧对话”；点击 `aria-label="删除对话：旧对话"` → `dialog` 出现；点“取消” → `deleteConversation` 未调用；再次打开并点对话框内“删除” → `deleteConversation` 以 `5` 调用，`location` 变为 `/`，侧边栏不再有“旧对话”。
- `test_404_delete_shows_error_and_keeps_item`: `deleteConversation` 拒绝 `new ApiError(404, "CONVERSATION_NOT_FOUND", "对话不存在或已被删除")`；确认删除后出现该文案且会话仍在列表中。

- [ ] **Step 2: 运行确认失败**

Run: `cd frontend && npm test -- --run src/chat/chat.test.tsx` → FAIL（占位页面不满足预期）

- [ ] **Step 3: 实现列表加载、路由加载与副作用**

- 挂载时调用 `refreshConversations()`（`listLoading=true`；成功设列表，失败设 `listError="加载会话失败，请重试"`；`finally` 关 loading；用 `useCallback` 包装，401 时 `clearSession`）；另调 `fetchMeta()`，成功 `setMeta`，失败静默。
- 路由 effect（依赖 `routeId`、`reloadKey`）：`routeId === null` 时中止流、请求 id 递增、清空 `messages/streamError/activeId`、关闭 loading/loadError 并返回；`skipLoadIdRef.current === routeId` 时清标记返回；否则中止流、递增 id、`setActiveId(routeId)`、`setLoadingConversation(true)`、清空 `streamError/loadError`，调用 `getConversation(routeId)`，用 `cancelled` 标志与请求 id 忽略过期结果；成功把服务端消息映射为 `ChatMessageUI`（`key: "db-" + id`、`createdAt`、无 status）并 `setLoadingConversation(false)`；404 → `showToast("对话不存在或已被删除", "error")` + `navigate("/", { replace: true })`；其他错误 → `setLoadError(err.message)`。effect cleanup 设 `cancelled = true`，若该请求对应正在进行的加载则忽略其结果（**不要**在 cleanup 里无条件中止另一个新会话的流）。
- 卸载 cleanup：中止流、清除定时器。

- [ ] **Step 4: 实现发送/流式/停止/切换/删除/退出**

- `handleSend()`：`content = input.trim()`；若空、`isStreaming`、`loadingConversation` 或 `loadError` 则返回。`requestId = ++requestIdRef.current`；生成 `userKey = "local-user-" + requestId`、`assistantKey = "local-assistant-" + requestId`；追加乐观用户消息（`createdAt: new Date().toISOString()`）与助手占位（`content: ""`, `status: "streaming"`）；`setInput("")`、`setStreamError(null)`、`setStreamingKey(assistantKey)`；`controller = new AbortController()` 存 `abortRef.current`；`startedWithId = activeId`（为 null 表示新会话），`sawMeta = false`。
  调用 `streamChat({ conversation_id: startedWithId, content }, callbacks, controller.signal)`，回调先检查 `requestId === requestIdRef.current`：
  - `onMeta(data)`：`sawMeta = true`；把临时用户消息的 `id/createdAt` 更新为服务端值（保留 key）；`setActiveId(data.conversation.id)`；把会话插入/更新到列表最前；若 `startedWithId === null`：`skipLoadIdRef.current = data.conversation.id`；`navigate("/c/" + data.conversation.id, { replace: true })`。
  - `onDelta(text)`：给 `assistantKey` 的消息追加 `text`。
  - `onDone(data)`：用服务端助手消息替换占位（`id`、`content`、`createdAt`、去 status）；会话列表置顶更新；`setStreamingKey(null)`；`abortRef.current = null`；`void refreshConversations()`。
  - `onError(payload)`：若 `payload.assistant_message` 存在则用其替换占位；否则移除占位；`setStreamError(payload.message)`；`setStreamingKey(null)`；`abortRef.current = null`；`void refreshConversations()`。
  `await` 之后的 `catch(err)`（同样校验请求 id）：若 `err` 是 `name === "AbortError"` 的 DOMException/Error → 保留当前消息，不设错误，`setTimeout(() => refreshConversations(), 400)`（保存定时器引用以便卸载清理）；若是 `ApiError && status === 401` → `clearSession()` + `navigate("/login", { replace: true, state: { from: location.pathname } })`；否则：若 `!sawMeta` → 移除助手占位、`setInput(prev => prev.trim() ? prev : content)`、失败后 `void refreshConversations()`；若 `sawMeta` → 若助手内容为空则移除占位；`setStreamError(err.message || "发送失败，请稍后重试")`。`finally`：若请求 id 仍匹配则 `setStreamingKey(null)`、`abortRef.current = null`。
- `handleStop()`：`abortRef.current?.abort()`。
- `handleNewChat()`：关侧边栏；中止流并递增请求 id；若 `routeId === null` 则直接清空 `messages/streamError/activeId`，否则 `navigate("/")`。
- `handleSelect(id)`：关侧边栏；若 `id === activeId && !loadingConversation && routeId === id` 直接返回；否则 `navigate("/c/" + id)`（路由 effect 会中止当前流并加载）。
- `handleDeleteRequest(conv)` / `handleConfirmDelete()`：打开 `ConfirmDialog`（`title="删除对话？"`、`description="删除后将无法恢复，确定要删除这个对话吗？"`、`confirmLabel="删除"`、`danger`、`loading={deleting}`）；确认时 `deleting=true`，调用 `deleteConversation(id)`；成功：`showToast("对话已删除", "success")`、从列表移除、关闭对话框；若删除的是当前会话（`id === activeId` 或 `routeId === id`）：中止流并递增 id，`navigate("/")`（已在 `/` 则直接清空状态）；失败：`showToast(err.message || "删除失败，请稍后重试", "error")`，会话保留，关闭对话框（`setDeleteTarget(null)`）；`finally: setDeleting(false)`。
- `handleLogout()`：中止流、递增 id，`await logout()`，`navigate("/login", { replace: true })`。
- 渲染：外层 `flex h-dvh overflow-hidden bg-white text-slate-800`；`Sidebar` 传入全部状态与回调（`user` 来自 `useAuth()`，可能为 null 时由 `ProtectedRoute` 保证非空，用条件渲染兜底）；右侧 `flex min-w-0 flex-1 flex-col`：`ChatHeader`（`onMenuClick={() => setSidebarOpen(true)}`、`llmMode={meta?.llm_mode ?? null}`、`model={meta?.model}`、`title={当前会话标题}`）；主体：`loadingConversation` → 居中骨架/加载；`loadError` → 文案 + “重试”按钮（`setReloadKey(k => k + 1)`）；否则 `messages.length === 0` → 可滚动容器包 `EmptyState onPick={(prompt) => { setInput(prompt); inputRef.current?.focus(); }}`；否则 `MessageList messages streamingKey errorMessage={streamError}`；底部 `Composer`（`inputRef`、`disabled={loadingConversation || !!loadError}`）；`ConfirmDialog` 放在末尾。

- [ ] **Step 5: 运行测试、构建并提交**

Run: `cd frontend && npm test -- --run`（全部用例，含 chat.test.tsx）与 `npm run build` → 全部通过

```bash
git add frontend/src/pages/ChatPage.tsx frontend/src/chat/chat.test.tsx
git commit -m "feat(frontend): 完成聊天页面流式对话与会话管理" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
```

- [ ] **Step 6: 合并阶段分支到 `dev`**

```bash
git checkout dev
git merge --no-ff feature/frontend-chat -m "merge: 合并 feature/frontend-chat 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd frontend && npm test -- --run && npm run build
cd .. && git branch -d feature/frontend-chat
```

### Task 14: 端到端联调、冒烟验证与 README 定稿（`feature/integration-docs`）

**Files:**
- Modify: `README.md`（从骨架完善为完整运行手册）
- Modify: `CLAUDE.md`（若实际命令/状态与任务 1 草稿有出入则同步）
- Modify: 联调中发现的缺陷文件（每个修复单独提交，附回归测试）
- Create: 可选 `frontend/src/test/e2e-smoke` 不需要；本任务以真实进程 + curl 冒烟为准

**Interfaces:**
- Consumes: 前序全部任务产物
- Produces: 定稿 README；真实 MySQL + FastAPI + Vite 代理的冒烟证据；`dev` 上全绿

- [ ] **Step 1: 切分支并跑两端全量门禁**

```bash
git checkout dev && git checkout -b feature/integration-docs
cd backend && .venv/Scripts/python.exe -m pytest -q && .venv/Scripts/python.exe -m alembic current
cd ../frontend && npm test -- --run && npm run build
```

Expected: 后端 pytest 全绿；`alembic current` 为 `0001_initial (head)`；前端测试全绿且 `dist/` 构建成功。

- [ ] **Step 2: 真实进程端到端冒烟**

1. 重置本地开发库表（仅限本项目 `deepseek_chat`）：`cd backend && .venv/Scripts/python.exe -m alembic downgrade base && .venv/Scripts/python.exe -m alembic upgrade head`。
2. 后台启动后端：`cd backend && .venv/Scripts/python.exe -m uvicorn app.main:app --port 8000`（记录进程 id，结束时只停本次启动的进程）。
3. 后台启动前端：`cd frontend && npm run dev -- --port 5173`（同上）。
4. 经 Vite 代理 `http://localhost:5173` 走完整流程（临时 cookie 文件放系统临时目录，不放仓库内）：

```bash
BASE=http://localhost:5173
COOKIE="$(mktemp)"
curl -s $BASE/ | grep -o "<title>[^<]*</title>"                                   # <title>DeepSeek</title>
curl -s $BASE/api/health                                                           # {"status":"ok"}
curl -s $BASE/api/meta                                                             # llm_mode mock（未配 Key 时）
curl -s -i -H "Origin: http://evil.example" -H "Content-Type: application/json" -d '{"email":"a@b.com","password":"password123"}' $BASE/api/auth/login | head -1   # HTTP/1.1 403
curl -s -c "$COOKIE" -H "Content-Type: application/json" -d '{"username":"联调用户","email":"e2e@example.com","password":"password123"}' $BASE/api/auth/register
curl -s -b "$COOKIE" $BASE/api/auth/me
curl -sN -b "$COOKIE" -H "Content-Type: application/json" -d '{"conversation_id":null,"content":"请用一句话介绍自己"}' $BASE/api/chat   # meta / 多个 delta / done
curl -s -b "$COOKIE" $BASE/api/conversations
curl -s -b "$COOKIE" $BASE/api/conversations/<上一步返回的 id>                       # 含 user 与 assistant 两条消息
curl -s -b "$COOKIE" -X DELETE -o /dev/null -w "%{http_code}\n" $BASE/api/conversations/<id>   # 204
curl -s -b "$COOKIE" -X POST -o /dev/null -w "%{http_code}\n" $BASE/api/auth/logout           # 204
curl -s -b "$COOKIE" -o /dev/null -w "%{http_code}\n" $BASE/api/auth/me                       # 401
```

Expected: 全部符合注释；`/api/chat` 经代理也逐帧流式返回而非等结束后一次性返回；注册/登录/聊天/删除/退出全链路正常。如本机有可用浏览器自动化工具，再实际打开 `http://localhost:5173` 检查登录页、注册页、聊天页布局与移动端宽度；没有则在最终报告中明确写“未做人工浏览器视觉验证”。

5. 若有联调缺陷：在当前 `feature/integration-docs` 分支先补失败测试再修复，单独提交（如 `fix(chat): 修复 ...`），重复 Step 1–2 直至全部通过。完成后停止本次启动的两个开发服务器。

- [ ] **Step 3: 完善 `README.md`**

至少包含：项目简介与功能列表；技术栈；目录结构；环境要求（Node ≥20.19、Python 3.13、MySQL 8.0、端口 5173/8000/3306）；快速开始（建库 SQL、后端 venv/依赖/`.env` 说明/alembic/uvicorn、前端 npm install/dev，Windows Git Bash 与 PowerShell 的差异）；环境变量表（前端 `VITE_API_BASE_URL`、`VITE_PROXY_TARGET`；后端全部变量，含“本机已生成 `.env`，不要用 `.env.example` 覆盖；全新克隆时 `cp .env.example .env` 并填值”）；接入真实 DeepSeek（填 `DEEPSEEK_API_KEY`、可选 `DEEPSEEK_MODEL`、`DEEPSEEK_THINKING`，重启后 `/api/meta` 显示 `deepseek`）与无 Key 的演示模式说明；测试与构建命令；API 一览与 SSE 事件表；安全设计与已知边界（退出后 JWT 在过期前无状态有效、meta 前断线不自动重试、token 仅存 HttpOnly Cookie 等）；GitFlow 摘要；生产部署提示（同站反向代理或 HTTPS + `COOKIE_SECURE=true`；跨站部署需 `SameSite=None` + CSRF 令牌，当前不支持）；常见问题（MySQL 未启动、端口占用、Alembic 目标库不存在、cookie 不携带）；文档链接（规格、计划）。

- [ ] **Step 4: 敏感文件与仓库卫生核对**

```bash
git ls-files | grep -E "(^|/)\\.env$" || echo "OK: no .env tracked"
git check-ignore backend/.env          # 必须输出 backend/.env
git ls-files | grep -E "node_modules|dist/|\\.venv|__pycache__|\\.pytest_cache" || echo "OK: no artifacts tracked"
git status --short                     # 仅预期的 README/CLAUDE/修复文件
```

- [ ] **Step 5: 提交、合并到 `dev` 并复测**

```bash
git add README.md CLAUDE.md
# 如有代码修复，先单独 git add/commit 对应文件与回归测试
git commit -m "docs: 完善 README 运行手册与联调说明" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
git checkout dev
git merge --no-ff feature/integration-docs -m "merge: 合并 feature/integration-docs 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
cd backend && .venv/Scripts/python.exe -m pytest -q
cd ../frontend && npm test -- --run && npm run build
cd .. && git branch -d feature/integration-docs
```

---

### Task 15: `dev` 最终验收与交付（不触碰 `main`，不新建功能分支）

**Files:**
- 无代码改动（若发现缺陷：从 `dev` 新建 `feature/fix-<name>` 修复、验证后合并回 `dev` 并删除，再重新执行本任务；任何情况下都不得改动 `main`）

**Interfaces:**
- Consumes: 全部已完成并合并到 `dev` 的任务 1–14
- Produces: `dev` 上全量通过的验收记录、`main` 零改动的核对结果、最终交付报告（不合并到 `main`、不打标签、不 push）

- [ ] **Step 1: 交付前门禁（在 `dev` 上）**

```bash
git branch --show-current               # dev（不得切换到 main）
git status --short                      # 必须为空
cd backend && .venv/Scripts/python.exe -m pytest -q && .venv/Scripts/python.exe -m alembic current
cd ../frontend && npm test -- --run && npm run build
```

Expected: 后端与前端测试全部通过、构建成功、迁移处于 `0001_initial (head)`。

- [ ] **Step 2: 核对分支状态与 `main` 只读约束**

```bash
git branch -vv                          # 仅 main、dev，当前 * dev；无 feature/* 遗留
git log --graph --oneline --decorate --all
git rev-list --count main               # 必须为 1（仅任务 1 的引导空提交，无任何文件改动）
git diff --stat main..dev               # main 不含本次任何改动；全部工作在 dev 可达
git status                              # 工作区干净；当前分支 dev
```

Expected:
- `main` 仍指向任务 1 的引导空提交（`git rev-list --count main` 为 1），全程没有被 checkout、修改、提交、合并、打标签或推送；
- `dev` 通过 8 次 `--no-ff` 合并包含全部文档与代码，没有遗留 `feature/*` 分支；
- 当前分支为 `dev`，工作区干净，未配置/未推送任何远端；无标签。

- [ ] **Step 3: 汇总交付证据**

在最终回复中如实报告：交付的设计与计划文档路径；分支与关键提交图（main 只读基线、dev 集成分支、8 个 feature 分支的合并记录）；实际运行的测试与冒烟命令及结果（未运行或失败的要明说）；真实 DeepSeek 调用是否已验证（没有 `DEEPSEEK_API_KEY` 时写“以 mock 模式验证，真实 API 未验证”）；未做人工浏览器视觉验证时明确说明；已知 v1 边界与后续建议（如配置 Key、启动服务命令、可选的浏览器实测；`main` 的后续发布合并由维护者人工处理，Agent 未执行）。

---

## 完成标准（Definition of Done）

- [ ] 规格 §2.1 的 8 项全部实现，§2.3 反目标均未出现（密码哈希、无 localStorage token、Key 不泄露、越权被拒、无 `.env` 入库、无原始 HTML 渲染）。
- [ ] 后端 pytest、前端 Vitest、`npm run build`、Alembic 迁移与真实 MySQL + Vite 代理冒烟全部有通过记录。
- [ ] Git 历史严格体现 `dev` ← `feature/*`：8 个功能/文档分支均从 `dev` 切出、在 feature 分支提交、`--no-ff` 合并回 `dev` 并删除；`dev` 复测通过；工作区干净且停留在 `dev`。
- [ ] `main` 全程零改动：仅指向任务 1 的引导空提交，没有修改、提交、合并、标签或推送；未执行任何 `git checkout/switch main`。
- [ ] README 按 Task 14 要求完成，`CLAUDE.md` 的 GitFlow 规则与实际操作一致。
- [ ] 最终报告不夸大：未验证项（真实 DeepSeek Key、人工浏览器视觉）明确列出。

