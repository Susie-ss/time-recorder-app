import React, { useState } from 'react'
import { useStore } from '../store'
import api from '../api/client'
import Modal from './Modal'
import FieldError from './FieldError'
import { applyTheme, getThemeSetting } from '../lib/theme'
import { getModelSettings, saveModelSettings } from '../lib/modelSettings'

const PRESETS = [
  { value: 1, label: '⚡ 每天检查' },
  { value: 7, label: '📅 每周检查' },
  { value: 30, label: '⏳ 每月检查' },
  { value: 90, label: '🗃️ 每季检查' }
]

const MODEL_PROVIDERS = [
  { value: 'local', label: '本机模板', desc: '不联网，回复是提前写好的句子' },
  { value: 'free', label: '免费在线', desc: '第三方免费服务，会按你说的话回复' },
  { value: 'custom', label: '自定义模型', desc: '你购买的接口' }
]

export default function SettingsModal({ onClose }) {
  const { user, updateUser, showToast } = useStore()
  const [theme, setTheme] = useState(getThemeSetting)
  const [days, setDays] = useState(Number(user?.heartbeat_interval) || 30)
  const [model, setModel] = useState(getModelSettings)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const clearError = (key) => setErrors((current) => (current[key] ? { ...current, [key]: '' } : current))
  const setModelField = (key, value) => {
    setModel((current) => ({ ...current, [key]: value }))
    clearError(key)
  }

  const chooseTheme = (value) => {
    applyTheme(value)
    setTheme(value)
  }

  const runConnectionTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const data = await api.post('/ai/test', {
        provider: 'custom',
        baseUrl: model.chatBaseUrl,
        apiKey: model.apiKey,
        model: model.chatModel
      })
      setTestResult({ ok: true, message: `连接成功，模型已回复${data.reply ? `：「${data.reply}」` : ''}` })
    } catch (err) {
      setTestResult({ ok: false, message: '连接失败：' + err })
    } finally {
      setTesting(false)
    }
  }

  const save = async () => {
    const interval = Number(days)
    const next = {}
    if (!Number.isFinite(interval) || interval < 1 || interval > 365) {
      next.days = '填 1 到 365 之间的天数，比如 30'
    }
    if (model.provider === 'custom') {
      if (!String(model.chatBaseUrl || '').trim()) next.chatBaseUrl = '填接口地址，聊天时会发到这里'
      if (!String(model.chatModel || '').trim()) next.chatModel = '填模型名，比如 deepseek-chat'
      if (!String(model.apiKey || '').trim()) next.apiKey = '填服务的 API Key'
    }
    if (Object.keys(next).length) {
      setErrors(next)
      return
    }
    setLoading(true)
    try {
      const data = await api.patch('/auth/profile', {
        name: user?.name,
        heartbeat_interval: Math.round(interval)
      })
      updateUser(data.user || data)
      saveModelSettings(model)
      showToast('设置已保存', 'success')
      onClose()
    } catch (err) {
      setErrors((current) => ({ ...current, submit: '保存失败：' + err }))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="space-y-6">
        <div>
          <h3 className="text-xl font-bold text-slate-200">外观</h3>
          <p className="text-xs text-slate-400 mt-1 mb-3">
            选一个配色，立即生效。跟随系统会随手机深浅色自动切换。
          </p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { value: 'system', label: '🖥️ 跟随系统' },
              { value: 'light', label: '☀️ 浅色' },
              { value: 'dark', label: '🌙 深色' }
            ].map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => chooseTheme(value)}
                className={`theme-option p-3 rounded-xl border text-xs font-bold transition-all ${theme === value ? 'theme-option-active' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-800 pt-6">
          <h3 className="text-xl font-bold text-slate-200">陪伴模型</h3>
          <p className="text-xs text-slate-400 mt-1 mb-3">
            决定聊天回复从哪里来。默认用免费在线模型，会结合你说的话回复；不方便联网时再换成本机模板。
          </p>
          <div className="space-y-2">
            {MODEL_PROVIDERS.map(({ value, label, desc }) => (
              <button
                key={value}
                type="button"
                onClick={() => setModelField('provider', value)}
                className={`w-full p-3 rounded-xl border text-left transition-all
                  ${model.provider === value
                    ? 'border-indigo-500 bg-indigo-950/30'
                    : 'border-slate-700 hover:bg-slate-800'}`}
              >
                <span className={`text-xs font-bold ${model.provider === value ? 'text-indigo-300' : 'text-slate-300'}`}>
                  {label}
                </span>
                <span className="text-[10px] text-slate-500 ml-2">{desc}</span>
              </button>
            ))}
          </div>

          {model.provider === 'free' && (
            <p className="mt-3 text-[10px] leading-relaxed text-amber-200/80 bg-amber-950/20 border border-amber-900/30 rounded-xl px-3 py-2">
              免费在线模型由第三方服务提供，对话内容会发送给它处理，请不要在其中填写敏感信息。
            </p>
          )}

          {model.provider === 'custom' && (
            <div className="mt-3 space-y-2">
              <input
                value={model.chatBaseUrl}
                onChange={(event) => setModelField('chatBaseUrl', event.target.value)}
                placeholder="接口地址，如 https://api.deepseek.com/v1"
                aria-invalid={!!errors.chatBaseUrl}
                aria-describedby={errors.chatBaseUrl ? 'err-chat-base' : undefined}
                className="w-full p-3 bg-slate-800 border-none rounded-xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
              />
              <FieldError id="err-chat-base">{errors.chatBaseUrl}</FieldError>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <input
                    value={model.chatModel}
                    onChange={(event) => setModelField('chatModel', event.target.value)}
                    placeholder="模型名，如 deepseek-chat"
                    aria-invalid={!!errors.chatModel}
                    aria-describedby={errors.chatModel ? 'err-chat-model' : undefined}
                    className="w-full p-3 bg-slate-800 border-none rounded-xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                  <FieldError id="err-chat-model">{errors.chatModel}</FieldError>
                </div>
                <div>
                  <input
                    type="password"
                    value={model.apiKey}
                    onChange={(event) => setModelField('apiKey', event.target.value)}
                    placeholder="API Key"
                    autoComplete="off"
                    aria-invalid={!!errors.apiKey}
                    aria-describedby={errors.apiKey ? 'err-api-key' : undefined}
                    className="w-full p-3 bg-slate-800 border-none rounded-xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
                  />
                  <FieldError id="err-api-key">{errors.apiKey}</FieldError>
                </div>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-500">
                Key 只加密保存在这台设备上，不会写进服务器数据库。换设备或清除浏览器数据后需要重新填写。
              </p>
              <button
                type="button"
                onClick={runConnectionTest}
                disabled={testing || !model.chatBaseUrl?.trim() || !model.chatModel?.trim() || !model.apiKey?.trim()}
                aria-label="测试模型连接"
                className="w-full py-2.5 rounded-xl border border-indigo-500/60 text-indigo-300 text-xs font-bold disabled:opacity-40 active:scale-95 transition-all"
              >
                {testing ? '正在测试…' : '测试连接'}
              </button>
              {testResult && (
                <p
                  role="status"
                  className={`text-[10px] leading-relaxed rounded-xl px-3 py-2 border ${
                    testResult.ok
                      ? 'text-emerald-400 bg-emerald-950/20 border-emerald-900/30'
                      : 'text-red-400 bg-red-950/20 border-red-900/30'
                  }`}
                >
                  {testResult.message}
                </p>
              )}
              <p className="text-[10px] leading-relaxed text-slate-400 pt-1">
                要让照片动起来，还需填写支持「图片转视频」的服务接口（返回视频地址）：
              </p>
              <input
                value={model.animateBaseUrl}
                onChange={(event) => setModelField('animateBaseUrl', event.target.value)}
                placeholder="照片动效接口（可选）"
                className="w-full p-3 bg-slate-800 border-none rounded-xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
              />
              <input
                value={model.animateModel}
                onChange={(event) => setModelField('animateModel', event.target.value)}
                placeholder="动效模型名（可选）"
                className="w-full p-3 bg-slate-800 border-none rounded-xl text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
              />
            </div>
          )}
        </div>

        <div className="border-t border-slate-800 pt-6">
          <h3 className="text-xl font-bold text-slate-200">报平安提醒</h3>
          <p className="text-xs text-slate-400 mt-1">
            隔多久提醒你报一次平安。现在只提醒，不会自动发送任何内容。
          </p>
        </div>

        <div className="space-y-5">
          <div>
            <label className="text-xs font-bold text-slate-400 uppercase block mb-3">常用周期</label>
            <div className="grid grid-cols-2 gap-3">
              {PRESETS.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => { setDays(value); clearError('days') }}
                  className={`p-3 rounded-xl border transition-all text-xs font-bold
                    ${Number(days) === value
                      ? 'border-indigo-500 text-indigo-400 bg-indigo-950/30'
                      : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 uppercase block mb-2">自定义天数</label>
            <div className="relative">
              <input
                type="number"
                min="1"
                max="365"
                value={days}
                onChange={(event) => { setDays(event.target.value); clearError('days') }}
                aria-invalid={!!errors.days}
                aria-describedby={errors.days ? 'err-days' : undefined}
                className="w-full p-4 bg-slate-800 border-none rounded-2xl text-sm font-bold text-white pr-16 focus:ring-1 focus:ring-blue-500 outline-none"
              />
              <span className="absolute right-4 top-4 text-slate-500 text-xs">天一次</span>
            </div>
            <FieldError id="err-days">{errors.days}</FieldError>
          </div>
        </div>

        <FieldError className="mb-0">{errors.submit}</FieldError>
        <button
          onClick={save}
          disabled={loading}
          className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-bold active:scale-95 transition-all disabled:opacity-50"
        >
          {loading ? '保存中…' : '保存'}
        </button>
      </div>
    </Modal>
  )
}
