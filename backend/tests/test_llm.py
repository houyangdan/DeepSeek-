import logging

import httpx
import pytest

from app.core.config import settings
from app.services import llm
from app.services.llm import (
    LLMError,
    _error_for_status,
    _parse_deepseek_stream,
    stream_chat,
)


class _FakeResponse:
    def __init__(self, status_code=200, lines=(), text=""):
        self.status_code = status_code
        self._lines = list(lines)
        self.text = text

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def iter_lines(self):
        yield from self._lines

    def read(self):
        return self.text.encode("utf-8")


class _FakeClient:
    def __init__(self, response):
        self.response = response
        self.calls = []

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def stream(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        return self.response


class _RaisingClient:
    def __init__(self, exc):
        self.exc = exc

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def stream(self, *args, **kwargs):
        raise self.exc


def test_mock_reply_content_and_streaming():
    chunks = list(stream_chat([{"role": "user", "content": "你好  DeepSeek"}]))
    reply = "".join(chunks)

    assert reply.startswith("当前未配置 DeepSeek API Key，正在使用演示模式回复。")
    assert "“你好 DeepSeek”" in reply
    assert "点击“停止生成”可以中断回复" in reply
    assert len(chunks) > 1

    no_user_reply = "".join(stream_chat([]))
    assert "（空消息）" in no_user_reply


def test_mock_snippet_is_truncated_to_60_chars():
    reply = "".join(stream_chat([{"role": "user", "content": "字" * 80}]))

    assert "字" * 60 + "…" in reply
    assert "字" * 61 not in reply


def test_error_for_status_mapping():
    expected = {
        401: "LLM_AUTH_ERROR",
        402: "LLM_INSUFFICIENT_BALANCE",
        429: "LLM_RATE_LIMIT",
        400: "LLM_BAD_REQUEST",
        500: "LLM_UPSTREAM_ERROR",
        503: "LLM_UPSTREAM_ERROR",
        418: "LLM_UPSTREAM_ERROR",
    }
    for status_code, code in expected.items():
        error = _error_for_status(status_code)
        assert isinstance(error, LLMError)
        assert error.code == code
        assert error.message.strip()
        assert any("\u4e00" <= char <= "\u9fff" for char in error.message)


def test_parse_deepseek_stream():
    lines = [
        'data: {"choices":[{"delta":{"role":"assistant","content":""}}]}',
        'data: {"choices":[{"delta":{"content":"你"}}]}',
        "",
        'data: {"choices":[{"delta":{"content":"好"}}]}',
        'data: {"choices":[{"delta":{"reasoning_content":"思考","content":null}}]}',
        'data: {"choices":[{"delta":{"content":"，世界"}}]}',
        "data: {oops",
        "data: [DONE]",
    ]

    assert list(_parse_deepseek_stream(lines)) == ["你", "好", "，世界"]

    with pytest.raises(LLMError) as content_filter:
        list(
            _parse_deepseek_stream(
                ['data: {"choices":[{"delta":{},"finish_reason":"content_filter"}]}']
            )
        )
    assert content_filter.value.code == "LLM_CONTENT_FILTER"

    with pytest.raises(LLMError) as insufficient:
        list(
            _parse_deepseek_stream(
                [
                    'data: {"choices":[{"delta":{},'
                    '"finish_reason":"insufficient_system_resource"}]}'
                ]
            )
        )
    assert insufficient.value.code == "LLM_UPSTREAM_ERROR"


def test_stream_chat_selects_provider(monkeypatch):
    mock_reply = "".join(stream_chat([{"role": "user", "content": "hi"}]))
    assert "演示模式" in mock_reply

    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", "sk-test")
    monkeypatch.setattr(llm, "_stream_deepseek", lambda messages: iter(["A", "B"]))

    assert list(stream_chat([{"role": "user", "content": "hi"}])) == ["A", "B"]


def test_deepseek_request_shape(monkeypatch):
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", "sk-test")
    fake_response = _FakeResponse(
        200,
        [
            'data: {"choices":[{"delta":{"content":"你"}}]}',
            'data: {"choices":[{"delta":{"content":"好"}}]}',
            "data: [DONE]",
        ],
    )
    fake_client = _FakeClient(fake_response)
    monkeypatch.setattr(llm.httpx, "Client", lambda **kwargs: fake_client)

    result = list(stream_chat([{"role": "user", "content": "hi"}]))

    assert result == ["你", "好"]
    method, url, kwargs = fake_client.calls[0]
    assert method == "POST"
    assert url == "https://api.deepseek.com/chat/completions"
    assert kwargs["headers"]["Authorization"] == "Bearer sk-test"
    assert kwargs["headers"]["Content-Type"] == "application/json"
    assert kwargs["json"]["model"] == "deepseek-flash"
    assert kwargs["json"]["stream"] is True
    assert kwargs["json"]["thinking"] == {"type": "disabled"}
    assert kwargs["json"]["messages"] == [{"role": "user", "content": "hi"}]


def test_deepseek_http_error_and_connection_error(monkeypatch, caplog):
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", "sk-test")

    fake_response = _FakeResponse(401, text='{"error":"unauthorized"}')
    monkeypatch.setattr(
        llm.httpx, "Client", lambda **kwargs: _FakeClient(fake_response)
    )
    with caplog.at_level(logging.WARNING):
        with pytest.raises(LLMError) as auth_error:
            list(stream_chat([{"role": "user", "content": "hi"}]))
    assert auth_error.value.code == "LLM_AUTH_ERROR"
    assert "sk-test" not in caplog.text

    for error in (httpx.ConnectError("boom"), httpx.ReadTimeout("slow")):
        monkeypatch.setattr(
            llm.httpx, "Client", lambda **kwargs: _RaisingClient(error)
        )
        caplog.clear()
        with caplog.at_level(logging.WARNING):
            with pytest.raises(LLMError) as connection_error:
                list(stream_chat([{"role": "user", "content": "hi"}]))
        assert connection_error.value.code == "LLM_CONNECTION_ERROR"
        assert "sk-test" not in caplog.text
