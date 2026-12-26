import { useCallback, useEffect, useRef, useState } from 'react'
import { t, lang } from './i18n.js'
import TryRound from './home/TryRound.jsx'
import './home/home.css'

const APP_STORE_URL = 'https://apps.apple.com/us/app/rolligan/id6774974562'
// Google Play — live 2026-11-07 (FEAT-ROL-022). The referrer shows up in Play Console → Acquisition.
const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.clarendonlabs.rolligan&referrer=' +
  encodeURIComponent('utm_source=rolligan.com&utm_medium=badge&utm_campaign=website')

/** App pictures from 1.4.7, one per site language (public/shots/v147). */
const shot = (name) => `/shots/v147/${name}-${lang}.webp`

function StoreBadges() {
  return (
    <div className="badges">
      <a className="badge" href={APP_STORE_URL} target="_blank" rel="noreferrer" aria-label={t('Download Rolligan on the App Store')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.45 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
        </svg>
        <span><small>{t('Download on the')}</small>App Store</span>
      </a>
      <a className="badge" href={PLAY_STORE_URL} target="_blank" rel="noreferrer" aria-label={t('Get Rolligan on Google Play')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#00d7fe" d="M3.6 2.3 13.4 12 3.6 21.7c-.4-.2-.6-.7-.6-1.2V3.5c0-.5.2-1 .6-1.2z" />
          <path fill="#ffce00" d="m16.6 15.2-3.2-3.2 3.2-3.2 3.9 2.2c1.1.6 1.1 1.4 0 2z" />
          <path fill="#ff3a44" d="M13.4 12 3.6 21.7c.4.3 1 .3 1.6 0l11.4-6.5z" />
          <path fill="#00f076" d="M13.4 12 16.6 8.8 5.2 2.3c-.6-.3-1.2-.3-1.6 0z" />
        </svg>
        <span><small>{t('Get it on')}</small>Google Play</span>
      </a>
    </div>
  )
}

function Device({ kind, name, alt }) {
  const [w, h] = { iphone: [720, 1564], ipad: [1200, 1600], android: [720, 1475] }[kind]
  return (
    <figure className={`device device--${kind}`}>
      {kind === 'android' && <span className="device-url" aria-hidden="true">rolligan.com</span>}
      <img src={shot(name)} alt={alt} width={w} height={h} loading="lazy" decoding="async" />
    </figure>
  )
}

function Hero() {
  const [phase, setPhase] = useState('ready')
  const onPhase = useCallback((p) => setPhase(p), [])
  return (
    <header className={`hero is-${phase}`} id="top">
      <nav className="nav" aria-label={t('Primary')}>
        <a href="#top" className="nav-logo" aria-label={t('Rolligan home')}>Rolligan</a>
        <div className="nav-links">
          <a href="#round">{t('How it works')}</a>
          <a href="#duo">iPhone Duo</a>
          <a href="#join">{t('Join a game')}</a>
          <a href="#get" className="nav-cta">{t('Get the app')}</a>
        </div>
      </nav>
      <div className="hero-grid">
        <div className="hero-text">
          <h1><span>{t('Push your luck.')}</span> <span>{t('Bank before the 7.')}</span></h1>
          <p className="hero-sub">{t('The dice game where we can hang out, laugh, and not have to strategize while playing.')}</p>
          <StoreBadges />
          <p className="hero-price">{t('For 2+ players. First 3 games free, then $2.99 once.')}</p>
        </div>
        <TryRound onPhase={onPhase} />
      </div>
    </header>
  )
}

// The round on the screenshots, roll by roll. test/homeRound.test.mjs adds it up.
const ROUND = [
  { roll: '7', pot: 70, note: t('An early 7 pays 70') },
  { roll: '11', pot: 81 },
  { roll: '6', pot: 87, note: t('Priya banks 87') },
  { roll: '3 + 3', pot: 174, hot: true, note: t('Doubles. Maya banks 174') },
  { roll: '6 + 6', pot: 348, hot: true, note: t('Doubles again') },
]

function Round() {
  return (
    <section className="round" id="round" aria-labelledby="round-h">
      <div className="wrap">
        <h2 id="round-h">{t('One round, six rolls.')}</h2>
        <p className="lede">{t('Everyone rolls into the same pot. Bank whenever you like and the points are yours. Wait, and they might be nobody’s.')}</p>
        <ol className="climb">
          {ROUND.map((r) => (
            <li key={r.pot} className={r.hot ? 'is-hot' : ''} style={{ '--h': r.pot / 348 }}>
              <span className="climb-pot">{r.pot}</span>
              <span className="climb-bar"><b>{r.roll}</b></span>
              <span className="climb-note">{r.note}</span>
            </li>
          ))}
          <li className="is-bust" style={{ '--h': 1 }}>
            <span className="climb-pot">0</span>
            <span className="climb-bar"><b>7</b></span>
            <span className="climb-note">{t('Everyone still in gets nothing')}</span>
          </li>
        </ol>
        <div className="climb-key" aria-hidden="true">
          <span>{t('Rolls 1 to 3 are safe')}</span>
          <span>{t('After that, a 7 takes the pot')}</span>
        </div>
        <div className="round-phones">
          <Device kind="iphone" name="iphone-board" alt={t('Rolligan game board: the pot at 348 with players banking')} />
          <div className="round-words">
            <h3>{t('Your phone keeps score.')}</h3>
            <p>{t('Roll real dice and tap in the total, or let Rolligan throw them. It does the adding and shows every player how far they are from first place.')}</p>
          </div>
          <Device kind="iphone" name="iphone-bust" alt={t('Rolligan after a 7: the round is over and only Maya and Priya scored')} />
        </div>
      </div>
    </section>
  )
}

function Join() {
  const [code, setCode] = useState('')
  const field = useRef(null)
  const go = (e) => {
    e.preventDefault()
    if (code.length === 4) window.location.href = `/join?code=${code}`
    else field.current?.focus()
  }
  return (
    <section className="join" id="join" aria-labelledby="join-h">
      <div className="wrap join-grid">
        <div>
          <h2 id="join-h">{t('Got a code? You’re in.')}</h2>
          <p className="lede">{t('One person hosts and their phone shows a code. Scan it or type it here, and play from your own phone. Joining is always free and needs no account.')}</p>
          <form className="code" onSubmit={go}>
            <input ref={field} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))}
              aria-label={t('Room code')} placeholder="ABCD" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck="false" enterKeyHint="go" />
            <button type="submit">{t('Join the game')}</button>
          </form>
          <p className="small">{t('On iPhone and iPad you join in the free app. On Android or a computer, the browser is enough.')}</p>
        </div>
        <div className="join-phones">
          <Device kind="iphone" name="iphone-join" alt={t('The host’s iPhone showing a QR code and the room code GQ7K')} />
          <Device kind="android" name="android-join" alt={t('A friend playing along in the browser of an Android phone')} />
        </div>
      </div>
    </section>
  )
}

const DUO = [
  { key: 'board', label: t('The pot') },
  { key: 'leaders', label: t('Leaderboard') },
  { key: 'winner', label: t('The winner') },
  { key: 'setup', label: t('Setup') },
]

function Duo() {
  const [i, setI] = useState(0)
  const [open, setOpen] = useState(40)
  const [held, setHeld] = useState(false)
  const stage = useRef(null)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOpen(100); io.disconnect() } }, { threshold: 0.55 })
    io.observe(stage.current)
    return () => io.disconnect()
  }, [])
  const half = (side) => (
    <div className={`duo-half duo-half--${side}`}>
      <div className="duo-screen">
        {DUO.map((s, n) => <img key={s.key} src={shot(`duo-${s.key}`)} alt="" className={n === i ? 'is-on' : ''} width="1800" height="1266" loading="lazy" decoding="async" />)}
      </div>
    </div>
  )
  return (
    <section className="duo" id="duo" aria-labelledby="duo-h">
      <div className="wrap">
        <div className="duo-head">
          <h2 id="duo-h">{t('Open it up. Rolligan fills the whole screen.')}</h2>
          <p className="lede">{t('On iPhone Duo the pot takes one side and every player gets a bank button on the other. Close it and it plays like any iPhone. You can even snap the hinge to throw the dice.')}</p>
        </div>
        <div ref={stage} className={`duo-stage ${held ? 'is-held' : ''}`} style={{ '--fold': (100 - open) / 100 }}
          role="img" aria-label={t('iPhone Duo unfolded, showing Rolligan: {0}', DUO[i].label)}>
          {half('l')}{half('r')}
        </div>
        <div className="duo-controls">
          <div className="tabs" role="group" aria-label={t('Rolligan screens on iPhone Duo')}>
            {DUO.map((s, n) => <button key={s.key} type="button" aria-pressed={n === i} onClick={() => setI(n)}>{s.label}</button>)}
          </div>
          <label className="hinge">
            <span>{t('Fold it')}</span>
            <input type="range" min="0" max="100" value={100 - open} onChange={(e) => { setHeld(true); setOpen(100 - e.target.value) }} />
          </label>
        </div>
      </div>
    </section>
  )
}

function Winner() {
  return (
    <section className="winner" aria-labelledby="winner-h">
      <div className="wrap winner-grid">
        <div>
          <h2 id="winner-h">{t('“Wait, who’s winning?”')}</h2>
          <p className="lede">{t('On iPhone and iPad, tap the trophy in the middle of any round. The leaderboard shows who is first, second and third, and what each player needs to catch up.')}</p>
          <p className="lede">{t('After the last round, somebody gets their name in gold.')}</p>
        </div>
        <div className="winner-shots">
          <Device kind="ipad" name="ipad-winner" alt={t('Rolligan winner screen with final scores')} />
          <Device kind="iphone" name="iphone-leaders" alt={t('Rolligan leaderboard on iPhone: Jordan first, Priya second, Sam third')} />
        </div>
      </div>
    </section>
  )
}

function Get() {
  return (
    <section className="get" id="get" aria-labelledby="get-h">
      <div className="wrap">
        <h2 id="get-h">{t('Try 3 games free.')}</h2>
        <p className="lede">{t('Your first 3 games are free. After that, one $2.99 unlock keeps you playing forever: unlimited games, hosting rooms and every house rule. No subscription. Friends always join free.')}</p>
        <StoreBadges />
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <p>{t('Rolligan is made by')} <a href="https://clarendon.dev" target="_blank" rel="noreferrer">Clarendon Labs</a>, {t('an independent app studio in Chicago.')}</p>
        <p className="foot-links">
          <a href="/join">{t('Join a game')}</a>
          <a href="/privacy.html">{t('Privacy Policy')}</a>
          <a href="mailto:support@clarendon.dev">{t('Support')}</a>
        </p>
        <p className="foot-fine">© 2026 Clarendon Labs LLC. {t('App screens are from Rolligan 1.4.7. The players shown are fictional.')}</p>
      </div>
    </footer>
  )
}

export default function App() {
  return (
    <div className="home">
      <Hero />
      <main>
        <Round />
        <Join />
        <Duo />
        <Winner />
        <Get />
      </main>
      <Footer />
    </div>
  )
}
