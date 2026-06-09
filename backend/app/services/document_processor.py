import os
import uuid
import hashlib
import logging
from pathlib import Path
from typing import List, Tuple, Optional

import aiofiles
from fastapi import UploadFile

from app.core.config import settings

logger = logging.getLogger(__name__)


def extract_text_from_pdf(file_path: str) -> Tuple[str, int]:
    """Extract text from PDF, with OCR fallback for scanned pages."""
    try:
        import PyPDF2
        text_parts = []
        page_count = 0

        with open(file_path, "rb") as f:
            reader = PyPDF2.PdfReader(f)
            page_count = len(reader.pages)

            for page in reader.pages:
                page_text = page.extract_text() or ""

                # OCR fallback for scanned/image pages
                if len(page_text.strip()) < 50:
                    try:
                        import pytesseract
                        from PIL import Image
                        import fitz  # PyMuPDF

                        doc = fitz.open(file_path)
                        for page_num in range(len(doc)):
                            fitz_page = doc[page_num]
                            pix = fitz_page.get_pixmap(matrix=fitz.Matrix(2, 2))
                            img_path = f"/tmp/{uuid.uuid4()}.png"
                            pix.save(img_path)
                            ocr_text = pytesseract.image_to_string(Image.open(img_path))
                            text_parts.append(ocr_text)
                            os.remove(img_path)
                        break
                    except Exception as e:
                        logger.warning(f"OCR fallback failed: {e}")
                        text_parts.append(page_text)
                else:
                    text_parts.append(page_text)

        return "\n\n".join(text_parts), page_count

    except Exception as e:
        logger.error(f"PDF extraction error: {e}")
        raise


def extract_text_from_docx(file_path: str) -> Tuple[str, int]:
    """Extract text from DOCX file."""
    try:
        from docx import Document
        doc = Document(file_path)

        paragraphs = [para.text for para in doc.paragraphs if para.text.strip()]

        # Also extract from tables
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text for cell in row.cells if cell.text.strip())
                if row_text:
                    paragraphs.append(row_text)

        return "\n\n".join(paragraphs), len(paragraphs) // 30 + 1

    except Exception as e:
        logger.error(f"DOCX extraction error: {e}")
        raise


def extract_text_from_txt(file_path: str) -> Tuple[str, int]:
    """Extract text from TXT file."""
    with open(file_path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()
    lines = text.split("\n")
    page_count = max(1, len(lines) // 50)
    return text, page_count


def chunk_text(
    text: str,
    chunk_size: int = 800,
    chunk_overlap: int = 100,
) -> List[dict]:
    """
    Split text into overlapping chunks for vector storage.
    Returns list of dicts with 'text', 'chunk_index', 'page_estimate'.
    """
    words = text.split()
    chunks = []
    start = 0

    while start < len(words):
        end = min(start + chunk_size, len(words))
        chunk_words = words[start:end]
        chunk_text = " ".join(chunk_words)

        if len(chunk_text.strip()) > 50:  # skip tiny chunks
            chunks.append({
                "text": chunk_text,
                "chunk_index": len(chunks),
                "page_estimate": (start // chunk_size) + 1,
                "word_start": start,
                "word_end": end,
            })

        start = end - chunk_overlap if end < len(words) else end

    return chunks


async def save_upload_file(file: UploadFile, user_id: int) -> Tuple[str, str, int]:
    """
    Save uploaded file to disk.
    Returns (file_path, stored_filename, file_size).
    """
    upload_dir = Path(settings.UPLOAD_DIR) / str(user_id)
    upload_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename).suffix.lower()
    stored_name = f"{uuid.uuid4()}{ext}"
    file_path = upload_dir / stored_name

    content = await file.read()
    file_size = len(content)

    if file_size > settings.MAX_FILE_SIZE:
        raise ValueError(f"File too large. Max size: {settings.MAX_FILE_SIZE // 1024 // 1024}MB")

    async with aiofiles.open(file_path, "wb") as f:
        await f.write(content)

    return str(file_path), stored_name, file_size


def get_file_type(filename: str) -> str:
    ext = Path(filename).suffix.lower().lstrip(".")
    if ext not in settings.ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported file type: .{ext}. Allowed: {settings.ALLOWED_EXTENSIONS}")
    return ext


def extract_text(file_path: str, file_type: str) -> Tuple[str, int]:
    """Route to appropriate extractor based on file type."""
    extractors = {
        "pdf": extract_text_from_pdf,
        "docx": extract_text_from_docx,
        "txt": extract_text_from_txt,
    }
    extractor = extractors.get(file_type)
    if not extractor:
        raise ValueError(f"No extractor for file type: {file_type}")
    return extractor(file_path)
