import { isNativeShell } from './apiBase'

let nativeModule = null

async function nativeTTS() {
  if (!nativeModule) {
    nativeModule = await import('@capacitor-community/text-to-speech')
  }
  return nativeModule.TextToSpeech
}

export async function ttsSpeak(text, { onEnd, onError } = {}) {
  if (isNativeShell()) {
    const TTS = await nativeTTS()
    await TTS.speak({ text, lang: 'zh-CN', rate: 1.0, pitch: 1.0, volume: 1.0 })
    onEnd?.()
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
