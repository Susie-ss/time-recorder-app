import React from 'react'
import { useStore } from '../store'

const COLORS = {
  info: 'bg-blue-600',
  success: 'bg-emerald-600',
  error: 'bg-red-600',
  warning: 'bg-amber-600'
}

export default function Toast() {
  const { toast } = useStore()
  if (!toast) return null

  return (
    <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center space-y-2 pointer-events-none">
      <div
        role={toast.type === 'error' ? 'alert' : 'status'}
        aria-live={toast.type === 'error' ? 'assertive' : 'polite'}
        className={`${COLORS[toast.type] || COLORS.info} text-white px-4 py-2 rounded-full text-xs font-semibold shadow-lg toast-enter`}
      >
        {toast.msg}
      </div>
    </div>
  )
}
