# CLAUDE.md — 协作与执行硬性规则

本项目按 `docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`（规格）与 `docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md`（计划）执行。修改任何文件前先阅读规格、计划中对应任务，并核对当前分支。

## GitFlow（强制，违反即停止）

- `main`：只读基线。**绝对禁止** `git checkout main` / `git switch main`，禁止在 `main` 上修改、提交、合并、打标签、推送、reset、rebase。`main` 只停留在任务 1 的引导空提交。
- `dev`：集成分支。只接受 `feature/*` 经 `--no-ff` 合并；禁止直接在 `dev` 上写功能代码或提交功能改动（任务 1 的引导空提交是唯一例外）。
- 所有任务：先 `git checkout dev`，再 `git checkout -b feature/<name>` 从最新 `dev` 切出；在 feature 分支开发、测试、小步提交；完成后切回 `dev` 执行 `--no-ff` 合并，在 `dev` 复跑测试，再 `git branch -d feature/<name>`。
- 阶段分支：`feature/docs`、`feature/backend-foundation`、`feature/backend-auth`、`feature/backend-chat`、`feature/frontend-foundation`、`feature/frontend-auth`、`feature/frontend-chat`、`feature/integration-docs`。
- 本次不配置远端、不 push，不做 `dev` → `main` 合并，不打标签。
- 提交格式：`<type>(<scope>): <简短中文摘要>`（`feat|fix|test|refactor|docs|chore|style|build|merge`），正文末尾附 `Co-Authored-By: Claude Code <noreply@anthropic.com>`。每个提交只做一件逻辑相关的事，提交前跑相关测试。
- 禁止提交 `backend/.env`、真实密钥、`.venv/`、`node_modules/`、`dist/`、`__pycache__/`、`.pytest_cache/`、本地数据库文件；`git add` 前检查 `git status`。

## 常用命令

```bash
# 后端（在 backend/ 下）
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m alembic current
.venv/Scripts/python.exe -m uvicorn app.main:app --port 8000

# 前端（在 frontend/ 下）
npm test -- --run
npm run build
npm run dev
```

- 前端开发端口 `5173`（`/api` 代理到 `http://127.0.0.1:8000`）；后端端口 `8000`；MySQL `127.0.0.1:3306`，库名 `deepseek_chat`（utf8mb4 / utf8mb4_unicode_ci）。
- 本地开发数据库凭据只写入被忽略的 `backend/.env`；`.env.example` 仅放占位符。
- 有 `DEEPSEEK_API_KEY` 时后端调用 `https://api.deepseek.com/chat/completions`（模型默认 `deepseek-flash`，`thinking: {"type":"disabled"}`）；为空时自动走 mock 流式回复。Key 不得出现在前端、响应或日志中。

## 目录约定

- `backend/`：FastAPI + 同步 SQLAlchemy 2 + Alembic + PyMySQL + PyJWT + pwdlib[argon2] + httpx；测试用 pytest + SQLite 临时库。
- `frontend/`：React + TypeScript + Vite + React Router + Tailwind CSS v4 + react-markdown/remark-gfm/rehype-highlight + lucide-react；测试用 Vitest + React Testing Library + jsdom。
- 安全：密码只存 Argon2 哈希；JWT 只放在 HttpOnly + SameSite=Lax Cookie；不把 token 存进 localStorage；Markdown 渲染禁用原始 HTML（不启用 `rehype-raw`，不使用 `dangerouslySetInnerHTML`）。
- 详细接口、数据模型、界面与测试要求在规格文档中；任务步骤、接口签名与验收命令在计划文档中。

## 文档链接

- 规格设计：`docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`
- 实现计划：`docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md`
