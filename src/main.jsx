import { StrictMode, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { localizeDocument } from './i18n.js'
import { watchForNewBuild } from './fresh.js'

// rolligan.com = landing; /join (or ?code=ABCD) = join a live game;
// /play = the Android app's start screen; /host = banker mode (Android app only).
// Each screen is its own download, so the landing page doesn't carry the game.
const params = new URLSearchParams(window.location.search)
const path = window.location.pathname.replace(/\/$/, '')
const isJoin = path.endsWith('/join') || params.has('code') || params.has('join')
const load = path.endsWith('/host') ? () => import('./host/HostGame.jsx')
  : path.endsWith('/play') ? () => import('./host/PlayHome.jsx')
  : isJoin ? () => import('./JoinGame.jsx')
  : () => import('./App.jsx')

localizeDocument()
watchForNewBuild()

function show(screen) {
  createRoot(document.getElementById('root')).render(<StrictMode>{createElement(screen.default)}</StrictMode>)
}
// One quick retry for a dropped connection, then a fresh page (once), which also
// covers a page opened in the seconds a new version was going live.
load().catch(() => new Promise((r) => setTimeout(r, 800)).then(load)).then(show).catch((e) => {
  if (sessionStorage.getItem('rol_load_retry')) throw e
  sessionStorage.setItem('rol_load_retry', '1')
  window.location.reload()
})
