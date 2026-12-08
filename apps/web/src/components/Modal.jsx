import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useBackHandler } from '../lib/backStack'

export default function Modal({ children, onClose, fullscreen = false }) {
  useBackHandler(onClose)

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [])

  return createPortal(
    <div
      id="modal-overlay"
      className="fixed inset-0 modal-backdrop z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        id="modal-content"
        role="dialog"
        aria-modal="true"
        className={`relative w-full bg-[#131d31] max-w-md rounded-t-[40px] sm:rounded-[40px] p-8 shadow-2xl overflow-y-auto no-scrollbar border border-slate-800 animate-slide-up
          ${fullscreen ? 'h-full rounded-none max-h-none' : 'max-h-[95vh]'}`}
      >
        <button
          onClick={onClose}
          aria-label="关闭"
          className="absolute right-6 top-6 w-8 h-8 flex items-center justify-center text-slate-400 bg-slate-800 rounded-full hover:bg-slate-700 z-10 border border-slate-700 active:scale-90 transition-all"
        >
          <X className="w-4 h-4" />
        </button>
        {children}
      </div>
    </div>,
    document.body
  )
}
