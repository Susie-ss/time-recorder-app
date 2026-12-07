import axios from 'axios'
import { getToken, setToken, clearEncryptionKeys } from '../lib/crypto'

const isCapacitorNative = typeof window !== 'undefined' &&
  (window.Capacitor?.isNativePlatform?.() === true || window.location.protocol === 'capacitor:')

const baseURL = isCapacitorNative
  ? 'https://time-recorder-app.vercel.app/api'
  : '/api'

const api = axios.create({ baseURL })

api.interceptors.request.use((cfg) => {
  const token = getToken()
  if (token) cfg.headers.Authorization = `Bearer ${token}`
  return cfg
})

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      setToken(null)
      clearEncryptionKeys()
      window.dispatchEvent(new CustomEvent('tr:auth-expired'))
    }
    const message = error.response?.data?.error || error.message || '请求失败'
    return Promise.reject(message)
  }
)

export function apiUpload(path, formData, method = 'POST') {
  return api.request({ url: path, method, data: formData })
}

export default api
