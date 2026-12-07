const DEFAULT_PROD_ORIGIN = 'https://time-recorder-app-git-main-ss-xtyy3.vercel.app'

export function isNativeShell() {
  if (typeof window === 'undefined') return false
  return window.Capacitor?.isNativePlatform?.() === true || window.location.protocol === 'capacitor:'
}

export function nativeApiOrigin() {
  const env = import.meta.env || {}
  return (env.VITE_API_BASE || DEFAULT_PROD_ORIGIN).replace(/\/+$/, '')
}

export function apiBaseUrl() {
  return isNativeShell() ? `${nativeApiOrigin()}/api` : '/api'
}
