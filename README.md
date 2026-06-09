# 🧠 AI-Powered Knowledge Assistant

An intelligent document Q&A system that lets users upload documents and ask questions using AI-powered semantic search and retrieval-augmented generation (RAG).

---

## ✨ Features

| Feature | Details |
|---|---|
| **Document Management** | Upload PDF, DOCX, TXT — view, delete, auto-summarize |
| **AI Question Answering** | RAG pipeline: ChromaDB vector search → Claude AI answer |
| **Source References** | Every answer cites the exact document chunk used |
| **Conversation History** | Full multi-turn chat with persistent history |
| **Streaming Responses** | Real-time SSE streaming for AI answers |
| **User Authentication** | JWT-based register/login, user-isolated data |
| **Analytics Dashboard** | Document stats, question counts, active users chart |
| **OCR Support** | Tesseract OCR fallback for scanned/image PDFs |
| **Docker Ready** | Single `docker-compose up` deployment |

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         CLIENT (React)                           │
│   Auth Page │ Chat UI │ Documents Page │ Analytics Dashboard     │
└─────────────────────────┬───────────────────────────────────────┘
                          │ HTTP / SSE
┌─────────────────────────▼───────────────────────────────────────┐
│                    FASTAPI BACKEND                               │
│                                                                  │
│  /auth ──► UserService ──► PostgreSQL (users)                   │
│                                                                  │
│  /documents ──► DocumentProcessor ──► file extraction           │
│              └──► ChromaDB (vector chunks)                       │
│              └──► PostgreSQL (document metadata)                 │
│                                                                  │
│  /chat/ask ──► VectorStore.search() ──► retrieve top-K chunks   │
│            └──► AIService (Claude) ──► RAG answer               │
│            └──► PostgreSQL (conversation, messages)              │
│                                                                  │
│  /analytics ──► PostgreSQL aggregate queries                     │
└─────────────────────────────────────────────────────────────────┘
         │                              │
   ┌─────▼──────┐               ┌───────▼──────┐
   │ PostgreSQL │               │   ChromaDB   │
   │  (primary) │               │ (vector store)│
   └────────────┘               └──────────────┘
```

---

## 🤖 AI Workflow (RAG Pipeline)

```
User Question
     │
     ▼
1. RETRIEVAL
   ChromaDB.query(question, user_id, doc_filter)
   → Returns top-5 semantically similar chunks
   → Filters by cosine similarity > 0.3
     │
     ▼
2. CONTEXT BUILDING
   Format chunks with document name + page reference
   Append last 3 conversation turns for context
     │
     ▼
3. GENERATION (Claude claude-sonnet-4-20250514)
   System prompt: "Answer only from provided context"
   RAG prompt: context chunks + user question
   → Streamed or batch response
     │
     ▼
4. RESPONSE
   Answer text + source references (doc name, page, relevance %)
   Stored in PostgreSQL for history
```

**Why this approach?**
- ChromaDB provides fast ANN search without external infrastructure
- Chunking with 100-word overlap prevents information loss at boundaries
- Source citations build user trust and allow verification
- Conversation history enables multi-turn follow-up questions

---

## 🗄️ Database Design

### PostgreSQL Tables

```sql
users
  id, email (unique), username (unique), hashed_password,
  full_name, is_active, is_admin, created_at, updated_at

documents
  id, user_id (FK), filename, original_name, file_type,
  file_size, file_path, status (processing/ready/failed),
  chunk_count, page_count, summary (AI-generated),
  meta_data (JSON), created_at, updated_at

conversations
  id, user_id (FK), title (auto from first question),
  created_at, updated_at

messages
  id, conversation_id (FK), user_id (FK), document_id (FK nullable),
  role (user/assistant), content, sources (JSON array),
  tokens_used, created_at
```

### ChromaDB Collection
- **Collection**: `documents`
- **Distance metric**: Cosine similarity
- **Metadata per chunk**: `document_id`, `user_id`, `chunk_index`, `page_estimate`
- **Chunk ID format**: `doc_{id}_chunk_{index}`

---

## 🚀 Setup Instructions

### Option A: Docker (Recommended)

```bash
# 1. Clone the repository
git clone https://github.com/yourusername/knowledge-assistant.git
cd knowledge-assistant

# 2. Configure environment
cp backend/.env.example backend/.env
# Edit backend/.env and set:
#   ANTHROPIC_API_KEY=sk-ant-...
#   SECRET_KEY=$(openssl rand -hex 32)

# 3. Start everything
docker-compose up --build

# App running at:
#   Frontend: http://localhost:3000
#   API:      http://localhost:8000
#   API Docs: http://localhost:8000/docs
```

### Option B: Local Development

#### Backend

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env — set ANTHROPIC_API_KEY and DATABASE_URL

# Create PostgreSQL database
psql -U postgres -c "CREATE DATABASE knowledge_assistant;"

# Start the server
uvicorn app.main:app --reload --port 8000
```

#### Frontend

```bash
cd frontend

# Install dependencies
npm install

# Configure environment
echo "VITE_API_URL=/api" > .env

# Start dev server
npm run dev
# → http://localhost:3000
```

---

## 📡 API Documentation

Full interactive docs available at `http://localhost:8000/docs` (Swagger UI).

### Authentication

#### `POST /auth/register`
Register a new user.

```json
// Request
{
  "email": "user@example.com",
  "username": "johndoe",
  "password": "securepass123",
  "full_name": "John Doe"
}

// Response 201
{
  "access_token": "eyJ...",
  "token_type": "bearer",
  "user": { "id": 1, "email": "...", "username": "johndoe", ... }
}
```

#### `POST /auth/login`
```json
// Request
{ "email": "user@example.com", "password": "securepass123" }

// Response 200
{ "access_token": "eyJ...", "token_type": "bearer", "user": {...} }
```

#### `GET /auth/me`
Returns current user profile. Requires `Authorization: Bearer <token>`.

---

### Documents

#### `POST /documents/upload`
Upload a document (multipart/form-data).

```
Content-Type: multipart/form-data
file: <PDF|DOCX|TXT binary>
```

```json
// Response 201
{
  "id": 1,
  "original_name": "employee-handbook.pdf",
  "file_type": "pdf",
  "file_size": 524288,
  "status": "processing",
  "chunk_count": 0,
  "page_count": 0,
  "created_at": "2025-06-01T10:00:00Z"
}
```

Document processing runs as a background task. Poll `GET /documents/{id}` until `status === "ready"`.

#### `GET /documents`
```json
{
  "documents": [{ "id": 1, "original_name": "...", "status": "ready", "chunk_count": 42, ... }],
  "total": 1
}
```

#### `DELETE /documents/{id}`
Removes document from PostgreSQL, ChromaDB, and disk. Returns `204 No Content`.

---

### Chat

#### `POST /chat/ask`
```json
// Request
{
  "question": "What is the notice period?",
  "document_ids": [1, 2],    // optional: filter specific docs
  "conversation_id": 5       // optional: continue existing conversation
}

// Response 200
{
  "answer": "According to the employee handbook (p.12), the notice period is 30 days...",
  "sources": [
    {
      "document_id": 1,
      "document_name": "employee-handbook.pdf",
      "chunk_text": "...employees must provide 30 days written notice...",
      "relevance_score": 0.891,
      "page_number": 12
    }
  ],
  "conversation_id": 5,
  "message_id": 23,
  "tokens_used": 847
}
```

#### `POST /chat/ask/stream`
Same request body. Returns `text/event-stream` SSE:
```
data: {"token": "According"}
data: {"token": " to"}
...
data: {"done": true}
```

#### `GET /chat/history`
Returns all conversations with messages for the current user.

#### `GET /chat/history/{conversation_id}`
Returns a specific conversation with full message thread.

---

### Analytics

#### `GET /analytics`
```json
{
  "total_documents": 24,
  "total_questions": 156,
  "total_users": 8,
  "questions_last_7_days": 43,
  "documents_by_type": { "pdf": 18, "docx": 4, "txt": 2 },
  "recent_conversations": [...],
  "most_active_users": [
    { "user_id": 1, "username": "johndoe", "document_count": 8, "question_count": 67, ... }
  ]
}
```

---

## ⚙️ Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | ✅ | Claude API key from console.anthropic.com |
| `DATABASE_URL` | ✅ | PostgreSQL async connection string |
| `SECRET_KEY` | ✅ | JWT signing key (use `openssl rand -hex 32`) |
| `AI_MODEL` | — | Default: `claude-sonnet-4-20250514` |
| `MAX_TOKENS` | — | Default: `2048` |
| `CHROMA_PERSIST_DIR` | — | Default: `./chroma_db` |
| `UPLOAD_DIR` | — | Default: `./uploads` |
| `MAX_FILE_SIZE` | — | Default: `52428800` (50MB) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | — | Default: `1440` (24h) |

---

## 🧪 Tech Stack

### Backend
- **FastAPI** — async Python web framework
- **SQLAlchemy 2.0** — async ORM with PostgreSQL
- **ChromaDB** — local vector database with cosine similarity search
- **Anthropic Claude** — LLM for answer generation
- **PyPDF2 + python-docx** — document text extraction
- **Pytesseract** — OCR for scanned PDFs
- **Passlib + python-jose** — bcrypt hashing + JWT tokens

### Frontend
- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS** — utility-first styling
- **Zustand** — lightweight state management
- **React Router v6** — client-side routing
- **Axios** — HTTP client with interceptors
- **React Dropzone** — drag-and-drop uploads
- **ReactMarkdown** — render AI markdown responses
- **Recharts** — analytics charts

### Infrastructure
- **PostgreSQL 16** — primary relational database
- **Docker + Docker Compose** — containerized deployment
- **Nginx** — frontend static server + API proxy

---

## 🔒 Security

- Passwords hashed with bcrypt (work factor 12)
- JWT tokens with configurable expiry
- All document/chat queries scoped by `user_id`
- File type validation + size limits on upload
- CORS configured for frontend origin only
- No sensitive data in JWT payload (only `sub: user_id`)

---

## 📈 Bonus Features Implemented

- ✅ **Streaming AI responses** via SSE (`/chat/ask/stream`)
- ✅ **Document summarization** — AI summary generated on upload
- ✅ **OCR support** — Tesseract fallback for scanned PDFs
- ✅ **Role-based permissions** — `is_admin` flag, admin sees all users in analytics
- ✅ **Docker setup** — full `docker-compose.yml`
- ✅ **Conversation memory** — last 3 turns sent as context

---

## 🗂️ Project Structure

```
knowledge-assistant/
├── backend/
│   ├── app/
│   │   ├── api/           # Route handlers
│   │   │   ├── auth.py
│   │   │   ├── documents.py
│   │   │   ├── chat.py
│   │   │   └── analytics.py
│   │   ├── core/          # Config, security
│   │   ├── db/            # SQLAlchemy session
│   │   ├── models/        # ORM models
│   │   ├── schemas/       # Pydantic schemas
│   │   ├── services/      # Business logic
│   │   │   ├── ai_service.py       # Claude integration
│   │   │   ├── vector_store.py     # ChromaDB operations
│   │   │   ├── document_processor.py # Extract + chunk
│   │   │   ├── document_service.py
│   │   │   ├── chat_service.py
│   │   │   └── user_service.py
│   │   └── main.py
│   ├── Dockerfile
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── auth/       # Login/Register
│   │   │   ├── chat/       # Chat interface
│   │   │   ├── documents/  # Upload + list
│   │   │   ├── analytics/  # Dashboard
│   │   │   └── layout/     # Sidebar, AppLayout
│   │   ├── services/api.ts # Axios API client
│   │   ├── store/          # Zustand stores
│   │   └── main.tsx
│   ├── Dockerfile
│   └── nginx.conf
├── docker-compose.yml
└── README.md
```
