from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.db.session import get_db
from app.core.security import get_current_user
from app.models.models import Document, Message, User, Conversation
from app.schemas.schemas import AnalyticsResponse, UserStats
from app.services.chat_service import get_user_conversations

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("", response_model=AnalyticsResponse)
async def get_analytics(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Get analytics dashboard data."""
    user_id = current_user.id
    is_admin = current_user.is_admin

    # Total documents (scoped to user unless admin)
    doc_query = select(func.count(Document.id))
    if not is_admin:
        doc_query = doc_query.where(Document.user_id == user_id)
    total_docs_result = await db.execute(doc_query)
    total_documents = total_docs_result.scalar() or 0

    # Total questions (user messages)
    q_query = select(func.count(Message.id)).where(Message.role == "user")
    if not is_admin:
        q_query = q_query.where(Message.user_id == user_id)
    total_q_result = await db.execute(q_query)
    total_questions = total_q_result.scalar() or 0

    # Total users (admin only, else just count = 1)
    if is_admin:
        u_result = await db.execute(select(func.count(User.id)))
        total_users = u_result.scalar() or 0
    else:
        total_users = 1

    # Questions in last 7 days
    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    q7_query = select(func.count(Message.id)).where(
        Message.role == "user",
        Message.created_at >= seven_days_ago,
    )
    if not is_admin:
        q7_query = q7_query.where(Message.user_id == user_id)
    q7_result = await db.execute(q7_query)
    questions_last_7_days = q7_result.scalar() or 0

    # Documents by type
    type_query = select(Document.file_type, func.count(Document.id)).group_by(Document.file_type)
    if not is_admin:
        type_query = type_query.where(Document.user_id == user_id)
    type_result = await db.execute(type_query)
    documents_by_type = {row[0]: row[1] for row in type_result.fetchall()}

    # Recent conversations
    recent_convs = await get_user_conversations(db, user_id, limit=5)

    # Most active users (admin: all users; regular: just self)
    if is_admin:
        active_query = (
            select(
                User.id,
                User.username,
                User.email,
                func.count(Document.id).label("doc_count"),
                func.count(Message.id).filter(Message.role == "user").label("q_count"),
                func.max(Message.created_at).label("last_active"),
            )
            .outerjoin(Document, Document.user_id == User.id)
            .outerjoin(Message, Message.user_id == User.id)
            .group_by(User.id, User.username, User.email)
            .order_by(func.count(Message.id).desc())
            .limit(10)
        )
        active_result = await db.execute(active_query)
        most_active_users = [
            UserStats(
                user_id=row.id,
                username=row.username,
                email=row.email,
                document_count=row.doc_count or 0,
                question_count=row.q_count or 0,
                last_active=row.last_active,
            )
            for row in active_result.fetchall()
        ]
    else:
        most_active_users = [
            UserStats(
                user_id=current_user.id,
                username=current_user.username,
                email=current_user.email,
                document_count=total_documents,
                question_count=total_questions,
                last_active=datetime.utcnow(),
            )
        ]

    return AnalyticsResponse(
        total_documents=total_documents,
        total_questions=total_questions,
        total_users=total_users,
        recent_conversations=recent_convs,
        most_active_users=most_active_users,
        documents_by_type=documents_by_type,
        questions_last_7_days=questions_last_7_days,
    )
