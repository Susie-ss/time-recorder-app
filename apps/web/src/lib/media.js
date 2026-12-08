export function describeMediaError(err) {
  const name = err?.name || ''
  const msg = String(err?.message || err || '')
  if (name === 'NotAllowedError' || /permission|denied/i.test(msg)) {
    return '麦克风/摄像头权限被拒绝，请到「设置 → 应用 → 时光留声机 → 权限」里允许后重试'
  }
  if (name === 'NotReadableError' || /could not start audio source/i.test(msg)) {
    return '麦克风被系统拦截或正被占用，请检查系统权限（部分手机有单独的隐私保护开关）后重试'
  }
  if (name === 'NotFoundError' || /requested device not found/i.test(msg)) {
    return '没有找到可用的麦克风或摄像头'
  }
  return '无法访问麦克风或摄像头：' + msg
}
