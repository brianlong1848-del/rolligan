// Keep the screen on while a live game is on it. A phone that locks drops its
// connection, and the next thing its owner sees is an old pot. The lock is
// released by the browser whenever the tab is hidden, so take it again each
// time the tab comes back. No-op where the Wake Lock API is missing.
import { useEffect } from 'react'

export function keepAwake() {
  if (typeof navigator === 'undefined' || !navigator.wakeLock) return () => {}
  let lock = null, done = false
  const take = async () => {
    if (done || document.visibilityState !== 'visible' || lock) return
    try {
      const l = await navigator.wakeLock.request('screen')
      if (done) { l.release().catch(() => {}); return }
      lock = l
      l.addEventListener('release', () => { if (lock === l) lock = null })
    } catch { /* battery saver or not allowed: the game still works */ }
  }
  take()
  document.addEventListener('visibilitychange', take)
  return () => {
    done = true
    document.removeEventListener('visibilitychange', take)
    lock?.release().catch(() => {})
    lock = null
  }
}

/** Hold the screen awake while `on` is true. */
export function useKeepAwake(on) {
  useEffect(() => (on ? keepAwake() : undefined), [on])
}
