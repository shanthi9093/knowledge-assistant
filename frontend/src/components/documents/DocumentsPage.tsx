import { useState, useEffect, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import toast from 'react-hot-toast'
import { Upload, FileText, Trash2, CheckCircle, Clock, AlertCircle, File, RefreshCw } from 'lucide-react'
import { documentsAPI } from '@/services/api'
import { formatDistanceToNow } from 'date-fns'
import clsx from 'clsx'

interface Document {
  id: number
  original_name: string
  file_type: string
  file_size: number
  status: string
  chunk_count: number
  page_count: number
  summary?: string
  created_at: string
}

const STATUS_CONFIG = {
  ready: { icon: CheckCircle, color: 'text-emerald-400', bg: 'bg-emerald-400/10', label: 'Ready' },
  processing: { icon: Clock, color: 'text-amber-400', bg: 'bg-amber-400/10', label: 'Processing' },
  failed: { icon: AlertCircle, color: 'text-red-400', bg: 'bg-red-400/10', label: 'Failed' },
}

const TYPE_COLORS: Record<string, string> = {
  pdf: 'text-red-400 bg-red-400/10',
  docx: 'text-blue-400 bg-blue-400/10',
  txt: 'text-white/60 bg-white/8',
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<Document[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [expandedDoc, setExpandedDoc] = useState<number | null>(null)

  const loadDocuments = async () => {
    try {
      const res = await documentsAPI.list()
      setDocuments(res.data.documents)
    } catch {
      toast.error('Failed to load documents')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadDocuments() }, [])

  // Poll for processing documents
  useEffect(() => {
    const hasProcessing = documents.some((d) => d.status === 'processing')
    if (!hasProcessing) return
    const interval = setInterval(loadDocuments, 3000)
    return () => clearInterval(interval)
  }, [documents])

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (!acceptedFiles.length) return
    setUploading(true)
    let succeeded = 0

    for (const file of acceptedFiles) {
      try {
        await documentsAPI.upload(file)
        succeeded++
      } catch (err: any) {
        toast.error(`${file.name}: ${err.response?.data?.detail || 'Upload failed'}`)
      }
    }

    if (succeeded > 0) toast.success(`${succeeded} file(s) uploaded, processing...`)
    setUploading(false)
    loadDocuments()
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'application/pdf': ['.pdf'], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'], 'text/plain': ['.txt'] },
    maxSize: 50 * 1024 * 1024,
  })

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`Delete "${name}"?`)) return
    try {
      await documentsAPI.delete(id)
      setDocuments((d) => d.filter((doc) => doc.id !== id))
      toast.success('Document deleted')
    } catch {
      toast.error('Delete failed')
    }
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-2xl font-bold text-white">Documents</h1>
        <p className="text-white/40 mt-1 text-sm">Upload and manage your knowledge base</p>
      </div>

      {/* Upload Zone */}
      <div {...getRootProps()} className={clsx(
        'border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-200 mb-8',
        isDragActive ? 'border-brand-400 bg-brand-600/10' : 'border-white/10 hover:border-white/20 hover:bg-white/3',
        uploading && 'pointer-events-none opacity-60'
      )}>
        <input {...getInputProps()} />
        <div className="flex flex-col items-center gap-3">
          {uploading ? (
            <RefreshCw className="w-10 h-10 text-brand-400 animate-spin" />
          ) : (
            <Upload className={clsx('w-10 h-10 transition-colors', isDragActive ? 'text-brand-400' : 'text-white/25')} />
          )}
          <div>
            <p className="text-white/70 font-medium">
              {uploading ? 'Uploading...' : isDragActive ? 'Drop files here' : 'Drag & drop files here'}
            </p>
            <p className="text-white/30 text-sm mt-1">PDF, DOCX, TXT — up to 50MB each</p>
          </div>
          {!uploading && !isDragActive && (
            <button className="btn-primary text-sm px-4 py-1.5">Browse Files</button>
          )}
        </div>
      </div>

      {/* Document List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="card p-4 animate-pulse">
              <div className="h-4 bg-white/8 rounded w-1/2 mb-2" />
              <div className="h-3 bg-white/5 rounded w-1/4" />
            </div>
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="text-center py-16">
          <File className="w-12 h-12 text-white/15 mx-auto mb-3" />
          <p className="text-white/30 text-sm">No documents yet. Upload your first file above.</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-white/30 text-xs uppercase tracking-wide font-medium mb-3">{documents.length} document{documents.length !== 1 ? 's' : ''}</p>
          {documents.map((doc) => {
            const statusCfg = STATUS_CONFIG[doc.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.processing
            const StatusIcon = statusCfg.icon
            const isExpanded = expandedDoc === doc.id

            return (
              <div key={doc.id} className="card hover:border-white/12 transition-all duration-200">
                <div className="p-4 flex items-center gap-4">
                  {/* File type badge */}
                  <div className={clsx('px-2 py-1 rounded-lg text-xs font-mono font-bold uppercase flex-shrink-0', TYPE_COLORS[doc.file_type] || 'text-white/50 bg-white/8')}>
                    {doc.file_type}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-white text-sm font-medium truncate">{doc.original_name}</p>
                      {doc.summary && (
                        <button onClick={() => setExpandedDoc(isExpanded ? null : doc.id)}
                          className="text-xs text-brand-400/70 hover:text-brand-400 transition-colors flex-shrink-0">
                          {isExpanded ? 'hide' : 'summary'}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-white/30 text-xs">{formatBytes(doc.file_size)}</span>
                      {doc.page_count > 0 && <span className="text-white/30 text-xs">{doc.page_count} pages</span>}
                      {doc.chunk_count > 0 && <span className="text-white/30 text-xs">{doc.chunk_count} chunks</span>}
                      <span className="text-white/20 text-xs">{formatDistanceToNow(new Date(doc.created_at), { addSuffix: true })}</span>
                    </div>
                  </div>

                  {/* Status */}
                  <div className={clsx('flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium flex-shrink-0', statusCfg.bg, statusCfg.color)}>
                    <StatusIcon className="w-3 h-3" />
                    {statusCfg.label}
                  </div>

                  {/* Delete */}
                  <button onClick={() => handleDelete(doc.id, doc.original_name)}
                    className="p-1.5 rounded-lg text-white/20 hover:text-red-400 hover:bg-red-400/10 transition-all duration-200 flex-shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Summary */}
                {isExpanded && doc.summary && (
                  <div className="px-4 pb-4 pt-0 border-t border-white/5 mt-0">
                    <div className="bg-white/4 rounded-xl p-3 mt-3">
                      <p className="text-xs text-white/50 uppercase tracking-wide font-medium mb-2">AI Summary</p>
                      <p className="text-sm text-white/65 leading-relaxed">{doc.summary}</p>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
