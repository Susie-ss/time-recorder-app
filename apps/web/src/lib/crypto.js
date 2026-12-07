const TOKEN_KEY = 'timerecorder_token'
const ENC_KEYS = 'timerecorder_keys_v2'
const ENC_KEY = 'timerecorder_enckey'
const ATTACHMENT_MAGIC = new Uint8Array([0x54, 0x52, 0x56, 0x45, 0x31])
const TEXT_MAGIC = 'TRTXT1'

const attachmentKeyCache = new Map()

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', heic: 'image/heic', bmp: 'image/bmp',
  txt: 'text/plain', csv: 'text/csv', rtf: 'application/rtf', zip: 'application/zip',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg',
  webm: 'video/webm', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v'
}

function cryptoJS() {
  const lib = typeof window !== 'undefined' ? window.CryptoJS : null
  if (!lib) throw new Error('加密库未加载，请刷新页面后重试')
  return lib
}

export function getToken() {
  const legacy = localStorage.getItem(TOKEN_KEY)
  if (legacy && !sessionStorage.getItem(TOKEN_KEY)) {
    sessionStorage.setItem(TOKEN_KEY, legacy)
  }
  if (legacy) localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem('tr_token')
  return sessionStorage.getItem(TOKEN_KEY)
}

export function setToken(token) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token)
  } else {
    sessionStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem('tr_token')
  }
}

export function getKeyBundle() {
  try {
    const raw = sessionStorage.getItem(ENC_KEYS)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && parsed.primary ? parsed : null
  } catch {
    return null
  }
}

export function setEncryptionKeys(bundle) {
  if (bundle && bundle.primary) {
    sessionStorage.setItem(ENC_KEYS, JSON.stringify(bundle))
    sessionStorage.removeItem(ENC_KEY)
  } else {
    sessionStorage.removeItem(ENC_KEYS)
    sessionStorage.removeItem(ENC_KEY)
  }
}

export function clearEncryptionKeys() {
  setEncryptionKeys(null)
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function deriveEncryptionKeys(password, email) {
  if (!window.crypto?.subtle) {
    throw new Error('当前环境不支持安全加密，请更换浏览器')
  }
  const normalizedEmail = String(email || '').trim().toLowerCase()
  const salt = new TextEncoder().encode('timerecorder-kdf-v2:' + normalizedEmail)
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' },
    baseKey,
    256
  )
  return {
    primary: bytesToHex(new Uint8Array(bits)),
    legacy: cryptoJS().SHA256(password + 'timerecorder-salt').toString()
  }
}

export function randomDemoPassword() {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function encryptContent(text) {
  if (!text) return text
  const bundle = getKeyBundle()
  if (!bundle?.primary) throw new Error('加密密钥已失效，请重新登录')
  const C = cryptoJS()
  const keys = textKeys(bundle.primary)
  const iv = C.lib.WordArray.random(16)
  const encrypted = C.AES.encrypt(String(text), keys.enc, {
    iv,
    mode: C.mode.CBC,
    padding: C.pad.Pkcs7
  })
  const ivHex = iv.toString(C.enc.Hex)
  const cipherB64 = encrypted.ciphertext.toString(C.enc.Base64)
  const mac = C.HmacSHA256(ivHex + cipherB64, keys.mac).toString(C.enc.Hex)
  return `${TEXT_MAGIC}.${ivHex}.${cipherB64}.${mac}`
}

function textKeys(primary) {
  const C = cryptoJS()
  return {
    enc: C.SHA256('timerecorder-text-enc-v2:' + primary),
    mac: C.SHA256('timerecorder-text-mac-v2:' + primary)
  }
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function decryptV2(envelope, primary) {
  const parts = envelope.split('.')
  if (parts.length !== 4 || parts[0] !== TEXT_MAGIC) return null
  const [, ivHex, cipherB64, macHex] = parts
  if (!ivHex || !cipherB64 || !macHex) return null
  const C = cryptoJS()
  const keys = textKeys(primary)
  const expected = C.HmacSHA256(ivHex + cipherB64, keys.mac).toString(C.enc.Hex)
  if (!safeEqualHex(expected, macHex)) return null
  try {
    const params = C.lib.CipherParams.create({ ciphertext: C.enc.Base64.parse(cipherB64) })
    const decrypted = C.AES.decrypt(params, keys.enc, {
      iv: C.enc.Hex.parse(ivHex),
      mode: C.mode.CBC,
      padding: C.pad.Pkcs7
    })
    return decrypted.toString(C.enc.Utf8) || null
  } catch {
    return null
  }
}

function decryptWithKey(cipher, key) {
  if (!key) return null
  try {
    const bytes = cryptoJS().AES.decrypt(cipher, key)
    const decrypted = bytes.toString(cryptoJS().enc.Utf8)
    return decrypted || null
  } catch {
    return null
  }
}

export function decryptContent(cipher) {
  if (!cipher || typeof cipher !== 'string') return cipher
  const bundle = getKeyBundle()
  if (!bundle) return cipher

  if (cipher.startsWith(TEXT_MAGIC + '.')) {
    const plain = decryptV2(cipher, bundle.primary)
    return plain !== null ? plain : '[无法解密]'
  }

  // Legacy payloads: CryptoJS OpenSSL format, no authentication tag.
  const looksEncrypted = cipher.startsWith('U2FsdGVkX1')
  const keys = [bundle.primary, bundle.legacy].filter(Boolean)
  for (const key of keys) {
    const plain = decryptWithKey(cipher, key)
    if (plain !== null) return plain
  }
  return looksEncrypted ? '[无法解密]' : cipher
}

export function decryptArray(values) {
  if (!Array.isArray(values)) return values
  return values.map((v) => (typeof v === 'string' ? decryptContent(v) : v))
}

export function decryptJsonItem(item) {
  if (typeof item !== 'string') return item
  const plain = decryptContent(item)
  try {
    return JSON.parse(plain)
  } catch {
    return plain
  }
}

export function base64ToBytes(b64) {
  const binary = atob(String(b64).split(',')[1] || b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function mimeFromFileName(name) {
  const ext = String(name || '').split('.').pop().toLowerCase()
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

function getAttachmentKeySources() {
  const bundle = getKeyBundle()
  if (!bundle) return []
  return [bundle.primary, bundle.legacy].filter(Boolean)
}

async function getAttachmentCryptoKeyFor(source) {
  if (!source) throw new Error('加密密钥已失效，请重新登录')
  const cached = attachmentKeyCache.get(source)
  if (cached) return cached
  if (!window.crypto?.subtle) throw new Error('当前环境不支持附件加密')
  const material = new TextEncoder().encode('timerecorder-attachment-v1:' + source)
  const digest = await crypto.subtle.digest('SHA-256', material)
  const key = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
  attachmentKeyCache.set(source, key)
  return key
}

export async function encryptAttachmentBlob(blob) {
  const source = getKeyBundle()?.primary
  if (!source) throw new Error('加密密钥已失效，请重新登录')
  const key = await getAttachmentCryptoKeyFor(source)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = await blob.arrayBuffer()
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain)
  const out = new Uint8Array(ATTACHMENT_MAGIC.length + iv.length + cipher.byteLength)
  out.set(ATTACHMENT_MAGIC, 0)
  out.set(iv, ATTACHMENT_MAGIC.length)
  out.set(new Uint8Array(cipher), ATTACHMENT_MAGIC.length + iv.length)
  return new Blob([out], { type: 'application/octet-stream' })
}

function isEncryptedAttachment(bytes) {
  if (bytes.length < ATTACHMENT_MAGIC.length + 12 + 16) return false
  return ATTACHMENT_MAGIC.every((value, i) => bytes[i] === value)
}

export async function decryptAttachmentBytes(bytes) {
  if (!isEncryptedAttachment(bytes)) return bytes
  const iv = bytes.slice(ATTACHMENT_MAGIC.length, ATTACHMENT_MAGIC.length + 12)
  const cipher = bytes.slice(ATTACHMENT_MAGIC.length + 12)
  for (const source of getAttachmentKeySources()) {
    try {
      const key = await getAttachmentCryptoKeyFor(source)
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher)
      return new Uint8Array(plain)
    } catch {
      // try the next historical key
    }
  }
  throw new Error('附件无法解密，请重新登录后重试')
}

export async function decryptAttachmentBase64(b64, mimeType) {
  const bytes = await decryptAttachmentBytes(base64ToBytes(b64))
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' })
}

export async function fetchDecryptedBlob(url, fileName) {
  const token = getToken()
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  const apiBase = window.Capacitor?.isNativePlatform?.() ? 'https://time-recorder-app.vercel.app' : ''
  const res = await fetch(apiBase + url, { headers })
  if (!res.ok) throw new Error('文件加载失败')
  const bytes = await decryptAttachmentBytes(new Uint8Array(await res.arrayBuffer()))
  return new Blob([bytes], { type: mimeFromFileName(fileName) })
}

export async function fetchDecryptedMessageBlob(messageId) {
  const token = getToken()
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  const apiBase = window.Capacitor?.isNativePlatform?.() ? 'https://time-recorder-app.vercel.app' : ''
  const res = await fetch(`${apiBase}/api/messages/${messageId}/file?t=${Date.now()}`, { headers })
  if (!res.ok) throw new Error('附件加载失败')
  const data = await res.json()
  if (!data.file_data) throw new Error('该留声没有附件')
  return decryptAttachmentBase64(data.file_data, data.file_type || 'application/octet-stream')
}

export async function fetchDecryptedChatBlob(relativeId, messageId) {
  const token = getToken()
  const headers = token ? { Authorization: 'Bearer ' + token } : {}
  const apiBase = window.Capacitor?.isNativePlatform?.() ? 'https://time-recorder-app.vercel.app' : ''
  const res = await fetch(
    `${apiBase}/api/relatives/${relativeId}/chat/${messageId}/file?t=${Date.now()}`,
    { headers }
  )
  if (!res.ok) throw new Error('语音加载失败')
  const data = await res.json()
  if (!data.file_data) throw new Error('该消息没有语音附件')
  return decryptAttachmentBase64(data.file_data, data.file_type || 'audio/webm')
}

export async function downloadDecryptedMessageFile(messageId, fileName) {
  const blob = await fetchDecryptedMessageBlob(messageId)
  const objectUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = fileName || '留声'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export async function downloadEncryptedFile(url, fileName) {
  const blob = await fetchDecryptedBlob(url, fileName)
  const objectUrl = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = objectUrl
  a.download = fileName || 'download'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}
