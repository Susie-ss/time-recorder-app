import { create } from 'zustand'
import api, { apiUpload } from '../api/client'
import {
  getToken,
  setToken,
  clearEncryptionKeys,
  encryptContent,
  encryptAttachmentBlob
} from '../lib/crypto'
import { mapAsset, mapMessage, mapRelative, normalizeChatMessage } from '../lib/mappers'

function encryptedTags(tags) {
  const list = Array.isArray(tags) ? tags : String(tags || '').split(',').map((t) => t.trim())
  return list.filter(Boolean).map((tag) => encryptContent(tag))
}

let toastTimer = null

const IDLE_STATUS = { assets: 'idle', messages: 'idle', relatives: 'idle' }
const setStatus = (set, key, value) => set((state) => ({
  dataStatus: { ...state.dataStatus, [key]: value }
}))

export const useStore = create((set, get) => ({
  user: null,
  token: getToken(),
  assets: [],
  messages: [],
  messagesTotal: 0,
  messagesHasMore: false,
  relatives: [],
  dataStatus: IDLE_STATUS,
  toast: null,

  setAuth: (token, user) => {
    setToken(token)
    set({ token, user })
  },

  clearSession: () => {
    setToken(null)
    clearEncryptionKeys()
    set({
      token: null,
      user: null,
      assets: [],
      messages: [],
      messagesTotal: 0,
      messagesHasMore: false,
      relatives: [],
      dataStatus: IDLE_STATUS
    })
  },

  logout: async () => {
    const { user, token } = get()
    if (token) {
      try {
        if (user?.is_demo) {
          await api.post('/auth/demo/logout')
        } else {
          // Server bumps token_version so this and any other device's token die.
          await api.post('/auth/logout')
        }
      } catch {
        // the local session still has to be cleared
      }
    }
    get().clearSession()
  },

  showToast: (msg, type = 'success') => {
    if (toastTimer) clearTimeout(toastTimer)
    set({ toast: { msg, type } })
    toastTimer = setTimeout(() => {
      toastTimer = null
      set({ toast: null })
    }, 3200)
  },

  fetchAssets: async () => {
    setStatus(set, 'assets', 'loading')
    try {
      const data = await api.get('/assets')
      set((state) => ({
        assets: (data.assets || []).map(mapAsset),
        dataStatus: { ...state.dataStatus, assets: 'ready' }
      }))
    } catch (err) {
      set((state) => ({
        dataStatus: { ...state.dataStatus, assets: state.assets.length ? 'ready' : 'error' }
      }))
      throw err
    }
  },

  addAsset: async ({ type, title, content = '', tags = [], file = null }) => {
    const formData = new FormData()
    formData.append('type', type)
    formData.append('title', encryptContent(title))
    formData.append('content', encryptContent(content))
    formData.append('tags', JSON.stringify(encryptedTags(tags)))
    if (file) {
      formData.append('file', await encryptAttachmentBlob(file), file.name || 'asset')
    }
    const data = await apiUpload('/assets', formData)
    const mapped = mapAsset(data)
    set((state) => ({ assets: [mapped, ...state.assets] }))
    return mapped
  },

  updateAsset: async (id, { title, content, tags = [], file = null }) => {
    const formData = new FormData()
    if (title !== undefined) formData.append('title', encryptContent(title))
    if (content !== undefined) formData.append('content', encryptContent(content))
    if (tags !== undefined) formData.append('tags', JSON.stringify(encryptedTags(tags)))
    if (file) {
      formData.append('file', await encryptAttachmentBlob(file), file.name || 'asset')
    }
    const data = await apiUpload(`/assets/${id}`, formData, 'PATCH')
    const mapped = mapAsset(data)
    set((state) => ({ assets: state.assets.map((asset) => (asset.id === id ? mapped : asset)) }))
    return mapped
  },

  deleteAsset: async (id) => {
    await api.delete(`/assets/${id}`)
    set((state) => ({ assets: state.assets.filter((asset) => asset.id !== id) }))
  },

  fetchMessages: async () => {
    setStatus(set, 'messages', 'loading')
    try {
      const data = await api.get('/messages?limit=100&offset=0')
      const rows = (data.messages || []).map(mapMessage)
      set((state) => ({
        messages: rows,
        messagesTotal: Number.isFinite(data.total) ? data.total : rows.length,
        messagesHasMore: !!data.hasMore,
        dataStatus: { ...state.dataStatus, messages: 'ready' }
      }))
    } catch (err) {
      set((state) => ({
        dataStatus: { ...state.dataStatus, messages: state.messages.length ? 'ready' : 'error' }
      }))
      throw err
    }
  },

  loadMoreMessages: async () => {
    const { messages, messagesHasMore } = get()
    if (!messagesHasMore) return
    const data = await api.get(`/messages?limit=100&offset=${messages.length}`)
    const rows = (data.messages || []).map(mapMessage)
    set((state) => ({
      messages: [...state.messages, ...rows.filter((row) => !state.messages.some((m) => m.id === row.id))],
      messagesTotal: Number.isFinite(data.total) ? data.total : state.messagesTotal,
      messagesHasMore: !!data.hasMore
    }))
  },

  addMessage: async ({ type, title, content = '', recipient, contact = '', send_type, send_time = '', file = null }) => {
    if ((type === 'audio' || type === 'video') && !file) {
      throw new Error('请先完成录制后再保存')
    }
    const formData = new FormData()
    formData.append('type', type)
    formData.append('title', encryptContent(title))
    formData.append('content', encryptContent(content))
    formData.append('recipient', encryptContent(recipient))
    formData.append('contact', encryptContent(contact))
    formData.append('send_type', send_type)
    formData.append('send_time', send_time ? encryptContent(send_time) : '')
    if (file) {
      formData.append('file_type', file.type || 'application/octet-stream')
      formData.append('file', await encryptAttachmentBlob(file), file.name || 'message')
    }
    const data = await apiUpload('/messages', formData)
    const mapped = mapMessage(data)
    set((state) => ({ messages: [mapped, ...state.messages], messagesTotal: state.messagesTotal + 1 }))
    return mapped
  },

  updateMessage: async (id, { title, content, recipient, contact = '', send_type, send_time = '', file = null }) => {
    const formData = new FormData()
    if (title !== undefined) formData.append('title', encryptContent(title))
    if (content !== undefined) formData.append('content', encryptContent(content))
    if (recipient !== undefined) formData.append('recipient', encryptContent(recipient))
    if (contact !== undefined) formData.append('contact', encryptContent(contact))
    if (send_type !== undefined) formData.append('send_type', send_type)
    if (send_time !== undefined) formData.append('send_time', send_time ? encryptContent(send_time) : '')
    if (file) {
      formData.append('file_type', file.type || 'application/octet-stream')
      formData.append('file', await encryptAttachmentBlob(file), file.name || 'message')
    }
    const data = await apiUpload(`/messages/${id}`, formData, 'PATCH')
    const mapped = mapMessage(data)
    set((state) => ({ messages: state.messages.map((message) => (message.id === id ? mapped : message)) }))
    return mapped
  },

  deleteMessage: async (id) => {
    await api.delete(`/messages/${id}`)
    set((state) => ({
      messages: state.messages.filter((message) => message.id !== id),
      messagesTotal: Math.max(0, state.messagesTotal - 1)
    }))
  },

  fetchRelatives: async () => {
    setStatus(set, 'relatives', 'loading')
    try {
      const data = await api.get('/relatives')
      set((state) => ({
        relatives: (data.relatives || []).map(mapRelative),
        dataStatus: { ...state.dataStatus, relatives: 'ready' }
      }))
    } catch (err) {
      set((state) => ({
        dataStatus: { ...state.dataStatus, relatives: state.relatives.length ? 'ready' : 'error' }
      }))
      throw err
    }
  },

  addRelative: async ({ name, relation, personality, memories = [], trained_assets = [] }) => {
    const data = await api.post('/relatives', {
      name: encryptContent(name),
      relation: encryptContent(relation),
      personality: encryptContent(personality),
      memories: memories.filter(Boolean).map((memory) => encryptContent(memory)),
      trained_assets
    })
    const mapped = mapRelative(data)
    set((state) => ({ relatives: [mapped, ...state.relatives] }))
    return mapped
  },

  deleteRelative: async (id) => {
    await api.delete(`/relatives/${id}`)
    set((state) => ({ relatives: state.relatives.filter((relative) => relative.id !== id) }))
  },

  updateRelative: async (id, patch) => {
    const data = await api.patch(`/relatives/${id}`, patch)
    const mapped = mapRelative(data)
    set((state) => ({ relatives: state.relatives.map((relative) => (relative.id === id ? mapped : relative)) }))
    return mapped
  },

  addRelativeMaterial: async (id, { kind, file }) => {
    const formData = new FormData()
    formData.append('kind', kind)
    formData.append('file_type', file.type || 'application/octet-stream')
    formData.append('file', await encryptAttachmentBlob(file), file.name || kind)
    const data = await apiUpload(`/relatives/${id}/materials`, formData)
    set((state) => ({
      relatives: state.relatives.map((relative) => (
        relative.id === id
          ? { ...relative, materials: [...(relative.materials || []), data] }
          : relative
      ))
    }))
    return data
  },

  importRelativeMaterial: async (id, { source, sourceId }) => {
    const data = await api.post(`/relatives/${id}/materials/import`, { source, sourceId })
    set((state) => ({
      relatives: state.relatives.map((relative) => (
        relative.id === id
          ? { ...relative, materials: [...(relative.materials || []), data] }
          : relative
      ))
    }))
    return data
  },

  deleteRelativeMaterial: async (id, materialId) => {
    await api.delete(`/relatives/${id}/materials/${materialId}`)
    set((state) => ({
      relatives: state.relatives.map((relative) => (
        relative.id === id
          ? { ...relative, materials: (relative.materials || []).filter((material) => material.id !== materialId) }
          : relative
      ))
    }))
  },

  fetchChat: async (relativeId) => {
    const data = await api.get(`/relatives/${relativeId}/chat`)
    return (data.messages || []).map(normalizeChatMessage)
  },

  sendChat: async (relativeId, { message = '', reply, file = null, duration = 0 }) => {
    if (!reply) throw new Error('回复内容为空')
    let data
    if (file) {
      const formData = new FormData()
      formData.append('file_type', file.type || 'audio/webm')
      formData.append('duration', String(duration))
      formData.append('reply', encryptContent(reply))
      formData.append('file', await encryptAttachmentBlob(file), file.name || 'chat.webm')
      data = await apiUpload(`/relatives/${relativeId}/chat`, formData)
    } else {
      data = await api.post(`/relatives/${relativeId}/chat`, {
        message: encryptContent(message),
        reply: encryptContent(reply)
      })
    }
    return {
      userMsg: normalizeChatMessage(data.userMsg),
      aiMsg: normalizeChatMessage(data.aiMsg)
    }
  },

  updateUser: (user) => set({ user }),

  sendHeartbeat: async () => {
    const data = await api.post('/heartbeat')
    set((state) => ({
      user: state.user ? { ...state.user, last_heartbeat: data.timestamp } : state.user
    }))
    return data
  }
}))
