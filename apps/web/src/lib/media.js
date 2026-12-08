const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function describeMediaError(err, kind = 'audio') {
  const name = err?.name || ''
  const msg = String(err?.message || err || '')
  const video = kind === 'video'

  if (name === 'NotAllowedError' || name === 'SecurityError' || /permission|denied/i.test(msg)) {
    return video
      ? '系统没有放行相机和麦克风：请到「设置 → 应用 → 时光留声机 → 权限」打开「相机」「麦克风」，再点「开始」重试'
      : '系统没有放行麦克风：请到「设置 → 应用 → 时光留声机 → 权限」打开「麦克风」，再点「开始」重试'
  }
  if (name === 'NotReadableError' || /could not start/i.test(msg)) {
    return video
      ? '摄像头或麦克风启动失败：可能被别的 App 占用，或被手机隐私保护拦截。关掉相机、会议、录音类 App 后再点「开始」重试'
      : '麦克风启动失败：可能被别的 App 占用，或被手机隐私保护拦截。关掉通话、录音类 App 后再点「开始」重试'
  }
  if (name === 'NotFoundError' || /not found/i.test(msg)) {
    return video ? '没有找到可用的摄像头' : '没有找到可用的麦克风'
  }
  if (name === 'NotSupportedError') {
    return '这台手机不支持当前的录制格式，换台设备或改用文字留言再试'
  }
  return `无法启动${video ? '摄像头' : '麦克风'}（${name || '未知原因'}）：${msg}`
}

export async function openMediaStream(constraints) {
  try {
    return await navigator.mediaDevices.getUserMedia(constraints)
  } catch (err) {
    if (err?.name !== 'NotReadableError') throw err
    // 部分机型刚拿到权限时音频服务还没就绪，稍等再试一次
    await sleep(700)
    try {
      return await navigator.mediaDevices.getUserMedia(constraints)
    } catch {
      throw err
    }
  }
}
