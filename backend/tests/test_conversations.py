from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.time import utcnow
from app.db.session import SessionLocal
from app.main import app
from app.models import Conversation, Message
from app.services.chat_service import make_title
from tests.conftest import register_user


def _two_users(client):
    bob_client = TestClient(app)
    first = register_user(client, username="Alice", email="alice@example.com")
    second = register_user(bob_client, username="Bob", email="bob@example.com")
    assert first.status_code == 201
    assert second.status_code == 201
    return bob_client, first.json()["user"]["id"], second.json()["user"]["id"]


def _seed_conversation(
    user_id: int,
    title: str,
    updated_at=None,
    messages: list[tuple[str, str]] | None = None,
) -> int:
    timestamp = updated_at or utcnow()
    with SessionLocal() as db:
        conversation = Conversation(
            user_id=user_id,
            title=title,
            created_at=timestamp,
            updated_at=timestamp,
        )
        db.add(conversation)
        db.flush()
        for role, content in messages or []:
            db.add(
                Message(
                    conversation_id=conversation.id,
                    role=role,
                    content=content,
                    created_at=timestamp,
                )
            )
        db.commit()
        return conversation.id


def test_make_title_rules():
    assert make_title("  你好\n\n  世界  ") == "你好 世界"

    exactly_30 = "a" * 30
    assert make_title(exactly_30) == exactly_30

    assert make_title("a" * 31) == "a" * 30 + "…"
    assert make_title("  \n\t ") == "新对话"


def test_list_only_own_conversations_sorted_desc(client):
    _, alice_id, bob_id = _two_users(client)
    now = utcnow()

    alice_day1 = _seed_conversation(alice_id, "一天前", now - timedelta(days=1))
    alice_day3 = _seed_conversation(alice_id, "三天前", now - timedelta(days=3))
    alice_day2 = _seed_conversation(alice_id, "两天前", now - timedelta(days=2))
    bob_conv = _seed_conversation(bob_id, "Bob 的会话", now)

    response = client.get("/api/conversations")

    assert response.status_code == 200
    items = response.json()["items"]
    assert [item["id"] for item in items] == [alice_day1, alice_day2, alice_day3]
    assert all(item["id"] != bob_conv for item in items)
    assert items[0]["title"] == "一天前"
    assert items[0]["updated_at"].endswith("Z")


def test_detail_returns_messages_ascending_and_blocks_other_user(client):
    bob_client, alice_id, bob_id = _two_users(client)
    conversation_id = _seed_conversation(
        alice_id,
        "带消息的会话",
        messages=[
            ("user", "你好"),
            ("assistant", "你好，有什么可以帮你？"),
        ],
    )

    response = client.get(f"/api/conversations/{conversation_id}")

    assert response.status_code == 200
    payload = response.json()
    assert payload["id"] == conversation_id
    assert [m["role"] for m in payload["messages"]] == ["user", "assistant"]
    assert [m["content"] for m in payload["messages"]] == ["你好", "你好，有什么可以帮你？"]
    assert payload["messages"][0]["created_at"].endswith("Z")

    forbidden = bob_client.get(f"/api/conversations/{conversation_id}")
    assert forbidden.status_code == 404
    assert forbidden.json()["detail"] == {
        "code": "CONVERSATION_NOT_FOUND",
        "message": "对话不存在或已被删除",
    }

    unknown = client.get("/api/conversations/999999")
    assert unknown.status_code == 404
    assert unknown.json()["detail"]["code"] == "CONVERSATION_NOT_FOUND"


def test_delete_own_conversation_cascades_messages(client):
    bob_client, alice_id, bob_id = _two_users(client)
    doomed_id = _seed_conversation(
        alice_id,
        "要删除的会话",
        messages=[("user", "你好"), ("assistant", "回复")],
    )
    kept_id = _seed_conversation(
        alice_id,
        "保留的会话",
        messages=[("user", "留下")],
    )

    response = client.delete(f"/api/conversations/{doomed_id}")
    assert response.status_code == 204

    with SessionLocal() as db:
        assert db.get(Conversation, doomed_id) is None
        assert db.scalar(select(func.count()).select_from(Message).where(
            Message.conversation_id == doomed_id
        )) == 0

    forbidden = bob_client.delete(f"/api/conversations/{kept_id}")
    assert forbidden.status_code == 404

    with SessionLocal() as db:
        assert db.get(Conversation, kept_id) is not None
        assert db.scalar(select(func.count()).select_from(Message).where(
            Message.conversation_id == kept_id
        )) == 1


def test_requires_authentication(client):
    response = client.get("/api/conversations")

    assert response.status_code == 401
    assert response.json()["detail"] == {
        "code": "NOT_AUTHENTICATED",
        "message": "请先登录或登录已过期",
    }
