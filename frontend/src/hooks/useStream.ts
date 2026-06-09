import { useState, useRef, useCallback } from 'react'

interface UseStreamOptions {
  onToken: (token: string) => void
  onDone: () => void
  onError: (err: string) => void
}

export function useStream({ onToken, onDone, onError }: UseStreamOptions) {
  const [isStreaming, setIsStreaming] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const startStream = useCallback(async (
    question: string,
    documentIds?: number[],
  ) => {
    if (isStreaming) return

    abortRef.current = new AbortController()
    setIsStreaming(true)

    const token = localStorage.getItem('token')
    const baseUrl = import.meta.env.VITE_API_URL || '/api'

    try {
      const response = await fetch(`${baseUrl}/chat/ask/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question, document_ids: documentIds }),
        signal: abortRef.current.signal,
      })

      if (!response.ok) throw new Error(`HTTP ${response.status}`)

      const reader = response.body?.getReader()
      const decoder = new TextDecoder()

      while (reader) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value, { stream: true })
        const lines = chunk.split('\n')

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          try {
            const data = JSON.parse(line.slice(6))
            if (data.token) onToken(data.token)
            if (data.done) { onDone(); break }
            if (data.error) { onError(data.error); break }
          } catch {}
        }
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        onError(err.message || 'Stream failed')
      }
    } finally {
      setIsStreaming(false)
    }
  }, [isStreaming, onToken, onDone, onError])

  const stopStream = useCallback(() => {
    abortRef.current?.abort()
    setIsStreaming(false)
  }, [])

  return { isStreaming, startStream, stopStream }
}
