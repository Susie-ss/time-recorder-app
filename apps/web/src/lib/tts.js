import { apiBaseUrl, isNativeShell } from './apiBase'
import { getToken } from './crypto'

let nativeModule = null
let currentAudio = null
// text -> blob URL；同一条回复重复朗读直接复用，上限 50 条 FIFO 淘汰
const audioCache = new Map()

async function nativeTTS() {
  if (!nativeModule) {
    nativeModule = await import('@capacitor-community/text-to-speech')
  }
  return nativeModule.TextToSpeech
}

async function fetchCloudSpeech(text, voice) {
  const token = getToken()
  const res = await fetch(`${apiBaseUrl()}/ai/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(voice ? { text: text.slice(0, 800), voice } : { text: text.slice(0, 800) })
  })
  if (!res.ok) throw new Error(`tts ${res.status}`)
  const blob = await res.blob()
  if (!blob.size) throw new Error('tts empty')
  return blob
}

function cachePut(text, url) {
  audioCache.set(text, url)
  if (audioCache.size > 50) {
    const oldest = audioCache.keys().next().value
    try { URL.revokeObjectURL(audioCache.get(oldest)) } catch { /* noop */ }
    audioCache.delete(oldest)
  }
}

// 同一条回复换了音色要重新合成，缓存键带上音色。
const cacheKey = (text, voice) => (voice ? `${voice}\n${text}` : text)

async function playCloud(text, voice, { onEnd, onError }) {
  const key = cacheKey(text, voice)
  let url = audioCache.get(key)
  if (!url) {
    const blob = await fetchCloudSpeech(text, voice)
    url = URL.createObjectURL(blob)
    cachePut(key, url)
  }
  const audio = new Audio(url)
  currentAudio = audio
  audio.onended = () => {
    if (currentAudio === audio) currentAudio = null
    onEnd?.()
  }
  audio.onerror = () => {
    if (currentAudio === audio) currentAudio = null
    onError?.()
  }
  try {
    await audio.play()
  } catch (e) {
    if (currentAudio === audio) currentAudio = null
    throw e
  }
}

export async function ttsSpeak(text, { voice = null, onEnd, onError } = {}) {
  // 云端神经语音优先，失败回退本机引擎（插件 → Web Speech）
  try {
    await playCloud(text, voice, { onEnd, onError })
    return
  } catch (e) {
    if (currentAudio) {
      try { currentAudio.pause() } catch { /* noop */ }
      currentAudio = null
    }
    if (e?.name === 'AbortError') {
      // 主动停止，不算失败
      return
    }
  }

  if (isNativeShell()) {
    try {
      const TTS = await nativeTTS()
      await TTS.speak({ text, lang: 'zh-CN', rate: 1.0, pitch: 1.0, volume: 1.0 })
      onEnd?.()
    } catch {
      onError?.()
    }
    return
  }

  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
    onError?.()
    return
  }
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'zh-CN'
  utterance.rate = 0.95
  const voices = window.speechSynthesis.getVoices()
  const zhVoice = voices.find((voice) => /^zh/i.test(voice.lang) || /Chinese|中文|普通话/i.test(voice.name))
  if (zhVoice) utterance.voice = zhVoice
  utterance.onend = () => onEnd?.()
  utterance.onerror = () => onError?.()
  window.speechSynthesis.speak(utterance)
}

export async function ttsStop() {
  if (currentAudio) {
    try { currentAudio.pause() } catch { /* noop */ }
    currentAudio = null
  }
  if (isNativeShell()) {
    try {
      const TTS = await nativeTTS()
      await TTS.stop()
    } catch {
      // engine may not have started yet; nothing to stop
    }
    return
  }
  try { window.speechSynthesis?.cancel() } catch { /* noop */ }
}
