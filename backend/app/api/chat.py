import json
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.core.security import get_current_user
from app.schemas.schemas import AskRequest, AskResponse, ConversationListResponse, SourceReference
from app.services.vector_store import search_documents
from app.services.ai_service import answer_question, stream_answer
from app.services.document_service import get_documents_by_ids, get_document_by_id
from app.services.chat_service import (
    get_or_create_conversation, add_message,
    get_conversation_history, get_user_conversations,
    get_conversation_with_messages,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/chat", tags=["Chat"])


@router.post("/ask", response_model=AskResponse)
async def ask_question(
    request: AskRequest,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Ask a question against uploaded documents using RAG."""
    if not request.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty")

    # Retrieve relevant chunks from vector store
    search_results = search_documents(
        query=request.question,
        user_id=current_user.id,
        document_ids=request.document_ids,
        n_results=5,
    )

    # Enrich results with document names
    doc_ids = list({r["document_id"] for r in search_results})
    doc_map = {}
    if doc_ids:
        docs = await get_documents_by_ids(db, doc_ids, current_user.id)
        doc_map = {d.id: d for d in docs}

    for result in search_results:
        doc = doc_map.get(result["document_id"])
        result["document_name"] = doc.original_name if doc else "Unknown"

    # Get/create conversation
    conv = await get_or_create_conversation(
        db,
        user_id=current_user.id,
        conversation_id=request.conversation_id,
        title=request.question[:100],
    )

    # Get conversation history for context
    history = await get_conversation_history(db, conv.id)
    history_dicts = [{"role": m.role, "content": m.content} for m in history]

    # Store user message
    await add_message(db, conv.id, current_user.id, "user", request.question)

    # Generate AI answer
    ai_result = await answer_question(request.question, search_results, history_dicts)

    # Build source references
    sources = [
        SourceReference(
            document_id=r["document_id"],
            document_name=r["document_name"],
            chunk_text=r["text"][:300] + "..." if len(r["text"]) > 300 else r["text"],
            relevance_score=round(r["relevance_score"], 3),
            page_number=r.get("page_estimate"),
        )
        for r in search_results
    ]

    # Store assistant message
    assistant_msg = await add_message(
        db, conv.id, current_user.id, "assistant",
        ai_result["answer"],
        sources=[s.model_dump() for s in sources],
        tokens_used=ai_result["tokens_used"],
    )

    return AskResponse(
        answer=ai_result["answer"],
        sources=sources,
        conversation_id=conv.id,
        message_id=assistant_msg.id,
        tokens_used=ai_result["tokens_used"],
    )


@router.post("/ask/stream")
async def ask_question_stream(
    request: AskRequest,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Stream AI response for real-time output (SSE)."""
    search_results = search_documents(
        query=request.question,
        user_id=current_user.id,
        document_ids=request.document_ids,
        n_results=5,
    )

    # Enrich with document names
    doc_ids = list({r["document_id"] for r in search_results})
    if doc_ids:
        docs = await get_documents_by_ids(db, doc_ids, current_user.id)
        doc_map = {d.id: d for d in docs}
        for result in search_results:
            doc = doc_map.get(result["document_id"])
            result["document_name"] = doc.original_name if doc else "Unknown"

    async def event_generator():
        try:
            async for token in stream_answer(request.question, search_results):
                yield f"data: {json.dumps({'token': token})}\n\n"
            yield f"data: {json.dumps({'done': True})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/history", response_model=ConversationListResponse)
async def get_chat_history(
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Get all conversations for the current user."""
    conversations = await get_user_conversations(db, current_user.id)
    return ConversationListResponse(
        conversations=conversations,
        total=len(conversations),
    )


@router.get("/history/{conversation_id}")
async def get_conversation(
    conversation_id: int,
    db: AsyncSession = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Get a specific conversation with all messages."""
    conv = await get_conversation_with_messages(db, conversation_id, current_user.id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv
