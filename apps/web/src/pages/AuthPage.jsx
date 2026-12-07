import React, { useState } from 'react'
import { useStore } from '../store'
import api from '../api/client'
import { deriveEncryptionKeys, setEncryptionKeys, randomDemoPassword } from '../lib/crypto'
import { ShieldCheck } from 'lucide-react'

export default function AuthPage() {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [demoLoading, setDemoLoading] = useState(false)
  const [error, setError] = useState('')
  const {
    setAuth,
    fetchAssets,
    fetchMessages,
    fetchRelatives,
    showToast
  } = useStore()

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))

  const loadData = async () => {
    try {
      await Promise.all([fetchAssets(), fetchMessages(), fetchRelatives()])
    } catch (err) {
      showToast('登录成功，但有些数据没加载出来：' + err, 'warning')
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!form.email.trim() || !form.password) {
      setError('请填写邮箱和密码')
      return
    }
    if (form.password.length < 6) {
      setError('密码至少 6 位')
      return
    }
    if (mode === 'register' && !form.name.trim()) {
      setError('请填写你的姓名')
      return
    }

    setLoading(true)
    try {
      const body = mode === 'register'
        ? { name: form.name.trim(), email: form.email.trim(), password: form.password }
        : { email: form.email.trim(), password: form.password }
      const data = await api.post(`/auth/${mode}`, body)
      const keys = await deriveEncryptionKeys(form.password, data.user.email)
      setEncryptionKeys(keys)
      setAuth(data.token, data.user)
      showToast(
        mode === 'login'
          ? `欢迎回来，${data.user.name || data.user.email}`
          : '账号已创建，请记住密码',
        'success'
      )
      await loadData()
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }

  const demoLogin = async () => {
    setError('')
    setDemoLoading(true)
    try {
      const password = randomDemoPassword()
      const data = await api.post('/auth/demo/login', { password }, { timeout: 30000 })
      const keys = await deriveEncryptionKeys(password, data.user.email)
      setEncryptionKeys(keys)
      setAuth(data.token, data.user)
      await loadData()
      showToast('这是独立的演示空间，退出后数据会自动清空', 'success')
    } catch (err) {
      setError('演示账号进入失败：' + err)
    } finally {
      setDemoLoading(false)
    }
  }

  const switchMode = () => {
    setMode((current) => (current === 'login' ? 'register' : 'login'))
    setError('')
  }

  const busy = loading || demoLoading

  return (
    <div id="app" className="auth-shell min-h-screen max-w-md mx-auto bg-[#090d16] shadow-2xl px-6 py-12 flex flex-col justify-center">
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-300 tracking-tight">
            时光留声机
          </h1>
          <h3 className="text-2xl font-bold text-slate-100 mt-8">
            {mode === 'login' ? '登录' : '开始使用'}
          </h3>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            输入邮箱和密码{mode === 'login' ? '登录' : '注册'}。信件与附件会先加密，再上传。
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'register' && (
            <input
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              placeholder="您的姓名/称呼"
              autoComplete="name"
              className="w-full p-4 bg-slate-800 border-none rounded-2xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
            />
          )}
          <input
            type="email"
            value={form.email}
            onChange={(event) => set('email', event.target.value)}
            placeholder="邮箱地址"
            autoComplete="email"
            className="w-full p-4 bg-slate-800 border-none rounded-2xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
          />
          <input
            type="password"
            value={form.password}
            onChange={(event) => set('password', event.target.value)}
            placeholder="密码（至少6位）"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            className="w-full p-4 bg-slate-800 border-none rounded-2xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
          />

          {mode === 'register' && (
            <div className="rounded-2xl border border-amber-800/30 bg-amber-950/20 p-4 flex items-start space-x-2">
              <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
              <p className="text-[11px] leading-relaxed text-amber-200">
                密码不会上传服务器，也没法找回。忘记密码后，已加密的资产和留声都无法恢复。
              </p>
            </div>
          )}

          {error && <p className="text-red-400 text-xs text-center">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-500/10 active:scale-95 transition-all disabled:opacity-50"
          >
            {loading ? '请稍候…' : mode === 'login' ? '登录' : '创建账号'}
          </button>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={demoLogin}
              disabled={busy}
              className="text-xs text-blue-400 font-bold hover:underline disabled:opacity-50"
            >
              {demoLoading ? '正在准备演示…' : '不注册，先看看演示'}
            </button>
          </div>

          <div className="text-center">
            <button
              type="button"
              onClick={switchMode}
              className="text-xs text-slate-400 hover:text-slate-300"
            >
              {mode === 'login' ? '还没有账号？立即注册' : '已有账号？立即登录'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
