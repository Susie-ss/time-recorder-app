import { encryptContent, decryptContent } from './crypto'

const STORAGE_KEY = 'tr_model_settings'

export const DEFAULT_MODEL_SETTINGS = {
  provider: 'local',
  chatBaseUrl: '',
  chatModel: '',
  animateBaseUrl: '',
  animateModel: ''
}

export function getModelSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || {}
    const apiKey = raw.apiKeyEnc ? (decryptContent(raw.apiKeyEnc) || '') : ''
    return { ...DEFAULT_MODEL_SETTINGS, ...raw, apiKey, apiKeyEnc: undefined }
  } catch {
    return { ...DEFAULT_MODEL_SETTINGS, apiKey: '' }
  }
}

export function saveModelSettings(settings) {
  const provider = ['local', 'free', 'custom'].includes(settings.provider) ? settings.provider : 'local'
  const apiKey = String(settings.apiKey || '').trim()
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    provider,
    chatBaseUrl: String(settings.chatBaseUrl || '').trim(),
    chatModel: String(settings.chatModel || '').trim(),
    animateBaseUrl: String(settings.animateBaseUrl || '').trim(),
    animateModel: String(settings.animateModel || '').trim(),
    apiKeyEnc: apiKey ? encryptContent(apiKey) : ''
  }))
}

export function hasCustomChat(settings = getModelSettings()) {
  return settings.provider === 'custom' && !!settings.chatBaseUrl && !!settings.chatModel && !!settings.apiKey
}

export function hasAnimation(settings = getModelSettings()) {
  return hasCustomChat(settings) && !!settings.animateBaseUrl
}
