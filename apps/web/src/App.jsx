import React, { useState, useEffect } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { useStore } from './store'
import api from './api/client'
import { getToken, getKeyBundle } from './lib/crypto'
import { isNativeShell } from './lib/apiBase'
import { runBackHandler } from './lib/backStack'
import { applyTheme, getThemeSetting, resolveTheme } from './lib/theme'
import { syncReminderSchedule } from './lib/notifications'
import AuthPage from './pages/AuthPage'
import HomePage from './pages/HomePage'
import AssetsPage from './pages/AssetsPage'
import MessagesPage from './pages/MessagesPage'
import RelativesPage from './pages/RelativesPage'
import ProfilePage from './pages/ProfilePage'
import Toast from './components/Toast'
import SettingsModal from './components/SettingsModal'
import { LayoutGrid, Archive, Mic, Sparkles, User, Sun, Moon, Settings } from 'lucide-react'

const TABS = [
  { id: 'home', label: '首页', Icon: LayoutGrid, Page: HomePage },
  { id: 'assets', label: '资产', Icon: Archive, Page: AssetsPage },
  { id: 'messages', label: '留声', Icon: Mic, Page: MessagesPage },
  { id: 'relatives', label: '陪伴', Icon: Sparkles, Page: RelativesPage },
  { id: 'profile', label: '我的', Icon: User, Page: ProfilePage }
]

export default function App() {
  const {
    token,
    user,
    setAuth,
    fetchAssets,
    fetchMessages,
    fetchRelatives,
    clearSession
  } = useStore()
  const [activeTab, setActiveTab] = useState('home')
  const [themeSetting, setThemeSetting] = useState(getThemeSetting)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [loading, setLoading] = useState(() => !!getToken() && !!getKeyBundle())

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: light)')
    if (!media) return
    const onChange = () => setThemeSetting(getThemeSetting())
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const initialToken = getToken()
    if (!initialToken || !getKeyBundle()) {
      if (initialToken) clearSession()
      setLoading(false)
      return
    }

    api.get('/auth/me')
      .then((restoredUser) => {
        setAuth(initialToken, restoredUser)
        return Promise.all([fetchAssets(), fetchMessages(), fetchRelatives()])
      })
      .catch(() => {
        clearSession()
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (user) syncReminderSchedule(user)
  }, [user?.last_heartbeat, user?.heartbeat_interval, user?.id])

  useEffect(() => {
    const handleExpired = () => clearSession()
    window.addEventListener('tr:auth-expired', handleExpired)
    return () => window.removeEventListener('tr:auth-expired', handleExpired)
  }, [])

  useEffect(() => {
    const handleSwitchTab = (event) => {
      if (typeof event.detail === 'string') setActiveTab(event.detail)
    }
    window.addEventListener('tr:switch-tab', handleSwitchTab)
    return () => window.removeEventListener('tr:switch-tab', handleSwitchTab)
  }, [])

  useEffect(() => {
    if (!isNativeShell()) return
    let disposed = false
    let remove = null
    CapacitorApp.addListener('backButton', () => {
      if (runBackHandler()) return
      if (activeTab !== 'home') {
        setActiveTab('home')
        return
      }
      CapacitorApp.exitApp()
    }).then((handle) => {
      if (disposed) {
        handle.remove()
        return
      }
      remove = handle
    })
    return () => {
      disposed = true
      if (remove) remove.remove()
    }
  }, [activeTab])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090d16]">
        <div className="text-4xl animate-pulse-slow">🕰️</div>
      </div>
    )
  }

  if (!token || !user) {
    return (
      <>
        <AuthPage />
        <Toast />
      </>
    )
  }

  const ActivePage = TABS.find((tab) => tab.id === activeTab)?.Page || HomePage
  const light = resolveTheme(themeSetting) === 'light'

  const toggleTheme = () => {
    const next = light ? 'dark' : 'light'
    applyTheme(next)
    setThemeSetting(next)
  }

  return (
    <div className="app-shell max-w-md mx-auto min-h-screen bg-[#090d16] shadow-2xl relative overflow-x-hidden">
      <div id="app" className="flex flex-col h-screen">
        <header id="main-header" className="px-6 pt-8 pb-4 flex justify-between items-center bg-transparent z-10">
          <div>
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-300 tracking-tight">
              时光留声机
            </h1>
            <div className="flex items-center space-x-1 mt-1">
              <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">
                信件与附件在本机加密
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={toggleTheme}
              aria-label="切换浅色/深色模式"
              title="切换浅色/深色模式"
              className="w-10 h-10 flex items-center justify-center bg-slate-800/80 rounded-full border border-slate-700/50 shadow-sm hover:bg-slate-700 active:scale-90 transition-all"
            >
              {light
                ? <Moon className="w-5 h-5 text-slate-300" />
                : <Sun className="w-5 h-5 text-slate-300" />}
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              aria-label="设置"
              title="设置"
              className="w-10 h-10 flex items-center justify-center bg-slate-800/80 rounded-full border border-slate-700/50 shadow-sm hover:bg-slate-700 active:scale-90 transition-all"
            >
              <Settings className="w-5 h-5 text-slate-300" />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-6 pb-28 no-scrollbar z-10">
          <div key={activeTab} className="animate-fade">
            <ActivePage />
          </div>
        </main>

        <nav className="fixed bottom-0 left-0 right-0 h-20 app-nav flex justify-around items-center px-4 z-40 max-w-md mx-auto">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              aria-label={label}
              aria-current={activeTab === id ? 'page' : undefined}
              className={`nav-item flex-1 flex flex-col items-center transition-all active:scale-90
                ${activeTab === id ? 'text-slate-500 nav-active' : 'text-slate-400'}`}
            >
              <Icon className="w-6 h-6" />
              <span className="text-[10px] mt-1 font-bold">{label}</span>
            </button>
          ))}
        </nav>

        {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
        <Toast />
      </div>
    </div>
  )
}
