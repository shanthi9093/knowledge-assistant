import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import AuthPage from '@/components/auth/AuthPage'
import AppLayout from '@/components/layout/AppLayout'
import ChatPage from '@/components/chat/ChatPage'
import DocumentsPage from '@/components/documents/DocumentsPage'
import AnalyticsPage from '@/components/analytics/AnalyticsPage'
import { useAuthStore } from '@/store/authStore'

function PublicRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <Navigate to="/chat" replace /> : <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Toaster
        position="top-right"
        toastOptions={{
          style: { background: '#1e2235', border: '1px solid rgba(255,255,255,0.08)', color: 'white', borderRadius: '12px', fontSize: '14px' },
          success: { iconTheme: { primary: '#34d399', secondary: '#1e2235' } },
          error: { iconTheme: { primary: '#f87171', secondary: '#1e2235' } },
        }}
      />
      <Routes>
        <Route path="/login" element={<PublicRoute><AuthPage /></PublicRoute>} />
        <Route element={<AppLayout />}>
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/chat" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
