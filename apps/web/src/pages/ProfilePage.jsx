import React, { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import api from '../api/client'
import FieldError from '../components/FieldError'
import { encryptContent, decryptContent } from '../lib/crypto'
import { exportAllData, saveExportZip } from '../lib/exportData'
import { importBackup } from '../lib/importData'
import { LogOut, Pencil, Check, X, Camera, Upload } from 'lucide-react'

const BACKUP_REMIND_DAYS = 90

function formatSize(bytes) {
  if (!bytes) return '0MB'
  const mb = bytes / (1024 * 1024)
  return mb >= 1 ? `${Math.round(mb)}MB` : `${Math.max(1, Math.round(mb * 10) / 10)}MB`
}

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
  const { user, assets, messages, messagesTotal, relatives, logout, showToast, updateUser } = useStore()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(user?.name || '')
  const [saving, setSaving] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarSaving, setAvatarSaving] = useState(false)
  const [nameError, setNameError] = useState('')
  const [avatarError, setAvatarError] = useState('')
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [importing, setImporting] = useState('')
  const [storage, setStorage] = useState(null)
  const [hint, setHint] = useState(user?.password_hint || '')
  const [hintSaving, setHintSaving] = useState(false)
  const [hintError, setHintError] = useState('')
  const backupKey = `lastExportAt:${user?.id || 'anon'}`
  const [lastExportAt, setLastExportAt] = useState(() => Number(localStorage.getItem(backupKey)) || 0)
  const importKey = `importedBackup:${user?.id || 'anon'}`
  const fileRef = useRef()
  const importRef = useRef()
  const nameRef = useRef()

  useEffect(() => {
    api.get('/auth/storage').then(setStorage).catch(() => {})
  }, [assets, messages, relatives])

  const saveHint = async () => {
    if (hint.length > 60) {
      setHintError('密码提示最多 60 个字')
      return
    }
    setHintSaving(true)
    setHintError('')
    try {
      const data = await api.patch('/auth/profile', { password_hint: hint.trim() || null })
      updateUser(data.user || data)
      showToast(hint.trim() ? '密码提示已保存' : '密码提示已清除', 'success')
    } catch (err) {
      setHintError('保存失败：' + err)
    } finally {
      setHintSaving(false)
    }
  }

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
    setNameError('')
    setEditing(true)
  }

  const saveName = async () => {
    if (!name.trim()) {
      setNameError('昵称不能空着，写一个称呼')
      nameRef.current?.focus()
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
      setNameError('保存失败：' + err)
    } finally {
      setSaving(false)
    }
  }

  const pickAvatar = () => fileRef.current?.click()

  const handleAvatarFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setAvatarError('')
    if (!file.type.startsWith('image/')) {
      setAvatarError('只能选图片文件')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setAvatarError('图片不要超过 8MB')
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
      setAvatarError('头像更新失败：' + err)
    } finally {
      setAvatarSaving(false)
    }
  }

  const handleExportAll = async () => {
    setExporting(true)
    setExportError('')
    try {
      const blob = await exportAllData()
      const name = await saveExportZip(blob)
      const now = Date.now()
      localStorage.setItem(backupKey, String(now))
      setLastExportAt(now)
      showToast('已导出：' + name, 'success')
    } catch (err) {
      setExportError('导出失败：' + err)
    } finally {
      setExporting(false)
    }
  }

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setExportError('')
    if (file.size > 500 * 1024 * 1024) {
      setExportError('备份包超过 500MB，暂时无法在 App 内导入')
      return
    }
    setImporting('正在读取备份…')
    try {
      const result = await importBackup(
        file,
        (done, total) => setImporting(`导入中… ${done}/${total}`),
        (manifest) => {
          if (manifest.exported_at && localStorage.getItem(importKey) === manifest.exported_at) {
            setExportError('这份备份已经导入过，为避免内容重复，没有再次导入。')
            return false
          }
          return true
        }
      )
      if (!result) return
      localStorage.setItem(importKey, result.exportedAt || String(Date.now()))
      const parts = []
      if (result.messages) parts.push(`${result.messages} 封留声`)
      if (result.assets) parts.push(`${result.assets} 项资产`)
      if (result.relatives) parts.push(`${result.relatives} 位亲人`)
      if (result.chats) parts.push(`${result.chats} 段聊天`)
      showToast(parts.length ? `已导入：${parts.join('、')}` : '备份里没有可导入的文字内容', parts.length ? 'success' : 'warning')
      if (result.skippedFiles) {
        setExportError(`有 ${result.skippedFiles} 个录音、录像或附件文件无法导入，可在备份包的文件夹里直接找到原文件。`)
      }
      if (result.failed) {
        setExportError(`有 ${result.failed} 条内容导入失败，其余已导入。`)
      }
    } catch (err) {
      setExportError('导入失败：' + (err?.message || err))
    } finally {
      setImporting('')
    }
  }

  const initial = (user?.name || user?.email || 'U').charAt(0).toUpperCase()
  const interval = Number(user?.heartbeat_interval) || 30
  const daysSinceExport = lastExportAt ? Math.floor((Date.now() - lastExportAt) / 86400000) : null
  const showBackupReminder = (assets.length + messagesTotal + relatives.length) > 0
    && (!lastExportAt || daysSinceExport >= BACKUP_REMIND_DAYS)
  const usedPct = storage ? Math.min(100, Math.round((storage.used / storage.max) * 100)) : 0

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
            className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-slate-700 border border-slate-600 text-slate-200 flex items-center justify-center active:scale-90 transition-all disabled:opacity-50"
          >
            {avatarSaving ? <span className="text-[8px]">…</span> : <Camera className="w-4 h-4" />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFile} />
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div>
              <div className="flex items-center space-x-2">
                <input
                  ref={nameRef}
                  value={name}
                  onChange={(event) => { setName(event.target.value); if (nameError) setNameError('') }}
                  aria-label="昵称"
                  aria-invalid={!!nameError}
                  aria-describedby={nameError ? 'err-profile-name' : undefined}
                  className="min-w-0 flex-1 p-2 bg-slate-800 border-none rounded-xl text-sm text-white outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button onClick={saveName} disabled={saving} aria-label="保存昵称" className="p-1.5 text-emerald-400 disabled:opacity-50">
                  <Check className="w-4 h-4" />
                </button>
                <button onClick={() => { setEditing(false); setNameError('') }} aria-label="取消修改" className="p-1.5 text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <FieldError id="err-profile-name">{nameError}</FieldError>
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
      <FieldError className="-mt-4">{avatarError}</FieldError>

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
          <span className="text-sm font-medium text-slate-200">{messagesTotal} 封</span>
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
        <div className="glass-card p-4 rounded-2xl border border-slate-800 shadow-sm space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-sm text-slate-400">附件空间</span>
            <span className="text-sm font-medium text-slate-200">
              {storage ? `${formatSize(storage.used)} / ${formatSize(storage.max)}` : '查询中…'}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden" role="progressbar" aria-label="附件空间用量"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPct}>
            <div className={`h-full rounded-full transition-all ${usedPct >= 90 ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${usedPct}%` }} />
          </div>
          <p className="text-[11px] text-slate-500">录音、录像、图片和文件共用这 200MB，文字内容不占空间。</p>
        </div>
      </div>

      <div className="glass-card p-4 rounded-2xl border border-slate-800 shadow-sm space-y-2">
        <p className="text-xs font-bold text-slate-300">密码提示（可选）</p>
        <div className="flex space-x-2">
          <input
            value={hint}
            maxLength={60}
            onChange={(event) => { setHint(event.target.value); if (hintError) setHintError('') }}
            placeholder="一句话提醒自己，比如：我的小名加生日"
            aria-label="密码提示"
            aria-invalid={!!hintError}
            className="min-w-0 flex-1 bg-slate-800 border-none rounded-xl px-4 py-3 text-sm text-white outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            onClick={saveHint}
            disabled={hintSaving}
            className="min-h-11 px-4 rounded-xl bg-blue-600/80 hover:bg-blue-600 text-white text-xs font-bold disabled:opacity-50 active:scale-95 transition-all"
          >
            {hintSaving ? '…' : '保存'}
          </button>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">忘记密码时，在登录页输入邮箱就能看到这句话。不要直接写密码本身。</p>
        <FieldError>{hintError}</FieldError>
      </div>

      {showBackupReminder && (
        <div className="rounded-2xl border border-amber-800/30 bg-amber-950/20 p-4 space-y-2">
          <p className="text-xs text-amber-200 leading-relaxed">
            {lastExportAt
              ? `已经 ${daysSinceExport} 天没有导出备份了。`
              : '你还没有导出过备份。'}
            密码丢失后加密内容无法恢复，建议定期导出一份，存到安全的地方。
          </p>
        </div>
      )}

      <div className="glass-card p-4 rounded-2xl border border-slate-800 shadow-sm space-y-2">
        <div className="flex justify-between items-center">
          <p className="text-xs font-bold text-slate-300">数据备份</p>
          <div className="flex space-x-2">
            <button
              onClick={() => importRef.current?.click()}
              disabled={!!importing || exporting}
              className="min-h-9 px-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-bold disabled:opacity-50 active:scale-95 transition-all flex items-center space-x-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{importing || '导入备份'}</span>
            </button>
            <button
              onClick={handleExportAll}
              disabled={exporting || !!importing}
              className="min-h-9 px-4 rounded-xl bg-indigo-600/80 hover:bg-indigo-600 text-white text-xs font-bold disabled:opacity-50 active:scale-95 transition-all"
            >
              {exporting ? '打包中…' : '导出 zip'}
            </button>
          </div>
        </div>
        <input ref={importRef} type="file" accept=".zip,application/zip" className="hidden" onChange={handleImportFile} />
        <p className="text-[11px] text-slate-400 leading-relaxed">
          导出的 zip 里是解密后的明文备份（留声、资产、陪伴资料和附件），请妥善保管，不要发给陌生人。App 内会尝试调起系统分享，浏览器会直接下载。换机或重装后，用「导入备份」把文字内容重新加密写回账号。
        </p>
        {exportError && <FieldError>{exportError}</FieldError>}
      </div>

      <div className="glass-card p-4 rounded-2xl border border-slate-800 shadow-sm space-y-1.5">
        <p className="text-xs font-bold text-slate-300">隐私边界说明</p>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          正文、标题、标签、聊天内容、头像和附件都在你的设备上加密后再上传。陪伴回复按设置而定：免费在线或自定义模型会先把对话发给对应服务，本机模板则完全在设备内生成。朗读回复时，回复文字会发送给微软的语音服务生成真人音色。服务器仍能看到文件名、大小、类型、创建时间、账号邮箱这类必要信息，但看不到内容。
        </p>
      </div>

      {confirmLogout ? (
        <div className="rounded-2xl border border-red-900/30 bg-red-950/20 p-4 space-y-3">
          <p className="text-xs text-red-300 leading-relaxed">
            {user?.is_demo
              ? '退出后演示空间的数据会被清空，之后也无法再看到这些内容。确定退出吗？'
              : '退出后需要重新输入邮箱和密码才能看到加密内容。确定退出吗？'}
          </p>
          <div className="flex space-x-2">
            <button
              onClick={() => setConfirmLogout(false)}
              className="flex-1 min-h-11 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold active:scale-95 transition-all"
            >
              再想想
            </button>
            <button
              onClick={() => logout()}
              className="flex-1 min-h-11 rounded-xl bg-red-600/80 text-white text-xs font-bold active:scale-95 transition-all"
            >
              确认退出
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setConfirmLogout(true)}
          className="w-full py-4 bg-slate-800/50 hover:bg-red-950/20 text-red-400 border border-red-900/20 rounded-2xl font-bold active:scale-95 transition-all"
        >
          退出登录
        </button>
      )}
    </section>
  )
}
