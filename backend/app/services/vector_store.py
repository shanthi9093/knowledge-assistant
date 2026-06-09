import logging
from typing import List, Optional, Dict, Any
import chromadb
from chromadb.config import Settings as ChromaSettings

from app.core.config import settings

logger = logging.getLogger(__name__)

_client: Optional[chromadb.PersistentClient] = None
_collection = None


def get_chroma_client() -> chromadb.PersistentClient:
    global _client
    if _client is None:
        _client = chromadb.PersistentClient(
            path=settings.CHROMA_PERSIST_DIR,
            settings=ChromaSettings(anonymized_telemetry=False),
        )
    return _client


def get_collection():
    global _collection
    if _collection is None:
        client = get_chroma_client()
        _collection = client.get_or_create_collection(
            name=settings.CHROMA_COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )
    return _collection


def add_document_chunks(
    document_id: int,
    user_id: int,
    chunks: List[dict],
) -> int:
    """Add document chunks to ChromaDB. Returns number of chunks added."""
    collection = get_collection()

    ids = []
    documents = []
    metadatas = []

    for chunk in chunks:
        chunk_id = f"doc_{document_id}_chunk_{chunk['chunk_index']}"
        ids.append(chunk_id)
        documents.append(chunk["text"])
        metadatas.append({
            "document_id": document_id,
            "user_id": user_id,
            "chunk_index": chunk["chunk_index"],
            "page_estimate": chunk.get("page_estimate", 1),
        })

    if ids:
        collection.add(ids=ids, documents=documents, metadatas=metadatas)
        logger.info(f"Added {len(ids)} chunks for document {document_id}")

    return len(ids)


def search_documents(
    query: str,
    user_id: int,
    document_ids: Optional[List[int]] = None,
    n_results: int = 5,
) -> List[Dict[str, Any]]:
    """
    Semantic search across user's documents.
    Returns list of results with text, metadata, and distance score.
    """
    collection = get_collection()

    # Build filter: only search this user's docs
    where_clause: Dict[str, Any] = {"user_id": user_id}

    if document_ids:
        if len(document_ids) == 1:
            where_clause["document_id"] = document_ids[0]
        else:
            where_clause["document_id"] = {"$in": document_ids}

    try:
        results = collection.query(
            query_texts=[query],
            n_results=n_results,
            where=where_clause,
            include=["documents", "metadatas", "distances"],
        )

        output = []
        if results["documents"] and results["documents"][0]:
            for doc, meta, dist in zip(
                results["documents"][0],
                results["metadatas"][0],
                results["distances"][0],
            ):
                output.append({
                    "text": doc,
                    "document_id": meta["document_id"],
                    "chunk_index": meta["chunk_index"],
                    "page_estimate": meta.get("page_estimate", 1),
                    "relevance_score": 1 - dist,  # cosine: lower dist = higher relevance
                })

        # Filter low-relevance results
        output = [r for r in output if r["relevance_score"] > 0.3]
        output.sort(key=lambda x: x["relevance_score"], reverse=True)
        return output

    except Exception as e:
        logger.error(f"ChromaDB search error: {e}")
        return []


def delete_document_chunks(document_id: int) -> None:
    """Remove all chunks for a document from ChromaDB."""
    collection = get_collection()
    try:
        collection.delete(where={"document_id": document_id})
        logger.info(f"Deleted chunks for document {document_id}")
    except Exception as e:
        logger.error(f"Error deleting chunks for document {document_id}: {e}")


def get_collection_stats() -> dict:
    collection = get_collection()
    return {"total_chunks": collection.count()}
