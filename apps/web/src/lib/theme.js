const THEME_KEY = 'timerecorder_theme'

export function getThemeSetting() {
  try { return localStorage.getItem(THEME_KEY) || 'system' } catch { return 'system' }
}

export function resolveTheme(setting) {
  if (setting === 'light' || setting === 'dark') return setting
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function applyTheme(setting, persist = true) {
  const resolved = resolveTheme(setting)
  document.documentElement.classList.toggle('light', resolved === 'light')
  document.documentElement.dataset.themeSetting = setting
  if (persist) {
    try { localStorage.setItem(THEME_KEY, setting) } catch {}
  }
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f6fb' : '#090d16')
}

export function initTheme() {
  const setting = getThemeSetting()
  applyTheme(setting, false)
  const media = window.matchMedia?.('(prefers-color-scheme: light)')
  if (!media) return () => {}
  const onChange = () => {
    if (getThemeSetting() === 'system') applyTheme('system', false)
  }
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}
