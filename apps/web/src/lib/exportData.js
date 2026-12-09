import { zip, strToU8 } from 'fflate'
import api from '../api/client'
import { isNativeShell } from './apiBase'
import { fetchDecryptedBlob, fetchDecryptedMessageBlob, fetchDecryptedChatBlob } from './crypto'
import { mapMessage } from './mappers'
import { useStore } from '../store'

function safePart(name, fallback) {
  const clean = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 80).trim()
  return clean || fallback
}

async function addFile(files, folder, base, blob, used) {
  if (!blob || !blob.size) return
  const extMatch = /\.[a-z0-9]{1,8}$/i.exec(String(base || ''))
  const stem = safePart(base.replace(extMatch || '', ''), 'file')
  const ext = extMatch ? extMatch[0] : ''
  let name = `${stem}${ext}`
  let n = 2
  const key = (candidate) => `${folder}/${candidate}`
  while (used.has(key(name))) {
    name = `${stem}_${n}${ext}`
    n += 1
  }
  used.add(key(name))
  files[key(name)] = new Uint8Array(await blob.arrayBuffer())
}

// Builds a plaintext backup zip on the device: metadata JSON plus every
// decrypted attachment. Export happens client-side because only the device
// holds the decryption keys.
export async function exportAllData() {
  const { user, assets, relatives, fetchChat } = useStore.getState()

  const messages = []
  let offset = 0
  for (;;) {
    const data = await api.get(`/messages?limit=100&offset=${offset}`)
    messages.push(...(data.messages || []).map(mapMessage))
    if (!data.hasMore) break
    offset += 100
    if (offset > 5000) break
  }

  const files = {}
  const used = new Set()

  for (const msg of messages) {
    if (!msg.has_file) continue
    try {
      const blob = await fetchDecryptedMessageBlob(msg.id)
      await addFile(files, '留声附件', `${safePart(msg.title, '留声')}_${msg.file_name || ''}`, blob, used)
    } catch { /* skip broken attachment */ }
  }

  for (const asset of assets) {
    if (!asset.file_url) continue
    try {
      const blob = await fetchDecryptedBlob(asset.file_url, asset.file_name)
      await addFile(files, '资产附件', `${safePart(asset.title, '资产')}_${asset.file_name || ''}`, blob, used)
    } catch { /* skip broken attachment */ }
  }

  const chatsByRelative = {}
  for (const rel of relatives) {
    let chat = []
    try { chat = await fetchChat(rel.id) } catch { /* chat stays empty */ }
    chatsByRelative[rel.id] = chat

    for (const material of rel.materials || []) {
      if (!material.file_url) continue
      try {
        const blob = await fetchDecryptedBlob(material.file_url, material.file_name)
        await addFile(files, '陪伴素材', `${safePart(rel.name, '亲人')}_${material.file_name || ''}`, blob, used)
      } catch { /* skip broken attachment */ }
    }

    for (const item of chat) {
      if (item.type !== 'voice') continue
      try {
        const blob = await fetchDecryptedChatBlob(rel.id, item.id)
        await addFile(files, '陪伴语音', `${safePart(rel.name, '亲人')}_${item.id}`, blob, used)
      } catch { /* skip broken attachment */ }
    }
  }

  const stripFileData = ({ file_data, ...rest }) => rest
  const manifest = {
    app: '时光留声机',
    exported_at: new Date().toISOString(),
    note: '本压缩包是解密后的明文备份，包含全部文字与附件，请妥善保管，不要发给不信任的人。',
    user: {
      name: user?.name,
      email: user?.email,
      heartbeat_interval: user?.heartbeat_interval,
      last_heartbeat: user?.last_heartbeat,
      created_at: user?.created_at
    },
    messages: messages.map(stripFileData),
    assets,
    relatives: relatives.map((rel) => ({ ...rel, materials: (rel.materials || []).map(stripFileData) })),
    chats: chatsByRelative
  }
  files['备份说明与数据.json'] = strToU8(JSON.stringify(manifest, null, 2))

  const zipped = await new Promise((resolve, reject) => {
    zip(files, (err, data) => (err ? reject(err) : resolve(data)))
  })
  return new Blob([zipped], { type: 'application/zip' })
}

export async function saveExportZip(blob) {
  const name = `时光留声机备份_${new Date().toISOString().slice(0, 10)}.zip`
  if (isNativeShell()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const result = await Filesystem.writeFile({ path: name, data: blob, directory: Directory.Cache })
    await Share.share({ title: name, url: result.uri })
    return name
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return name
}
