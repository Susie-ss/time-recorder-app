import React, { useState } from 'react'
import { useStore } from '../store'
import { FileText, Mic, Video, Image as ImageIcon, Wallet, Sparkles, Inbox } from 'lucide-react'

function formatTime(value) {
  const ts = new Date(value).getTime()
  if (Number.isNaN(ts)) return ''
  const diff = Date.now() - ts
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins}分钟前`
  const hours = Math.floor(diff / 3600000)
  if (hours < 24) return `${hours}小时前`
  const days = Math.floor(diff / 86400000)
  if (days < 7) return `${days}天前`
  return new Date(ts).toLocaleDateString('zh-CN')
}

function formatNext(value) {
  if (!value) return '设置后显示'
  return new Date(value).toLocaleDateString('zh-CN')
}

const FEED_COLORS = {
  purple: { border: 'border-l-purple-500', chip: 'bg-purple-950/50 text-purple-400 border-purple-800/30' },
  blue: { border: 'border-l-blue-500', chip: 'bg-blue-950/50 text-blue-400 border-blue-800/30' },
  red: { border: 'border-l-red-500', chip: 'bg-red-950/50 text-red-400 border-red-800/30' },
  indigo: { border: 'border-l-indigo-500', chip: 'bg-indigo-950/50 text-indigo-400 border-indigo-800/30' }
}

const QUOTES = [
  '每一个不曾起舞的日子，都是对生命的辜负。',
  '生活不在于呼吸的次数，而在于那些令你屏息的时刻。',
  '生命虽短，但爱可以跨越时间。',
  '往事不回头，余生不将就。',
  '心之所向，素履以往。',
  '陪伴是最长情的告白。',
  '岁月是一场有去无回的旅行。',
  '我们读过的书，走过的路，爱过的人，成就了我们。'
]

function pickQuote(current) {
  if (QUOTES.length < 2) return QUOTES[0]
  let next = current
  while (next === current) next = QUOTES[Math.floor(Math.random() * QUOTES.length)]
  return next
}

export default function HomePage() {
  const { user, assets, messages, relatives, sendHeartbeat, showToast } = useStore()
  const [beating, setBeating] = useState(false)
  const [quote, setQuote] = useState(() => QUOTES[Math.floor(Math.random() * QUOTES.length)])

  const interval = Number(user?.heartbeat_interval) || 30
  const lastHeartbeat = user?.last_heartbeat ? new Date(user.last_heartbeat) : null
  const nextHeartbeat = lastHeartbeat && !Number.isNaN(lastHeartbeat.getTime())
    ? new Date(lastHeartbeat.getTime() + interval * 24 * 60 * 60 * 1000)
    : null
  const overdue = nextHeartbeat ? Date.now() > nextHeartbeat.getTime() : false

  const statusText = !lastHeartbeat
    ? '尚未报平安'
    : overdue
      ? '已到确认时间'
      : '已报平安'

  const handleHeartbeat = async () => {
    if (beating) return
    setBeating(true)
    try {
      await sendHeartbeat()
      setQuote((current) => pickQuote(current))
      showToast('已记录本次报平安', 'success')
    } catch (err) {
      showToast('确认失败：' + err, 'error')
    }
    setTimeout(() => setBeating(false), 1000)
  }

  const activities = [
    ...messages.map((item) => ({
      id: `message-${item.id}`,
      icon: item.type === 'audio' ? Mic : item.type === 'video' ? Video : FileText,
      color: item.type === 'video' ? 'red' : item.type === 'audio' ? 'blue' : 'purple',
      title: '最新留言',
      subtitle: item.title,
      time: item.created_at,
      tab: 'messages'
    })),
    ...assets.map((item) => ({
      id: `asset-${item.id}`,
      icon: item.type === 'image' ? ImageIcon : item.type === 'document' ? FileText : Wallet,
      color: 'blue',
      title: '资产更新',
      subtitle: item.title,
      time: item.created_at,
      tab: 'assets'
    })),
    ...relatives.map((item) => ({
      id: `relative-${item.id}`,
      icon: Sparkles,
      color: 'indigo',
      title: '陪伴',
      subtitle: `${item.name} · 可以聊聊天`,
      time: item.created_at,
      tab: 'relatives'
    }))
  ]
    .filter((item) => item.subtitle)
    .sort((a, b) => new Date(b.time) - new Date(a.time))
    .slice(0, 5)

  return (
    <section className="space-y-8 py-4">
      <div className="flex flex-col items-center justify-center py-6 space-y-6">
        <div className="status-ring" id="status-ring">
          <div className="pulse-bg" />
          <div className="text-center z-10 px-6">
            <span className="text-base font-semibold text-blue-300 leading-relaxed block" id="status-text">
              {quote}
            </span>
            <div className="mt-3 w-6 h-1 bg-blue-500 mx-auto rounded-full" />
          </div>
        </div>

        <div className="text-center space-y-4">
          <p className={`text-[11px] ${overdue && lastHeartbeat ? 'text-amber-400' : 'text-slate-500'}`}>
            {statusText}
          </p>
          <p className="text-xs text-slate-400">
            上次确认：<span className="font-semibold text-blue-400">{lastHeartbeat ? lastHeartbeat.toLocaleDateString('zh-CN') : '尚未确认'}</span>
            {' · '}
            下次提醒：<span className="font-semibold text-blue-400">{formatNext(nextHeartbeat)}</span>
          </p>
          <button
            onClick={handleHeartbeat}
            disabled={beating}
            className={`px-14 py-4 text-white rounded-full font-bold shadow-lg shadow-blue-500/20 tracking-wide transition-all active:scale-95 disabled:opacity-70
              ${beating
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600'
                : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500'}`}
          >
            {beating ? '✓ 已记录' : '报个平安'}
          </button>
          <p className="text-[10px] leading-relaxed text-slate-500 max-w-[260px] mx-auto">
            这里只记录你主动确认的时间，不会判断你的状况，也不会自动发送任何东西。
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest px-1">最近动态</h3>
        {activities.length === 0 ? (
          <div className="text-center py-8 text-slate-500 text-xs">
            <Inbox className="w-8 h-8 mx-auto mb-3 text-slate-600" />
            <p>还没有动态。先写一封信，或添加一项资产。</p>
          </div>
        ) : (
          <div className="space-y-3">
            {activities.map(({ id, icon: Icon, color, title, subtitle, time, tab }) => {
              const c = FEED_COLORS[color]
              return (
                <div
                  key={id}
                  role="button"
                  tabIndex={0}
                  onClick={() => window.dispatchEvent(new CustomEvent('tr:switch-tab', { detail: tab }))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      window.dispatchEvent(new CustomEvent('tr:switch-tab', { detail: tab }))
                    }
                  }}
                  className={`glass-card p-4 rounded-2xl flex items-center space-x-4 border-l-4 ${c.border} shadow-sm cursor-pointer`}
                >
                  <div className={`w-10 h-10 ${c.chip} rounded-full flex items-center justify-center border shrink-0`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-slate-200 truncate">{title}</h4>
                    <p className="text-xs text-slate-400 truncate">{subtitle}</p>
                  </div>
                  <span className="text-[10px] text-slate-500 shrink-0">{formatTime(time)}</span>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
