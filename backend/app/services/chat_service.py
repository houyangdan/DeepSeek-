import re
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError
from app.core.time import utcnow
from app.db.session import SessionLocal
from app.models import Conversation, Message
from app.schemas.chat import ConversationOut, MessageOut

TITLE_MAX_LENGTH = 30
DEFAULT_TITLE = "新对话"


def make_title(content: str) -> str:
    text = re.sub(r"\s+", " ", content).strip()
    if not text:
        return DEFAULT_TITLE
    if len(text) > TITLE_MAX_LENGTH:
        return text[:TITLE_MAX_LENGTH] + "…"
    return text


def get_owned_conversation(
    db: Session,
    user_id: int,
    conversation_id: int,
) -> Conversation:
    conversation = db.scalar(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise AppError(404, "CONVERSATION_NOT_FOUND", "对话不存在或已被删除")
    return conversation


def list_conversations(db: Session, user_id: int) -> list[Conversation]:
    return list(
        db.scalars(
            select(Conversation)
            .where(Conversation.user_id == user_id)
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
        ).all()
    )


def get_conversation_detail(
    db: Session,
    user_id: int,
    conversation_id: int,
) -> Conversation:
    conversation = db.scalar(
        select(Conversation)
        .options(selectinload(Conversation.messages))
        .where(
            Conversation.id == conversation_id,
            Conversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise AppError(404, "CONVERSATION_NOT_FOUND", "对话不存在或已被删除")
    return conversation


def delete_conversation(db: Session, user_id: int, conversation_id: int) -> None:
    conversation = get_owned_conversation(db, user_id, conversation_id)
    db.delete(conversation)
    db.commit()


def build_llm_context(
    messages: Sequence[Message],
    max_messages: int = 40,
    max_chars: int = 24000,
) -> list[dict[str, str]]:
    selected: list[Message] = []
    total_chars = 0
    for message in reversed(messages):
        if len(selected) >= max_messages:
            break
        length = len(message.content)
        if total_chars + length > max_chars:
            continue
        selected.append(message)
        total_chars += length

    selected.reverse()
    while selected and selected[0].role != "user":
        selected.pop(0)

    return [
        {"role": message.role, "content": message.content}
        for message in selected
    ]


def prepare_chat(
    db: Session,
    user_id: int,
    conversation_id: int | None,
    content: str,
) -> tuple[Conversation, Message, list[dict[str, str]]]:
    if conversation_id is None:
        conversation = Conversation(user_id=user_id, title=make_title(content))
        db.add(conversation)
        db.flush()
    else:
        conversation = get_owned_conversation(db, user_id, conversation_id)

    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=content,
    )
    db.add(user_message)
    conversation.updated_at = utcnow()
    db.commit()
    db.refresh(conversation)
    db.refresh(user_message)

    history = list(
        db.scalars(
            select(Message)
            .where(Message.conversation_id == conversation.id)
            .order_by(Message.id.asc())
        ).all()
    )
    return conversation, user_message, build_llm_context(history)


def save_assistant_message(
    conversation_id: int,
    content: str,
) -> tuple[dict, dict] | None:
    with SessionLocal() as db:
        conversation = db.get(Conversation, conversation_id)
        if conversation is None:
            return None

        now = utcnow()
        message = Message(
            conversation_id=conversation_id,
            role="assistant",
            content=content,
            created_at=now,
        )
        conversation.updated_at = now
        db.add(message)
        db.commit()
        db.refresh(message)
        db.refresh(conversation)

        return (
            MessageOut.model_validate(message).model_dump(mode="json"),
            ConversationOut.model_validate(conversation).model_dump(mode="json"),
        )
