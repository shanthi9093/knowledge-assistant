import logging
from typing import List, Optional, AsyncGenerator
from groq import Groq
from app.core.config import settings

logger = logging.getLogger(__name__)


def get_ai_client():
    return Groq(api_key=settings.GROQ_API_KEY)


def build_rag_prompt(question: str, context_chunks: List[dict]) -> str:
    if not context_chunks:
        return f"""You are a helpful knowledge assistant.

The user asked: "{question}"

No relevant documents were found in the knowledge base.
Please inform the user that no relevant information was found in their uploaded documents."""

    context_text = "\n\n---\n\n".join([
        f"[Source: Document ID {chunk['document_id']}, Page ~{chunk['page_estimate']}]\n{chunk['text']}"
        for chunk in context_chunks
    ])

    return f"""You are a knowledgeable AI assistant that answers questions based strictly on provided document context.

INSTRUCTIONS:
- Answer the question using ONLY the provided context below
- Be specific and cite which document/section your answer comes from
- If the context doesn't contain enough information, clearly state what is and isn't available
- Do not make up information outside the provided context

CONTEXT FROM UPLOADED DOCUMENTS:
{context_text}

USER QUESTION: {question}

Please provide a comprehensive answer based on the above context:"""


async def answer_question(
    question: str,
    context_chunks: List[dict],
    conversation_history: Optional[List[dict]] = None,
) -> dict:
    client = get_ai_client()
    prompt = build_rag_prompt(question, context_chunks)

    response = client.chat.completions.create(
        model=settings.AI_MODEL,
        messages=[{"role": "user", "content": prompt}],
        max_tokens=settings.MAX_TOKENS,
    )

    answer = response.choices[0].message.content
    tokens_used = response.usage.total_tokens

    return {"answer": answer, "tokens_used": tokens_used}


async def stream_answer(
    question: str,
    context_chunks: List[dict],
) -> AsyncGenerator[str, None]:
    client = get_ai_client()
    prompt = build_rag_prompt(question, context_chunks)

    response = client.chat.completions.create(
        model=settings.AI_MODEL,
        messages=[{"role": "user", "content": prompt}],
        max_tokens=settings.MAX_TOKENS,
        stream=True,
    )

    for chunk in response:
        delta = chunk.choices[0].delta.content
        if delta:
            yield delta


async def summarize_document(text: str, filename: str) -> str:
    client = get_ai_client()
    max_chars = 15000
    truncated = text[:max_chars] + ("..." if len(text) > max_chars else "")

    prompt = f"""Please provide a concise summary (3-5 sentences) of the following document titled "{filename}".

Focus on:
- Main topic/purpose
- Key information or policies covered
- Important details users should know

Document content:
{truncated}

Provide a clear, informative summary:"""

    response = client.chat.completions.create(
        model=settings.AI_MODEL,
        messages=[{"role": "user", "content": prompt}],
        max_tokens=512,
    )

    return response.choices[0].message.content