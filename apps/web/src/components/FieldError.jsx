import React from 'react'

export default function FieldError({ id, children, className = '' }) {
  if (!children) return null
  return (
    <p id={id} role="alert" className={`mt-1.5 text-[11px] leading-relaxed text-red-400 ${className}`}>
      {children}
    </p>
  )
}
