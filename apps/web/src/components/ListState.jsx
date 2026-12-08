import React from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

export function ListSkeleton({ rows = 3 }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="glass-card p-4 rounded-2xl border border-slate-800 animate-pulse">
          <div className="h-3 w-1/3 bg-slate-700/60 rounded-full mb-3" />
          <div className="h-2.5 w-2/3 bg-slate-800 rounded-full" />
        </div>
      ))}
    </div>
  )
}

export function ListError({ message, onRetry }) {
  return (
    <div className="text-center py-8 space-y-3" role="alert">
      <AlertCircle className="w-8 h-8 mx-auto text-red-400/80" />
      <p className="text-xs text-slate-400">{message || '加载失败，请检查网络后重试'}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 px-5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center space-x-1.5 active:scale-95 transition-all"
        >
          <RefreshCw size={13} />
          <span>重试</span>
        </button>
      )}
    </div>
  )
}
