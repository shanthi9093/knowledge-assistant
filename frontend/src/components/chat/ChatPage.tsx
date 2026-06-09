import { useState, useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import toast from 'react-hot-toast'
import { Send, MessageSquare, FileText, ChevronDown, Plus, ExternalLink } from 'lucide-react'
import { chatAPI, documentsAPI } from '@/services/api'
import { formatDistanceToNow } from 'date-fns'
import clsx from 'clsx'

interface Message {
  id?: number
  role: 'user' | 'assistant'
  content: string
  sources?: SourceRef[]
  created_at?: string
  isStreaming?: boolean
}

interface SourceRef {
  document_id: number
  document_name: string
  chunk_text: string
  relevance_score: number
  page_number?: number
}

interface Conversation {
  id: number
  title?: string
  created_at: string
  messages: Message[]
}

interface Document {
  id: number
  original_name: string
  status: string
}

export default function ChatPage() {
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [loading, setLoading] = useState(false)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeConvId, setActiveConvId] = useState<number | null>(null)
  const [documents, setDocuments] = useState<Document[]>([])
  const [selectedDocIds, setSelectedDocIds] = useState<number[]>([])
  const [showDocFilter, setShowDocFilter] = useState(false)
  const [expandedSource, setExpandedSource] = useState<number | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    loadHistory()
    loadDocuments()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const loadHistory = async () => {
    try {
      const res = await chatAPI.history()
      setConversations(res.data.conversations)
    } catch {}
  }

  const loadDocuments = async () => {
    try {
      const res = await documentsAPI.list()
      setDocuments(res.data.documents.filter((d: Document) => d.status === 'ready'))
    } catch {}
  }

  const loadConversation = async (convId: number) => {
    try {
      const res = await chatAPI.conversation(convId)
      setMessages(res.data.messages || [])
      setActiveConvId(convId)
    } catch {
      toast.error('Failed to load conversation')
    }
  }

  const startNewChat = () => {
    setMessages([])
    setActiveConvId(null)
  }

  const handleAsk = async () => {
    if (!question.trim() || loading) return
    const q = question.trim()
    setQuestion('')
    setLoading(true)

    const userMsg: Message = { role: 'user', content: q }
    setMessages((prev) => [...prev, userMsg])

    try {
      const res = await chatAPI.ask({
        question: q,
        conversation_id: activeConvId ?? undefined,
        document_ids: selectedDocIds.length > 0 ? selectedDocIds : undefined,
      })

      const assistantMsg: Message = {
        id: res.data.message_id,
        role: 'assistant',
        content: res.data.answer,
        sources: res.data.sources,
      }
      setMessages((prev) => [...prev, assistantMsg])
      setActiveConvId(res.data.conversation_id)
      loadHistory()
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to get answer')
      setMessages((prev) => prev.slice(0, -1)) // Remove user message on error
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleAsk()
    }
  }

  const toggleDocFilter = (id: number) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    )
  }

  return (
    <div className="flex h-screen">
      {/* Conversation History Sidebar */}
      <div className="w-56 border-r border-white/8 flex flex-col bg-surface-900/50">
        <div className="p-3 border-b border-white/8">
          <button onClick={startNewChat}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-xl bg-brand-600/20 border border-brand-500/20 text-brand-400 text-sm font-medium hover:bg-brand-600/30 transition-all">
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>
        <div className="flex-1 overflow-auto p-2 space-y-0.5">
          {conversations.map((conv) => (
            <button key={conv.id} onClick={() => loadConversation(conv.id)}
              className={clsx('w-full text-left px-3 py-2.5 rounded-xl transition-all duration-150 text-sm',
                activeConvId === conv.id
                  ? 'bg-white/8 text-white'
                  : 'text-white/40 hover:text-white/70 hover:bg-white/5'
              )}>
              <p className="truncate text-xs">{conv.title || 'Conversation'}</p>
              <p className="text-white/25 text-xs mt-0.5">
                {formatDistanceToNow(new Date(conv.created_at), { addSuffix: true })}
              </p>
            </button>
          ))}
          {conversations.length === 0 && (
            <p className="text-white/20 text-xs text-center py-6 px-3">No conversations yet</p>
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="h-14 border-b border-white/8 flex items-center px-5 gap-3">
          <MessageSquare className="w-4 h-4 text-brand-400" />
          <span className="text-white/70 text-sm font-medium">
            {activeConvId ? 'Active conversation' : 'Ask your documents anything'}
          </span>

          <div className="ml-auto relative">
            <button onClick={() => setShowDocFilter(!showDocFilter)}
              className={clsx('flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all',
                selectedDocIds.length > 0
                  ? 'bg-brand-600/20 border border-brand-500/30 text-brand-400'
                  : 'bg-white/5 border border-white/10 text-white/50 hover:text-white/80'
              )}>
              <FileText className="w-3.5 h-3.5" />
              {selectedDocIds.length > 0 ? `${selectedDocIds.length} selected` : 'All docs'}
              <ChevronDown className="w-3 h-3" />
            </button>

            {showDocFilter && (
              <div className="absolute top-full right-0 mt-1 w-64 card shadow-2xl z-50 p-2">
                <p className="text-xs text-white/30 px-2 py-1.5 uppercase tracking-wide">Filter by document</p>
                {documents.map((doc) => (
                  <label key={doc.id} className="flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/5 cursor-pointer">
                    <input type="checkbox" checked={selectedDocIds.includes(doc.id)}
                      onChange={() => toggleDocFilter(doc.id)}
                      className="accent-brand-500 w-3.5 h-3.5" />
                    <span className="text-xs text-white/70 truncate">{doc.original_name}</span>
                  </label>
                ))}
                {documents.length === 0 && (
                  <p className="text-xs text-white/25 px-2 py-2">No ready documents</p>
                )}
                {selectedDocIds.length > 0 && (
                  <button onClick={() => setSelectedDocIds([])}
                    className="w-full text-xs text-white/30 hover:text-white/60 py-1.5 mt-1 border-t border-white/8">
                    Clear selection
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-auto px-6 py-6 space-y-6" onClick={() => setShowDocFilter(false)}>
          {messages.length === 0 && (
            <div className="h-full flex items-center justify-center animate-fade-in">
              <div className="text-center max-w-sm">
                <div className="w-14 h-14 bg-brand-600/15 border border-brand-500/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <MessageSquare className="w-6 h-6 text-brand-400" />
                </div>
                <h3 className="font-display text-lg font-bold text-white mb-2">Ask your documents</h3>
                <p className="text-white/35 text-sm leading-relaxed">
                  Upload documents first, then ask questions. The AI will search through them and provide answers with source references.
                </p>
                <div className="mt-5 space-y-2">
                  {["What is the leave policy?", "Summarize the onboarding process", "What are the benefits?"].map((q) => (
                    <button key={q} onClick={() => { setQuestion(q); inputRef.current?.focus() }}
                      className="block w-full text-left px-4 py-2.5 bg-white/4 hover:bg-white/7 border border-white/8 rounded-xl text-sm text-white/50 hover:text-white/80 transition-all">
                      "{q}"
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={clsx('flex gap-3 animate-slide-up', msg.role === 'user' ? 'flex-row-reverse' : 'flex-row')}>
              {/* Avatar */}
              <div className={clsx('w-7 h-7 rounded-lg flex-shrink-0 flex items-center justify-center text-xs font-bold mt-0.5',
                msg.role === 'user' ? 'bg-brand-600/30 text-brand-400' : 'bg-white/8 text-white/60')}>
                {msg.role === 'user' ? 'U' : 'AI'}
              </div>

              <div className={clsx('max-w-2xl space-y-2', msg.role === 'user' ? 'items-end' : 'items-start')}>
                <div className={clsx('rounded-2xl px-4 py-3 text-sm leading-relaxed',
                  msg.role === 'user'
                    ? 'bg-brand-600/25 border border-brand-500/20 text-white'
                    : 'bg-white/5 border border-white/8 text-white/85')}>
                  {msg.role === 'assistant' ? (
                    <ReactMarkdown remarkPlugins={[remarkGfm]}
                      components={{
                        p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                        ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
                        strong: ({ children }) => <strong className="font-semibold text-white">{children}</strong>,
                        code: ({ children }) => <code className="font-mono text-xs bg-white/8 px-1.5 py-0.5 rounded">{children}</code>,
                      }}>
                      {msg.content}
                    </ReactMarkdown>
                  ) : msg.content}
                </div>

                {/* Sources */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-white/25 text-xs px-1">Sources used:</p>
                    {msg.sources.map((src, si) => (
                      <div key={si}
                        className="bg-white/3 border border-white/6 rounded-xl overflow-hidden">
                        <button
                          onClick={() => setExpandedSource(expandedSource === i * 100 + si ? null : i * 100 + si)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-white/4 transition-colors">
                          <FileText className="w-3 h-3 text-brand-400/60 flex-shrink-0" />
                          <span className="text-xs text-white/50 truncate flex-1">{src.document_name}</span>
                          {src.page_number && <span className="text-xs text-white/25">p.{src.page_number}</span>}
                          <span className="text-xs text-brand-400/60">{Math.round(src.relevance_score * 100)}%</span>
                          <ExternalLink className="w-3 h-3 text-white/20" />
                        </button>
                        {expandedSource === i * 100 + si && (
                          <div className="px-3 pb-3 border-t border-white/5">
                            <p className="text-xs text-white/35 mt-2 leading-relaxed italic">"{src.chunk_text}"</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 animate-fade-in">
              <div className="w-7 h-7 rounded-lg bg-white/8 flex-shrink-0 flex items-center justify-center text-xs font-bold text-white/60">AI</div>
              <div className="bg-white/5 border border-white/8 rounded-2xl px-4 py-3 flex gap-1.5 items-center">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="w-1.5 h-1.5 bg-brand-400 rounded-full animate-pulse-dot" style={{ animationDelay: `${i * 0.16}s` }} />
                ))}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="border-t border-white/8 p-4">
          <div className="flex gap-3 bg-white/4 border border-white/10 rounded-2xl p-2 focus-within:border-brand-500/40 transition-all">
            <textarea
              ref={inputRef}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything about your documents..."
              rows={1}
              className="flex-1 bg-transparent text-white placeholder:text-white/25 text-sm resize-none outline-none py-1.5 px-2 leading-relaxed"
              style={{ minHeight: '36px', maxHeight: '120px' }}
            />
            <button onClick={handleAsk} disabled={!question.trim() || loading}
              className="w-9 h-9 rounded-xl bg-brand-600 hover:bg-brand-500 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-all active:scale-95 flex-shrink-0 self-end mb-0.5">
              <Send className="w-4 h-4 text-white" />
            </button>
          </div>
          <p className="text-center text-white/15 text-xs mt-2">Enter to send · Shift+Enter for new line</p>
        </div>
      </div>
    </div>
  )
}
