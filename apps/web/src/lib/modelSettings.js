import { encryptContent, decryptContent } from './crypto'

const STORAGE_KEY = 'tr_model_settings'
const SETTINGS_VERSION = 2

export const DEFAULT_MODEL_SETTINGS = {
  provider: 'free',
  chatBaseUrl: '',
  chatModel: '',
  animateBaseUrl: '',
  animateModel: ''
}

export function getModelSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || {}
    const apiKey = raw.apiKeyEnc ? (decryptContent(raw.apiKeyEnc) || '') : ''
    // Settings saved before v2 defaulted to the offline template; treat that
    // as "never chose" so existing users switch to real replies. An explicit
    // later choice of 本机模板 is saved with settingsVersion and kept.
    const provider = !raw.settingsVersion && (!raw.provider || raw.provider === 'local')
      ? 'free'
      : ['local', 'free', 'custom'].includes(raw.provider) ? raw.provider : DEFAULT_MODEL_SETTINGS.provider
    return { ...DEFAULT_MODEL_SETTINGS, ...raw, provider, apiKey, apiKeyEnc: undefined }
  } catch {
    return { ...DEFAULT_MODEL_SETTINGS, apiKey: '' }
  }
}

export function saveModelSettings(settings) {
  const provider = ['local', 'free', 'custom'].includes(settings.provider) ? settings.provider : DEFAULT_MODEL_SETTINGS.provider
  const apiKey = String(settings.apiKey || '').trim()
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    settingsVersion: SETTINGS_VERSION,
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

// Per-relative override wins; custom only counts when fully configured,
// otherwise chat silently falls back to the offline template.
export function effectiveProvider(relative) {
  const settings = getModelSettings()
  const override = relative?.chat_provider
  if (override === 'local' || override === 'free') return override
  if (override === 'custom') return hasCustomChat(settings) ? 'custom' : 'local'
  return settings.provider
}

export function hasAnimation(settings = getModelSettings()) {
  return hasCustomChat(settings) && !!settings.animateBaseUrl
}
