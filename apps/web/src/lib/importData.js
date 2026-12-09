import { unzipSync, strFromU8 } from 'fflate'
import { useStore } from '../store'

const MANIFEST_NAME = '备份说明与数据.json'

// 把导出的明文备份重新加密写回账号。备份里的录音、录像和附件文件
// 只能从 zip 的文件夹里手动取，这里不恢复。
// beforeImport 在解析完备份、写入之前调用；返回 false 表示放弃导入。
export async function importBackup(file, onProgress = () => {}, beforeImport = null) {
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const raw = entries[MANIFEST_NAME]
  if (!raw) throw new Error('这不是时光留声机的备份包（缺少数据文件）')
  let manifest
  try {
    manifest = JSON.parse(strFromU8(raw))
  } catch {
    throw new Error('备份里的数据文件已损坏')
  }
  if (manifest?.app !== '时光留声机' || !Array.isArray(manifest.messages)) {
    throw new Error('备份文件格式不对')
  }
  if (beforeImport && beforeImport(manifest) === false) return null

  const store = useStore.getState()
  const groups = [manifest.messages, manifest.assets, manifest.relatives]
  const total = groups.reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0)
  let done = 0
  const tick = () => { done += 1; onProgress(done, total) }
  const result = { messages: 0, assets: 0, relatives: 0, chats: 0, skippedFiles: 0, failed: 0, exportedAt: manifest.exported_at || '' }

  // 导出时最新的在前，倒过来导入，列表顺序才和原来一致
  const messages = Array.isArray(manifest.messages) ? [...manifest.messages].reverse() : []
  for (const msg of messages) {
    try {
      if (msg?.type === 'text') {
        await store.addMessage({
          type: 'text',
          title: msg.title || '无标题',
          content: msg.content || '',
          recipient: msg.recipient || '未注明收件人',
          contact: msg.contact || '',
          send_type: msg.send_type || 'death_immediate',
          send_time: msg.send_time || ''
        })
        result.messages += 1
      } else if (msg?.file_name) {
        result.skippedFiles += 1
      }
    } catch { result.failed += 1 }
    tick()
  }

  const assets = Array.isArray(manifest.assets) ? manifest.assets : []
  for (const asset of assets) {
    try {
      if (!asset?.type || !asset?.title) throw new Error('invalid asset')
      await store.addAsset({
        type: asset.type,
        title: asset.title,
        content: asset.content || '',
        tags: Array.isArray(asset.tags) ? asset.tags : []
      })
      result.assets += 1
      if (asset.file_name) result.skippedFiles += 1
    } catch { result.failed += 1 }
    tick()
  }

  const idMap = {}
  const relatives = Array.isArray(manifest.relatives) ? manifest.relatives : []
  for (const rel of relatives) {
    try {
      if (!rel?.name || !rel?.relation || !rel?.personality) throw new Error('invalid relative')
      const created = await store.addRelative({
        name: rel.name,
        relation: rel.relation,
        personality: rel.personality,
        memories: Array.isArray(rel.memories) ? rel.memories : []
      })
      idMap[rel.id] = created.id
      if (rel.tts_voice) await store.updateRelative(created.id, { tts_voice: rel.tts_voice })
      if (rel.chat_provider) await store.updateRelative(created.id, { chat_provider: rel.chat_provider })
      result.relatives += 1
      result.skippedFiles += (Array.isArray(rel.materials) ? rel.materials : []).filter((m) => m?.file_name).length
    } catch { result.failed += 1 }
    tick()
  }

  const chats = manifest.chats && typeof manifest.chats === 'object' ? manifest.chats : {}
  for (const [oldId, items] of Object.entries(chats)) {
    const newId = idMap[oldId]
    const list = Array.isArray(items) ? items : []
    if (!newId || list.length === 0) continue
    for (let i = 0; i < list.length - 1; i += 1) {
      const userMsg = list[i]
      const aiMsg = list[i + 1]
      if (userMsg?.role !== 'user' || aiMsg?.role !== 'assistant') continue
      const reply = aiMsg.content || ''
      if (!reply.trim()) continue
      try {
        await store.sendChat(newId, { message: userMsg.content || '', reply })
        result.chats += 1
      } catch { result.failed += 1 }
      i += 1
    }
  }

  return result
}
