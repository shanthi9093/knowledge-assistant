import { useState, useEffect, useCallback } from 'react'
import { documentsAPI } from '@/services/api'
import type { Document } from '@/types'

export function useDocuments() {
  const [documents, setDocuments] = useState<Document[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setError(null)
      const res = await documentsAPI.list()
      setDocuments(res.data.documents)
    } catch (e: any) {
      setError(e.response?.data?.detail || 'Failed to load documents')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Poll while any doc is processing
  useEffect(() => {
    const hasProcessing = documents.some((d) => d.status === 'processing')
    if (!hasProcessing) return
    const id = setInterval(load, 3000)
    return () => clearInterval(id)
  }, [documents, load])

  const readyDocuments = documents.filter((d) => d.status === 'ready')

  return { documents, readyDocuments, loading, error, reload: load, setDocuments }
}
