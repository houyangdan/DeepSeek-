import os
import tempfile
from pathlib import Path

import pytest

# 必须在导入 app 之前设置环境变量，覆盖本地 backend/.env 中的开发配置
_TEST_DB_PATH = Path(tempfile.mkdtemp(prefix="dschat-test-")) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite+pysqlite:///{_TEST_DB_PATH.as_posix()}"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-at-least-32-characters-long"
os.environ["MOCK_STREAM_DELAY_MS"] = "0"
os.environ["FRONTEND_ORIGINS"] = "http://localhost:5173,http://127.0.0.1:5173"
os.environ["DEEPSEEK_API_KEY"] = ""
os.environ["COOKIE_SECURE"] = "false"

from fastapi.testclient import TestClient  # noqa: E402

from app.db.base import Base  # noqa: E402
from app.db.session import engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(app) as test_client:
        yield test_client


def register_user(
    client: TestClient,
    *,
    username: str = "Alice",
    email: str = "alice@example.com",
    password: str = "password123",
):
    return client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": password},
    )
