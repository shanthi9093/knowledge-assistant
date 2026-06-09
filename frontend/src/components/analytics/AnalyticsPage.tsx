import { useState, useEffect } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { FileText, MessageSquare, Users, TrendingUp, Clock, Zap } from 'lucide-react'
import { analyticsAPI } from '@/services/api'
import { formatDistanceToNow } from 'date-fns'

interface Analytics {
  total_documents: number
  total_questions: number
  total_users: number
  questions_last_7_days: number
  documents_by_type: Record<string, number>
  recent_conversations: Array<{ id: number; title?: string; created_at: string; messages: any[] }>
  most_active_users: Array<{ user_id: number; username: string; document_count: number; question_count: number }>
}

const TYPE_COLORS: Record<string, string> = { pdf: '#f87171', docx: '#60a5fa', txt: '#a78bfa' }

function StatCard({ icon: Icon, label, value, sub, color }: any) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between mb-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${color}`}>
          <Icon className="w-4.5 h-4.5 w-[18px] h-[18px]" />
        </div>
      </div>
      <p className="text-2xl font-display font-bold text-white">{value}</p>
      <p className="text-sm text-white/50 mt-0.5">{label}</p>
      {sub && <p className="text-xs text-white/25 mt-1">{sub}</p>}
    </div>
  )
}

export default function AnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    analyticsAPI.get()
      .then((res) => setData(res.data))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="p-8">
        <div className="mb-8">
          <div className="h-7 bg-white/8 rounded-lg w-36 animate-pulse mb-2" />
          <div className="h-4 bg-white/5 rounded w-56 animate-pulse" />
        </div>
        <div className="grid grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="card p-5 h-28 animate-pulse" />)}
        </div>
      </div>
    )
  }

  if (!data) return null

  const typeChartData = Object.entries(data.documents_by_type).map(([type, count]) => ({ name: type.toUpperCase(), value: count, fill: TYPE_COLORS[type] || '#6172f7' }))
  const pieData = typeChartData
  const topUsers = data.most_active_users.slice(0, 5)
  const userBarData = topUsers.map(u => ({ name: u.username, questions: u.question_count, documents: u.document_count }))

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="font-display text-2xl font-bold text-white">Analytics</h1>
        <p className="text-white/40 mt-1 text-sm">Usage insights and activity overview</p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard icon={FileText} label="Total Documents" value={data.total_documents}
          color="bg-blue-500/15 text-blue-400" />
        <StatCard icon={MessageSquare} label="Total Questions" value={data.total_questions}
          sub={`${data.questions_last_7_days} this week`}
          color="bg-brand-500/15 text-brand-400" />
        <StatCard icon={Users} label="Total Users" value={data.total_users}
          color="bg-emerald-500/15 text-emerald-400" />
        <StatCard icon={TrendingUp} label="Questions This Week" value={data.questions_last_7_days}
          color="bg-amber-500/15 text-amber-400" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Document Types Pie */}
        {pieData.length > 0 && (
          <div className="card p-5">
            <h3 className="text-sm font-medium text-white/70 mb-4 flex items-center gap-2">
              <FileText className="w-4 h-4 text-white/30" /> Documents by Type
            </h3>
            <div className="flex items-center gap-4">
              <ResponsiveContainer width="60%" height={120}>
                <PieChart>
                  <Pie data={pieData} innerRadius={30} outerRadius={50} paddingAngle={3} dataKey="value">
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2">
                {pieData.map((entry) => (
                  <div key={entry.name} className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: entry.fill }} />
                    <span className="text-xs text-white/50">{entry.name}</span>
                    <span className="text-xs text-white/80 font-medium ml-auto">{entry.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* User Activity Bar */}
        {userBarData.length > 0 && (
          <div className="card p-5 col-span-2">
            <h3 className="text-sm font-medium text-white/70 mb-4 flex items-center gap-2">
              <Zap className="w-4 h-4 text-white/30" /> Most Active Users
            </h3>
            <ResponsiveContainer width="100%" height={120}>
              <BarChart data={userBarData} margin={{ left: -20, right: 10, top: 5 }}>
                <XAxis dataKey="name" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: 'rgba(255,255,255,0.2)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ background: '#1e2235', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', color: 'white', fontSize: 12 }}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                <Bar dataKey="questions" name="Questions" fill="#6172f7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="documents" name="Documents" fill="#34d399" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Recent Conversations */}
      <div className="card p-5">
        <h3 className="text-sm font-medium text-white/70 mb-4 flex items-center gap-2">
          <Clock className="w-4 h-4 text-white/30" /> Recent Conversations
        </h3>
        {data.recent_conversations.length === 0 ? (
          <p className="text-white/20 text-sm text-center py-6">No conversations yet</p>
        ) : (
          <div className="space-y-2">
            {data.recent_conversations.map((conv) => (
              <div key={conv.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/4 transition-colors">
                <div className="w-7 h-7 bg-brand-600/15 rounded-lg flex items-center justify-center flex-shrink-0">
                  <MessageSquare className="w-3.5 h-3.5 text-brand-400/60" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white/70 truncate">{conv.title || 'Untitled conversation'}</p>
                  <p className="text-xs text-white/25">{conv.messages?.length || 0} messages</p>
                </div>
                <span className="text-xs text-white/20 flex-shrink-0">
                  {formatDistanceToNow(new Date(conv.created_at), { addSuffix: true })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
