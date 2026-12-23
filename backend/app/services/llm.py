import json
import logging
import re
import time
from collections.abc import Iterable, Iterator

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class LLMError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _error_for_status(status_code: int) -> LLMError:
    if status_code == 401:
        return LLMError("LLM_AUTH_ERROR", "DeepSeek API Key 无效，请检查后端配置")
    if status_code == 402:
        return LLMError("LLM_INSUFFICIENT_BALANCE", "DeepSeek 账户余额不足")
    if status_code == 429:
        return LLMError("LLM_RATE_LIMIT", "DeepSeek 请求过于频繁，请稍后再试")
    if status_code == 400:
        return LLMError("LLM_BAD_REQUEST", "DeepSeek 拒绝了本次请求")
    return LLMError("LLM_UPSTREAM_ERROR", "DeepSeek 服务暂时不可用，请稍后再试")


def _finish_reason_error(reason: str) -> LLMError | None:
    if reason == "content_filter":
        return LLMError("LLM_CONTENT_FILTER", "模型回复被安全策略拦截，请调整问题后重试")
    if reason == "insufficient_system_resource":
        return LLMError("LLM_UPSTREAM_ERROR", "DeepSeek 服务暂时不可用，请稍后再试")
    return None


def _stream_mock(messages: list[dict[str, str]]) -> Iterator[str]:
    snippet = "（空消息）"
    for message in reversed(messages):
        if message.get("role") == "user":
            text = re.sub(r"\s+", " ", message.get("content", "")).strip()
            if len(text) > 60:
                text = text[:60] + "…"
            snippet = text or snippet
            break

    reply = (
        "当前未配置 DeepSeek API Key，正在使用演示模式回复。\n\n"
        f"你刚才说的是：“{snippet}”\n\n"
        "在 `backend/.env` 中配置 `DEEPSEEK_API_KEY` 并重启后端后，"
        "这里就会由 DeepSeek 模型真实回答。现在你仍然可以体验流式输出、"
        "Markdown 渲染和会话历史保存：\n\n"
        "- 左侧会话列表会保存这次对话\n"
        "- 刷新页面后历史仍然存在\n"
        "- 点击“停止生成”可以中断回复\n\n"
        "配置好 Key 后，再来和我聊聊吧！"
    )

    delay = settings.MOCK_STREAM_DELAY_MS
    for index in range(0, len(reply), 6):
        if delay > 0:
            time.sleep(delay / 1000)
        yield reply[index : index + 6]


def _parse_deepseek_stream(lines: Iterable[str]) -> Iterator[str]:
    yielded = False
    finish_reason: str | None = None

    for raw_line in lines:
        line = raw_line.strip()
        if not line or not line.startswith("data:"):
            continue

        data = line[5:].strip()
        if data == "[DONE]":
            break

        try:
            payload = json.loads(data)
        except json.JSONDecodeError:
            logger.warning("Skip unparsable DeepSeek stream chunk")
            continue

        choices = payload.get("choices") or []
        if not choices:
            continue

        choice = choices[0]
        delta = choice.get("delta") or {}
        content = delta.get("content")
        if content:
            yielded = True
            yield content

        reason = choice.get("finish_reason")
        if reason:
            finish_reason = reason
            if not yielded:
                error = _finish_reason_error(reason)
                if error is not None:
                    raise error

    if not yielded and finish_reason:
        error = _finish_reason_error(finish_reason)
        if error is not None:
            raise error


def _stream_deepseek(messages: list[dict[str, str]]) -> Iterator[str]:
    url = f"{settings.DEEPSEEK_BASE_URL.rstrip('/')}/chat/completions"
    payload = {
        "model": settings.DEEPSEEK_MODEL,
        "messages": messages,
        "stream": True,
        "thinking": {"type": settings.DEEPSEEK_THINKING},
    }
    headers = {
        "Authorization": f"Bearer {settings.DEEPSEEK_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        with httpx.Client(
            timeout=httpx.Timeout(connect=10.0, read=120.0, write=10.0, pool=10.0)
        ) as client:
            with client.stream("POST", url, headers=headers, json=payload) as response:
                if response.status_code != 200:
                    response.read()
                    body = response.text
                    logger.error(
                        "DeepSeek API error status=%s body=%s",
                        response.status_code,
                        body[:500],
                    )
                    raise _error_for_status(response.status_code)
                yield from _parse_deepseek_stream(response.iter_lines())
    except LLMError:
        raise
    except (httpx.TimeoutException, httpx.NetworkError, httpx.RequestError) as exc:
        logger.warning("DeepSeek request failed: %s", exc)
        raise LLMError(
            "LLM_CONNECTION_ERROR",
            "无法连接 DeepSeek 服务，请检查网络后重试",
        ) from exc


def stream_chat(messages: list[dict[str, str]]) -> Iterator[str]:
    if settings.DEEPSEEK_API_KEY.strip():
        yield from _stream_deepseek(messages)
    else:
        yield from _stream_mock(messages)
