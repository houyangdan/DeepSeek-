from datetime import datetime

from sqlalchemy import func, select

from app.core.config import settings
from app.core.time import to_iso_utc, utcnow
from app.db.session import SessionLocal
from app.models import Conversation, Message, User


def test_settings_defaults_and_derived_properties(monkeypatch):
    assert settings.llm_mode == "mock"
    assert "http://localhost:5173" in settings.cors_origins
    assert "http://127.0.0.1:5173" in settings.cors_origins

    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", "sk-test")
    assert settings.llm_mode == "deepseek"


def test_utc_helpers():
    now = utcnow()
    assert now.tzinfo is None
    assert to_iso_utc(datetime(2026, 1, 2, 3, 4, 5)) == "2026-01-02T03:04:05Z"


def test_model_relationships_and_cascade(client):
    with SessionLocal() as db:
        user = User(email="alice@example.com", username="Alice", password_hash="hash")
        db.add(user)
        db.flush()
        conv = Conversation(user_id=user.id, title="测试会话")
        db.add(conv)
        db.flush()
        db.add(Message(conversation_id=conv.id, role="user", content="你好"))
        db.add(Message(conversation_id=conv.id, role="assistant", content="x" * 50000))
        db.commit()

        assert db.get(User, user.id).conversations[0].id == conv.id
        loaded = db.get(Conversation, conv.id)
        assert [m.role for m in loaded.messages] == ["user", "assistant"]
        assert len(loaded.messages[1].content) == 50000

        db.delete(loaded)
        db.commit()

        assert db.scalar(select(func.count()).select_from(Message)) == 0
        assert db.scalar(select(func.count()).select_from(User)) == 1


def test_password_hash_column_is_long_enough():
    user_cols = User.__table__.c
    assert user_cols.password_hash.type.length >= 255
    assert user_cols.email.type.length == 255
    assert user_cols.username.type.length == 32
    assert Conversation.__table__.c.title.type.length == 100
