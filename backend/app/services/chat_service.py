from typing import List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload

from app.models.models import Conversation, Message


async def get_or_create_conversation(
    db: AsyncSession,
    user_id: int,
    conversation_id: Optional[int] = None,
    title: Optional[str] = None,
) -> Conversation:
    if conversation_id:
        result = await db.execute(
            select(Conversation).where(
                Conversation.id == conversation_id,
                Conversation.user_id == user_id,
            )
        )
        conv = result.scalar_one_or_none()
        if conv:
            return conv

    conv = Conversation(user_id=user_id, title=title or "New Conversation")
    db.add(conv)
    await db.flush()
    await db.refresh(conv)
    return conv


async def add_message(
    db: AsyncSession,
    conversation_id: int,
    user_id: int,
    role: str,
    content: str,
    sources: list = None,
    tokens_used: int = 0,
    document_id: Optional[int] = None,
) -> Message:
    msg = Message(
        conversation_id=conversation_id,
        user_id=user_id,
        role=role,
        content=content,
        sources=sources or [],
        tokens_used=tokens_used,
        document_id=document_id,
    )
    db.add(msg)
    await db.flush()
    await db.refresh(msg)
    return msg


async def get_conversation_history(
    db: AsyncSession,
    conversation_id: int,
    limit: int = 10,
) -> List[Message]:
    result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at.desc())
        .limit(limit)
    )
    messages = list(result.scalars().all())
    return list(reversed(messages))


async def get_user_conversations(
    db: AsyncSession,
    user_id: int,
    limit: int = 20,
) -> List[Conversation]:
    result = await db.execute(
        select(Conversation)
        .where(Conversation.user_id == user_id)
        .options(selectinload(Conversation.messages))
        .order_by(Conversation.updated_at.desc())
        .limit(limit)
    )
    return list(result.scalars().all())


async def get_conversation_with_messages(
    db: AsyncSession,
    conversation_id: int,
    user_id: int,
) -> Optional[Conversation]:
    result = await db.execute(
        select(Conversation)
        .where(Conversation.id == conversation_id, Conversation.user_id == user_id)
        .options(selectinload(Conversation.messages))
    )
    return result.scalar_one_or_none()


async def get_total_questions_by_user(db: AsyncSession, user_id: int) -> int:
    result = await db.execute(
        select(func.count(Message.id)).where(
            Message.user_id == user_id, Message.role == "user"
        )
    )
    return result.scalar() or 0
