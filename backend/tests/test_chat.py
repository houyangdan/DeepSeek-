import json
import logging

import pytest
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.api.routes import chat as chat_routes
from app.db.session import SessionLocal, engine
from app.main import app
from app.models import Conversation, Message, User
from app.schemas.chat import ChatRequest
from app.services.chat_service import build_llm_context
from app.services.llm import LLMError
from tests.conftest import register_user


def parse_sse(text: str) -> list[tuple[str, dict]]:
    events = []
    for block in text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = None
        data_lines = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line[len("event:") :].strip()
            elif line.startswith("data:"):
                data_lines.append(line[len("data:") :].strip())
        assert event_name is not None
        events.append((event_name, json.loads("\n".join(data_lines))))
    return events


def fake_llm(monkeypatch, factory):
    monkeypatch.setattr(chat_routes, "stream_chat", factory)


def test_build_llm_context_window_and_limits():
    messages = [
        Message(
            role="user" if index % 2 == 0 else "assistant",
            content=f"m{index}",
        )
        for index in range(45)
    ]
    context = build_llm_context(messages)
    assert len(context) == 39
    assert context[0] == {"role": "user", "content": "m6"}
    assert context[-1] == {"role": "user", "content": "m44"}

    big_messages = [
        Message(
            role="user" if index % 2 == 0 else "assistant",
            content="x" * 5000,
        )
        for index in range(8)
    ]
    big_context = build_llm_context(big_messages)
    assert sum(len(item["content"]) for item in big_context) <= 24000
    assert len(big_context) == 4
    assert big_context[0]["role"] == "user"
    assert big_context[-1] == {"role": "assistant", "content": "x" * 5000}

    window = build_llm_context(
        [
            Message(role="user", content="u1"),
            Message(role="assistant", content="a1"),
            Message(role="user", content="u2"),
            Message(role="assistant", content="a2"),
        ],
        max_messages=3,
    )
    assert window == [
        {"role": "user", "content": "u2"},
        {"role": "assistant", "content": "a2"},
    ]


def test_chat_new_conversation_streams_and_persists(client, monkeypatch):
    assert register_user(client).status_code == 201
    fake_llm(monkeypatch, lambda messages: iter(["你好", "，我是 ", "DeepSeek"]))

    response = client.post(
        "/api/chat",
        json={"conversation_id": None, "content": "请介绍一下自己"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(response.text)
    assert [name for name, _ in events] == ["meta", "delta", "delta", "delta", "done"]

    meta = events[0][1]
    assert meta["conversation"]["title"] == "请介绍一下自己"
    assert meta["user_message"]["role"] == "user"
    assert meta["user_message"]["content"] == "请介绍一下自己"
    deltas = [data["content"] for name, data in events if name == "delta"]
    assert deltas == ["你好", "，我是 ", "DeepSeek"]

    done = events[-1][1]
    assert done["assistant_message"]["content"] == "你好，我是 DeepSeek"
    assert done["assistant_message"]["role"] == "assistant"
    assert done["conversation"]["id"] == meta["conversation"]["id"]

    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Conversation)) == 1
        messages = db.scalars(select(Message).order_by(Message.id)).all()
        assert [(m.role, m.content) for m in messages] == [
            ("user", "请介绍一下自己"),
            ("assistant", "你好，我是 DeepSeek"),
        ]


def test_chat_continues_existing_and_sends_context(client, monkeypatch):
    assert register_user(client).status_code == 201
    calls = []

    def fake(messages):
        calls.append([dict(message) for message in messages])
        if len(calls) == 1:
            return iter(["首轮回复"])
        return iter(["第二轮回复"])

    fake_llm(monkeypatch, fake)

    first = client.post(
        "/api/chat",
        json={"conversation_id": None, "content": "第一问"},
    )
    assert first.status_code == 200
    conversation_id = parse_sse(first.text)[0][1]["conversation"]["id"]

    second = client.post(
        "/api/chat",
        json={"conversation_id": conversation_id, "content": "继续"},
    )

    assert second.status_code == 200
    assert second.headers["content-type"].startswith("text/event-stream")
    second_events = parse_sse(second.text)
    assert second_events[-1][0] == "done"

    last_messages = calls[-1]
    assert last_messages[-1] == {"role": "user", "content": "继续"}
    assert {"role": "user", "content": "第一问"} in last_messages
    assert {"role": "assistant", "content": "首轮回复"} in last_messages

    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Conversation)) == 1
        assistant_count = db.scalar(
            select(func.count())
            .select_from(Message)
            .where(Message.role == "assistant")
        )
        assert assistant_count == 2


@pytest.mark.parametrize(
    "payload",
    [
        {"conversation_id": None, "content": ""},
        {"conversation_id": None, "content": "   \n  "},
        {"conversation_id": None, "content": "a" * 8001},
        {"conversation_id": None},
        {"conversation_id": 0, "content": "你好"},
    ],
)
def test_chat_validation_errors(client, payload):
    assert register_user(client).status_code == 201

    response = client.post("/api/chat", json=payload)

    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "VALIDATION_ERROR",
        "message": "请求参数不合法",
    }
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Conversation)) == 0
        assert db.scalar(select(func.count()).select_from(Message)) == 0


def test_chat_rejects_other_users_or_missing_conversation(client):
    bob = TestClient(app)
    assert register_user(client, username="Alice", email="alice@example.com").status_code == 201
    assert register_user(bob, username="Bob", email="bob@example.com").status_code == 201
    alice_id = client.get("/api/auth/me").json()["user"]["id"]

    with SessionLocal() as db:
        conversation = Conversation(user_id=alice_id, title="A 的会话")
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        conversation_id = conversation.id

    forbidden = bob.post(
        "/api/chat",
        json={"conversation_id": conversation_id, "content": "越权"},
    )
    assert forbidden.status_code == 404
    assert forbidden.json()["detail"]["code"] == "CONVERSATION_NOT_FOUND"

    unknown = client.post(
        "/api/chat",
        json={"conversation_id": 999999, "content": "未知"},
    )
    assert unknown.status_code == 404
    assert unknown.json()["detail"]["code"] == "CONVERSATION_NOT_FOUND"

    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Message)) == 0

    anonymous = TestClient(app)
    unauthorized = anonymous.post(
        "/api/chat",
        json={"conversation_id": None, "content": "你好"},
    )
    assert unauthorized.status_code == 401
    assert unauthorized.json()["detail"]["code"] == "NOT_AUTHENTICATED"


def test_chat_provider_error_before_content(client, monkeypatch):
    assert register_user(client).status_code == 201

    def failing(messages):
        raise LLMError("LLM_RATE_LIMIT", "DeepSeek 请求过于频繁，请稍后再试")
        yield

    fake_llm(monkeypatch, failing)

    response = client.post(
        "/api/chat",
        json={"conversation_id": None, "content": "你好"},
    )
    events = parse_sse(response.text)

    assert [name for name, _ in events] == ["meta", "error"]
    error = events[-1][1]
    assert error["code"] == "LLM_RATE_LIMIT"
    assert error["message"] == "DeepSeek 请求过于频繁，请稍后再试"
    assert "assistant_message" not in error

    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(Conversation)) == 1
        messages = db.scalars(select(Message).order_by(Message.id)).all()
        assert [(m.role, m.content) for m in messages] == [("user", "你好")]


def test_chat_provider_error_after_partial_saves_partial(client, monkeypatch):
    assert register_user(client).status_code == 201

    def partial(messages):
        yield "部分"
        yield "内容"
        raise LLMError("LLM_UPSTREAM_ERROR", "DeepSeek 服务暂时不可用，请稍后再试")

    fake_llm(monkeypatch, partial)

    response = client.post(
        "/api/chat",
        json={"conversation_id": None, "content": "你好"},
    )
    events = parse_sse(response.text)

    assert [name for name, _ in events] == ["meta", "delta", "delta", "error"]
    error = events[-1][1]
    assert error["code"] == "LLM_UPSTREAM_ERROR"
    assert error["assistant_message"]["content"] == "部分内容"

    with SessionLocal() as db:
        conversation = db.scalar(select(Conversation))
        messages = db.scalars(select(Message).order_by(Message.id)).all()
        assert [(m.role, m.content) for m in messages] == [
            ("user", "你好"),
            ("assistant", "部分内容"),
        ]
        assistant = messages[-1]
        assert conversation.updated_at == assistant.created_at


def test_chat_unexpected_provider_exception_is_wrapped(client, monkeypatch, caplog):
    assert register_user(client).status_code == 201

    def boom(messages):
        raise RuntimeError("boom")
        yield

    fake_llm(monkeypatch, boom)

    with caplog.at_level(logging.ERROR):
        response = client.post(
            "/api/chat",
            json={"conversation_id": None, "content": "你好"},
        )
    events = parse_sse(response.text)

    assert events[0][0] == "meta"
    assert events[-1][0] == "error"
    error = events[-1][1]
    assert error["code"] == "LLM_UPSTREAM_ERROR"
    assert error["message"] == "生成回复时出现异常，请稍后重试"
    assert "assistant_message" not in error
    assert "boom" not in response.text
    assert "Traceback" not in response.text


def test_chat_empty_provider_output_returns_error(client, monkeypatch):
    assert register_user(client).status_code == 201
    fake_llm(monkeypatch, lambda messages: iter([]))

    response = client.post(
        "/api/chat",
        json={"conversation_id": None, "content": "你好"},
    )
    events = parse_sse(response.text)

    assert [name for name, _ in events] == ["meta", "error"]
    assert events[-1][1]["code"] == "LLM_EMPTY_RESPONSE"

    with SessionLocal() as db:
        roles = [
            message.role
            for message in db.scalars(select(Message).order_by(Message.id)).all()
        ]
        assert roles == ["user"]


def test_chat_generator_close_persists_partial(client, monkeypatch):
    with SessionLocal() as db:
        user = User(email="gen@example.com", username="Gen", password_hash="x")
        db.add(user)
        db.flush()
        conversation = Conversation(user_id=user.id, title="中断会话")
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        conversation_id = conversation.id

    fake_llm(monkeypatch, lambda messages: iter(["第一段", "第二段", "第三段"]))

    generator = chat_routes.stream_chat_response(
        conversation_id=conversation_id,
        meta_payload={"conversation": {"id": conversation_id}},
        llm_messages=[{"role": "user", "content": "你好"}],
    )
    meta_event = next(generator)
    first_delta = next(generator)
    assert meta_event.startswith("event: meta\n")
    assert first_delta.startswith("event: delta\n")

    generator.close()

    with SessionLocal() as db:
        assistant_messages = db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .where(Message.role == "assistant")
        ).all()
        assert len(assistant_messages) == 1
        assert assistant_messages[0].content == "第一段"


def test_chat_mock_mode_end_to_end(client):
    assert register_user(client).status_code == 201

    response = client.post(
        "/api/chat",
        json={"conversation_id": None, "content": "测试演示模式"},
    )

    assert response.status_code == 200
    events = parse_sse(response.text)
    assert events[0][0] == "meta"
    assert events[-1][0] == "done"
    delta_text = "".join(
        data["content"] for name, data in events if name == "delta"
    )
    assert "演示模式" in delta_text

    listed = client.get("/api/conversations")
    assert listed.status_code == 200
    assert listed.json()["items"][0]["title"] == "测试演示模式"


def test_chat_releases_request_db_session_before_streaming(client, monkeypatch):
    assert register_user(client).status_code == 201
    monkeypatch.setattr(chat_routes, "stream_chat", lambda messages: iter(["ok"]))

    baseline = engine.pool.checkedout()
    db = SessionLocal()
    try:
        user = db.scalar(select(User))
        assert user is not None
        response = chat_routes.chat(
            payload=ChatRequest(conversation_id=None, content="你好"),
            current_user=user,
            db=db,
        )
        assert isinstance(response, StreamingResponse)
        assert db.in_transaction() is False
        assert engine.pool.checkedout() == baseline
    finally:
        db.close()
