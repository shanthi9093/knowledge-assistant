from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel, EmailStr, field_validator


# ─── Auth ────────────────────────────────────────────────────────────────────

class UserRegister(BaseModel):
    email: EmailStr
    username: str
    password: str
    full_name: Optional[str] = None

    @field_validator("username")
    @classmethod
    def username_alphanumeric(cls, v):
        if not v.replace("_", "").replace("-", "").isalnum():
            raise ValueError("Username must be alphanumeric (underscores/hyphens allowed)")
        if len(v) < 3 or len(v) > 50:
            raise ValueError("Username must be between 3 and 50 characters")
        return v

    @field_validator("password")
    @classmethod
    def password_strength(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    username: str
    full_name: Optional[str]
    is_active: bool
    is_admin: bool
    created_at: datetime

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ─── Documents ───────────────────────────────────────────────────────────────

class DocumentResponse(BaseModel):
    id: int
    filename: str
    original_name: str
    file_type: str
    file_size: int
    status: str
    chunk_count: int
    page_count: int
    summary: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class DocumentListResponse(BaseModel):
    documents: List[DocumentResponse]
    total: int


# ─── Chat ────────────────────────────────────────────────────────────────────

class SourceReference(BaseModel):
    document_id: int
    document_name: str
    chunk_text: str
    relevance_score: float
    page_number: Optional[int] = None


class AskRequest(BaseModel):
    question: str
    document_ids: Optional[List[int]] = None  # None = search all user docs
    conversation_id: Optional[int] = None


class MessageResponse(BaseModel):
    id: int
    role: str
    content: str
    sources: List[Any]
    created_at: datetime

    class Config:
        from_attributes = True


class AskResponse(BaseModel):
    answer: str
    sources: List[SourceReference]
    conversation_id: int
    message_id: int
    tokens_used: int


class ConversationResponse(BaseModel):
    id: int
    title: Optional[str]
    created_at: datetime
    messages: List[MessageResponse] = []

    class Config:
        from_attributes = True


class ConversationListResponse(BaseModel):
    conversations: List[ConversationResponse]
    total: int


# ─── Analytics ───────────────────────────────────────────────────────────────

class UserStats(BaseModel):
    user_id: int
    username: str
    email: str
    document_count: int
    question_count: int
    last_active: Optional[datetime]


class AnalyticsResponse(BaseModel):
    total_documents: int
    total_questions: int
    total_users: int
    recent_conversations: List[ConversationResponse]
    most_active_users: List[UserStats]
    documents_by_type: dict
    questions_last_7_days: int
