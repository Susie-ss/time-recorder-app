import { useEffect, useRef } from 'react'

const handlers = []

export function pushBackHandler(handler) {
  handlers.push(handler)
  return () => {
    const index = handlers.lastIndexOf(handler)
    if (index >= 0) handlers.splice(index, 1)
  }
}

// Returns true when a screen/modal consumed the back press.
export function runBackHandler() {
  const handler = handlers[handlers.length - 1]
  if (!handler) return false
  handler()
  return true
}

export function useBackHandler(onBack) {
  const ref = useRef(onBack)
  ref.current = onBack
  useEffect(() => pushBackHandler(() => ref.current()), [])
}
