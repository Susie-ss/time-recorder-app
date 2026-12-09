import React, { useState, useEffect, useRef } from 'react'
import { useStore } from '../store'
import Modal from '../components/Modal'
import FieldError from '../components/FieldError'
import { getAIResponse } from '../lib/ai'
import { generateReply, requestPhotoAnimation } from '../lib/aiChat'
import { getModelSettings, effectiveProvider, hasCustomChat, hasAnimation } from '../lib/modelSettings'
import { fetchDecryptedBlob, fetchDecryptedChatBlob } from '../lib/crypto'
import { compressImageFile } from '../lib/image'
import { describeMediaError, openMediaStream } from '../lib/media'
import { ttsSpeak, ttsStop } from '../lib/tts'
import { useBackHandler } from '../lib/backStack'
import { ListSkeleton, ListError } from '../components/ListState'
import {
  Trash2, Send, Mic, Square, Play, Pause, Volume2, Sparkles, User, Database,
  Smartphone, Glasses, Smile, UserRound, Image as ImageIcon, Music, Video,
  Upload, Link2, X
} from 'lucide-react'

function fileKind(file) {
  if (!file) return null
  if (file.type?.startsWith('image/')) return 'photo'
  if (file.type?.startsWith('audio/')) return 'audio'
  if (file.type?.startsWith('video/')) return 'video'
  return null
}

function formatSize(bytes) {
  const size = Number(bytes) || 0
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(size / 1024))} KB`
}

function useDecryptedUrl(material) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let objectUrl = ''
    setUrl('')
    if (!material) return undefined
    fetchDecryptedBlob(material.file_url, material.file_name)
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => {})
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [material?.id, material?.file_url])
  return url
}

function RelativeAvatar({ rel, size = 'w-12 h-12', iconSize = 'w-6 h-6' }) {
  const photo = (rel.materials || []).find((material) => material.kind === 'photo')
  const url = useDecryptedUrl(photo)
  if (url) {
    return (
      <div className={`${size} rounded-full overflow-hidden border border-slate-700 shrink-0 bg-slate-900`}>
        <img src={url} alt="" className="w-full h-full object-cover" />
      </div>
    )
  }
  return (
    <div className={`${size} rounded-full bg-indigo-900/50 border border-slate-700 flex items-center justify-center text-indigo-400 shrink-0`}>
      <User className={iconSize} />
    </div>
  )
}

function KindIcon({ kind }) {
  if (kind === 'photo') return <ImageIcon className="w-4 h-4 text-emerald-400" />
  if (kind === 'audio') return <Music className="w-4 h-4 text-amber-400" />
  return <Video className="w-4 h-4 text-blue-400" />
}

function kindLabel(kind) {
  if (kind === 'photo') return '照片'
  if (kind === 'audio') return '声音'
  return '影像'
}

export default function RelativesPage() {
  const { relatives, deleteRelative, showToast, dataStatus, fetchRelatives } = useStore()
  const [modal, setModal] = useState(null) // null | 'add' | { type:'chat'|'materials', relId }
  const [demo, setDemo] = useState(null) // null | { type:'hologram'|'vr', relId }

  const handleDelete = async (id) => {
    if (!confirm('删除后，聊天记录和素材也会一起清掉。确定吗？')) return
    try {
      await deleteRelative(id)
      showToast('已删除', 'success')
    } catch (e) { showToast(e, 'error') }
  }

  const modalRel = modal && modal !== 'add' ? relatives.find((rel) => rel.id === modal.relId) : null
  const demoRel = demo ? relatives.find((rel) => rel.id === demo.relId) : null

  return (
    <section className="py-4 space-y-6">
      <div className="flex justify-between items-end mb-2">
        <h2 className="text-2xl font-bold text-slate-100">陪伴</h2>
        <button
          onClick={() => setModal('add')}
          className="min-h-11 px-4 bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white rounded-lg transition-all active:scale-95"
        >
          添加
        </button>
      </div>

      {dataStatus.relatives === 'loading' && relatives.length === 0 ? (
        <ListSkeleton rows={2} />
      ) : dataStatus.relatives === 'error' && relatives.length === 0 ? (
        <ListError onRetry={() => fetchRelatives().catch(() => {})} />
      ) : relatives.length === 0 ? (
        <div className="text-center py-16 text-slate-500 text-sm">
          <Sparkles className="w-10 h-10 mx-auto mb-3 text-slate-600" />
          <p>添加一位想念的人，和 TA 说说话</p>
        </div>
      ) : (
        <div className="space-y-4">
          {relatives.map((rel) => {
            const materials = rel.materials || []
            const counts = materials.reduce((acc, material) => {
              acc[material.kind] = (acc[material.kind] || 0) + 1
              return acc
            }, {})
            const summary = [
              counts.photo ? `照片 ${counts.photo}` : '',
              counts.audio ? `声音 ${counts.audio}` : '',
              counts.video ? `影像 ${counts.video}` : ''
            ].filter(Boolean).join(' · ')

            return (
              <div key={rel.id} className="glass-card p-5 rounded-3xl border border-slate-800 space-y-4 relative group">
                <button
                  onClick={() => handleDelete(rel.id)}
                  aria-label="删除"
                  className="absolute top-2 right-2 w-9 h-9 flex items-center justify-center text-slate-600 hover:text-red-400 opacity-60 transition-opacity z-10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3 min-w-0">
                    <RelativeAvatar rel={rel} />
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-200 truncate">
                        {rel.name} <span className="text-xs font-normal text-slate-400">({rel.relation})</span>
                      </h3>
                      <p className="text-xs text-indigo-400">可以聊聊天</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setModal({ type: 'chat', relId: rel.id })}
                    className="min-h-11 px-4 bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white rounded-xl transition-all active:scale-95 shrink-0 ml-2"
                  >
                    说说话
                  </button>
                </div>

                <div className="p-3 bg-slate-900/50 rounded-2xl border border-slate-800/80 text-[10px] text-slate-400 space-y-1">
                  <div className="flex items-center space-x-1.5 text-indigo-300 font-semibold">
                    <Database className="w-3.5 h-3.5" />
                    <span>关于 TA 的记忆</span>
                  </div>
                  <p className="truncate">
                    {rel.memories?.length > 0
                      ? `已记录：${rel.memories.join('，')}`
                      : `性格：${rel.personality}`}
                  </p>
                  {summary && <p className="text-slate-500">素材：{summary}</p>}
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2">
                  <button
                    onClick={() => setModal({ type: 'materials', relId: rel.id })}
                    className="min-h-11 py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl flex items-center justify-center space-x-1.5 text-[11px] font-semibold text-slate-200 border border-slate-700/50 active:scale-95 transition-all"
                  >
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    <span>资料</span>
                  </button>
                  <button
                    onClick={() => setDemo({ type: 'hologram', relId: rel.id })}
                    className="min-h-11 py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl flex items-center justify-center space-x-1.5 text-[11px] font-semibold text-slate-200 border border-slate-700/50 active:scale-95 transition-all"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-blue-400" />
                    <span>全息</span>
                  </button>
                  <button
                    onClick={() => setDemo({ type: 'vr', relId: rel.id })}
                    className="min-h-11 py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl flex items-center justify-center space-x-1.5 text-[11px] font-semibold text-slate-200 border border-slate-700/50 active:scale-95 transition-all"
                  >
                    <Glasses className="w-3.5 h-3.5 text-purple-400" />
                    <span>VR</span>
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {demoRel && demo?.type === 'hologram' && <HologramDemo rel={demoRel} onClose={() => setDemo(null)} />}
      {demoRel && demo?.type === 'vr' && <VRDemo rel={demoRel} onClose={() => setDemo(null)} />}
      {modal === 'add' && <AddRelativeModal onClose={() => setModal(null)} />}
      {modalRel && modal?.type === 'chat' && <ChatModal rel={modalRel} onClose={() => setModal(null)} />}
      {modalRel && modal?.type === 'materials' && <MaterialsModal rel={modalRel} onClose={() => setModal(null)} />}
    </section>
  )
}

function HologramDemo({ rel, onClose }) {
  useBackHandler(onClose)
  const photo = (rel.materials || []).find((material) => material.kind === 'photo')
  const url = useDecryptedUrl(photo)

  return (
    <div id="hologram-screen" className="fixed inset-0 bg-black z-50 flex flex-col items-center justify-center overflow-hidden">
      <button
        onClick={onClose}
        className="absolute top-6 left-6 min-h-11 px-5 bg-slate-800/80 text-slate-200 rounded-full text-xs font-semibold z-50 border border-slate-700 active:scale-95 transition-transform"
      >
        退出投影
      </button>
      <div id="hologram-name-display" className="text-2xl font-bold text-blue-300 mb-6">
        全息预览：{rel.name} ({rel.relation})
      </div>
      <div className="relative w-[300px] h-[300px] flex items-center justify-center">
        <div className="absolute inset-0 rounded-full border border-blue-500/20 animate-pulse" />
        <div className="absolute inset-6 rounded-full border border-blue-500/10" />
        {url ? (
          <img src={url} alt="" className="w-56 h-56 rounded-full object-cover photo-breathe border border-blue-500/30" />
        ) : (
          <Smile className="w-24 h-24 text-blue-300 glow-avatar" />
        )}
      </div>
      <p className="mt-8 text-[10px] text-blue-400/60 text-center px-10 leading-relaxed">
        {url
          ? '照片会轻微动起来。真正对口型、说话需要配置支持视频生成的自定义模型。'
          : '还没有照片。在「资料」里上传一张，就能在这里看到 TA 的样子。'}
      </p>
    </div>
  )
}

function VRDemo({ rel, onClose }) {
  useBackHandler(onClose)
  const photo = (rel.materials || []).find((material) => material.kind === 'photo')
  const url = useDecryptedUrl(photo)

  return (
    <div id="vr-screen" className="fixed inset-0 bg-black z-50 flex items-center justify-center">
      <button
        onClick={onClose}
        className="absolute top-6 left-6 min-h-11 px-5 bg-slate-800 text-slate-200 rounded-full text-xs font-semibold z-50 active:scale-95 transition-transform"
      >
        返回
      </button>
      <div className="w-full h-full flex">
        {[0, 1].map((side) => (
          <div
            key={side}
            className={`w-1/2 h-full flex flex-col items-center justify-center px-4 bg-slate-950 text-center ${side === 0 ? 'border-r border-slate-900' : ''}`}
          >
            <div className="w-24 h-24 rounded-full border border-blue-500/40 p-1 mb-4 flex items-center justify-center overflow-hidden">
              {url
                ? <img src={url} alt="" className="w-full h-full rounded-full object-cover photo-breathe" />
                : <UserRound className="w-16 h-16 text-blue-300 animate-pulse" />}
            </div>
            <h3 className="text-sm font-semibold text-blue-400">{rel.name} · 演示画面</h3>
            <p className="text-[10px] text-slate-500 mt-1">演示模式：手机分屏预览</p>
          </div>
        ))}
      </div>
    </div>
  )
}

function useExistingContent() {
  const { assets, messages, fetchAssets, fetchMessages } = useStore()
  useEffect(() => {
    fetchAssets().catch(() => {})
    fetchMessages().catch(() => {})
  }, [])

  const items = [
    ...(messages || []).filter((message) => message.has_file).map((message) => ({
      key: `message:${message.id}`,
      source: 'message',
      sourceId: message.id,
      label: message.title || '留声',
      detail: message.file_name || '',
      kind: message.type
    })),
    ...(assets || []).filter((asset) => asset.file_url).map((asset) => ({
      key: `asset:${asset.id}`,
      source: 'asset',
      sourceId: asset.id,
      label: asset.title || '资产',
      detail: asset.file_name || '',
      kind: 'file'
    }))
  ]
  return items.slice(0, 30)
}

function PickerList({ items, picked, onToggle }) {
  if (items.length === 0) {
    return <p className="text-[10px] text-slate-500 py-2">还没有可引用的带附件内容。</p>
  }
  return (
    <div className="max-h-44 overflow-y-auto no-scrollbar space-y-1 border border-slate-800 rounded-xl p-2">
      {items.map((item) => {
        const active = picked.some((pick) => pick.key === item.key)
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onToggle(item)}
            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left transition-all
              ${active ? 'bg-indigo-950/40 border border-indigo-700/50' : 'border border-transparent hover:bg-slate-800'}`}
          >
            <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${active ? 'bg-indigo-600 border-indigo-500 text-white' : 'border-slate-600'}`}>
              {active ? '✓' : ''}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] text-slate-200 truncate">{item.label}</span>
              <span className="block text-[9px] text-slate-500 truncate">{item.detail}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function AddRelativeModal({ onClose }) {
  const { addRelative, addRelativeMaterial, importRelativeMaterial, showToast } = useStore()
  const [form, setForm] = useState({ name: '', relation: '', personality: '', memories: '' })
  const [photoFile, setPhotoFile] = useState(null)
  const [refFiles, setRefFiles] = useState([])
  const [picked, setPicked] = useState([])
  const [showPicker, setShowPicker] = useState(false)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [previewUrl, setPhotoPreviewUrl] = useState('')
  const [errors, setErrors] = useState({})
  const nameRef = useRef()
  const existing = useExistingContent()
  const set = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: '' }))
  }
  const PERSONALITIES = ['温暖慈爱', '幽默风趣', '睿智稳重', '严肃认真']

  useEffect(() => {
    if (!photoFile) {
      setPhotoPreviewUrl('')
      return undefined
    }
    const url = URL.createObjectURL(photoFile)
    setPhotoPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile])

  const togglePick = (item) => {
    setPicked((current) => (
      current.some((pick) => pick.key === item.key)
        ? current.filter((pick) => pick.key !== item.key)
        : [...current, item]
    ))
  }

  const addRefFiles = (files) => {
    const accepted = []
    const rejected = []
    for (const file of files) {
      if (!fileKind(file)) { rejected.push(file.name); continue }
      accepted.push(file)
    }
    if (rejected.length) {
      setErrors((current) => ({ ...current, files: `这些文件不支持，只能传图片、音频或视频：${rejected.join('、')}` }))
    } else if (errors.files) {
      setErrors((current) => ({ ...current, files: '' }))
    }
    if (accepted.length) setRefFiles((current) => [...current, ...accepted])
  }

  const submit = async () => {
    const next = {}
    if (!form.name.trim()) next.name = '写一个称呼，比如“爸爸”'
    if (!form.relation.trim()) next.relation = '写清关系，比如“父亲”'
    if (!form.personality.trim()) next.personality = '点一个性格词，或自己写一句'
    if (Object.keys(next).length) {
      setErrors(next)
      nameRef.current?.focus()
      return
    }
    const personality = form.personality.trim()

    setLoading(true)
    let rel
    try {
      setProgress('创建中…')
      const memories = form.memories.split('\n').map((line) => line.trim()).filter(Boolean)
      rel = await addRelative({ name: form.name.trim(), relation: form.relation.trim(), personality, memories })
    } catch (e) {
      setErrors((current) => ({ ...current, submit: String(e) }))
      setLoading(false)
      return
    }

    const uploads = []
    if (photoFile) uploads.push({ kind: 'photo', file: photoFile })
    refFiles.forEach((file) => uploads.push({ kind: fileKind(file), file }))

    let failed = 0
    for (let index = 0; index < uploads.length; index += 1) {
      const item = uploads[index]
      setProgress(`上传素材 ${index + 1}/${uploads.length}…`)
      try {
        const file = item.kind === 'photo' ? await compressImageFile(item.file, 1024, 0.85) : item.file
        await addRelativeMaterial(rel.id, { kind: item.kind, file })
      } catch { failed += 1 }
    }
    for (const pick of picked) {
      setProgress('引用已有内容…')
      try { await importRelativeMaterial(rel.id, { source: pick.source, sourceId: pick.sourceId }) } catch { failed += 1 }
    }

    setLoading(false)
    if (failed) showToast(`已添加，有 ${failed} 项素材没传上去`, 'warning')
    else showToast('已添加', 'success')
    onClose()
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white">添加一位想念的人</h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <input ref={nameRef} value={form.name} onChange={(event) => set('name', event.target.value)} placeholder="称呼 *"
              aria-label="称呼"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'err-relative-name' : undefined}
              className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-amber-500" />
            <FieldError id="err-relative-name">{errors.name}</FieldError>
          </div>
          <div>
            <input value={form.relation} onChange={(event) => set('relation', event.target.value)} placeholder="关系（如：父亲、老友）*"
              aria-label="关系"
              aria-invalid={!!errors.relation}
              aria-describedby={errors.relation ? 'err-relative-relation' : undefined}
              className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-amber-500" />
            <FieldError id="err-relative-relation">{errors.relation}</FieldError>
          </div>
        </div>

        <div>
          <p className="text-xs text-slate-400 mb-2">性格特点 *</p>
          <div className="grid grid-cols-2 gap-2 mb-2">
            {PERSONALITIES.map((item) => (
              <button key={item} type="button" onClick={() => set('personality', item)}
                className={`py-2 rounded-xl text-xs font-semibold border transition-all
                  ${form.personality === item ? 'bg-amber-700/40 border-amber-600 text-amber-300' : 'glass-card border-slate-800 text-slate-400'}`}>
                {item}
              </button>
            ))}
          </div>
          <input value={form.personality} onChange={(event) => set('personality', event.target.value)}
            placeholder="也可以自己写，如：爱唠叨、总护着我、说话慢悠悠"
            aria-label="性格特点"
            aria-invalid={!!errors.personality}
            aria-describedby={errors.personality ? 'err-relative-personality' : undefined}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-amber-500" />
          <FieldError id="err-relative-personality">{errors.personality}</FieldError>
          <p className="text-[10px] text-slate-500 mt-1">点上面的词快速填入，之后还能改。</p>
        </div>

        <div>
          <p className="text-xs text-slate-400 mb-1.5">关于 TA 的记忆（每行一条）</p>
          <textarea value={form.memories} onChange={(event) => set('memories', event.target.value)}
            placeholder="例如：每年除夕都会包饺子&#10;喜欢喝茉莉花茶&#10;总说「身体是本钱」" rows={3}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-amber-500 resize-none" />
        </div>

        <div className="space-y-2">
          <p className="text-xs text-slate-400">照片与素材</p>
          <label className="flex items-center gap-2 px-4 py-3 bg-slate-800 rounded-xl text-xs text-slate-300 cursor-pointer active:scale-[0.99] transition-all">
            <ImageIcon className="w-4 h-4 text-emerald-400" />
            <span className="flex-1 truncate">{photoFile ? photoFile.name : '上传一张 TA 的照片（可选）'}</span>
            <input type="file" accept="image/*" className="hidden"
              onChange={(event) => setPhotoFile(event.target.files?.[0] || null)} />
          </label>
          {previewUrl && (
            <div className="flex items-center gap-2">
              <img src={previewUrl} alt="" className="w-12 h-12 rounded-xl object-cover border border-slate-700" />
              <button type="button" onClick={() => setPhotoFile(null)} className="text-[10px] text-slate-400 underline">移除照片</button>
            </div>
          )}
          <label className="flex items-center gap-2 px-4 py-3 bg-slate-800 rounded-xl text-xs text-slate-300 cursor-pointer active:scale-[0.99] transition-all">
            <Music className="w-4 h-4 text-amber-400" />
            <span className="flex-1 truncate">{refFiles.length ? `已选 ${refFiles.length} 个音频 / 视频 / 照片` : '上传声音、视频或照片（可选）'}</span>
            <input type="file" accept="image/*,audio/*,video/*" multiple className="hidden"
              onChange={(event) => { addRefFiles(Array.from(event.target.files || [])); event.target.value = '' }} />
          </label>
          {refFiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {refFiles.map((file, index) => (
                <span key={`${file.name}-${index}`} className="inline-flex items-center gap-1 text-[10px] text-slate-300 bg-slate-900 border border-slate-700 rounded-full px-2 py-1">
                  {file.name}
                  <button type="button" onClick={() => setRefFiles((current) => current.filter((_, i) => i !== index))}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <FieldError>{errors.files}</FieldError>

          <button type="button" onClick={() => setShowPicker((current) => !current)}
            className="flex items-center gap-1.5 text-[11px] text-indigo-400 hover:text-indigo-300">
            <Link2 className="w-3.5 h-3.5" />
            从留声舱或资产库引用
          </button>
          {showPicker && (
            <PickerList items={existing} picked={picked} onToggle={togglePick} />
          )}
        </div>

        <FieldError className="mb-0">{errors.submit}</FieldError>
        <button onClick={submit} disabled={loading}
          className="w-full py-3.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-2xl active:scale-95 transition-all disabled:opacity-50">
          {loading ? (progress || '添加中…') : '添加'}
        </button>
      </div>
    </Modal>
  )
}

function MaterialsModal({ rel, onClose }) {
  const { addRelativeMaterial, importRelativeMaterial, deleteRelativeMaterial, showToast } = useStore()
  const [busy, setBusy] = useState('')
  const [picked, setPicked] = useState([])
  const [showPicker, setShowPicker] = useState(false)
  const [preview, setPreview] = useState(null)
  const [animating, setAnimating] = useState(false)
  const [videoUrl, setVideoUrl] = useState('')
  const existing = useExistingContent()
  const materials = rel.materials || []
  const photo = materials.find((material) => material.kind === 'photo')

  const togglePick = (item) => {
    setPicked((current) => (
      current.some((pick) => pick.key === item.key)
        ? current.filter((pick) => pick.key !== item.key)
        : [...current, item]
    ))
  }

  const upload = async (file, kind) => {
    if (!file || !kind) return
    setBusy('上传中…')
    try {
      const target = kind === 'photo' ? await compressImageFile(file, 1024, 0.85) : file
      await addRelativeMaterial(rel.id, { kind, file: target })
      showToast('素材已保存', 'success')
    } catch (e) { showToast(e, 'error') }
    finally { setBusy('') }
  }

  const remove = async (material) => {
    if (!confirm('删除这份素材？')) return
    try { await deleteRelativeMaterial(rel.id, material.id) } catch (e) { showToast(e, 'error') }
  }

  const importPicked = async () => {
    if (picked.length === 0) return
    setBusy('引用中…')
    let failed = 0
    for (const pick of picked) {
      try { await importRelativeMaterial(rel.id, { source: pick.source, sourceId: pick.sourceId }) } catch { failed += 1 }
    }
    setPicked([])
    setBusy('')
    if (failed) showToast(`有 ${failed} 项没引用成功`, 'warning')
    else showToast('已引用', 'success')
  }

  const openPreview = async (material) => {
    try {
      const blob = await fetchDecryptedBlob(material.file_url, material.file_name)
      setPreview({ kind: material.kind, url: URL.createObjectURL(blob), name: material.file_name })
    } catch (e) { showToast(e, 'error') }
  }

  const generateAnimation = async () => {
    if (!hasAnimation()) {
      showToast('先在设置里配置自定义模型和照片动效接口', 'warning')
      return
    }
    if (!photo) { showToast('先上传一张 TA 的照片', 'warning'); return }
    setAnimating(true)
    try {
      const blob = await requestPhotoAnimation({ photoMaterial: photo })
      const type = blob.type?.startsWith('video/') ? blob.type : 'video/mp4'
      const ext = type === 'video/webm' ? 'webm' : 'mp4'
      const file = new File([blob], `dong-${Date.now()}.${ext}`, { type })
      await addRelativeMaterial(rel.id, { kind: 'video', file })
      setVideoUrl(URL.createObjectURL(blob))
      showToast('动态影像已生成，也存进了资料', 'success')
    } catch (e) { showToast('生成失败：' + e, 'error') }
    finally { setAnimating(false) }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-5">
        <h3 className="text-lg font-bold text-white">{rel.name} 的资料</h3>

        <div className="flex items-center gap-3">
          <RelativeAvatar rel={rel} size="w-16 h-16" iconSize="w-8 h-8" />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-400">
              {photo ? '照片会作为头像，也可以在全息预览里动起来。' : '上传一张照片，TA 就有了样子。'}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">素材在设备上加密后才上传。</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="py-2.5 bg-slate-800 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-200 cursor-pointer active:scale-95 transition-all">
            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />照片
            <input type="file" accept="image/*" className="hidden"
              onChange={(event) => { upload(event.target.files?.[0], 'photo'); event.target.value = '' }} />
          </label>
          <label className="py-2.5 bg-slate-800 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-200 cursor-pointer active:scale-95 transition-all">
            <Music className="w-3.5 h-3.5 text-amber-400" />声音
            <input type="file" accept="audio/*" className="hidden"
              onChange={(event) => { upload(event.target.files?.[0], 'audio'); event.target.value = '' }} />
          </label>
          <label className="py-2.5 bg-slate-800 rounded-xl flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-200 cursor-pointer active:scale-95 transition-all">
            <Video className="w-3.5 h-3.5 text-blue-400" />影像
            <input type="file" accept="video/*" className="hidden"
              onChange={(event) => { upload(event.target.files?.[0], 'video'); event.target.value = '' }} />
          </label>
        </div>

        <button type="button" onClick={() => setShowPicker((current) => !current)}
          className="flex items-center gap-1.5 text-[11px] text-indigo-400 hover:text-indigo-300">
          <Link2 className="w-3.5 h-3.5" />从留声舱或资产库引用
        </button>
        {showPicker && (
          <div className="space-y-2">
            <PickerList items={existing} picked={picked} onToggle={togglePick} />
            <button type="button" onClick={importPicked} disabled={picked.length === 0 || !!busy}
              className="w-full py-2 bg-indigo-600 text-white text-xs font-bold rounded-lg disabled:opacity-40">
              引用选中的 {picked.length} 项
            </button>
          </div>
        )}

        {busy && <p className="text-[11px] text-indigo-300">{busy}</p>}

        <div className="space-y-2">
          {materials.length === 0 && <p className="text-[11px] text-slate-500">还没有素材。</p>}
          {materials.map((material) => (
            <div key={material.id} className="flex items-center gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2">
              <KindIcon kind={material.kind} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-slate-200 truncate">{material.file_name || kindLabel(material.kind)}</p>
                <p className="text-[9px] text-slate-500">{kindLabel(material.kind)} · {formatSize(material.file_size)}</p>
              </div>
              <button type="button" onClick={() => openPreview(material)}
                className="text-[10px] text-indigo-400 px-2 py-1 rounded-lg bg-indigo-950/30">
                预览
              </button>
              <button type="button" onClick={() => remove(material)} aria-label="删除素材"
                className="text-slate-500 hover:text-red-400 p-1">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-800 pt-4 space-y-2">
          <p className="text-xs font-bold text-slate-300">让照片动起来</p>
          {hasAnimation() ? (
            <>
              <p className="text-[10px] text-slate-500">用你配置的动效模型生成一段短视频，会加密保存到资料里。</p>
              <button type="button" onClick={generateAnimation} disabled={animating}
                className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-bold rounded-xl disabled:opacity-50">
                {animating ? '生成中，可能要等一会儿…' : '生成动态影像'}
              </button>
            </>
          ) : (
            <p className="text-[10px] leading-relaxed text-slate-500">
              这一步需要收费的视频生成服务。在顶部「设置 → 陪伴模型」里配置自定义模型和动效接口后，这里会出现生成按钮。
            </p>
          )}
          {videoUrl && (
            <video src={videoUrl} controls autoPlay playsInline className="w-full rounded-xl bg-black max-h-64" />
          )}
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 bg-black/90 z-[60] flex flex-col items-center justify-center p-4" onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null) }}>
          <p className="text-xs text-slate-300 mb-3">{preview.name}</p>
          {preview.kind === 'video' ? (
            <video src={preview.url} controls autoPlay playsInline className="max-w-full max-h-[70vh] rounded-xl" onClick={(event) => event.stopPropagation()} />
          ) : preview.kind === 'audio' ? (
            <audio src={preview.url} controls autoPlay onClick={(event) => event.stopPropagation()} />
          ) : (
            <img src={preview.url} alt="" className="max-w-full max-h-[70vh] rounded-xl" onClick={(event) => event.stopPropagation()} />
          )}
          <button className="mt-4 px-4 py-2 bg-slate-800 text-slate-200 rounded-full text-xs" onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null) }}>关闭</button>
        </div>
      )}
    </Modal>
  )
}

function formatDuration(total) {
  const value = Math.max(0, Math.floor(total || 0))
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

function ChatVoiceBubble({ relativeId, message }) {
  const { showToast } = useStore()
  const [status, setStatus] = useState('idle')
  const audioRef = useRef(null)
  const urlRef = useRef('')
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (audioRef.current) {
        audioRef.current.onended = null
        audioRef.current.onerror = null
        audioRef.current.pause()
        audioRef.current = null
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = ''
    }
  }, [])

  const toggle = async () => {
    if (message.pending) return
    if (status === 'playing') {
      audioRef.current?.pause()
      setStatus('idle')
      return
    }
    if (audioRef.current) {
      audioRef.current.play().catch(() => {
        if (mountedRef.current) {
          setStatus('idle')
          showToast('语音播放失败', 'error')
        }
      })
      setStatus('playing')
      return
    }
    setStatus('loading')
    try {
      const blob = await fetchDecryptedChatBlob(relativeId, message.id)
      if (!mountedRef.current) return
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audio.onended = () => { if (mountedRef.current) setStatus('idle') }
      audio.onerror = () => {
        if (mountedRef.current) {
          setStatus('idle')
          showToast('语音播放失败', 'error')
        }
      }
      audioRef.current = audio
      urlRef.current = url
      audio.play().catch(() => {
        if (mountedRef.current) {
          setStatus('idle')
          showToast('语音播放失败', 'error')
        }
      })
      setStatus('playing')
    } catch (err) {
      if (mountedRef.current) {
        setStatus('idle')
        showToast('语音加载失败：' + err, 'error')
      }
    }
  }

  return (
    <div className={`max-w-[78%] rounded-2xl rounded-br-sm px-4 py-2.5 text-sm bg-indigo-600 text-white ${message.pending ? 'opacity-60' : ''}`}>
      <div className="flex items-center gap-2">
        <button onClick={toggle} disabled={message.pending || status === 'loading'}
          aria-label={status === 'playing' ? '暂停语音' : '播放语音'}
          className="w-10 h-10 bg-white/15 hover:bg-white/25 rounded-full flex items-center justify-center active:scale-95 transition-all disabled:opacity-50">
          {status === 'playing'
            ? <Pause size={16} />
            : status === 'loading'
              ? <span className="text-[10px]">…</span>
              : <Play size={16} />}
        </button>
        <span className="flex items-end gap-0.5 h-4">
          <span className="w-0.5 h-2 bg-indigo-200/80 rounded-full" />
          <span className="w-0.5 h-3.5 bg-indigo-200/80 rounded-full" />
          <span className="w-0.5 h-2.5 bg-indigo-200/80 rounded-full" />
          <span className="w-0.5 h-4 bg-indigo-200/80 rounded-full" />
          <span className="w-0.5 h-2 bg-indigo-200/80 rounded-full" />
        </span>
        <span className="text-[10px] text-indigo-100">
          {message.pending ? '发送中…' : message.duration ? `${message.duration} 秒` : '语音'}
        </span>
      </div>
    </div>
  )
}

function AIVoiceBubble({ message, speaking, onSpeak }) {
  return (
    <div className="max-w-[78%] glass-card border border-slate-800 rounded-2xl rounded-bl-sm px-4 py-2.5">
      <div className="flex items-center gap-2">
        <button onClick={onSpeak} aria-label={speaking ? '暂停朗读' : '朗读这条回复'}
          className="w-10 h-10 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 rounded-full flex items-center justify-center active:scale-95 transition-all border border-indigo-500/20">
          {speaking ? <Pause size={16} /> : <Volume2 size={16} />}
        </button>
        <span className="flex items-end gap-0.5 h-4">
          <span className="w-0.5 h-2 bg-indigo-300/70 rounded-full" />
          <span className="w-0.5 h-3.5 bg-indigo-300/70 rounded-full" />
          <span className="w-0.5 h-2.5 bg-indigo-300/70 rounded-full" />
          <span className="w-0.5 h-4 bg-indigo-300/70 rounded-full" />
          <span className="w-0.5 h-2 bg-indigo-300/70 rounded-full" />
        </span>
        <span className="text-[10px] text-indigo-300">{speaking ? '正在播放…' : '语音回复'}</span>
      </div>
      {message.content && (
        <details className="mt-2">
          <summary className="text-[10px] text-slate-500 cursor-pointer select-none">文字稿</summary>
          <p className="mt-1 text-xs text-slate-400 leading-relaxed whitespace-pre-wrap">{message.content}</p>
        </details>
      )}
    </div>
  )
}

function ChatModal({ rel, onClose }) {
  const { fetchChat, sendChat, updateRelative, showToast } = useStore()
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [fetching, setFetching] = useState(true)
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [speakingId, setSpeakingId] = useState(null)
  const [hint, setHint] = useState('')
  const [settings] = useState(getModelSettings)
  const endRef = useRef()
  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const secondsRef = useRef(0)
  const cancelledRef = useRef(false)

  useEffect(() => {
    fetchChat(rel.id)
      .then(setMessages)
      .catch((err) => showToast('聊天记录加载失败：' + err, 'error'))
      .finally(() => setFetching(false))
  }, [rel.id])

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, loading])

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }

  const stopSpeech = () => {
    ttsStop()
    setSpeakingId(null)
  }

  const cleanupRecording = () => {
    clearInterval(timerRef.current)
    timerRef.current = null
    stopStream()
    recorderRef.current = null
    setRecording(false)
    setSeconds(0)
    secondsRef.current = 0
  }

  useEffect(() => () => {
    clearInterval(timerRef.current)
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null
      recorderRef.current.stop()
    }
    stopStream()
    stopSpeech()
  }, [])

  const makeReply = async (text) => {
    const history = messages.filter((message) => !message.pending).slice(-12)
    try {
      const result = await generateReply(rel, history, text)
      setHint(result.online
        ? ''
        : '当前是「本机模板」模式，这条回复是提前写好的。到设置里换「免费在线」就能按你说的话回复。')
      return result.text
    } catch {
      setHint('在线模型没连上，这条回复来自本机提前写好的句子。稍后重发可以再试。')
      return getAIResponse(rel, text)
    }
  }

  const sendVoice = async (blob, duration) => {
    const optimistic = { id: `local-${Date.now()}`, role: 'user', type: 'voice', content: '', duration, pending: true }
    setHint('')
    setMessages((current) => [...current, optimistic])
    setLoading(true)
    try {
      const reply = await makeReply('')
      const file = new File([blob], `chat_${Date.now()}.webm`, { type: blob.type || 'audio/webm' })
      const data = await sendChat(rel.id, { file, duration, reply })
      setMessages((current) => [
        ...current.filter((message) => message.id !== optimistic.id),
        data.userMsg,
        data.aiMsg
      ])
    } catch (err) {
      setMessages((current) => current.filter((message) => message.id !== optimistic.id))
      setHint('语音发送失败：' + err + '，可以再按一次重发。')
    } finally {
      setLoading(false)
    }
  }

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('当前环境不支持录音', 'warning')
      return
    }
    if (recording) return
    stopSpeech()
    try {
      const stream = await openMediaStream({ audio: true })
      streamRef.current = stream
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) || ''
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      chunksRef.current = []
      cancelledRef.current = false
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        chunksRef.current = []
        cancelledRef.current = true
        cleanupRecording()
        setHint('录音被系统中断了，再按一次麦克风重试')
      }
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type })
        const duration = secondsRef.current
        const cancelled = cancelledRef.current
        cleanupRecording()
        if (cancelled) return
        if (!blob.size || duration < 1) {
          showToast('录音太短，请重试', 'warning')
          return
        }
        sendVoice(blob, duration)
      }
      recorder.start()
      recorderRef.current = recorder
      secondsRef.current = 0
      setSeconds(0)
      setRecording(true)
      timerRef.current = setInterval(() => {
        secondsRef.current += 1
        setSeconds(secondsRef.current)
      }, 1000)
    } catch (err) {
      cleanupRecording()
      setHint(describeMediaError(err, 'audio'))
    }
  }

  const stopRecording = () => {
    cancelledRef.current = false
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const cancelRecording = () => {
    cancelledRef.current = true
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    else cleanupRecording()
  }

  const handleClose = () => {
    cancelRecording()
    stopSpeech()
    onClose()
  }

  const send = async () => {
    const text = input.trim()
    if (!text || loading || recording) return
    const optimistic = { id: `local-${Date.now()}`, role: 'user', type: 'text', content: text }
    setInput('')
    setHint('')
    setMessages((current) => [...current, optimistic])
    setLoading(true)
    try {
      const reply = await makeReply(text)
      const data = await sendChat(rel.id, { message: text, reply })
      setMessages((current) => [
        ...current.filter((message) => message.id !== optimistic.id),
        data.userMsg,
        data.aiMsg
      ])
    } catch (err) {
      setMessages((current) => current.filter((message) => message.id !== optimistic.id))
      setInput((current) => current || text)
      setHint('发送失败：' + err + '，可以再按一次发送。')
    } finally {
      setLoading(false)
    }
  }

  const speak = (message) => {
    if (!message.content) {
      showToast('没有可朗读的文字', 'warning')
      return
    }
    if (speakingId === message.id) {
      stopSpeech()
      return
    }
    stopSpeech()
    setSpeakingId(message.id)
    ttsSpeak(message.content, {
      voice: rel.tts_voice || null,
      onEnd: () => setSpeakingId((current) => current === message.id ? null : current),
      onError: () => {
        setSpeakingId((current) => current === message.id ? null : current)
        showToast('当前环境不支持语音播放', 'warning')
      }
    }).catch(() => {
      setSpeakingId((current) => current === message.id ? null : current)
      showToast('朗读失败：这台设备可能没有中文语音包，可在系统设置里安装文字转语音引擎', 'warning')
    })
  }

  const changeProvider = async (value) => {
    try {
      await updateRelative(rel.id, { chat_provider: value || null })
      showToast(value ? '已为 TA 记住这个聊天模型' : '已恢复跟随全局设置', 'success')
    } catch (err) {
      showToast('保存失败：' + err, 'error')
    }
  }

  const changeVoice = async (value) => {
    try {
      await updateRelative(rel.id, { tts_voice: value || null })
      showToast(value ? '已为 TA 记住这个朗读音色' : '已恢复默认音色', 'success')
    } catch (err) {
      showToast('保存失败：' + err, 'error')
    }
  }

  const modeNote = effectiveProvider(rel) === 'free'
    ? '回复来自免费在线模型，内容会发送给第三方服务。聊天记录加密后才会上传。'
    : effectiveProvider(rel) === 'custom'
      ? '回复来自你配置的模型服务，内容会先发给它。聊天记录加密后才会上传。'
      : '回复由本机生成，聊天和语音加密后才会上传。'

  return (
    <Modal onClose={handleClose} fullscreen>
      <div className="flex flex-col h-full">
        <div className="flex items-center space-x-3 pb-4 border-b border-slate-800 mb-4 flex-shrink-0 pr-10">
          <RelativeAvatar rel={rel} size="w-10 h-10 rounded-2xl" iconSize="w-5 h-5" />
          <div>
            <p className="font-bold text-slate-200">{rel.name}</p>
            <p className="text-xs text-slate-500">{rel.relation} · {rel.personality}</p>
          </div>
        </div>

        <div className="flex items-center justify-between mb-1.5 flex-shrink-0">
          <span className="text-[10px] font-semibold text-slate-500">聊天模型</span>
          <select
            value={rel.chat_provider || ''}
            onChange={(event) => changeProvider(event.target.value)}
            aria-label={`选择和${rel.name}聊天用的模型`}
            className="text-[11px] bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="">跟随全局设置</option>
            <option value="local">本机模板</option>
            <option value="free">免费在线</option>
            {hasCustomChat(settings) && <option value="custom">自定义模型</option>}
          </select>
        </div>
        <div className="flex items-center justify-between mb-3 flex-shrink-0">
          <span className="text-[10px] font-semibold text-slate-500">朗读音色</span>
          <select
            value={rel.tts_voice || ''}
            onChange={(event) => changeVoice(event.target.value)}
            aria-label={`选择${rel.name}回复的朗读音色`}
            className="text-[11px] bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="">默认 · 晓晓（女声）</option>
            <option value="zh-CN-XiaoyiNeural">晓伊（活泼女声）</option>
            <option value="zh-CN-YunxiNeural">云希（年轻男声）</option>
            <option value="zh-CN-YunjianNeural">云健（沉稳男声）</option>
          </select>
        </div>
        <p className="text-[10px] leading-relaxed text-amber-200/70 bg-amber-950/20 border border-amber-900/20 rounded-xl px-3 py-2 mb-3 flex-shrink-0">
          {modeNote}
        </p>
        <div className="flex-1 overflow-y-auto no-scrollbar space-y-3 pb-4">
          {fetching && <p className="text-center text-slate-600 text-sm py-8">加载中…</p>}
          {!fetching && messages.length === 0 && (
            <div className="text-center py-8 space-y-2">
              <p className="text-slate-500 text-sm">和 {rel.name} 说说话吧</p>
              <div className="flex flex-wrap gap-2 justify-center mt-3">
                {['你好，我很想你', '最近发生了一些事', '今天过得怎么样'].map((text) => (
                  <button key={text} onClick={() => setInput(text)}
                    className="text-xs px-3 py-1.5 glass-card border border-slate-700 text-slate-400 rounded-full">
                    {text}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message) => (
            <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {message.role === 'user' ? (
                message.type === 'voice' ? (
                  <ChatVoiceBubble relativeId={rel.id} message={message} />
                ) : (
                  <div className="max-w-[78%] rounded-2xl rounded-br-sm px-4 py-2.5 text-sm leading-relaxed bg-indigo-600 text-white">
                    {message.content}
                  </div>
                )
              ) : (
                <AIVoiceBubble
                  message={message}
                  speaking={speakingId === message.id}
                  onSpeak={() => speak(message)}
                />
              )}
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="glass-card border border-slate-800 rounded-2xl rounded-bl-sm px-4 py-3 flex space-x-1.5">
                {[0, 1, 2].map((index) => <div key={index} className="w-1.5 h-1.5 bg-slate-400 rounded-full typing-dot" />)}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="pt-3 border-t border-slate-800 flex-shrink-0">
          {hint && (
            <p role="status" className="text-[10px] leading-relaxed text-amber-300/90 bg-amber-950/20 border border-amber-900/30 rounded-xl px-3 py-2 mb-2">
              {hint}
            </p>
          )}
          {recording ? (
            <div className="flex items-center justify-between bg-red-950/30 border border-red-900/30 rounded-2xl px-4 py-3">
              <div className="flex items-center space-x-2 text-red-300">
                <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                <span className="text-sm font-medium">录音中 {formatDuration(seconds)}</span>
              </div>
              <div className="flex space-x-2">
                <button onClick={cancelRecording}
                  className="px-3 py-2 text-xs text-slate-300 rounded-xl bg-slate-800 active:scale-95 transition-all">
                  取消
                </button>
                <button onClick={stopRecording}
                  className="px-3 py-2 text-xs font-bold text-white rounded-xl bg-red-600 flex items-center space-x-1 active:scale-95 transition-all">
                  <Square size={12} /><span>发送</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex space-x-2">
              <button onClick={startRecording} disabled={loading}
                aria-label="开始录音"
                className="w-11 h-11 bg-slate-800 hover:bg-slate-700 rounded-2xl flex items-center justify-center text-slate-300 active:scale-90 transition-all disabled:opacity-40 flex-shrink-0">
                <Mic size={17} />
              </button>
              <input value={input} onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return
                  if (event.key === 'Enter' && !event.shiftKey) send()
                }}
                placeholder={`和 ${rel.name} 说点什么…`}
                aria-label="聊天输入框"
                className="flex-1 bg-slate-800 text-white text-sm rounded-2xl px-4 py-3 outline-none focus:ring-1 focus:ring-indigo-500" />
              <button onClick={send} disabled={loading || !input.trim()}
                aria-label="发送"
                className="w-11 h-11 bg-indigo-600 hover:bg-indigo-500 rounded-2xl flex items-center justify-center text-white active:scale-90 transition-all disabled:opacity-40 flex-shrink-0">
                <Send size={17} />
              </button>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
