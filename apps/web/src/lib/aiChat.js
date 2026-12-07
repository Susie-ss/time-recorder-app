import api from '../api/client'
import { getAIResponse } from './ai'
import { getModelSettings, hasCustomChat, hasAnimation } from './modelSettings'
import { fetchDecryptedBlob, getToken } from './crypto'
import { compressBlobToDataUrl } from './image'
import { isNativeShell, nativeApiOrigin } from './apiBase.js'

function memoryLines(relative) {
  const lines = []
  if (Array.isArray(relative?.memories)) {
    relative.memories.forEach((memory) => memory && lines.push(String(memory)))
  }
  if (Array.isArray(relative?.trained_assets)) {
    relative.trained_assets.forEach((asset) => {
      if (asset && typeof asset === 'object' && asset.type === 'text' && asset.content) {
        lines.push(String(asset.content))
      }
    })
  }
  return lines.filter(Boolean).slice(0, 30)
}

export function buildSystemPrompt(relative) {
  const name = relative?.name || '亲人'
  const relation = relative?.relation || ''
  const personality = relative?.personality || ''
  const memories = memoryLines(relative)
  return [
    `你是${name}${relation ? `，是用户的${relation}` : ''}。`,
    personality ? `你的性格特点：${personality}。` : '',
    memories.length ? `关于你和用户的记忆：\n- ${memories.join('\n- ')}` : '',
    '请用自然、简短、口语化的中文回复，像平时聊天一样，不要提自己是 AI 或模型。'
  ].filter(Boolean).join('\n')
}

export async function generateReply(relative, history = [], userText = '') {
  const fallback = () => ({ text: getAIResponse(relative, userText), online: false })
  const settings = getModelSettings()
  if (settings.provider === 'local') return fallback()
  if (settings.provider === 'custom' && !hasCustomChat(settings)) return fallback()

  const messages = [{ role: 'system', content: buildSystemPrompt(relative) }]
  for (const item of (Array.isArray(history) ? history : []).slice(-12)) {
    if (item?.role !== 'user' && item?.role !== 'assistant') continue
    const content = item.content || (item.type === 'voice' ? '（用户发来一段语音）' : '')
    if (content) messages.push({ role: item.role, content: String(content).slice(0, 8000) })
  }
  messages.push({ role: 'user', content: userText || '（用户发来一段语音，请自然回应）' })

  const data = await api.post('/ai/chat', {
    provider: settings.provider,
    baseUrl: settings.chatBaseUrl,
    apiKey: settings.apiKey,
    model: settings.chatModel,
    messages
  })
  return { text: data.reply, online: true }
}

export async function requestPhotoAnimation({ photoMaterial, prompt = '' }) {
  const settings = getModelSettings()
  if (!hasAnimation(settings)) throw new Error('需要先在设置里配置自定义模型和动效接口')

  const blob = await fetchDecryptedBlob(photoMaterial.file_url, photoMaterial.file_name)
  const image = await compressBlobToDataUrl(blob, 1024, 0.85)
  const token = getToken()
  const apiBase = isNativeShell() ? nativeApiOrigin() : ''

  const res = await fetch(`${apiBase}/api/ai/animate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {})
    },
    body: JSON.stringify({
      baseUrl: settings.animateBaseUrl,
      apiKey: settings.apiKey,
      model: settings.animateModel,
      image,
      prompt
    })
  })
  if (!res.ok) {
    let message = '生成失败'
    try {
      const data = await res.json()
      if (data?.error) message = data.error
    } catch { /* non-JSON error */ }
    throw new Error(message)
  }
  return res.blob()
}
