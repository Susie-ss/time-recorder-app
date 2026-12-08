import React, { useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const pad = (n) => String(n).padStart(2, '0')

function parseValue(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  return { year, month, day }
}

function toValue(year, month, day) {
  return `${year}-${pad(month + 1)}-${pad(day)}`
}

export default function DatePicker({ value, onChange, placeholder = '选择日期', disablePast = false }) {
  const selected = parseValue(value)
  const today = new Date()
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => (
    selected ? { year: selected.year, month: selected.month } : { year: today.getFullYear(), month: today.getMonth() }
  ))

  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const firstWeekday = new Date(view.year, view.month, 1).getDay()
  const days = useMemo(() => Array.from({ length: daysInMonth }, (_, i) => i + 1), [daysInMonth])

  const toggle = () => {
    setOpen((current) => {
      if (!current) {
        const anchor = selected || { year: today.getFullYear(), month: today.getMonth() }
        setView({ year: anchor.year, month: anchor.month })
      }
      return !current
    })
  }

  const canGoPrev = !disablePast
    || new Date(view.year, view.month, 1).getTime() > new Date(today.getFullYear(), today.getMonth(), 1).getTime()

  const shiftMonth = (delta) => {
    if (delta < 0 && !canGoPrev) return
    const next = new Date(view.year, view.month + delta, 1)
    setView({ year: next.getFullYear(), month: next.getMonth() })
  }

  const choose = (day) => {
    onChange(toValue(view.year, view.month, day))
    setOpen(false)
  }

  const chooseToday = () => {
    onChange(toValue(today.getFullYear(), today.getMonth(), today.getDate()))
    setOpen(false)
  }

  const label = selected ? `${selected.year}年${selected.month + 1}月${selected.day}日` : placeholder

  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        className="w-full bg-slate-800 text-left text-xs rounded-xl px-4 py-3 outline-none flex items-center justify-between active:scale-[0.99] transition-transform"
      >
        <span className={selected ? 'text-white' : 'text-slate-500'}>{label}</span>
        <CalendarDays size={14} className="text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="mt-2 rounded-2xl border border-slate-700 bg-slate-900/60 p-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              disabled={!canGoPrev}
              aria-label="上个月"
              className="w-10 h-10 flex items-center justify-center rounded-full text-slate-300 bg-slate-800 border border-slate-700 active:scale-90 transition-all disabled:opacity-30 disabled:active:scale-100"
            >
              <ChevronLeft size={16} />
            </button>
            <p className="text-xs font-bold text-slate-200">{view.year}年{view.month + 1}月</p>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="下个月"
              className="w-10 h-10 flex items-center justify-center rounded-full text-slate-300 bg-slate-800 border border-slate-700 active:scale-90 transition-all"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mt-2">
            {WEEKDAYS.map((weekday) => (
              <span key={weekday} className="text-center text-[10px] text-slate-500 py-1">{weekday}</span>
            ))}
            {Array.from({ length: firstWeekday }, (_, i) => <span key={`blank-${i}`} />)}
            {days.map((day) => {
              const isSelected = selected
                && selected.year === view.year
                && selected.month === view.month
                && selected.day === day
              const isToday = today.getFullYear() === view.year
                && today.getMonth() === view.month
                && today.getDate() === day
              const isPast = disablePast && new Date(view.year, view.month, day).getTime() < todayStart
              return (
                <button
                  key={day}
                  type="button"
                  disabled={isPast}
                  aria-label={isPast ? `${view.month + 1}月${day}日（已过去）` : `${view.month + 1}月${day}日`}
                  onClick={() => !isPast && choose(day)}
                  className={`h-10 rounded-lg text-xs transition-colors
                    ${isPast
                      ? 'text-slate-600 opacity-40 cursor-not-allowed'
                      : isSelected
                        ? 'bg-indigo-600 text-white font-bold'
                        : isToday
                          ? 'border border-indigo-500/50 text-indigo-300'
                          : 'text-slate-300 hover:bg-slate-800'}`}
                >
                  {day}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={chooseToday}
            className="w-full mt-2 py-2 text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 active:scale-[0.99] transition-all"
          >
            选择今天
          </button>
        </div>
      )}
    </div>
  )
}
