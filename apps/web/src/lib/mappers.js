import { decryptContent, decryptArray, decryptJsonItem } from './crypto'

export function mapAsset(asset) {
  const tags = Array.isArray(asset.tags)
    ? decryptArray(asset.tags)
    : (asset.tags ? decryptContent(asset.tags) : [])
  return {
    ...asset,
    title: decryptContent(asset.title || ''),
    content: decryptContent(asset.content) || '',
    tags: Array.isArray(tags) ? tags : (tags ? [tags] : [])
  }
}

export function mapMessage(message) {
  const { file_data, ...rest } = message
  return {
    ...rest,
    has_file: !!message.file_name,
    title: decryptContent(message.title || ''),
    recipient: decryptContent(message.recipient || ''),
    contact: decryptContent(message.contact || '') || '',
    send_time: decryptContent(message.send_time || '') || '',
    content: decryptContent(message.content) || ''
  }
}

export function mapRelative(relative) {
  return {
    ...relative,
    name: decryptContent(relative.name || ''),
    relation: decryptContent(relative.relation || ''),
    personality: decryptContent(relative.personality || ''),
    memories: Array.isArray(relative.memories) ? decryptArray(relative.memories) : [],
    trained_assets: Array.isArray(relative.trained_assets)
      ? relative.trained_assets.map(decryptJsonItem)
      : []
  }
}

export function normalizeChatMessage(message) {
  return {
    ...message,
    content: decryptContent(message.content || '') || ''
  }
}
