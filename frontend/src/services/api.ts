import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 120000,  // change 30000 → 120000 (2 minutes)
})

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// Handle 401 → logout
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

// ─── Auth ────────────────────────────────────────────────────────────────────
export const authAPI = {
  register: (data: { email: string; username: string; password: string; full_name?: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
}

// ─── Documents ───────────────────────────────────────────────────────────────
export const documentsAPI = {
  upload: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/documents/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
  list: () => api.get('/documents'),
  get: (id: number) => api.get(`/documents/${id}`),
  delete: (id: number) => api.delete(`/documents/${id}`),
}

// ─── Chat ────────────────────────────────────────────────────────────────────
export const chatAPI = {
  ask: (data: { question: string; document_ids?: number[]; conversation_id?: number }) =>
    api.post('/chat/ask', data),
  history: () => api.get('/chat/history'),
  conversation: (id: number) => api.get(`/chat/history/${id}`),
}

// ─── Analytics ───────────────────────────────────────────────────────────────
export const analyticsAPI = {
  get: () => api.get('/analytics'),
}

export default api
