import json
import logging
from collections.abc import Iterator

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.schemas.chat import ChatRequest, ConversationOut, MessageOut
from app.services.chat_service import prepare_chat, save_assistant_message
from app.services.llm import LLMError, stream_chat

logger = logging.getLogger(__name__)

router = APIRouter(tags=["chat"])


def sse_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _emit_error(
    conversation_id: int,
    code: str,
    message: str,
    parts: list[str],
) -> Iterator[str]:
    payload: dict = {"code": code, "message": message}
    partial = "".join(parts)
    if partial:
        try:
            result = save_assistant_message(conversation_id, partial)
        except Exception:
            logger.exception("Failed to persist partial assistant message")
            result = None
        if result is not None:
            payload["assistant_message"] = result[0]
    yield sse_event("error", payload)


def stream_chat_response(
    *,
    conversation_id: int,
    meta_payload: dict,
    llm_messages: list[dict[str, str]],
) -> Iterator[str]:
    yield sse_event("meta", meta_payload)

    provider = stream_chat(llm_messages)
    parts: list[str] = []
    saved = False

    try:
        try:
            for delta in provider:
                if not delta:
                    continue
                parts.append(delta)
                yield sse_event("delta", {"content": delta})
        finally:
            close = getattr(provider, "close", None)
            if close is not None:
                close()

        full = "".join(parts)
        if not full:
            yield sse_event(
                "error",
                {
                    "code": "LLM_EMPTY_RESPONSE",
                    "message": "模型没有返回内容，请稍后重试",
                },
            )
            return

        result = save_assistant_message(conversation_id, full)
        if result is None:
            yield sse_event(
                "error",
                {
                    "code": "CONVERSATION_NOT_FOUND",
                    "message": "对话不存在或已被删除",
                },
            )
            return

        saved = True
        yield sse_event(
            "done",
            {"conversation": result[1], "assistant_message": result[0]},
        )
    except LLMError as exc:
        yield from _emit_error(conversation_id, exc.code, exc.message, parts)
    except GeneratorExit:
        partial = "".join(parts)
        if not saved and partial:
            try:
                save_assistant_message(conversation_id, partial)
            except Exception:
                logger.exception("Failed to persist partial assistant message")
        raise
    except Exception:
        logger.exception("Unexpected error while streaming chat response")
        yield from _emit_error(
            conversation_id,
            "LLM_UPSTREAM_ERROR",
            "生成回复时出现异常，请稍后重试",
            parts,
        )


@router.post("/chat")
def chat(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    conversation, user_message, llm_messages = prepare_chat(
        db,
        current_user.id,
        payload.conversation_id,
        payload.content,
    )
    conversation_id = conversation.id
    meta_payload = {
        "conversation": ConversationOut.model_validate(conversation).model_dump(
            mode="json"
        ),
        "user_message": MessageOut.model_validate(user_message).model_dump(
            mode="json"
        ),
    }
    # 流式响应会持续较长时间，提前释放请求级连接，避免占用连接池
    db.close()
    return StreamingResponse(
        stream_chat_response(
            conversation_id=conversation_id,
            meta_payload=meta_payload,
            llm_messages=llm_messages,
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
