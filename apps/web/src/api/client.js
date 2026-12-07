import axios from 'axios'
import { getToken, setToken, clearEncryptionKeys } from '../lib/crypto'
import { apiBaseUrl } from '../lib/apiBase.js'

const api = axios.create({ baseURL: apiBaseUrl(), timeout: 60000 })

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
    const message = error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')
      ? '请求超时，请检查网络（VPN）后重试'
      : error.response?.data?.error || error.message || '请求失败'
    return Promise.reject(message)
  }
)

export function apiUpload(path, formData, method = 'POST') {
  return api.request({ url: path, method, data: formData, timeout: 180000 })
}

export default api
