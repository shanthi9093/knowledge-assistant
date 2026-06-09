import os
import logging
from typing import List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.models.models import Document
from app.services.vector_store import delete_document_chunks

logger = logging.getLogger(__name__)


async def create_document(
    db: AsyncSession,
    user_id: int,
    filename: str,
    original_name: str,
    file_type: str,
    file_size: int,
    file_path: str,
) -> Document:
    doc = Document(
        user_id=user_id,
        filename=filename,
        original_name=original_name,
        file_type=file_type,
        file_size=file_size,
        file_path=file_path,
        status="processing",
    )
    db.add(doc)
    await db.flush()
    await db.refresh(doc)
    return doc


async def update_document_status(
    db: AsyncSession,
    doc_id: int,
    status: str,
    chunk_count: int = 0,
    page_count: int = 0,
    summary: Optional[str] = None,
) -> None:
    doc = await get_document_by_id(db, doc_id)
    if doc:
        doc.status = status
        doc.chunk_count = chunk_count
        doc.page_count = page_count
        if summary:
            doc.summary = summary
        await db.flush()


async def get_document_by_id(db: AsyncSession, doc_id: int) -> Optional[Document]:
    result = await db.execute(select(Document).where(Document.id == doc_id))
    return result.scalar_one_or_none()


async def get_documents_by_user(db: AsyncSession, user_id: int) -> List[Document]:
    result = await db.execute(
        select(Document)
        .where(Document.user_id == user_id)
        .order_by(Document.created_at.desc())
    )
    return list(result.scalars().all())


async def get_documents_by_ids(
    db: AsyncSession, doc_ids: List[int], user_id: int
) -> List[Document]:
    result = await db.execute(
        select(Document).where(
            Document.id.in_(doc_ids),
            Document.user_id == user_id,
        )
    )
    return list(result.scalars().all())


async def delete_document(db: AsyncSession, doc_id: int, user_id: int) -> bool:
    doc = await get_document_by_id(db, doc_id)
    if not doc or doc.user_id != user_id:
        return False

    # Remove from vector store
    delete_document_chunks(doc_id)

    # Remove file from disk
    try:
        if os.path.exists(doc.file_path):
            os.remove(doc.file_path)
    except Exception as e:
        logger.error(f"Error deleting file {doc.file_path}: {e}")

    await db.delete(doc)
    return True


async def get_document_count_by_user(db: AsyncSession, user_id: int) -> int:
    result = await db.execute(
        select(func.count(Document.id)).where(Document.user_id == user_id)
    )
    return result.scalar() or 0
