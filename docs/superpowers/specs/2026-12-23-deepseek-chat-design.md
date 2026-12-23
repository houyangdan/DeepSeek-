# DeepSeek 风格 AI 聊天页面 — 设计文档

- 日期：2026-12-23
- 状态：已确认（2026-12-23，补充 GitFlow 强制约束：`main` 只读不触碰，所有任务 `dev` → `feature/*` → `dev`，见第 14 节）
- 项目目录：`C:\Users\36402\Desktop\DeepSeek的聊天页面`

## 1. 意图与背景

用 vibe coding 的方式，从零构建一套**可运行的全栈 AI 聊天 Web 应用**：界面风格贴近 DeepSeek 官网聊天页，具备完整的**用户注册、登录、退出、登录态恢复**，登录后可以进行**真实 DeepSeek 模型对话（流式输出）**并**在 MySQL 中保存会话与消息历史**。

用户已明确的技术选型与范围：

- 前端：React 技术栈；后端：FastAPI；数据库：MySQL。
- 登录态采用 **方案 A：JWT 存放在 HttpOnly Cookie**。
- 本地 MySQL 8.0.12 已运行在 `127.0.0.1:3306`，账号 `root`，密码 `root`（仅本地开发使用，不写入版本库）。
- 聊天做到**完整对话 + 保存历史**：真实 DeepSeek API、流式回复、会话/消息落库、左侧历史会话；未配置 API Key 时自动降级为**模拟回复**，保证项目开箱可演示。

## 2. 目标与非目标

### 2.1 目标

1. `frontend/` 与 `backend/` 是两个可独立安装依赖、配置环境变量、启动和测试的工程。
2. 账号系统：邮箱 + 用户名 + 密码注册；邮箱 + 密码登录；退出登录；刷新页面后保持登录；未登录访问聊天页自动跳转登录页；已登录访问登录/注册页自动跳回聊天页。
3. 数据隔离：每个用户只能看到、加载、删除自己的会话；所有聊天接口必须鉴权。
4. 聊天体验：DeepSeek 风格界面（侧边栏历史会话、空状态欢迎语与建议、消息气泡、Markdown 与代码块、自动滚动、输入法友好的 Enter 发送、停止生成、删除会话、移动端抽屉侧边栏）。
5. 流式输出：后端代理 DeepSeek `POST /chat/completions` 的 SSE 流，再以自定义 SSE 协议转发给前端；前端逐字渲染。
6. 持久化：Alembic 管理 MySQL 表结构；会话在首条消息时自动创建，标题由首条消息生成；回复完成后保存助手消息；刷新或重新登录后历史可恢复。
7. 工程质量：后端 pytest、前端 Vitest 关键用例；`npm run build`、Alembic 迁移、真实 MySQL 冒烟验证通过；README 给出完整启动步骤。
8. Git 工作流：项目初始化为 Git 仓库，严格遵守 `main`（只读主分支）/ `dev`（集成分支）/ `feature/*`（功能分支）三分支模型与第 14 节的全部强制规则：`main` 不允许修改、提交、合并或推送；所有任务从 `dev` 新建对应 `feature/*`，在 feature 分支开发并验证后合并回 `dev`；最终交付物位于 `dev`。

### 2.2 非目标（v1 不做）

- 邮箱验证、找回密码、第三方登录（OAuth）、修改密码/资料、头像上传。
- Refresh Token 轮换、多设备互踢、RBAC/管理员后台。
- 文件/图片上传、多模态、联网搜索、工具调用、深度思考过程（`reasoning_content`）展示、模型切换 UI。
- 消息编辑、重新生成、分支对话、会话重命名、搜索、分页（会话列表先一次性返回）。
- 深色模式、国际化（界面仅中文）、生产部署编排（Docker/Nginx/CI）。
- PWA、离线使用。
- 完整版 GitFlow 中的 `release/*`、`hotfix/*` 分支、远端仓库托管与 CI/CD 流水线；本次也不执行 `dev` → `main` 的发布合并、不在 `main` 上打标签或推送（`main` 由人工/维护者后续按受保护流程处理，不在 Agent 权限内）。

### 2.3 反目标（绝对不能出现）

- 明文或可逆方式保存密码；把 JWT 存进 `localStorage`/`sessionStorage`。
- 把 DeepSeek API Key 暴露到前端代码、网络响应或日志中。
- 用户 A 能读取或删除用户 B 的会话（越权/IDOR）。
- 把真实的 `.env`、API Key、JWT 密钥提交进版本库。
- 使用 `dangerouslySetInnerHTML` 或开启 `rehype-raw` 渲染模型输出（XSS 风险）。

## 3. 约束与环境

| 项 | 值 |
|---|---|
| 操作系统 | Windows 11，Git Bash |
| Node / npm | v24.21.0 / 11.19.0 |
| Python | 3.13.13（`D:\Python\Python313`） |
| MySQL | 8.0.12，`127.0.0.1:3306`，已运行，`root/root` |
| 包管理 | 前端 npm；后端可用 pip 或 uv（本机已装 uv 0.13.7） |
| 端口 | 前端开发服务器 `5173`；后端 `8000`；MySQL `3306` |
| 现有数据库 | `book`、`books`、`shu` 等已有库不可改动；本项目新建 `deepseek_chat` |

DeepSeek API（已查阅 2026-12 当前官方文档）：

- Base URL：`https://api.deepseek.com`，接口 `POST /chat/completions`，`Authorization: Bearer <API_KEY>`。
- 当前模型：`deepseek-flash`（默认）、`deepseek-v4-pro`；旧名 `deepseek-chat`/`deepseek-reasoner` 已计划于 2026-07-24 停用，**不使用**。
- 请求体：`model`、`messages`（`role` + `content`）、`stream: true`、`thinking: {"type": "disabled"}`（文档说明不传时默认开启思考模式，v1 显式关闭以加快回复；模型与 thinking 均可通过环境变量覆盖）。
- 流式响应：逐行 `data: {json}`，增量在 `choices[0].delta.content`，以 `data: [DONE]` 结束；`finish_reason` 可能出现 `stop`、`length`、`content_filter`、`insufficient_system_resource`、`aborted` 等。
- 常见错误：400 请求非法、401 Key 无效、402 余额不足、429 限流、5xx 服务异常。

## 4. 方案选择

### 4.1 登录态方案（用户已选 A）

| 方案 | 说明 | 取舍 | 结论 |
|---|---|---|---|
| A. JWT + HttpOnly Cookie | 后端签发 JWT 写入 HttpOnly Cookie，浏览器自动携带，`/api/auth/me` 恢复登录态 | 前端 JS 读不到 token，降低 XSS 窃取风险；需处理 CORS/Cookie/CSRF | **采用** |
| B. JWT + localStorage | 请求头 `Authorization: Bearer` | 实现直观，但 XSS 可直接盗号 | 放弃 |
| C. 服务端 Session 存 MySQL | 会话表 + Session Cookie | 易强制下线，但每请求查库，前后端分离扩展性一般 | 放弃 |

### 4.2 工程形态

- **采用**：单目录下 `frontend/` + `backend/` 两个独立工程，Vite 开发服务器把 `/api` 代理到 FastAPI。
- 放弃 Next.js 全栈（用户指定后端 FastAPI）；放弃拆成两个仓库（交付与启动成本高）。
- 开发期通过 Vite 代理让浏览器只看到 `http://localhost:5173` 一个源：Cookie 天然同源，无需处理第三方 Cookie，也避免 SSE 跨域配置。后端仍保留白名单 CORS 与 `Origin` 校验，支持 `VITE_API_BASE_URL` 直连模式。

### 4.3 流式方案

- **采用**：后端 `httpx` 同步流式调用 DeepSeek，FastAPI `StreamingResponse`（`text/event-stream`）转发；前端用 `fetch` + `ReadableStream` 解析。同步 SQLAlchemy（PyMySQL）+ 同步生成器在线程池中运行，Windows/Python 3.13 最稳，无需 async 驱动。
- 放弃前端直连 DeepSeek（会暴露 API Key）；放弃 WebSocket（单向流用 SSE 足够，实现更简单）。

## 5. 总体架构

```text
浏览器 (React SPA, localhost:5173)
   │  /api/*  (fetch, credentials: include)
   ▼
Vite dev proxy ──► FastAPI (127.0.0.1:8000)
                     │  SQLAlchemy + PyMySQL
                     ▼
                  MySQL 8.0 (deepseek_chat)
                     
FastAPI ──HTTPS(SDK/httpx)──► https://api.deepseek.com/chat/completions
        └─ 无 DEEPSEEK_API_KEY 时 ──► 本地模拟流式回复
```

### 5.1 目录结构

```text
DeepSeek的聊天页面/
├── README.md
├── .gitignore
├── CLAUDE.md                 # 供 Agent 每次会话读取的硬性协作规则（含 GitFlow）
├── docs/superpowers/specs/2026-12-23-deepseek-chat-design.md
├── docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md
├── backend/
│   ├── .env.example          # 配置模板（真实 .env 本地生成，不入库）
│   ├── .env                  # 本地配置：DB、JWT 密钥、DeepSeek Key（空=模拟）
│   ├── requirements.txt      # 运行依赖（固定版本）
│   ├── requirements-dev.txt  # 测试依赖
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py            # 从 app.core.config 读取 DATABASE_URL 与 Base.metadata
│   │   └── versions/0001_initial.py
│   ├── app/
│   │   ├── main.py           # create_app：CORS、Origin 校验、异常处理、路由、/api/health
│   │   ├── core/config.py    # pydantic-settings，读取 backend/.env
│   │   ├── core/security.py  # 密码哈希、JWT 编解码、Cookie 读写
│   │   ├── db/base.py        # DeclarativeBase
│   │   ├── db/session.py     # engine、SessionLocal、get_db
│   │   ├── models/           # user.py, conversation.py, message.py
│   │   ├── schemas/          # auth.py, chat.py, common.py
│   │   ├── api/deps.py       # get_current_user
│   │   ├── api/routes/       # auth.py, conversations.py, chat.py, meta.py
│   │   └── services/         # auth_service.py, chat_service.py, llm.py
│   └── tests/                # conftest.py + 认证/会话/聊天测试
└── frontend/
    ├── package.json
    ├── vite.config.ts        # React 插件、Tailwind 插件、/api 代理、Vitest 配置
    ├── tsconfig*.json
    ├── index.html            # lang="zh-CN"，标题“DeepSeek”
    ├── .env.example          # VITE_API_BASE_URL、VITE_PROXY_TARGET（可选）
    └── src/
        ├── main.tsx, App.tsx (路由)
        ├── index.css         # Tailwind v4 + 主题变量 + Markdown/代码高亮样式
        ├── api/              # client.ts, auth.ts, chat.ts, sse.ts
        ├── auth/AuthContext.tsx, ProtectedRoute.tsx, PublicOnlyRoute.tsx
        ├── pages/            # LoginPage, RegisterPage, ChatPage, NotFoundPage
        ├── components/       # BrandMark, auth/*, chat/*, ui/*
        ├── lib/              # validation.ts, format.ts, cn.ts
        └── test/             # setup.ts + 测试
```

### 5.2 前后端技术栈

**后端**：FastAPI、Uvicorn、SQLAlchemy 2（同步 ORM）、Alembic、PyMySQL + cryptography、Pydantic v2 + pydantic-settings + email-validator、PyJWT（HS256）、pwdlib[argon2]（Argon2 密码哈希）、httpx；测试用 pytest + FastAPI TestClient。

**前端**：React + TypeScript + Vite、React Router、Tailwind CSS v4（`@tailwindcss/vite`，无独立配置文件）、lucide-react 图标、react-markdown + remark-gfm + rehype-highlight（代码高亮）、Vitest + React Testing Library + jsdom。不引入状态管理库（Auth 用 Context，聊天状态用组件内 reducer/state），不引入 axios（原生 fetch），不引入外部字体/CDN/图片（离线可用）。

## 6. 数据库设计

数据库 `deepseek_chat`，字符集 `utf8mb4`、排序规则 `utf8mb4_unicode_ci`、InnoDB。由 README 中的 SQL 创建库，Alembic 负责建表。所有时间列用 `DATETIME` 存 **UTC 无时区值**（服务端统一用 `utcnow()` 生成）；API 输出 ISO 8601 并带 `Z` 后缀。

### 6.1 `users`

| 列 | 类型 | 约束 |
|---|---|---|
| id | INT | PK, AUTO_INCREMENT |
| email | VARCHAR(255) | NOT NULL, UNIQUE；入库前 `strip().lower()` |
| username | VARCHAR(32) | NOT NULL, UNIQUE；入库前 `strip()`（保留原始大小写，唯一性按不区分大小写判定，见 7.2） |
| password_hash | VARCHAR(255) | NOT NULL（Argon2 哈希） |
| created_at | DATETIME | NOT NULL |
| updated_at | DATETIME | NOT NULL |

### 6.2 `conversations`

| 列 | 类型 | 约束 |
|---|---|---|
| id | INT | PK, AUTO_INCREMENT |
| user_id | INT | NOT NULL, FK → users.id ON DELETE CASCADE |
| title | VARCHAR(100) | NOT NULL |
| created_at | DATETIME | NOT NULL |
| updated_at | DATETIME | NOT NULL |

索引：`ix_conversations_user_updated (user_id, updated_at)`。

### 6.3 `messages`

| 列 | 类型 | 约束 |
|---|---|---|
| id | INT | PK, AUTO_INCREMENT |
| conversation_id | INT | NOT NULL, FK → conversations.id ON DELETE CASCADE |
| role | VARCHAR(16) | NOT NULL，取值 `user` / `assistant` |
| content | MEDIUMTEXT（SQLite 测试下为 TEXT） | NOT NULL |
| created_at | DATETIME | NOT NULL |

索引：`ix_messages_conversation_id (conversation_id, id)`。

ORM 关系：`User.conversations`、`Conversation.messages` 均配置 `cascade="all, delete-orphan"`；删除会话同时清理消息。主键用 `Integer` 以兼容 SQLite 测试。

## 7. 后端接口设计

统一前缀 `/api`。除 `/api/health`、`/api/meta` 与 `/api/auth/*` 外全部要求登录。

### 7.1 错误格式

应用错误统一为：

```json
{ "detail": { "code": "EMAIL_TAKEN", "message": "该邮箱已被注册" } }
```

- 通过异常处理器把 FastAPI 的 `RequestValidationError` 转为 422 + `{"code": "VALIDATION_ERROR", "message": "请求参数不合法"}`；未捕获异常转为 500 + `{"code": "INTERNAL_ERROR", "message": "服务器内部错误，请稍后重试"}`（记录日志，不返回堆栈）。
- 错误码至少包含：`VALIDATION_ERROR`、`EMAIL_TAKEN`、`USERNAME_TAKEN`、`INVALID_CREDENTIALS`、`NOT_AUTHENTICATED`、`CONVERSATION_NOT_FOUND`、`FORBIDDEN_ORIGIN`、`INTERNAL_ERROR`；聊天错误见 7.5。
- 前端 API 客户端兼容 `detail` 为字符串、对象或数组的情况，取 `message`，否则用兜底文案。

### 7.2 认证接口

| 方法 | 路径 | 请求体 | 成功响应 | 主要错误 |
|---|---|---|---|---|
| POST | `/api/auth/register` | `{username, email, password}` | 201 `{user}` + Set-Cookie | 409 `EMAIL_TAKEN` / `USERNAME_TAKEN`；422 |
| POST | `/api/auth/login` | `{email, password}` | 200 `{user}` + Set-Cookie | 401 `INVALID_CREDENTIALS`（统一“邮箱或密码错误”，不区分账号是否存在） |
| POST | `/api/auth/logout` | 无 | 204，清除 Cookie（幂等） | — |
| GET | `/api/auth/me` | 无 | 200 `{user}` | 401 `NOT_AUTHENTICATED` |

`UserOut`：`{id, email, username, created_at}`，绝不包含 `password_hash`。

**校验规则**（前后端一致，后端为准）：

- `email`：`EmailStr` 校验，≤254 字符，去空格并转小写。
- `username`：去首尾空格后 2–24 个字符，仅允许中文、英文字母、数字、下划线（`^[A-Za-z0-9_\u4e00-\u9fff]+$`）。
- `password`：8–64 个字符（不做复杂度强制，表单提示建议混合字母数字）。
- 注册成功即自动登录（返回 Cookie）。邮箱/用户名唯一性冲突由业务层先查 + 数据库唯一索引兜底（捕获 `IntegrityError` 映射为 409）。
- **用户名唯一性（构建者决定）**：用户名展示保留用户输入的原始大小写，但唯一性**不区分大小写**（`Alice` 与 `alice` 视为冲突）。业务层用 `func.lower(User.username) == username.lower()` 预查，数据库唯一索引兜底（MySQL `utf8mb4_unicode_ci` 本身不区分大小写）；测试在 SQLite 上用 ASCII 大小写变体覆盖该行为。邮箱统一转小写后存储与比较。

**JWT 与 Cookie**：

- 算法 HS256，密钥 `JWT_SECRET_KEY`（≥32 字符）；claims：`sub`=用户 id 字符串、`iat`、`exp`，有效期 `ACCESS_TOKEN_EXPIRE_MINUTES`，默认 10080（7 天）。
- Cookie 名 `access_token`：`HttpOnly=True`、`SameSite="lax"`、`Secure=COOKIE_SECURE`（开发 false，生产 true）、`Path="/"`、`max_age=有效期秒数`；`delete_cookie` 使用相同 path/samesite/secure。不设置 `Domain`。
- `get_current_user` 读取 Cookie → 解码校验签名/过期 → 解析用户 id → 查库；任何失败返回 401。退出后旧 token 在过期前理论上仍有效（无状态 JWT 的已知取舍，v1 接受；前端已清除 Cookie）。
- 密码哈希使用 `pwdlib.PasswordHash.recommended()`（Argon2id），校验用 `verify_and_update`（如返回新哈希则更新）。

**CSRF / CORS 防护**：

- 开发经 Vite 代理同源；生产约束为前端与后端同站部署。
- `CORSMiddleware`：`allow_origins` 来自 `FRONTEND_ORIGINS`（逗号分隔，默认 `http://localhost:5173,http://127.0.0.1:5173`），`allow_credentials=True`，方法限定 GET/POST/DELETE/OPTIONS，请求头限定 Content-Type。
- 自定义中间件：对 `POST/PUT/PATCH/DELETE`，若请求带 `Origin` 头且不在白名单内 → 403 `FORBIDDEN_ORIGIN`；无 `Origin`（curl、测试）放行。配合 `SameSite=Lax` 与 JSON-only 请求体防 CSRF。

### 7.3 会话接口

| 方法 | 路径 | 成功响应 | 说明 |
|---|---|---|---|
| GET | `/api/conversations` | 200 `{items: [ConversationOut]}` | 当前用户会话，按 `updated_at DESC, id DESC`，暂不分页 |
| GET | `/api/conversations/{id}` | 200 `ConversationDetail`（含 `messages` 按 `id ASC`） | 不存在或非本人 → 404 `CONVERSATION_NOT_FOUND` |
| DELETE | `/api/conversations/{id}` | 204 | 同上 404；级联删消息 |

`ConversationOut`：`{id, title, created_at, updated_at}`；`ConversationDetail` 另含 `messages: [{id, role, content, created_at}]`。会话不预创建接口，“新对话”只是前端清空当前视图，首条消息由 `/api/chat` 创建。

### 7.4 聊天接口 `POST /api/chat`

请求：`{conversation_id: int | null, content: string}`；`content` 去除首尾空白后 1–8000 字符，否则 422。

**前置处理（返回流之前完成，错误走普通 HTTP JSON）**：

1. 鉴权（401）。
2. 若 `conversation_id` 存在，查询并校验归属（404）。
3. 若无会话：创建 `Conversation(user_id, title=make_title(content))`。标题规则：把首条消息中的连续空白折叠为单个空格并去首尾，取前 30 个字符，超长追加 `…`；结果不超过 100 字符。若为空则用“新对话”。
4. 保存 `user` 消息并更新 `conversation.updated_at`（同一事务提交）。
5. 组装给模型的消息上下文：读取该会话全部消息（含刚保存的 user 消息），从最新往前取，**最多 40 条且累计字符数不超过 24000**，再恢复升序；若窗口首条是 assistant 则丢弃直到以 user 开头。`role` 仅使用 `user`/`assistant`，不加额外 system 提示词。

**响应**：`200 text/event-stream`，头含 `Cache-Control: no-cache`、`X-Accel-Buffering: no`。每个事件格式：

```text
event: <name>
data: <JSON>

```

| 事件 | data | 时机 |
|---|---|---|
| `meta` | `{conversation: ConversationOut, user_message: MessageOut}` | 流开始第一帧；新会话时携带新会话 id 与标题 |
| `delta` | `{content: "增量文本"}` | 每个非空模型增量 |
| `done` | `{conversation: ConversationOut, assistant_message: MessageOut}` | 助手消息已落库且流正常结束 |
| `error` | `{code, message, assistant_message?: MessageOut}` | 模型调用失败/限流/中断等；若已有部分内容，会先保存部分消息并附带 `assistant_message`，否则不带 |

**生成与落库细节**：

- 端点用请求级 Session 完成前置处理并提交后，再用**独立的 `SessionLocal()`** 在生成器内完成保存（FastAPI 的 yield 依赖可能在流开始前关闭）。生成器始终在 `finally` 中关闭 `httpx` 流和数据库 Session。
- 正常结束且累计内容非空：保存一条 `assistant` 消息、更新会话 `updated_at`、发送 `done`。累计内容为空视为异常，发送 `error`（`LLM_EMPTY_RESPONSE`）且不保存助手消息。
- 流中途上游报错：若有已生成内容，保存部分内容并随 `error` 事件返回 `assistant_message`；无内容则不保存助手消息。
- 客户端断开/点击“停止生成”：生成器被关闭时在清理逻辑中尽力保存已生成的部分内容（不发送事件）；前端保留已显示文本，侧边栏在之后刷新时以数据库为准。若保存失败仅记录日志。
- 助手消息落库后即成为后续对话上下文。
- 不做并发锁：前端在流式期间禁用发送；后端 v1 依赖用户正常使用，不处理同一会话并发请求交错。
- **已接受的 v1 边界（构建者决定）**：前置处理在流开始前已提交会话与用户消息；若提交成功但连接在 `meta` 帧到达前断开，浏览器看不到该会话，盲目重试会产生重复消息。v1 不做幂等键，前端**不自动重试**；在收到 `meta` 前发生网络/HTTP 错误时，除恢复输入外再刷新一次侧边栏列表，让已落库的会话可见，由用户自行决定是否重新发送。

### 7.5 LLM 提供层 `services/llm.py`

- 统一接口：`stream_chat(messages) -> Iterator[str]`，内部按 `DEEPSEEK_API_KEY` 是否为空选择 DeepSeek 实现或模拟实现；单元测试可替换该函数为假提供者。
- **DeepSeek 实现**：`httpx.Client(timeout=Timeout(connect=10, read=120, write=10, pool=10))`，`POST {DEEPSEEK_BASE_URL}/chat/completions`，头 `Authorization: Bearer <key>`、`Content-Type: application/json`；体 `{model, messages, stream: true, thinking: {type: settings.DEEPSEEK_THINKING}}`（`DEEPSEEK_THINKING` 默认 `disabled`，可选 `enabled`；设为 `enabled` 时忽略 `reasoning_content` 不展示）。逐行解析 `data:`；`[DONE]` 结束；取 `choices[0].delta.content`，非空则 yield。非 200 时读取响应体记录日志（不记录 Key），按状态码抛出带中文提示与错误码的内部异常：

| 上游情况 | 错误码 | 中文提示（示意） |
|---|---|---|
| 401 | `LLM_AUTH_ERROR` | DeepSeek API Key 无效，请检查后端配置 |
| 402 | `LLM_INSUFFICIENT_BALANCE` | DeepSeek 账户余额不足 |
| 429 | `LLM_RATE_LIMIT` | DeepSeek 请求过于频繁，请稍后再试 |
| 400 | `LLM_BAD_REQUEST` | DeepSeek 拒绝了本次请求 |
| 5xx / 其他 | `LLM_UPSTREAM_ERROR` | DeepSeek 服务暂时不可用，请稍后再试 |
| 超时/网络错误 | `LLM_CONNECTION_ERROR` | 无法连接 DeepSeek 服务，请检查网络后重试 |

- 若 `finish_reason` 为 `content_filter` 且无内容，以及 `insufficient_system_resource` 等异常结束但无内容时，同样以 `error` 事件告知。
- **模拟实现**：返回一段固定结构的中文演示回复（开头明确写“当前未配置 DeepSeek API Key，正在使用演示模式回复”，引用用户问题片段，并说明配置 Key 后即接入真实模型、历史可保存等），按约 4–8 个字符切片 yield，每片间隔 `MOCK_STREAM_DELAY_MS`（默认 25ms，测试设 0）。模拟模式在启动日志中打印警告；模型输出里不伪造模型名。

### 7.6 其他接口

- `GET /api/health` → 200 `{status: "ok"}`（不查库，供启动探测）。
- `GET /api/meta` → 200 `{llm_mode: "deepseek" | "mock", model: string}`，供前端展示“演示模式”提示；不泄露 Key。

## 8. 后端配置项（`backend/.env`）

| 变量 | 默认/示例 | 说明 |
|---|---|---|
| `DATABASE_URL` | `mysql+pymysql://root:root@127.0.0.1:3306/deepseek_chat?charset=utf8mb4` | 必填；测试时覆盖为 SQLite |
| `JWT_SECRET_KEY` | 本地生成 64 位 hex | 必填，≥32 字符，缺失则启动失败 |
| `JWT_ALGORITHM` | `HS256` | 固定即可 |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `10080` | 7 天 |
| `COOKIE_SECURE` | `false` | 生产 HTTPS 设 `true` |
| `FRONTEND_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | CORS 与 Origin 校验白名单 |
| `DEEPSEEK_API_KEY` | 空 | 空则启用模拟回复 |
| `DEEPSEEK_BASE_URL` | `https://api.deepseek.com` | 可指向兼容网关/测试桩 |
| `DEEPSEEK_MODEL` | `deepseek-flash` | 可改 `deepseek-v4-pro` |
| `DEEPSEEK_THINKING` | `disabled` | `disabled` / `enabled` |
| `MOCK_STREAM_DELAY_MS` | `25` | 模拟流式间隔 |
| `SQL_ECHO` | `false` | 调试 SQL |

- `pydantic-settings` 用绝对路径加载 `backend/.env`（不依赖启动时 cwd），环境变量优先于 `.env`。
- 本地生成真实 `backend/.env`（随机 JWT 密钥、MySQL `root/root`）；`.env.example` 只放占位符。`.env`、`.venv`、`node_modules`、`dist`、`__pycache__`、`.pytest_cache`、测试库文件写入 `.gitignore`。
- 前端 `.env.example`：`VITE_API_BASE_URL=`（留空=同源 `/api`）、`VITE_PROXY_TARGET=http://127.0.0.1:8000`。

## 9. 前端设计

### 9.1 路由与登录态

- 路由：`/login`、`/register`（`PublicOnlyRoute`）；`/` 与 `/c/:conversationId`（`ProtectedRoute` → `ChatPage`）；`*` → 404 页（含返回首页链接）。
- `AuthContext`：状态 `loading | authenticated | unauthenticated` + `user` + `login()` / `register()` / `logout()` / `refresh()` / `clearSession()`。应用首次挂载调用 `GET /api/auth/me` 恢复登录态，期间显示全屏加载（品牌标记 + 旋转指示）。
- `ProtectedRoute`：`loading` 显示全屏加载；未登录 `<Navigate to="/login" replace state={{from}} />`，登录成功后回到 `from`（仅接受站内路径）。`PublicOnlyRoute`：已登录直接 `<Navigate to="/" replace />`。
- 任意接口返回 401（非登录接口）时清除登录态并跳转登录页。

### 9.2 API 客户端

- `api/client.ts`：`API_BASE = import.meta.env.VITE_API_BASE_URL ?? ''`；`apiFetch(path, options)` 自动拼 `/api` 前缀、`credentials: "include"`、JSON 头与解析；非 2xx 抛出带 `status`、`code`、`message` 的 `ApiError`（解析 7.1 错误格式）。
- `api/auth.ts`：`register/login/logout/me`。
- `api/chat.ts`：`listConversations/getConversation/deleteConversation/streamChat`。
- `api/sse.ts`：独立的 SSE 解析函数 `createSseParser(onEvent)`：喂入任意分片的文本，按空行切分事件，支持 `\r\n`、多行 `data:`、`event:` 默认 `message`、跨 chunk 的半个 JSON；解析失败跳过该事件而不崩溃。`streamChat` 用 `fetch` + `AbortController` + `res.body.getReader()` + `TextDecoder(stream: true)`，把 `meta/delta/done/error` 回调给调用方；非 2xx 先按 JSON 解析成 `ApiError` 抛出；流意外结束（既无 `done` 也无 `error`）回调错误。

### 9.3 页面与视觉

**整体风格**：DeepSeek 官网风格的浅色简洁界面；品牌蓝 `#4D6BFE`（hover 深一档），主背景白色，侧边栏浅灰（约 `#F9FAFB`），边框 `#E5E7EB`，正文深灰；系统字体栈（`-apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`），不加载外部字体。用 Tailwind v4 `@theme` 定义颜色令牌。自绘简洁鲸鱼品牌标记 SVG 组件 `BrandMark`（不复制官方素材、不依赖外部图片）。

**登录页 `/login`**：

```text
┌───────────────────────────┬──────────────────────────┐
│  深蓝渐变品牌区（lg 以上）    │     欢迎回来              │
│  [鲸鱼标记] DeepSeek        │  登录以继续使用 DeepSeek    │
│  “探索未至之境”              │  ┌ 邮箱 ──────────────┐  │
│  简短特性说明                │  └────────────────────┘  │
│                           │  ┌ 密码 ──────── 👁 ──┐  │
│                           │  └────────────────────┘  │
│                           │  [        登录        ]  │
│                           │  还没有账号？立即注册       │
└───────────────────────────┴──────────────────────────┘
```

- 移动端隐藏左侧品牌区，仅显示卡片式表单。字段有 label、占位符、失焦/提交时校验、错误文案红色显示在字段下方；密码可切换可见；右上/下方有“还没有账号？立即注册”。提交中按钮显示加载态并禁用，服务端错误以 `role="alert"` 横幅显示。

**注册页 `/register`**：同布局；字段为用户名、邮箱、密码、确认密码；前端校验规则同 7.2（确认密码仅前端校验），提示用户名 2–24 位中文/字母/数字/下划线、密码 8–64 位。成功后自动登录跳转 `/`。

**聊天页**（`/` 新对话；`/c/:conversationId` 已有对话）：

```text
┌──────────────┬──────────────────────────────────────────────┐
│ [标记] DeepSeek │  ☰（移动端）                     演示模式提示 │
│              │                                              │
│ [＋ 开启新对话] │        [鲸鱼标记]                             │
│              │     我是 DeepSeek，很高兴见到你！                │
│ 今天           │   我可以帮你写代码、写作、学习与解答问题…          │
│ ▸ 会话标题 1 🗑 │   ┌ 建议 1 ┐ ┌ 建议 2 ┐ ┌ 建议 3 ┐            │
│ ▸ 会话标题 2   │                                              │
│              │  ┌────────────────────────────────────────┐  │
│              │  │ 给 DeepSeek 发送消息                    │  │
│ ─────────────│  │ [输入框……                ]      [↑/■]  │  │
│ (头)用户名    │  └────────────────────────────────────────┘  │
│  email  [退出]│          内容由 AI 生成，请仔细甄别            │
└──────────────┴──────────────────────────────────────────────┘
```

- **侧边栏（桌面 ≥768px 固定 260px；移动端为带遮罩的滑出抽屉）**：顶部品牌；醒目“开启新对话”按钮；中部历史会话列表（标题单行省略、当前项高亮、hover/聚焦显示删除按钮、点击切换、流式期间切换会先中止当前流）；加载骨架 / 空状态“还没有对话” / 加载失败重试；底部用户区：首字符头像、用户名、邮箱（截断）、退出按钮。会话按后端顺序展示（可按“今天/更早”分组，若实现成本高可仅平铺排序）。
- **顶部栏（主区域）**：移动端汉堡按钮；当 `/api/meta` 返回 `llm_mode === "mock"` 时显示小徽标“演示模式 · 未配置 API Key”，tooltip 说明配置方法；否则不显示或展示当前模型名。可选显示当前会话标题（截断）。
- **空状态**：居中品牌标记、主标题“我是 DeepSeek，很高兴见到你！”、副标题；三张建议卡片（编程、概念解释、写作，各配 lucide 图标）；点击卡片将文案填入输入框并聚焦（不直接发送）。
- **消息列表**：用户消息右对齐、浅蓝底圆角气泡，保留换行、超长文本/URL 自动换行；助手消息左对齐，带小号品牌头像，Markdown 渲染：段落、标题、列表、引用、表格、链接（`target="_blank" rel="noopener noreferrer"`）、行内代码、代码块（带语言标签和“复制/已复制”按钮，`rehype-highlight` 高亮，无语言标签时按纯文本展示）；不启用原始 HTML。流式输出时在文本末尾显示闪烁光标。当前流式助手消息为空时显示“正在思考…”的三点动画。
- **滚动**：新消息与流式增量时，若用户位于底部附近（阈值约 80px）则自动吸底；用户上滑后停止吸底并显示“回到底部”悬浮圆角按钮；发送自己消息后强制回到底部。
- **输入区（固定在主区域底部）**：圆角大输入框，`textarea` 自动增高（最大约 200px，超出滚动）；placeholder“给 DeepSeek 发送消息”；Enter 发送、Shift+Enter 换行，**输入法组合输入期间（`isComposing`）按 Enter 不发送**；输入框为空或正在流式/加载时发送按钮禁用；流式期间发送按钮变为“停止生成”（方形图标），点击 `abort()` 并保留已生成内容。底部免责声明“内容由 AI 生成，请仔细甄别”。显示字符计数（接近/超过 8000 时提示）。
- **发送流程**：
  1. 无会话时本地生成临时会话；追加乐观用户消息与空的助手占位消息；清空输入框并聚焦；若在收到 `meta` 前失败（网络/HTTP 错误），恢复输入内容并显示错误，移除占位，并刷新侧边栏会话列表（不自动重试，原因见 7.4）。
  2. 收到 `meta`：记录会话 id / 标题，加入或更新侧边栏列表；新会话用 `navigate('/c/' + id, {replace: true})` 更新地址（不触发重新加载）。
  3. 收到 `delta`：累加到当前助手消息并渲染。
  4. 收到 `done`：用服务端返回的助手消息替换占位（获得真实 id/时间），更新会话元数据并刷新侧边栏列表顺序（不打断滚动）。
  5. 收到 `error`：若带 `assistant_message` 则保留并替换占位；否则移除空占位；以助手错误气泡（或横幅）显示中文错误，输入框保持可用以便重试。
  6. 用户点击停止：`abort()`，保留已显示的部分文本，解除流式状态。
- **加载与删除**：访问 `/c/:id` 时加载会话详情，显示加载骨架；不存在/无权限（404）时提示并跳回 `/`；加载失败显示重试。删除会话前弹出自绘确认对话框（“删除对话？删除后将无法恢复”，取消/删除，支持 Esc 与遮罩关闭，删除中禁用按钮）；成功后从列表移除，若删除的是当前会话则清空并回到 `/`；失败提示且保留原状。
- **响应式与可访问性**：≥768px 双栏；<768px 侧边栏变抽屉（遮罩点击/Esc 关闭，切换会话后自动关闭）。图标按钮均有 `aria-label` 和可见焦点环；表单项有关联 label；错误与 toast 使用 `role="alert"`；尊重 `prefers-reduced-motion`（关闭光标闪烁/过渡）。
- **轻量 Toast**：自研 Context + 固定右上角列表，支持成功/错误、约 3 秒自动消失、可手动关闭，用于退出失败、删除失败、复制结果等。

### 9.4 前端状态与刷新

- Auth 状态只在内存中；Cookie 由浏览器管理。刷新时 `/api/auth/me` 恢复。
- ChatPage 维护：会话列表、当前会话 id、消息列表、流式状态（`isStreaming`、`streamingMessageId`、`abortController`）、加载状态、错误状态、侧边栏开关、输入草稿。切换会话/新建对话先中止流再加载。
- 不做消息级本地缓存；以服务端为准。

## 10. 测试与验证策略

### 10.1 后端（pytest，SQLite 临时库 + 假 LLM 提供者）

测试在导入应用前把 `DATABASE_URL` 指向临时 SQLite 文件、JWT 密钥设为测试值、`MOCK_STREAM_DELAY_MS=0`，用 `Base.metadata.create_all` 建表，每个用例清空表。覆盖：

1. 注册：成功 201 + HttpOnly Cookie + 不含密码哈希；密码入库为 Argon2 哈希且非明文；重复邮箱（含大小写差异）409；重复用户名 409；非法邮箱/短密码/非法用户名/缺字段 422，错误格式统一。
2. 登录/会话：正确凭据 200 + Cookie；错误密码/不存在邮箱均 401 且文案一致；`/me` 无 Cookie 401、伪造/篡改/过期 token 401、正常 200；退出 204 后 `/me` 401。
3. 越权：用户 B 访问/删除用户 A 的会话返回 404，列表只含自己的会话。
4. 会话：列表排序；详情消息升序；删除后 204 且列表/消息消失。
5. 聊天（替换 `stream_chat` 为可控假生成器）：新会话自动创建、标题截断与省略号、SSE 事件顺序 `meta → delta… → done`、user 与 assistant 消息落库、会话 `updated_at` 更新；续聊复用会话并携带上下文（条数/字符上限裁剪、窗口首条为 user）；空/纯空白/超长内容 422；他人或不存在的 `conversation_id` 404；上游失败无内容时 `error` 且不落库助手消息；部分内容后失败时保存部分内容并附带 `assistant_message`；生成器提前关闭时尽力保存部分内容。
6. 模拟提供者：无 Key 时 `meta` 为 `mock`，流式返回包含演示说明的文本；配置 Key 时（用 httpx MockTransport 或注入假客户端）请求体包含 `model`、`stream: true`、`thinking: {"type":"disabled"}` 且正确解析 SSE 与错误码映射。
7. CORS/Origin：非白名单 Origin 的 POST 被 403；白名单或无 Origin 放行；`GET /api/meta` 在 mock/deepseek 下返回正确。
8. 健康检查。

### 10.2 前端（Vitest + RTL + jsdom）

1. 校验工具：用户名/邮箱/密码/确认密码的边界用例。
2. SSE 解析器：单 chunk 多事件、事件跨 chunk 拆分、CRLF、多行 data、损坏 JSON 跳过、未知事件忽略。
3. API 客户端：错误格式（对象/字符串/数组）提取；网络错误兜底。
4. 登录页：空/非法提交显示校验错误且不发请求；成功调用登录并跳转；服务端 401 显示中文错误；提交中禁用按钮。
5. 注册页：密码不一致提示；成功注册跳转 `/`。
6. 路由守卫：未登录访问 `/` 重定向到 `/login`；已登录访问 `/login` 重定向到 `/`。
7. 聊天交互（mock `streamChat` 或 fetch）：发送后出现用户气泡与流式助手文本；完成后解除流式；出错显示错误并保留可用输入框；Enter 发送、Shift+Enter 换行、输入法 composing 不发送；停止生成调用 abort；空状态建议填入输入框；删除会话确认流程。
8. 构建：`npm run build`（含 TypeScript 类型检查）与 `npm test -- --run` 全部通过。

### 10.3 端到端冒烟（真实 MySQL + 真实后端 + 前端构建产物/开发服务）

- 执行建库 SQL、`alembic upgrade head`，核对 3 张表、外键与索引。
- 启动后端，用 curl 走通：`/api/health`、注册（保存 Cookie）、`/me`、错误登录、正确登录、`/api/chat`（mock 模式流式输出）、会话列表/详情、越权检查、退出。
- 启动前端开发服务，确认 Vite 代理下 `/api/auth/me`、注册/登录/聊天流可经 5173 访问；用构建产物确认无类型/打包错误。
- 若环境支持浏览器自动化，则实际打开页面截图确认登录、注册、聊天三页视觉与交互；否则用测试 + HTTP 冒烟作为证据，并如实说明未做人工浏览器验证。
- 真实 DeepSeek 调用需用户提供 `DEEPSEEK_API_KEY` 后验证；无 Key 时以 mock 模式验证并明确告知。

## 11. 实施顺序（供计划参考）

每个阶段对应一个 `feature/*` 分支，从 `dev` 切出、验收通过后合并回 `dev` 并删除（详见第 14 节）：

1. `feature/docs`：仓库初始化后的文档基线——`CLAUDE.md`、`.gitignore`、设计文档、计划文档、README 骨架。
2. `feature/backend-foundation`：后端骨架与配置、数据库、模型、Alembic 初始迁移；建库并升级。
3. `feature/backend-auth`：安全模块、认证接口 + 测试。
4. `feature/backend-chat`：会话接口、LLM 提供层（DeepSeek + Mock）、`/api/chat` 流式、meta/health + 测试；后端全量测试 + MySQL 冒烟（curl）。
5. `feature/frontend-foundation`：Vite + React + TS + Tailwind + 测试环境初始化；设计令牌、基础组件、API 客户端、SSE 解析 + 测试。
6. `feature/frontend-auth`：AuthContext、路由守卫、登录/注册页 + 测试。
7. `feature/frontend-chat`：聊天页（侧边栏、空状态、消息 Markdown、输入区、流式、停止、删除、移动端）+ 测试。
8. `feature/integration-docs`：前后端联调、端到端冒烟、完善 README、修复联调问题。
9. 收尾：在 `dev` 上全量验证（后端测试、前端测试与构建、真实 MySQL + Vite 代理冒烟）并交付；**不切换、不合并、不提交 `main`，不打标签**，汇报验证结果与未验证项（真实 DeepSeek Key、人工浏览器视觉验证）。

## 12. 留给构建者决定的细节

- Tailwind 具体类名、间距与动画细节、各组件文件拆分粒度。
- 依赖的具体小版本（安装时取当前稳定版并固定到 `requirements.txt` / `package-lock.json`）。
- 会话列表是否按“今天/更早”分组（在不影响排序与测试的前提下可选）。
- 代码高亮主题的具体配色（需与浅色界面协调）。
- 后端日志格式、测试夹具组织方式。

## 13. 运行手册（README 将包含）

```bash
# 1. 初始化数据库（仅首次）
mysql -h 127.0.0.1 -P 3306 -u root -proot -e "CREATE DATABASE IF NOT EXISTS deepseek_chat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2. 后端
cd backend
python -m venv .venv && source .venv/Scripts/activate   # Git Bash；PowerShell 为 .venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
# 本机已生成真实 backend/.env，直接使用，不要用 .env.example 覆盖；
# 全新克隆时：cp .env.example .env，再填入 DATABASE_URL 与随机 JWT_SECRET_KEY
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# 3. 前端（新终端）
cd frontend
npm install
npm run dev                 # http://localhost:5173

# 4. 测试
cd backend && pytest
cd frontend && npm test -- --run && npm run build
```

接入真实 DeepSeek：在 `backend/.env` 填入 `DEEPSEEK_API_KEY` 后重启后端；`GET /api/meta` 的 `llm_mode` 变为 `deepseek`。

## 14. Git 工作流（强制规范）

仓库位于项目根目录，本地初始化。**本次不配置远端、不执行任何 push**；所有分支与合并均在本地完成。任何 Agent 在修改任何文件之前，必须先执行 `git branch --show-current` 确认当前分支，并严格遵守以下规则。相同规则写入根目录 `CLAUDE.md`，作为后续每次会话的硬性约束。

### 14.1 分支模型

| 分支 | 角色 | 允许的操作 |
|---|---|---|
| `main` | 主分支，**只读基线**（创建后永不改动） | **禁止任何写操作**：不得修改代码、不得提交、不得合并、不得打标签、不得推送、不得 `checkout` 到 `main` 工作。Agent 全程不触碰 `main`；后续是否更新由有权限的维护者按受保护流程处理，不属于本计划范围 |
| `dev` | 集成分支，所有功能分支的起点与合入目标，始终保持可运行、测试通过 | 只接受 `feature/*` 的 `--no-ff` 合并；除仓库引导的空提交外，**禁止直接提交**；禁止 `rebase` / `reset --hard` |
| `feature/<name>` | 功能分支，一个分支只做一件事（一个计划阶段） | 承载该阶段全部提交；必须从最新 `dev` 切出；完成并验证后合并回 `dev` 并删除；命名小写 kebab-case，如 `feature/backend-auth` |

- 所有 task 一律遵循：`dev` → 新建 `feature/<name>` → 在 feature 分支开发/测试/提交 → `--no-ff` 合并回 `dev` → 在 `dev` 复测 → 删除 feature 分支。
- 不设 `release/*`、`hotfix/*` 分支，不执行 `dev` → `main` 合并，不在 `main` 上打标签。最终交付物位于 `dev`；`main` 保持在初始化基线提交，全程零改动。
- 若未来需要修复，同样从 `dev` 新建 `feature/<name>`，完成后合并回 `dev`。

### 14.2 标准操作流程

```bash
# ── 仓库引导（仅首次，全部在本地）──
git init -b dev
git commit --allow-empty -m "chore: 初始化仓库" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
# 上面是 dev 上唯一的引导空提交（不含任何文件）；随后创建只读 main 指向该基线，此后永不操作 main
git branch main
git checkout -b feature/docs

# ── 开始一个功能（每个阶段）──
git checkout dev
git checkout -b feature/<name>            # 必须从最新 dev 切出

# 在 feature 分支上开发：小步提交（见 14.3），每次提交前运行相关测试

# ── 完成功能，合并回 dev ──
# 前置条件：相关测试与构建通过、工作区干净、计划中该阶段验收项全部打勾
git checkout dev
git merge --no-ff feature/<name> -m "merge: 合并 feature/<name> 到 dev" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>"
# 在 dev 上重新运行测试，确认集成后仍然通过
git branch -d feature/<name>              # 删除已合并的功能分支

# ── 收尾 ──
# 在 dev 上完成全量验证并交付；不 checkout main、不合并到 main、不打标签、不 push
git branch --show-current                 # 必须仍是 dev
```

### 14.3 提交规范（Conventional Commits）

- 格式：`<type>(<scope>): <简短中文摘要>`，例如 `feat(auth): 添加注册与登录接口`、`test(chat): 覆盖流式错误与部分内容落库`、`chore: 初始化后端依赖与配置`、`docs: 编写设计文档与计划文档`。
- `type` 取值：`feat`、`fix`、`test`、`refactor`、`docs`、`chore`、`style`、`build`、`merge`。
- 每个提交只做一件逻辑相关的事；提交前必须运行与该改动相关的测试；禁止提交已知失败的代码。功能提交只出现在 `feature/*` 分支；`dev` 上只产生 `merge: 合并 feature/<name> 到 dev` 合并提交（以及引导空提交）。
- 每个提交信息末尾附：`Co-Authored-By: Claude Code <noreply@anthropic.com>`。
- 严禁提交：`backend/.env`、任何真实密钥/密码（`.env.example` 仅放占位符）、`.venv/`、`node_modules/`、`dist/`、`__pycache__/`、`.pytest_cache/`、本地测试数据库文件。每次 `git add` 前检查 `git status`，必要时用 `git diff --cached --name-only` 复核。

### 14.4 合并与质量门禁

- 合并到 `dev` 一律使用 `--no-ff`，保留功能分支边界与合并记录。
- 合并 `feature/*` → `dev` 的门禁：该阶段计划中的测试命令全部通过、验收项全部完成、工作区无未提交改动；合并后在 `dev` 复跑测试。
- 最终交付门禁（在 `dev` 上）：`cd backend && .venv/Scripts/python.exe -m pytest` 全绿、`cd frontend && npm test -- --run` 全绿、`npm run build` 成功、真实 MySQL 迁移与经 Vite 代理的接口冒烟通过。
- 禁止跳过门禁；测试失败时必须在 feature 分支修复，修复后再合并。
- 不修改历史；如需撤销某次提交，在 feature 分支用新提交修复，而不是 `reset --hard`。
- **`main` 写保护**：任何情况下不得执行 `git checkout main`、`git switch main`、在 `main` 上 `commit`/`merge`/`tag`/`push`/`reset`/`rebase`。若误操作导致 `main` 变化，立即停止并如实报告，不得用强制手段掩盖。

### 14.5 Agent 执行前自检清单（每个任务开始与结束时）

1. 开始前：`git status` 工作区干净；`git branch --show-current` 等于计划规定的 feature 分支；绝不在 `main` 或 `dev` 上直接改代码。
2. 开发中：只提交到当前 feature 分支；发现需要改其他阶段的内容，记录下来并入对应阶段，不跨分支混改。
3. 结束时：测试通过 → 在 feature 分支提交 → 切到 `dev` 执行 `--no-ff` 合并 → 在 `dev` 复测 → 删除 feature 分支 → 进入下一阶段。
4. 最终交付：确认当前分支为 `dev`、无遗留 `feature/*` 分支、`main` 仍指向初始化基线提交（与开始时一致）、未做任何 push；汇报分支与提交图、实际运行的验证命令与结果。
