// FEAT-ROL-028 / 029 (web + Android TWA): game sounds and screen-reader
// announcements, shared by the host board and the join page.
//
// Sounds: the same six files as the iOS app (public/sounds, from
// rolligan-ios Scripts/make-sounds.py + the shipped bank/bust/win). Web Audio,
// so a sound never pauses music; on Safari the audio session is "ambient"
// (mixes with other audio, follows the silent switch). On by default; the
// "Sounds" toggle is stored in this browser.
//
// Announcements: one visually hidden aria-live region. Parts said within a
// short window are joined into one line (a roll moves the pot AND passes the
// dice), so they don't cut each other off.

import { useSyncExternalStore } from 'react'
import { t } from '../i18n.js'

const KEY = 'rol.soundsOn'
const listeners = new Set()
let ctx = null
const buffers = {}

export function soundsOn() {
  try { return localStorage.getItem(KEY) !== '0' } catch { return true }
}
export function setSoundsOn(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode */ }
  listeners.forEach((l) => l())
}
export function useSoundsOn() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, soundsOn, () => true)
}

function audio() {
  if (ctx) return ctx
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  try { if (navigator.audioSession) navigator.audioSession.type = 'ambient' } catch { /* unsupported */ }
  ctx = new AC()
  return ctx
}

async function load(name) {
  if (buffers[name]) return buffers[name]
  const a = audio(); if (!a) return null
  const res = await fetch(`/sounds/${name}.wav`)
  buffers[name] = await a.decodeAudioData(await res.arrayBuffer())
  return buffers[name]
}

/** Play one of: roll, doubles, bank, bust, round, win. Silently does nothing on failure. */
export function playSound(name) {
  if (!soundsOn()) return
  const a = audio(); if (!a) return
  if (a.state === 'suspended') a.resume().catch(() => {})
  load(name).then((buf) => {
    if (!buf) return
    const src = a.createBufferSource()
    src.buffer = buf
    src.connect(a.destination)
    src.start()
  }).catch(() => {})
}

// ── Announcements ───────────────────────────────────────────────────────────
let parts = []
let timer = null
let region = null

function liveRegion() {
  if (region && document.body.contains(region)) return region
  region = document.createElement('div')
  region.setAttribute('aria-live', 'polite')
  region.setAttribute('role', 'status')
  Object.assign(region.style, {
    position: 'absolute', width: '1px', height: '1px', margin: '-1px', padding: 0,
    overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
  })
  document.body.appendChild(region)
  return region
}

/** Queue `text` for screen readers; parts within 250 ms are read as one line. */
export function announce(text) {
  if (!text) return
  parts.push(text)
  clearTimeout(timer)
  timer = setTimeout(() => {
    const line = parts.join('. ')
    parts = []
    const r = liveRegion()
    r.textContent = ''
    // A fresh text node after a tick makes screen readers read repeats too.
    setTimeout(() => { r.textContent = line }, 30)
  }, 250)
}

export const rolledPhrase = (a, b) => t('Rolled {0} and {1}, total {2}', a, b, a + b)
/** Real dice: the banker typed a total, the faces on screen are made up. */
export const rollPhrase = (a, b, virtual) => (virtual ? rolledPhrase(a, b) : t('Rolled {0}', a + b))
