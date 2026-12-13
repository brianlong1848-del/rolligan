// Always the newest Rolligan (web + the Android app, which is this site in an
// app shell). A page left open for days would otherwise keep running old game
// code against newer phones. Each deploy writes /version.json; when the page
// comes back to the front after a minute or more away, and no game is on
// screen, a newer build means one reload.
/* global __BUILD_ID__ */
const BUILD = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'
const AWAY_MS = 60_000
let busy = false
let hiddenAt = 0

/** Screens with a live game on them call this so they are never reloaded mid-game. */
export function setLiveGame(on) { busy = !!on }

async function check() {
  if (busy || BUILD === 'dev' || document.visibilityState !== 'visible') return
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return
    const { build } = await r.json()
    if (!build || build === BUILD || busy) return
    // One reload per new build, so a slow CDN edge can never cause a loop.
    if (sessionStorage.getItem('rol_reloaded_for') === build) return
    sessionStorage.setItem('rol_reloaded_for', build)
    window.location.reload()
  } catch { /* offline: keep playing */ }
}

export function watchForNewBuild() {
  if (typeof document === 'undefined' || BUILD === 'dev') return
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
    if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) check()
  })
  // Restored from the back/forward cache: the page may be days old.
  window.addEventListener('pageshow', (e) => { if (e.persisted) check() })
}
