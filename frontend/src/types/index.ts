// ─── Auth ────────────────────────────────────────────────────────────────────

export interface User {
  id: number
  email: string
  username: string
  full_name?: string
  is_active: boolean
  is_admin: boolean
  created_at: string
}

export interface AuthResponse {
  access_token: string
  token_type: string
  user: User
}

// ─── Documents ───────────────────────────────────────────────────────────────

export type DocumentStatus = 'processing' | 'ready' | 'failed'

export interface Document {
  id: number
  filename: string
  original_name: string
  file_type: 'pdf' | 'docx' | 'txt'
  file_size: number
  status: DocumentStatus
  chunk_count: number
  page_count: number
  summary?: string
  created_at: string
}

export interface DocumentListResponse {
  documents: Document[]
  total: number
}

// ─── Chat ────────────────────────────────────────────────────────────────────

export interface SourceReference {
  document_id: number
  document_name: string
  chunk_text: string
  relevance_score: number
  page_number?: number
}

export interface Message {
  id?: number
  role: 'user' | 'assistant'
  content: string
  sources?: SourceReference[]
  tokens_used?: number
  created_at?: string
}

export interface Conversation {
  id: number
  title?: string
  created_at: string
  updated_at?: string
  messages: Message[]
}

export interface ConversationListResponse {
  conversations: Conversation[]
  total: number
}

export interface AskRequest {
  question: string
  document_ids?: number[]
  conversation_id?: number
}

export interface AskResponse {
  answer: string
  sources: SourceReference[]
  conversation_id: number
  message_id: number
  tokens_used: number
}

// ─── Analytics ───────────────────────────────────────────────────────────────

export interface UserStats {
  user_id: number
  username: string
  email: string
  document_count: number
  question_count: number
  last_active?: string
}

export interface AnalyticsData {
  total_documents: number
  total_questions: number
  total_users: number
  questions_last_7_days: number
  documents_by_type: Record<string, number>
  recent_conversations: Conversation[]
  most_active_users: UserStats[]
}
