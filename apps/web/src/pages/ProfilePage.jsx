import React, { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import api from '../api/client'
import { encryptContent, decryptContent } from '../lib/crypto'
import { LogOut, Pencil, Check, X, Camera } from 'lucide-react'

function compressImage(file, maxSize = 256, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片读取失败'))
    }
    img.src = url
  })
}

export default function ProfilePage() {
  const { user, assets, messages, relatives, logout, showToast, updateUser } = useStore()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(user?.name || '')
  const [saving, setSaving] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarSaving, setAvatarSaving] = useState(false)
  const fileRef = useRef()

  useEffect(() => {
    if (!user?.avatar) {
      setAvatarUrl('')
      return
    }
    try {
      setAvatarUrl(decryptContent(user.avatar))
    } catch {
      setAvatarUrl('')
    }
  }, [user?.avatar])

  const startEdit = () => {
    setName(user?.name || '')
    setEditing(true)
  }

  const saveName = async () => {
    if (!name.trim()) {
      showToast('昵称不能为空', 'warning')
      return
    }
    setSaving(true)
    try {
      const data = await api.patch('/auth/profile', {
        name: name.trim(),
        heartbeat_interval: Number(user?.heartbeat_interval) || 30
      })
      updateUser(data.user || data)
      showToast('昵称已更新', 'success')
      setEditing(false)
    } catch (err) {
      showToast('保存失败：' + err, 'error')
    } finally {
      setSaving(false)
    }
  }

  const pickAvatar = () => fileRef.current?.click()

  const handleAvatarFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      showToast('请选择图片文件', 'warning')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('图片不要超过 8MB', 'warning')
      return
    }
    setAvatarSaving(true)
    try {
      const dataUrl = await compressImage(file)
      const data = await api.patch('/auth/profile', {
        name: user?.name,
        heartbeat_interval: Number(user?.heartbeat_interval) || 30,
        avatar: encryptContent(dataUrl)
      })
      updateUser(data.user || data)
      setAvatarUrl(dataUrl)
      showToast('头像已更新', 'success')
    } catch (err) {
      showToast('头像更新失败：' + err, 'error')
    } finally {
      setAvatarSaving(false)
    }
  }

  const initial = (user?.name || user?.email || 'U').charAt(0).toUpperCase()
  const interval = Number(user?.heartbeat_interval) || 30

  return (
    <section className="py-4 space-y-6">
      <h2 className="text-2xl font-bold text-slate-100">我的</h2>

      <div className="glass-card p-6 rounded-[32px] flex items-center space-x-4 border border-slate-800 shadow-sm">
        <div className="relative shrink-0">
          <div className="w-16 h-16 bg-gradient-to-tr from-blue-600 to-indigo-600 rounded-2xl flex items-center justify-center text-white text-2xl font-bold overflow-hidden">
            {avatarUrl
              ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
              : initial}
          </div>
          <button
            onClick={pickAvatar}
            disabled={avatarSaving}
            aria-label="更换头像"
            title="更换头像"
            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-slate-700 border border-slate-600 text-slate-200 flex items-center justify-center active:scale-90 transition-all disabled:opacity-50"
          >
            {avatarSaving ? <span className="text-[8px]">…</span> : <Camera className="w-3 h-3" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFile} />
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex items-center space-x-2">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="min-w-0 flex-1 p-2 bg-slate-800 border-none rounded-xl text-sm text-white outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button onClick={saveName} disabled={saving} className="p-1.5 text-emerald-400">
                <Check className="w-4 h-4" />
              </button>
              <button onClick={() => setEditing(false)} className="p-1.5 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center space-x-2">
              <h3 className="text-lg font-bold text-slate-200 truncate">{user?.name}</h3>
              <button onClick={startEdit} className="text-slate-500 hover:text-slate-300 p-1" aria-label="编辑昵称">
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <p className="text-xs text-slate-400 truncate mt-0.5">账号: {user?.email}</p>
        </div>
      </div>

      <div className="space-y-3">
        <div className="glass-card p-4 rounded-2xl flex justify-between items-center border border-slate-800 shadow-sm">
          <span className="text-sm text-slate-400">报平安周期</span>
          <span className="text-sm font-medium text-blue-400">每 {interval} 天</span>
        </div>
        <div className="glass-card p-4 rounded-2xl flex justify-between items-center border border-slate-800 shadow-sm">
          <span className="text-sm text-slate-400">资产库条目</span>
          <span className="text-sm font-medium text-slate-200">{assets.length} 项</span>
        </div>
        <div className="glass-card p-4 rounded-2xl flex justify-between items-center border border-slate-800 shadow-sm">
          <span className="text-sm text-slate-400">留声舱数量</span>
          <span className="text-sm font-medium text-slate-200">{messages.length} 封</span>
        </div>
        <div className="glass-card p-4 rounded-2xl flex justify-between items-center border border-slate-800 shadow-sm">
          <span className="text-sm text-slate-400">陪伴</span>
          <span className="text-sm font-medium text-slate-200">{relatives.length} 位</span>
        </div>
        <div className="glass-card p-4 rounded-2xl flex justify-between items-center border border-slate-800 shadow-sm">
          <span className="text-sm text-slate-400">加入时间</span>
          <span className="text-sm font-medium text-slate-200">
            {user?.created_at ? new Date(user.created_at).toLocaleDateString('zh-CN') : '-'}
          </span>
        </div>
        <div className="glass-card p-4 rounded-2xl flex justify-between items-center border border-slate-800 shadow-sm">
          <span className="text-sm text-slate-400">上次报平安</span>
          <span className="text-sm font-medium text-slate-200">
            {user?.last_heartbeat ? new Date(user.last_heartbeat).toLocaleString('zh-CN') : '未确认'}
          </span>
        </div>
      </div>

      <div className="glass-card p-4 rounded-2xl border border-slate-800 shadow-sm space-y-1.5">
        <p className="text-xs font-bold text-slate-300">隐私边界说明</p>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          正文、标题、标签、聊天内容、头像和附件都在你的设备上加密后再上传，陪伴回复也在本机生成。服务器仍能看到文件名、大小、类型、创建时间、账号邮箱这类必要信息，但看不到内容。
        </p>
      </div>

      <button
        onClick={() => logout()}
        className="w-full py-4 bg-slate-800/50 hover:bg-red-950/20 text-red-400 border border-red-900/20 rounded-2xl font-bold active:scale-95 transition-all"
      >
        退出登录
      </button>
    </section>
  )
}
