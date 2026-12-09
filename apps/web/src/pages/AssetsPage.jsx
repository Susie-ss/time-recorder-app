import React, { useState, useRef, useEffect } from 'react'
import { useStore } from '../store'
import Modal from '../components/Modal'
import FieldError from '../components/FieldError'
import { ListSkeleton, ListError } from '../components/ListState'
import { fetchDecryptedBlob, downloadEncryptedFile } from '../lib/crypto'
import { Plus, FileText, Image, File, Trash2, Download, Search } from 'lucide-react'

const TYPE_INFO = {
  text:     { label: '文本', icon: FileText, color: 'purple' },
  image:    { label: '图片', icon: Image,    color: 'blue' },
  document: { label: '文档', icon: File,     color: 'amber' },
}

const TYPE_CLASSES = {
  purple: {
    tile: 'bg-purple-950/60 border-purple-800/30',
    icon: 'text-purple-400',
    active: 'border-purple-600 bg-purple-950/40',
    activeIcon: 'text-purple-400',
    activeText: 'text-purple-300'
  },
  blue: {
    tile: 'bg-blue-950/60 border-blue-800/30',
    icon: 'text-blue-400',
    active: 'border-blue-600 bg-blue-950/40',
    activeIcon: 'text-blue-400',
    activeText: 'text-blue-300'
  },
  amber: {
    tile: 'bg-amber-950/60 border-amber-800/30',
    icon: 'text-amber-400',
    active: 'border-amber-600 bg-amber-950/40',
    activeIcon: 'text-amber-400',
    activeText: 'text-amber-300'
  }
}

function EncryptedImage({ asset, className }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    let objectUrl = ''
    setFailed(false)
    setUrl('')
    fetchDecryptedBlob(`/api/assets/${asset.id}/file`, asset.file_name)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob)
        if (active) setUrl(objectUrl)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [asset.id, asset.file_name])

  if (failed) return <div className="text-xs text-slate-500 p-3">图片加载失败</div>
  if (!url) return <div className="text-xs text-slate-500 p-3">图片加载中…</div>
  return <img src={url} alt={asset.title} className={className} />
}

export default function AssetsPage() {
  const { assets, addAsset, deleteAsset, showToast, dataStatus, fetchAssets } = useStore()
  const [modal, setModal] = useState(null) // null | 'add' | { asset }
  const [query, setQuery] = useState('')

  const openDetail = (asset) => setModal({ asset })
  const closeModal = () => setModal(null)

  const q = query.trim().toLowerCase()
  const visible = q
    ? assets.filter((asset) => [asset.title, asset.content, ...(asset.tags || [])].some((value) => String(value || '').toLowerCase().includes(q)))
    : assets

  const handleDelete = async (id) => {
    if (!confirm('确定删除这项资产？')) return
    try {
      await deleteAsset(id)
      showToast('资产已删除', 'success')
      closeModal()
    } catch (e) { showToast(e, 'error') }
  }

  const typeMeta = (asset) => {
    if (asset.type === 'image') return { icon: Image, label: '图片', subtitle: asset.file_name ? `📎 ${asset.file_name}` : '图片已加密' }
    if (asset.type === 'document') return { icon: File, label: '文档', subtitle: asset.file_name ? `📎 ${asset.file_name}` : '文档已加密' }
    return { icon: FileText, label: '文字记录', subtitle: asset.content ? asset.content.slice(0, 24) : '已加密保存' }
  }

  return (
    <section className="py-4 space-y-4">
      <div className="flex justify-between items-end mb-2">
        <h2 className="text-2xl font-bold text-slate-100">资产库</h2>
        <button
          onClick={() => setModal('add')}
          aria-label="添加资产"
          className="w-11 h-11 bg-blue-600 text-white rounded-xl flex items-center justify-center shadow-lg hover:bg-blue-500 active:scale-95 transition-all"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {assets.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、内容或标签"
            aria-label="搜索资产"
            className="w-full bg-slate-800 text-white text-sm rounded-xl pl-10 pr-4 py-3 outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      )}

      {dataStatus.assets === 'loading' && assets.length === 0 ? (
        <ListSkeleton rows={3} />
      ) : dataStatus.assets === 'error' && assets.length === 0 ? (
        <ListError onRetry={() => fetchAssets().catch(() => {})} />
      ) : assets.length === 0 ? (
        <div className="text-center py-16 text-slate-500 text-sm">
          <File className="w-10 h-10 mx-auto mb-3 text-slate-600" />
          <p>点右上角的 +，添加第一项资产</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="text-center py-16 text-slate-500 text-sm">
          <Search className="w-10 h-10 mx-auto mb-3 text-slate-600" />
          <p>没有找到匹配的资产</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((asset) => {
            const { icon: Icon, label, subtitle } = typeMeta(asset)
            return (
              <div
                key={asset.id}
                onClick={() => openDetail(asset)}
                className="glass-card p-4 rounded-2xl flex items-center space-x-4 shadow-sm border border-slate-800 cursor-pointer hover:border-indigo-500/40 transition-all active:scale-[0.98]"
              >
                <div className="w-10 h-10 bg-slate-800 rounded-xl flex items-center justify-center text-slate-300 shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-bold text-slate-200 truncate">{asset.title}</h4>
                  <p className="text-[10px] text-slate-400 font-semibold tracking-wide truncate">
                    {label} · {subtitle}
                  </p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {asset.type !== 'text' && asset.file_url && (
                    <button
                      onClick={(event) => {
                        event.stopPropagation()
                        downloadEncryptedFile(`/api/assets/${asset.id}/file`, asset.file_name).catch((err) => showToast(String(err), 'error'))
                      }}
                      aria-label="下载附件"
                      className="text-slate-500 hover:text-green-400 transition-all shrink-0 p-2"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    onClick={(event) => { event.stopPropagation(); handleDelete(asset.id) }}
                    aria-label="删除资产"
                    className="text-slate-500 hover:text-red-400 transition-all shrink-0 p-2"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modal === 'add' && <AddAssetModal onClose={closeModal} />}
      {modal?.asset && (
        <AssetDetailModal asset={modal.asset} onClose={closeModal} onDelete={handleDelete} />
      )}
    </section>
  )
}

function AddAssetModal({ onClose }) {
  const { addAsset, showToast } = useStore()
  const [form, setForm] = useState({ type: 'text', title: '', content: '', tags: '' })
  const [file, setFile] = useState(null)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState({})
  const fileRef = useRef()
  const titleRef = useRef()

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }))
    if (errors[k]) setErrors((current) => ({ ...current, [k]: '' }))
  }

  const submit = async () => {
    const next = {}
    if (!form.title.trim()) next.title = '给这项资产起个名字'
    if (form.type !== 'text' && !file) {
      next.file = form.type === 'image' ? '选一张图片再保存' : '选一个文件再保存'
    }
    if (Object.keys(next).length) {
      setErrors(next)
      if (next.title) titleRef.current?.focus()
      return
    }
    setLoading(true)
    try {
      await addAsset({
        type: form.type,
        title: form.title,
        content: form.content,
        tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        file
      })
      showToast('资产已添加', 'success')
      onClose()
    } catch (e) { setErrors((current) => ({ ...current, submit: String(e) })) }
    finally { setLoading(false) }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-5">
        <h3 className="text-lg font-bold text-white">添加资产</h3>
        {/* Type */}
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(TYPE_INFO).map(([v, { label, icon: Icon, color }]) => {
            const tc = TYPE_CLASSES[color]
            return (
              <button key={v} onClick={() => {
                if (v !== form.type) {
                  setFile(null)
                  if (fileRef.current) fileRef.current.value = ''
                  if (errors.file) setErrors((current) => ({ ...current, file: '' }))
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
        {/* Title */}
        <div>
          <label className="text-xs text-slate-400 font-medium mb-1.5 block">标题</label>
          <input ref={titleRef} value={form.title} onChange={e => set('title', e.target.value)} placeholder="给这项资产起个名字"
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? 'err-asset-title' : undefined}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
          <FieldError id="err-asset-title">{errors.title}</FieldError>
        </div>
        {/* Content */}
        {form.type === 'text' && (
          <textarea value={form.content} onChange={e => set('content', e.target.value)} placeholder="写点什么…" rows={4}
            className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500 resize-none" />
        )}
        {/* File */}
        {form.type !== 'text' && (
          <div>
            <input ref={fileRef} type="file" className="hidden"
              accept={form.type === 'image' ? 'image/*' : '*'} onChange={e => { setFile(e.target.files[0]); if (errors.file) setErrors((current) => ({ ...current, file: '' })) }} />
            <button onClick={() => fileRef.current.click()}
              aria-describedby={errors.file ? 'err-asset-file' : undefined}
              className={`w-full py-3 border-2 border-dashed rounded-xl text-sm transition-all
                ${errors.file ? 'border-red-500/60 text-red-300' : 'border-slate-700 text-slate-400 hover:border-purple-500/50'}`}>
              {file ? `📎 ${file.name}` : '点击上传文件'}
            </button>
            <FieldError id="err-asset-file">{errors.file}</FieldError>
          </div>
        )}
        {/* Tags */}
        <input value={form.tags} onChange={e => set('tags', e.target.value)} placeholder="标签（可选），用逗号分隔"
          className="w-full bg-slate-800 text-white text-sm rounded-xl px-4 py-3 outline-none focus:ring-1 focus:ring-purple-500" />
        <FieldError className="mb-0">{errors.submit}</FieldError>
        <button onClick={submit} disabled={loading}
          className="w-full py-3.5 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-2xl active:scale-95 transition-all disabled:opacity-50">
          {loading ? '保存中…' : '保存'}
        </button>
      </div>
    </Modal>
  )
}

function AssetDetailModal({ asset, onClose, onDelete }) {
  const { showToast } = useStore()
  const ti = TYPE_INFO[asset.type]
  const tc = TYPE_CLASSES[ti.color]
  const Icon = ti.icon

  const handleDownload = async () => {
    try {
      await downloadEncryptedFile(`/api/assets/${asset.id}/file`, asset.file_name)
    } catch (err) {
      showToast(String(err), 'error')
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center space-x-3">
          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${tc.tile}`}>
            <Icon className={tc.icon} size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">{asset.title}</h2>
            <p className="text-[10px] text-slate-500">{ti.label} · {new Date(asset.created_at).toLocaleDateString('zh-CN')}</p>
          </div>
        </div>

        {asset.content && (
          <div className="bg-slate-800/60 rounded-2xl p-4 border border-slate-700">
            <p className="text-xs text-slate-400 mb-2">内容</p>
            <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">{asset.content}</p>
          </div>
        )}

        {asset.file_url && (
          <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700">
            {asset.type === 'image' ? (
              <EncryptedImage asset={asset} className="w-full rounded-xl" />
            ) : (
              <button onClick={handleDownload} className="flex items-center space-x-2 text-sm text-blue-400">
                <File size={16} />
                <span>{asset.file_name || '下载文件'}</span>
              </button>
            )}
          </div>
        )}

        {asset.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {asset.tags.map(t => (
              <span key={t} className="text-xs px-2.5 py-1 bg-slate-800 text-slate-400 rounded-full border border-slate-700">{t}</span>
            ))}
          </div>
        )}

        <button onClick={() => onDelete(asset.id)}
          className="w-full py-3 bg-red-950/20 border border-red-900/20 text-red-400 font-semibold rounded-2xl active:scale-95 transition-all text-sm">
          删除
        </button>
      </div>
    </Modal>
  )
}
