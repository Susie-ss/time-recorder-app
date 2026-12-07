export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(blob)
  })
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片读取失败'))
    img.src = url
  })
}

function dataUrlToBlob(dataUrl) {
  const [head, encoded] = String(dataUrl).split(',')
  const mime = head.match(/data:([^;]+)/)?.[1] || 'image/jpeg'
  const binary = atob(encoded || '')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

async function drawScaled(img, maxSize, quality) {
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return dataUrlToBlob(canvas.toDataURL('image/jpeg', quality))
}

export async function compressImageFile(file, maxSize = 1024, quality = 0.85) {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const blob = await drawScaled(img, maxSize, quality)
    const base = String(file.name || 'photo').replace(/\.[^.]+$/, '')
    return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function compressBlobToDataUrl(blob, maxSize = 1024, quality = 0.85) {
  const url = URL.createObjectURL(blob)
  try {
    const img = await loadImage(url)
    const scaled = await drawScaled(img, maxSize, quality)
    return blobToDataUrl(scaled)
  } finally {
    URL.revokeObjectURL(url)
  }
}
