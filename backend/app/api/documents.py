import asyncio
import logging
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.core.security import get_current_user
from app.schemas.schemas import DocumentResponse, DocumentListResponse
from app.services.document_processor import (
    save_upload_file, get_file_type, extract_text, chunk_text
)
from app.services.document_service import (
    create_document, update_document_status,
    get_documents_by_user, get_document_by_id, delete_document
)
from app.services.vector_store import add_document_chunks
from app.services.ai_service import summarize_document
from app.db.session import AsyncSessionLocal

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/documents", tags=["Documents"])


async def process_document_background(doc_id: int, file_path: str, file_type: str, filename: str):
    """Background task: extract text, chunk, embed, summarize."""
    async with AsyncSessionLocal() as db:
        try:
            # Extract text
            text, page_count = extract_text(file_path, file_type)

            # Chunk text
            chunks = chunk_text(text)

            # Get user_id for vector store
            doc = await get_document_by_id(db, doc_id)
            if not doc:
                return

            # Add to vector store
            chunk_count = add_document_chunks(doc_id, doc.user_id, chunks)

            # Generate summary
            summary = await summarize_document(text, filename)

            # Update document status
            await update_document_status(
                db, doc_id,
                status="ready",
                chunk_count=chunk_count,
                page_count=page_count,
                summary=summary,
            )
            await db.commit()
            logger.info(f"Document {doc_id} processed: {chunk_count} chunks")

        except Exception as e:
            logger.error(f"Document processing failed for {doc_id}: {e}")
            async with AsyncSessionLocal() as err_db:
                await update_document_status(err_db, doc_id, status="failed")
                await err_db.commit()


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Upload a PDF, DOCX, or TXT document for processing."""
    try:
        file_type = get_file_type(file.filename)
        file_path, stored_name, file_size = await save_upload_file(file, current_user.id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    doc = await create_document(
        db,
        user_id=current_user.id,
        filename=stored_name,
        original_name=file.filename,
        file_type=file_type,
        file_size=file_size,
        file_path=file_path,
    )

    # Process asynchronously
    background_tasks.add_task(
        process_document_background, doc.id, file_path, file_type, file.filename
    )

    return DocumentResponse.model_validate(doc)


@router.get("", response_model=DocumentListResponse)
async def list_documents(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """List all documents for the current user."""
    docs = await get_documents_by_user(db, current_user.id)
    return DocumentListResponse(
        documents=[DocumentResponse.model_validate(d) for d in docs],
        total=len(docs),
    )


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Get a specific document by ID."""
    doc = await get_document_by_id(db, document_id)
    if not doc or doc.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Document not found")
    return DocumentResponse.model_validate(doc)


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document_endpoint(
    document_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Delete a document and all its associated data."""
    deleted = await delete_document(db, document_id, current_user.id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")
