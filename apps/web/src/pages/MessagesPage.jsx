import React, { useState, useEffect, useRef } from 'react'
import { useStore } from '../store'
import Modal from '../components/Modal'
import DatePicker from '../components/DatePicker'
import FieldError from '../components/FieldError'
import { ListSkeleton, ListError } from '../components/ListState'
import { fetchDecryptedMessageBlob, downloadDecryptedMessageFile } from '../lib/crypto'
import { describeMediaError, openMediaStream } from '../lib/media'
import { Plus, FileText, Mic, Video, Trash2, Edit3, Square, Download, Play, Pause, Search } from 'lucide-react'

const TYPE_INFO = {
  text:  { label: '纯文字信件',  icon: FileText, color: 'purple' },
  audio: { label: '语音留声',    icon: Mic,      color: 'blue' },
  video: { label: '视频留声',    icon: Video,    color: 'red' },
}

const TYPE_CLASSES = {
  purple: {
    badge: 'bg-purple-950/50 text-purple-300 border-purple-800/30',
    active: 'border-purple-600 bg-purple-950/40',
    activeIcon: 'text-purple-400',
    activeText: 'text-purple-300'
  },
  blue: {
    badge: 'bg-blue-950/50 text-blue-300 border-blue-800/30',
    active: 'border-blue-600 bg-blue-950/40',
    activeIcon: 'text-blue-400',
    activeText: 'text-blue-300'
  },
  red: {
    badge: 'bg-red-950/50 text-red-300 border-red-800/30',
    active: 'border-red-600 bg-red-950/40',
    activeIcon: 'text-red-400',
    activeText: 'text-red-300'
  }
}

const SEND_TYPES = [
  { value: 'death_immediate', label: '安心送达（确认后立即）' },
  { value: 'fixed_date',      label: '定时送达（指定日期）' },
  { value: 'death_delay',     label: '延迟送达（确认后延后）' },
]
const DELAY_OPTIONS = ['1个月后', '3个月后', '1年后', '3年后', '5年后']
const delayText = (value) => String(value || '').replace(/后$/, '')
const dateText = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  return match ? `${match[1]}年${Number(match[2])}月${Number(match[3])}日` : String(value || '')
}

function sendLabel(msg) {
  if (msg.send_type === 'death_immediate') return '安心送达'
  if (msg.send_type === 'fixed_date') return `定时送达：${dateText(msg.send_time)}`
  if (msg.send_type === 'death_delay') return `确认后 ${delayText(msg.send_time)} 送达`
  return ''
}

export default function MessagesPage() {
  const { messages, messagesTotal, messagesHasMore, addMessage, updateMessage, deleteMessage, showToast, dataStatus, fetchMessages, loadMoreMessages } = useStore()
  const [modal, setModal] = useState(null)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [loadingMore, setLoadingMore] = useState(false)

  const q = query.trim().toLowerCase()
  const visible = messages.filter((msg) => {
    if (typeFilter !== 'all' && msg.type !== typeFilter) return false
    if (!q) return true
    return [msg.title, msg.recipient, msg.content, msg.contact].some((value) => String(value || '').toLowerCase().includes(q))
  })

  const handleDelete = async (id) => {
    if (!confirm('确定删除这个留声舱？')) return
    try {
      await deleteMessage(id)
      showToast('留声舱已删除', 'success')
      setModal(null)
    } catch (e) { showToast(e, 'error') }
  }

  const handleLoadMore = async () => {
    setLoadingMore(true)
    try {
      await loadMoreMessages()
    } catch (e) {
      showToast('加载更多失败：' + e, 'error')
    } finally {
      setLoadingMore(false)
    }
  }

  const remaining = Math.max(messagesTotal - messages.length, 0)

  return (
    <section className="py-4 space-y-6">
      <div className="flex justify-between items-end mb-2">
        <h2 className="text-2xl font-bold text-slate-100">留声机</h2>
        <button
          onClick={() => setModal({ type: 'add' })}
          aria-label="新建留声舱"
          className="w-11 h-11 bg-purple-600 text-white rounded-xl flex items-center justify-center shadow-lg hover:bg-purple-500 active:scale-95 transition-all"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
      <p className="text-xs text-slate-400 -mt-2">
        把想说的话写下来，或录一段声音、视频。换设备登录也能解密回听，原文件可以导出。
      </p>

      {messages.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索标题、收件人或内容"
              aria-label="搜索留声"
              className="w-full bg-slate-800 text-white text-sm rounded-xl pl-10 pr-4 py-3 outline-none focus:ring-1 focus:ring-purple-500"
            />
          </div>
          <div className="flex gap-2" role="group" aria-label="按类型筛选">
            {[['all', '全部'], ['text', '文字'], ['audio', '语音'], ['video', '视频']].map(([value, label]) => (
              <button
                key={value}
                onClick={() => setTypeFilter(value)}
                aria-pressed={typeFilter === value}
                className={`min-h-9 px-3.5 rounded-full text-xs font-semibold border transition-all ${
                  typeFilter === value
                    ? 'bg-purple-600/30 border-purple-500/60 text-purple-200'
                    : 'bg-slate-800/60 border-slate-700 text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {dataStatus.messages === 'loading' && messages.length === 0 ? (
        <ListSkeleton rows={2} />
      ) : dataStatus.messages === 'error' && messages.length === 0 ? (
        <ListError onRetry={() => fetchMessages().catch(() => {})} />
      ) : messages.length === 0 ? (
        <div className="col-span-2 text-center py-16 text-slate-500 text-sm">
          <Mic className="w-10 h-10 mx-auto mb-3 text-slate-600" />
          <p>点右上角的 +，留下第一封留声</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="col-span-2 text-center py-16 text-slate-500 text-sm">
          <Search className="w-10 h-10 mx-auto mb-3 text-slate-600" />
          <p>没有找到匹配的留声</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {visible.map((msg) => {
            const ti = TYPE_INFO[msg.type]
            const tc = TYPE_CLASSES[ti.color]
            const Icon = ti.icon
            const mediaTypeText = msg.type === 'audio' ? '语音留言' : msg.type === 'video' ? '视频留言' : '纯文字'
            return (
              <div
                key={msg.id}
                onClick={() => setModal({ type: 'detail', msg })}
                className="glass-card p-4 rounded-3xl aspect-square flex flex-col justify-between shadow-sm border border-slate-800 hover:border-purple-500/40 transition-all relative group cursor-pointer active:scale-[0.97]"
              >
                <button
                  onClick={(event) => { event.stopPropagation(); handleDelete(msg.id) }}
                  aria-label="删除留声舱"
                  className="absolute top-2 right-2 p-1.5 text-slate-400 hover:text-red-400 opacity-70 transition-opacity z-10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 bg-slate-900 rounded-xl flex items-center justify-center text-slate-400 border border-slate-800">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className={`text-[9px] px-2 py-0.5 rounded-full border ${tc.badge}`}>
                    {mediaTypeText}
                  </span>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">致：{msg.recipient}</p>
                  <p className="text-[9px] text-slate-500 truncate mb-1">📬 {msg.contact || '无联系方式'}</p>
                  <h4 className="text-xs font-bold text-slate-200 leading-tight truncate mb-1">{msg.title}</h4>
                  <span className="text-[9px] text-purple-400 font-semibold block">{sendLabel(msg)}</span>
                  {msg.type === 'audio' && msg.has_file && (
                    <InlineAudioButton messageId={msg.id} />
                  )}
                  {msg.type === 'video' && msg.has_file && (
                    <button
                      onClick={(event) => { event.stopPropagation(); setModal({ type: 'detail', msg }) }}
                      className="mt-2 w-full py-1.5 bg-red-600/20 hover:bg-red-600/40 text-red-300 text-[10px] rounded-lg flex items-center justify-center gap-1 transition-all border border-red-500/20"
                    >
                      <Play className="w-3 h-3" />
                      <span>播放视频</span>
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {messagesHasMore && (
        <button
          onClick={handleLoadMore}
          disabled={loadingMore}
          className="w-full min-h-11 rounded-2xl bg-slate-800/60 text-slate-300 text-xs font-bold active:scale-95 transition-all disabled:opacity-50"
        >
          {loadingMore ? '加载中…' : `加载更早的留声（还有 ${remaining} 封）`}
        </button>
      )}

      {modal?.type === 'add' && (
        <AddMessageModal onClose={() => setModal(null)} />
      )}
      {modal?.type === 'detail' && (
        <MessageDetailModal
          msg={modal.msg}
          onClose={() => setModal(null)}
          onDelete={handleDelete}
          onEdit={() => setModal({ type: 'edit', msg: modal.msg })}
        />
      )}
      {modal?.type === 'edit' && (
        <EditMessageModal
          msg={modal.msg}
          onClose={() => setModal(null)}
          onDone={(updated) => setModal({ type: 'detail', msg: updated })}
        />
      )}
    </section>
  )
}

function InlineAudioButton({ messageId }) {
  const { showToast } = useStore()
  const [status, setStatus] = useState('idle')
  const audioRef = useRef(null)
  const urlRef = useRef('')

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.onended = null
        audioRef.current.onerror = null
        audioRef.current.pause()
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    }
  }, [])

  const toggle = async (event) => {
    event.stopPropagation()
    if (status === 'playing') {
      audioRef.current?.pause()
      setStatus('idle')
      return
    }
    if (status === 'loading') return
    setStatus('loading')
    try {
      const blob = await fetchDecryptedMessageBlob(messageId)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = URL.createObjectURL(blob)
      const audio = new Audio(urlRef.current)
      audioRef.current = audio
      audio.onended = () => setStatus('idle')
      audio.onerror = () => setStatus('idle')
      audio.play().catch(() => {
        setStatus('idle')
        showToast('播放失败，请打开详情重试', 'error')
      })
      setStatus('playing')
    } catch (err) {
      setStatus('idle')
      showToast('录音解密失败', 'error')
    }
  }

  return (
    <button
      onClick={toggle}
      className="mt-2 w-full py-1.5 bg-purple-600/20 hover:bg-purple-600/40 text-purple-300 text-[10px] rounded-lg flex items-center justify-center gap-1 transition-all border border-purple-500/20"
    >
      {status === 'playing' ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
      <span>{status === 'loading' ? '解密中…' : status === 'playing' ? '暂停播放' : '播放录音'}</span>
    </button>
  )
}

const EMPTY_MESSAGE_FORM = { type: 'text', title: '', content: '', recipient: '', contact: '', send_type: 'death_immediate', send_time: '' }
const DRAFT_FIELDS = ['type', 'title', 'content', 'recipient', 'contact', 'send_type', 'send_time']

// 写到一半的信存在本机，误关弹窗或被打断后再次打开可以接着写。
function loadMessageDraft(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null')
    if (saved && [saved.title, saved.content, saved.recipient, saved.contact].some((v) => String(v || '').trim())) {
      const form = { ...EMPTY_MESSAGE_FORM }
      DRAFT_FIELDS.forEach((k) => { if (saved[k] !== undefined && saved[k] !== null) form[k] = saved[k] })
      return { form, restored: true }
    }
  } catch { /* 损坏的草稿直接忽略 */ }
  return { form: EMPTY_MESSAGE_FORM, restored: false }
}

function AddMessageModal({ onClose }) {
  const { user, addMessage, showToast } = useStore()
  const draftKey = `draft:message:${user?.id || 'anon'}`
  const [initial] = useState(() => loadMessageDraft(draftKey))
  const [form, setForm] = useState(initial.form)
  const [draftRestored, setDraftRestored] = useState(initial.restored)
  const [loading, setLoading] = useState(false)
  const [mediaBlob, setMediaBlob] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [errors, setErrors] = useState({})
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const previewRef = useRef('')
  const titleRef = useRef()
  const fallbackRef = useRef(null)
  const fallbackFileRef = useRef(null)
  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    if (errors[k]) setErrors((current) => ({ ...current, [k]: '' }))
  }

  useEffect(() => {
    try {
      const hasText = [form.title, form.content, form.recipient, form.contact].some((v) => String(v || '').trim())
      if (hasText) {
        const draft = {}
        DRAFT_FIELDS.forEach((k) => { draft[k] = form[k] })
        localStorage.setItem(draftKey, JSON.stringify(draft))
      } else {
        localStorage.removeItem(draftKey)
      }
    } catch { /* 存储不可用时跳过草稿 */ }
  }, [form, draftKey])

  const discardDraft = () => {
    setForm({ ...EMPTY_MESSAGE_FORM })
    try { localStorage.removeItem(draftKey) } catch { /* noop */ }
    setDraftRestored(false)
  }

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    clearInterval(timerRef.current)
  }

  const resetMedia = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    recorderRef.current = null
    stopStream()
    setRecording(false)
    setSeconds(0)
    setMediaBlob(null)
    setPreviewUrl('')
    fallbackFileRef.current = null
    setErrors((current) => (current.media ? { ...current, media: '' } : current))
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current)
      previewRef.current = ''
    }
  }

  const handleClose = () => {
    resetMedia()
    onClose()
  }

  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    stopStream()
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrors((current) => ({ ...current, media: '当前环境不支持录音，请用手机 App 或新版浏览器' }))
      return
    }
    resetMedia()
    try {
      const constraints = form.type === 'video'
        ? { audio: true, video: { facingMode: 'user' } }
        : { audio: true }
      const stream = await openMediaStream(constraints)
      streamRef.current = stream
      const candidates = form.type === 'video'
        ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) || ''
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        const type = recorder.mimeType || (form.type === 'video' ? 'video/webm' : 'audio/webm')
        const blob = new Blob(chunksRef.current, { type })
        setMediaBlob(blob)
        if (previewRef.current) URL.revokeObjectURL(previewRef.current)
        previewRef.current = URL.createObjectURL(blob)
        setPreviewUrl(previewRef.current)
        stopStream()
        setRecording(false)
      }
      recorder.start()
      recorderRef.current = recorder
      setRecording(true)
      setSeconds(0)
      timerRef.current = setInterval(() => setSeconds((value) => value + 1), 1000)
    } catch (err) {
      resetMedia()
      setErrors((current) => ({
        ...current,
        media: describeMediaError(err, form.type === 'video' ? 'video' : 'audio')
      }))
    }
  }

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const discardRecording = () => {
    resetMedia()
  }

  const handleFallbackFile = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    resetMedia()
    fallbackFileRef.current = file
    setMediaBlob(file)
    const url = URL.createObjectURL(file)
    previewRef.current = url
    setPreviewUrl(url)
    const probe = document.createElement(form.type === 'video' ? 'video' : 'audio')
    probe.preload = 'metadata'
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration)) setSeconds(Math.round(probe.duration))
    }
    probe.src = url
  }

  const submit = async () => {
    const next = {}
    if (!form.title.trim()) next.title = '给这封信起个标题'
    if (!form.recipient.trim()) next.recipient = '写清楚要送给谁'
    if (form.type === 'text' && !form.content.trim()) next.content = '信的内容还没写'
    if (form.type !== 'text' && !mediaBlob) {
      next.media = form.type === 'audio' ? '先录一段声音，再创建' : '先录一段视频，再创建'
    }
    if (form.send_type !== 'death_immediate' && !form.send_time) next.send_time = '选一个送达时间'
    if (Object.keys(next).length) {
      setErrors(next)
      titleRef.current?.focus()
      return
    }
    setLoading(true)
    try {
      const content = form.type === 'text'
        ? form.content
        : form.type === 'audio'
          ? (seconds > 0 ? `[语音留声] 时长 ${seconds} 秒` : '[语音留声]')
          : '[视频留声]'
      const extFromType = (mime = '') => {
        const sub = mime.split('/')[1]?.split(';')[0] || ''
        return ({ 'x-m4a': 'm4a', quicktime: 'mov', '3gpp': '3gp', mpeg: 'mp3', 'x-wav': 'wav' })[sub] || sub || 'webm'
      }
      const file = fallbackFileRef.current || (mediaBlob
        ? new File([mediaBlob], `${form.type}_${Date.now()}.${extFromType(mediaBlob.type)}`, {
            type: mediaBlob.type || (form.type === 'video' ? 'video/webm' : 'audio/webm')
          })
        : null)
      await addMessage({ ...form, content, file })
      try { localStorage.removeItem(draftKey) } catch { /* noop */ }
      showToast('留声舱已创建', 'success')
      handleClose()
    } catch (e) { setErrors((current) => ({ ...current, submit: String(e) })) }
    finally { setLoading(false) }
  }

  return (
    <Modal onClose={handleClose}>
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white">新建留声舱</h3>
        {draftRestored && (
          <div className="flex items-center justify-between rounded-xl bg-amber-950/30 border border-amber-800/30 px-3 py-2">
            <p className="text-[11px] text-amber-200">已恢复上次没写完的草稿</p>
            <button onClick={discardDraft} className="min-h-9 px-2 text-[11px] font-semibold text-amber-300 underline underline-offset-2">清空</button>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(TYPE_INFO).map(([v, { label, icon: Icon, color }]) => {
            const tc = TYPE_CLASSES[color]
            return (
              <button key={v} onClick={() => {
                if (v !== form.type) {
                  resetMedia()
                  setErrors((current) => ({ ...current, content: '', media: '' }))
                }
                set('type', v)
              }}
                className={`p-3 rounded-2xl border text-center transition-all
                  ${form.type === v ? tc.active : 'border-slate-800 glass-card'}`}>
                <Icon className={`w-5 h-5 mx-auto mb-1 ${form.type === v ? tc.activeIcon : 'text-slate-500'}`} size={20} />
                <p className={`text-[10px] font-semibold ${form.type === v ? tc.activeText : 'text-slate-500'}`}>{label}</p>
              </button>
            )
          })}
        </div>

        {form.type !== 'text' && (
          <div className="rounded-2xl border border-slate-700 bg-slate-900/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-200">
                  {form.type === 'audio' ? '录制语音留声' : '录制视频留声'}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {recording ? `正在录制 ${seconds} 秒` : mediaBlob ? `已录制 ${seconds} 秒` : '录制后可回听，再保存'}
                </p>
              </div>
              <button
                onClick={recording ? stopRecording : startRecording}
                className={`flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-bold active:scale-95 transition-all
                  ${recording ? 'bg-red-600 text-white' : 'bg-purple-600 text-white'}`}
              >
                {recording ? <Square size={13} /> : <Mic size={13} />}
                <span>{recording ? '停止' : mediaBlob ? '重录' : '开始'}</span>
              </button>
            </div>
            {previewUrl && (
              form.type === 'audio'
                ? <audio src={previewUrl} controls className="w-full" />
                : <video src={previewUrl} controls playsInline className="w-full rounded-xl max-h-48 bg-black" />
            )}
            {mediaBlob && !recording && (
              <button onClick={discardRecording} className="text-[10px] text-slate-400 hover:text-slate-200">
                删除本次录制
              </button>
            )}
            <button
              type="button"
              onClick={() => fallbackRef.current?.click()}
              className="inline-block py-1 text-xs font-semibold text-indigo-300 underline underline-offset-2"
            >
              {form.type === 'video' ? '打不开相机？改用系统相机录制' : '打不开麦克风？改用系统录音'}
            </button>
            <input
              ref={fallbackRef}
              type="file"
              hidden
              accept={form.type === 'video' ? 'video/*' : 'audio/*'}
              capture={form.type === 'video' ? 'user' : undefined}
              onChange={handleFallbackFile}
            />
            <FieldError>{errors.media}</FieldError>
          </div>
        )}

        <div>
          <label className="text-xs text-slate-400 font-medium mb-1.5 block">留声标题 *</label>
          <input ref={titleRef} value={form.title} onChange={e => set('title', e.target.value)} placeholder="给这封信起个标题"
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? 'err-msg-title' : undefined}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
          <FieldError id="err-msg-title">{errors.title}</FieldError>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <input value={form.recipient} onChange={e => set('recipient', e.target.value)} placeholder="收件人称呼 *"
              aria-label="收件人称呼"
              aria-invalid={!!errors.recipient}
              aria-describedby={errors.recipient ? 'err-msg-recipient' : undefined}
              className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
            <FieldError id="err-msg-recipient">{errors.recipient}</FieldError>
          </div>
          <input value={form.contact} onChange={e => set('contact', e.target.value)} placeholder="联系方式（可选）"
            aria-label="联系方式"
            className="w-full h-fit bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
        </div>
        <div>
          <textarea value={form.content} onChange={e => set('content', e.target.value)}
            placeholder={form.type === 'text' ? '信件内容 *' : '备注（可选）'} rows={form.type === 'text' ? 5 : 2}
            aria-invalid={!!errors.content}
            aria-describedby={errors.content ? 'err-msg-content' : undefined}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500 resize-none" />
          <FieldError id="err-msg-content">{errors.content}</FieldError>
        </div>
        <div className="bg-slate-900/60 rounded-2xl p-4 border border-slate-800 space-y-3">
          <p className="text-[10px] text-indigo-300 font-bold uppercase tracking-widest">送达方式</p>
          <select value={form.send_type} onChange={e => set('send_type', e.target.value)}
            className="w-full bg-slate-800 text-slate-200 text-xs rounded-xl px-4 py-3 outline-none">
            {SEND_TYPES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {form.send_type === 'fixed_date' && (
            <DatePicker value={form.send_time} onChange={(value) => { set('send_time', value) }} disablePast />
          )}
          {form.send_type === 'death_delay' && (
            <select value={form.send_time} onChange={e => set('send_time', e.target.value)}
              aria-invalid={!!errors.send_time}
              aria-describedby={errors.send_time ? 'err-msg-send-time' : undefined}
              className="w-full bg-slate-800 text-slate-200 text-xs rounded-xl px-4 py-3 outline-none">
              <option value="">请选择延后时长</option>
              {DELAY_OPTIONS.map(d => <option key={d} value={d}>确认后 {delayText(d)}</option>)}
            </select>
          )}
          <FieldError id="err-msg-send-time">{errors.send_time}</FieldError>
          <p className="text-[10px] leading-relaxed text-slate-500">
            安心送达：当你长期无法亲自确认时，由你指定的人完成确认后送出。当前版本只保存托付设置，不会自动发送。
          </p>
        </div>
        <FieldError className="mb-0">{errors.submit}</FieldError>
        <button onClick={submit} disabled={loading} 
          className="w-full py-3.5 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-2xl active:scale-95 transition-all disabled:opacity-50">
          {loading ? '保存中…' : '创建留声舱'}
        </button>
      </div>
    </Modal>
  )
}

function DecryptedMedia({ messageId, type }) {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState('loading')
  const [playError, setPlayError] = useState(false)

  useEffect(() => {
    let active = true
    let objectUrl = ''
    setStatus('loading')
    setUrl('')
    setPlayError(false)
    fetchDecryptedMessageBlob(messageId)
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
        setStatus('ready')
      })
      .catch(() => { if (active) setStatus('error') })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [messageId])

  if (status === 'loading') return <p className="text-xs text-slate-500">附件解密中…</p>
  if (status === 'error') return <p className="text-xs text-red-400">附件加载失败，请稍后重试</p>
  return (
    <div className="space-y-1.5">
      {type === 'video'
        ? <video src={url} controls playsInline onError={() => setPlayError(true)} className="w-full rounded-xl max-h-64 bg-black" />
        : <audio src={url} controls onError={() => setPlayError(true)} className="w-full" />}
      {playError && (
        <p className="text-[10px] text-amber-400 leading-relaxed">
          这个设备可能不支持该格式，直接播放失败时可以点「导出原文件」用系统播放器打开。
        </p>
      )}
    </div>
  )
}

function MessageDetailModal({ msg, onClose, onDelete, onEdit }) {
  const { showToast } = useStore()
  const ti = TYPE_INFO[msg.type]
  const tc = TYPE_CLASSES[ti.color]

  const handleExport = async () => {
    try {
      await downloadDecryptedMessageFile(msg.id, msg.file_name)
    } catch (err) {
      showToast('导出失败：' + err, 'error')
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center space-x-2">
          <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border ${tc.badge}`}>
            {ti.label}
          </span>
          <span className="text-xs text-slate-500">{new Date(msg.created_at).toLocaleDateString('zh-CN')}</span>
        </div>
        <h2 className="text-xl font-bold text-white">{msg.title}</h2>
        <div className="bg-slate-900/60 rounded-2xl p-4 border border-slate-800 space-y-2">
          <p className="text-[10px] text-slate-400 uppercase tracking-widest">收件人</p>
          <p className="text-sm font-semibold text-slate-200">{msg.recipient}</p>
          {msg.contact && <p className="text-xs text-slate-500">{msg.contact}</p>}
        </div>
        <div className="bg-slate-900/60 rounded-2xl p-4 border border-slate-800 space-y-2">
          <p className="text-[10px] text-indigo-300 uppercase tracking-widest">送达方式</p>
          <p className="text-sm text-slate-200">{sendLabel(msg)}</p>
          <p className="text-[10px] leading-relaxed text-slate-500">
            当前版本只保存托付设置，不会自动发送。收件人和内容都在你的设备上加密，只有你本人登录后能看到。随时可以编辑或删除。
          </p>
        </div>
        {msg.type !== 'text' && (
          <div className="bg-slate-900/60 rounded-2xl p-4 border border-slate-800 space-y-2">
            <p className="text-[10px] text-slate-400 uppercase tracking-widest">
              {msg.type === 'audio' ? '原声回放' : '视频回放'}
            </p>
            {msg.has_file
              ? <DecryptedMedia messageId={msg.id} type={msg.type} />
              : <p className="text-xs text-red-400">该留声没有附件</p>}
            {msg.has_file && (
              <button onClick={handleExport}
                className="flex items-center space-x-1.5 text-xs text-indigo-400 hover:text-indigo-300 active:scale-95 transition-all">
                <Download size={13} /><span>导出原文件</span>
              </button>
            )}
          </div>
        )}
        <div className="bg-slate-900/60 rounded-2xl p-4 border border-slate-800 space-y-2">
          <p className="text-[10px] text-slate-400 uppercase tracking-widest">内容</p>
          <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap max-h-52 overflow-y-auto no-scrollbar">{msg.content}</p>
        </div>
        <div className="flex space-x-3">
          <button onClick={onEdit} className="flex-1 py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-2xl active:scale-95 transition-all flex items-center justify-center space-x-2 text-sm">
            <Edit3 size={15} /><span>编辑</span>
          </button>
          <button onClick={() => onDelete(msg.id)} className="py-3.5 px-5 bg-red-950/20 border border-red-900/20 text-red-400 font-bold rounded-2xl active:scale-95 transition-all flex items-center justify-center space-x-2 text-sm">
            <Trash2 size={15} /><span>删除</span>
          </button>
        </div>
      </div>
    </Modal>
  )
}

function EditMessageModal({ msg, onClose, onDone }) {
  const { updateMessage, showToast } = useStore()
  const [form, setForm] = useState({
    title: msg.title, content: msg.content, recipient: msg.recipient,
    contact: msg.contact || '', send_type: msg.send_type, send_time: msg.send_time || ''
  })
  const [loading, setLoading] = useState(false)
  const [newBlob, setNewBlob] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [recording, setRecording] = useState(false)
  const [errors, setErrors] = useState({})
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const previewRef = useRef('')
  const titleRef = useRef()
  const fallbackRef = useRef(null)
  const fallbackFileRef = useRef(null)
  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    if (errors[k]) setErrors((current) => ({ ...current, [k]: '' }))
  }

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }

  const resetNewRecording = () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    recorderRef.current = null
    stopStream()
    setRecording(false)
    setNewBlob(null)
    setPreviewUrl('')
    fallbackFileRef.current = null
    setErrors((current) => (current.media ? { ...current, media: '' } : current))
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current)
      previewRef.current = ''
    }
  }

  useEffect(() => () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    stopStream()
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrors((current) => ({ ...current, media: '当前环境不支持录音，请用手机 App 或新版浏览器' }))
      return
    }
    resetNewRecording()
    try {
      const constraints = msg.type === 'video'
        ? { audio: true, video: { facingMode: 'user' } }
        : { audio: true }
      const stream = await openMediaStream(constraints)
      streamRef.current = stream
      const candidates = msg.type === 'video'
        ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) || ''
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunksRef.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        resetNewRecording()
        setErrors((current) => ({ ...current, media: '录制被系统中断了，请再点「开始」重试' }))
      }
      recorder.onstop = () => {
        const type = recorder.mimeType || (msg.type === 'video' ? 'video/webm' : 'audio/webm')
        const blob = new Blob(chunksRef.current, { type })
        setNewBlob(blob)
        if (previewRef.current) URL.revokeObjectURL(previewRef.current)
        previewRef.current = URL.createObjectURL(blob)
        setPreviewUrl(previewRef.current)
        stopStream()
        setRecording(false)
      }
      recorder.start()
      recorderRef.current = recorder
      setRecording(true)
    } catch (err) {
      resetNewRecording()
      setErrors((current) => ({
        ...current,
        media: describeMediaError(err, msg.type === 'video' ? 'video' : 'audio')
      }))
    }
  }

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const handleFallbackFile = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    resetNewRecording()
    fallbackFileRef.current = file
    setNewBlob(file)
    const url = URL.createObjectURL(file)
    previewRef.current = url
    setPreviewUrl(url)
  }

  const submit = async () => {
    const next = {}
    if (!form.title.trim()) next.title = '给这封信起个标题'
    if (!form.recipient.trim()) next.recipient = '写清楚要送给谁'
    if (!form.content.trim()) next.content = '内容还没有写'
    if (Object.keys(next).length) {
      setErrors(next)
      titleRef.current?.focus()
      return
    }
    setLoading(true)
    try {
      const extFromType = (mime = '') => {
        const sub = mime.split('/')[1]?.split(';')[0] || ''
        return ({ 'x-m4a': 'm4a', quicktime: 'mov', '3gpp': '3gp', mpeg: 'mp3', 'x-wav': 'wav' })[sub] || sub || 'webm'
      }
      const file = fallbackFileRef.current || (newBlob
        ? new File([newBlob], `${msg.type}_${Date.now()}.${extFromType(newBlob.type)}`, {
            type: newBlob.type || (msg.type === 'video' ? 'video/webm' : 'audio/webm')
          })
        : null)
      const updated = await updateMessage(msg.id, { ...form, file })
      showToast(file ? '留声舱已更新，新录音已保存' : '留声舱已更新', 'success')
      onDone(updated)
    } catch (e) { setErrors((current) => ({ ...current, submit: String(e) })) }
    finally { setLoading(false) }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white">编辑留声舱</h3>
        <div>
          <label className="text-xs text-slate-400 font-medium mb-1.5 block">留声标题 *</label>
          <input ref={titleRef} value={form.title} onChange={e => set('title', e.target.value)} placeholder="标题"
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? 'err-edit-title' : undefined}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
          <FieldError id="err-edit-title">{errors.title}</FieldError>
        </div>
        {msg.type !== 'text' && (
          <div className="rounded-2xl border border-slate-700 bg-slate-900/60 p-4 space-y-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-200">原录音</p>
              {msg.has_file
                ? <DecryptedMedia messageId={msg.id} type={msg.type} />
                : <p className="text-xs text-red-400">原附件缺失</p>}
            </div>
            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-200">重新录制</p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {newBlob ? '保存后替换原录音' : '不重录则保留原录音'}
                  </p>
                </div>
                <button
                  onClick={recording ? stopRecording : startRecording}
                  className={`flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-bold active:scale-95 transition-all
                    ${recording ? 'bg-red-600 text-white' : 'bg-purple-600 text-white'}`}
                >
                  {recording ? <Square size={13} /> : <Mic size={13} />}
                  <span>{recording ? '停止' : newBlob ? '重录' : '开始'}</span>
                </button>
              </div>
              {previewUrl && (
                msg.type === 'audio'
                  ? <audio src={previewUrl} controls className="w-full" />
                  : <video src={previewUrl} controls playsInline className="w-full rounded-xl max-h-48 bg-black" />
              )}
              {newBlob && !recording && (
                <button onClick={resetNewRecording} className="text-[10px] text-slate-400 hover:text-slate-200">
                  放弃新录音，保留原录音
                </button>
              )}
              <button
                type="button"
                onClick={() => fallbackRef.current?.click()}
                className="inline-block py-1 text-xs font-semibold text-indigo-300 underline underline-offset-2"
              >
                {msg.type === 'video' ? '打不开相机？改用系统相机录制' : '打不开麦克风？改用系统录音'}
              </button>
              <input
                ref={fallbackRef}
                type="file"
                hidden
                accept={msg.type === 'video' ? 'video/*' : 'audio/*'}
                capture={msg.type === 'video' ? 'user' : undefined}
                onChange={handleFallbackFile}
              />
              <FieldError>{errors.media}</FieldError>
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <input value={form.recipient} onChange={e => set('recipient', e.target.value)} placeholder="收件人"
              aria-label="收件人称呼"
              aria-invalid={!!errors.recipient}
              aria-describedby={errors.recipient ? 'err-edit-recipient' : undefined}
              className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
            <FieldError id="err-edit-recipient">{errors.recipient}</FieldError>
          </div>
          <input value={form.contact} onChange={e => set('contact', e.target.value)} placeholder="联系方式（可选）"
            aria-label="联系方式"
            className="w-full h-fit bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
        </div>
        <div>
          <textarea value={form.content} onChange={e => set('content', e.target.value)} rows={5}
            aria-label="内容"
            aria-invalid={!!errors.content}
            aria-describedby={errors.content ? 'err-edit-content' : undefined}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500 resize-none" />
          <FieldError id="err-edit-content">{errors.content}</FieldError>
        </div>
        <div className="bg-slate-900/60 rounded-2xl p-4 border border-slate-800 space-y-3">
          <p className="text-[10px] text-indigo-300 font-bold uppercase tracking-widest">送达方式</p>
          <select value={form.send_type} onChange={e => set('send_type', e.target.value)}
            className="w-full bg-slate-800 text-slate-200 text-xs rounded-xl px-4 py-3 outline-none">
            {SEND_TYPES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {form.send_type === 'fixed_date' && (
            <DatePicker value={form.send_time} onChange={(value) => set('send_time', value)} disablePast />
          )}
          {form.send_type === 'death_delay' && (
            <select value={form.send_time} onChange={e => set('send_time', e.target.value)}
              className="w-full bg-slate-800 text-slate-200 text-xs rounded-xl px-4 py-3 outline-none">
              {DELAY_OPTIONS.map(d => <option key={d} value={d}>确认后 {delayText(d)}</option>)}
            </select>
          )}
          <p className="text-[10px] leading-relaxed text-slate-500">
            安心送达：当你长期无法亲自确认时，由你指定的人完成确认后送出。当前版本只保存托付设置，不会自动发送。
          </p>
        </div>
        <FieldError className="mb-0">{errors.submit}</FieldError>
        <div className="flex space-x-3">
          <button onClick={submit} disabled={loading} className="flex-1 py-3.5 bg-purple-600 text-white font-bold rounded-2xl active:scale-95 transition-all disabled:opacity-50 text-sm">
            {loading ? '保存中…' : '保存修改'}
          </button>
          <button onClick={onClose} className="py-3.5 px-5 glass-card border border-slate-700 text-slate-300 font-bold rounded-2xl active:scale-95 transition-all text-sm">取消</button>
        </div>
      </div>
    </Modal>
  )
}
