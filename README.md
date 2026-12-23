# DeepSeek 聊天页面

DeepSeek 风格的 AI 聊天 Web 应用：React 前端 + FastAPI 后端 + MySQL 数据库。

- 完整的邮箱注册、登录、退出与登录态恢复（JWT 存放在 HttpOnly Cookie）
- DeepSeek 风格聊天界面与流式回复，支持 Markdown / 代码块 / 停止生成 / 会话历史
- 会话与消息持久化到 MySQL；未配置 DeepSeek API Key 时自动使用模拟回复

> 完整启动步骤、环境变量与接口说明将在联调阶段完善，当前为文档骨架。

## 文档

- 规格设计：`docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`
- 实现计划：`docs/superpowers/plans/2026-12-23-deepseek-chat-plan.md`

## 目录

```text
frontend/   React + TypeScript + Vite 前端
backend/    FastAPI + SQLAlchemy + Alembic 后端
docs/       规格与计划文档
```

## 数据库与迁移（草稿）

```bash
# 1. 创建数据库（MySQL 8，仅首次）
mysql -h 127.0.0.1 -P 3306 -u root -proot -e "CREATE DATABASE IF NOT EXISTS deepseek_chat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2. 执行 / 回滚迁移（在 backend/ 下，数据库连接从 backend/.env 读取）
cd backend
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m alembic current     # 0001_initial (head)
.venv/Scripts/python.exe -m alembic downgrade base
```

> 完整运行手册（环境变量、前后端启动、测试与接口说明）将在联调阶段补充。

## GitFlow

- `main`：只读基线（不修改、不提交、不合并、不推送）
- `dev`：集成分支，只接受 `feature/*` 的 `--no-ff` 合并
- `feature/*`：每个阶段从 `dev` 切出，验证通过后合并回 `dev` 并删除
