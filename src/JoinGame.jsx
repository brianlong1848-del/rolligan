// Rolligan — web join page (rolligan.com/join). Join-only client per
// MULTIPLAYER.md: enter a room code + name, see the live shared pot, and tap
// your own BANK. The iOS banker is the authority; we render its broadcasts.

import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabaseClient.js'
import { C, PhotosCtx, newId, squareJpeg, wireFromDataUrl, colorFor as colorForPlayers } from './ui/shared.js'
import { Avatar, Die, Confetti, RoundMeter, RoundSplash, RaceForFirst } from './ui/components.jsx'
import { playSound, announce, rolledPhrase, rollPhrase, useSoundsOn, setSoundsOn } from './ui/feedback.js'
import { t, oncePrice } from './i18n.js'
import { JoinLink } from './engine/JoinLink.js'
import { useKeepAwake } from './ui/awake.js'
import { setLiveGame } from './fresh.js'
import { PENDING_KEY, pendingJoinCode } from './ui/pending.js'
import { raceForFirst } from './engine/standing.js'

const APP_STORE_URL = 'https://apps.apple.com/us/app/rolligan/id6774974562'
// Google Play (live 2026-11-07). Joiners are the free distribution channel:
// every game ends with 2–5 people who just played and don't have the app.
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.clarendonlabs.rolligan&referrer=' +
  encodeURIComponent('utm_source=rolligan.com&utm_medium=join-gameover&utm_campaign=post-game')
const IS_ANDROID = /\bAndroid\b/i.test(navigator.userAgent)
// Scanned the banker's code on Android without the app → Google Play (Brian,
// 2026-12-12), the same way iPhones go to the App Store.
const PLAY_STORE_SCAN_URL = 'https://play.google.com/store/apps/details?id=com.clarendonlabs.rolligan&referrer=' +
  encodeURIComponent('utm_source=rolligan.com&utm_medium=join-scan&utm_campaign=join-code')

// Inside the Android app? The app is this site in a Trusted Web Activity: its
// first page arrives with an android-app:// referrer, and it has Play Billing.
// Remembered for the visit, because the referrer is gone after one navigation.
function inAndroidApp() {
  try {
    if (sessionStorage.getItem('rolligan:inapp') === '1') return true
    const yes = document.referrer.startsWith('android-app://') || 'getDigitalGoodsService' in window ||
      window.matchMedia?.('(display-mode: standalone)').matches
    if (yes) sessionStorage.setItem('rolligan:inapp', '1')
    return !!yes
  } catch { return false }
}

// iPhone/iPad play in the native app, not the browser. When a universal link is
// configured on the iOS app, iOS opens the app straight to this game BEFORE this
// page ever loads — so if this code is running at all, the app isn't installed
// (or didn't intercept the link), and we send them to the App Store to get it.
const isAppleMobile = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export default function JoinGame() {
  const params = new URLSearchParams(window.location.search)
  if (isAppleMobile()) {
    return <IosGetApp code={(params.get('code') || '').toUpperCase()} />
  }
  return <JoinOnAndroidOrWeb code={(params.get('code') || '').toUpperCase()} />
}

// Android phone, ordinary browser, arrived with a code (a scan or a shared
// link) → Google Play. With the app installed Android opens these links in the
// app itself, so reaching this page means it isn't there. "Join in the browser
// instead" stays as the way in for a phone that can't install right now.
function JoinOnAndroidOrWeb({ code }) {
  const [useWeb, setUseWeb] = useState(() => new URLSearchParams(window.location.search).has('web'))
  if (IS_ANDROID && code && !useWeb && !inAndroidApp()) {
    return <AndroidGetApp code={code} onUseWeb={() => setUseWeb(true)} />
  }
  return <JoinGameWeb />
}

function AndroidGetApp({ code, onUseWeb }) {
  useEffect(() => {
    try { localStorage.setItem(PENDING_KEY, JSON.stringify({ code, at: Date.now() })) } catch { /* private mode */ }
    const timer = setTimeout(() => { window.location.href = PLAY_STORE_SCAN_URL }, 2600)
    return () => clearTimeout(timer)
  }, [code])
  return (
    <div style={S.root}>
      <div style={{ ...S.card, justifyContent: 'center', minHeight: '100dvh', boxSizing: 'border-box' }}>
        <div style={S.eyebrow}>{t('PLAY ON ANDROID')}</div>
        <h1 style={S.wordmark}>Rolligan</h1>
        <div style={{ textAlign: 'center', color: C.ink, fontSize: 17, fontWeight: 600 }}>
          {t('Get the free Rolligan app to join this game.')}
        </div>
        <div style={{ textAlign: 'center', color: C.inkDim, fontSize: 15, marginTop: 2 }}>
          {t('Game code')} <span style={{ color: C.mint, fontWeight: 800, letterSpacing: 3 }}>{code}</span>
        </div>
        <a href={PLAY_STORE_SCAN_URL} style={{ ...S.primary, display: 'block', textAlign: 'center', textDecoration: 'none' }}>
          {t('GET ROLLIGAN — GOOGLE PLAY')} →
        </a>
        <div style={S.hint}>{t('Taking you to Google Play… already have Rolligan? Tap “Open” there.')}</div>
        <button style={{ ...S.photoBtn, border: 'none', color: C.inkDim, alignSelf: 'center' }} onClick={onUseWeb}>
          {t('Join in the browser instead')}
        </button>
      </div>
    </div>
  )
}

// iOS interstitial: show the game code (so they can type it in after installing
// if needed), then hand off to the App Store. If they already have Rolligan, the
// App Store page shows "Open"; with a universal link configured they never even
// reach here — the app opens directly to the game.
function IosGetApp({ code }) {
  useEffect(() => {
    const t = setTimeout(() => { window.location.href = APP_STORE_URL }, 2600)
    return () => clearTimeout(t)
  }, [])
  return (
    <div style={S.root}>
      <div style={{ ...S.card, justifyContent: 'center', minHeight: '100dvh', boxSizing: 'border-box' }}>
        <div style={S.eyebrow}>{t('PLAY ON IPHONE')}</div>
        <h1 style={S.wordmark}>Rolligan</h1>
        <div style={{ textAlign: 'center', color: C.ink, fontSize: 17, fontWeight: 600 }}>
          {t('Rolligan plays in the app on iPhone.')}
        </div>
        {code && (
          <div style={{ textAlign: 'center', color: C.inkDim, fontSize: 15, marginTop: 2 }}>
            {t('Game code')} <span style={{ color: C.mint, fontWeight: 800, letterSpacing: 3 }}>{code}</span>
          </div>
        )}
        <a href={APP_STORE_URL} style={{ ...S.primary, display: 'block', textAlign: 'center', textDecoration: 'none' }}>
          {t('GET ROLLIGAN — APP STORE')} →
        </a>
        <div style={S.hint}>{t('Taking you to the App Store… already have Rolligan? Tap “Open” there.')}</div>
      </div>
    </div>
  )
}

function JoinGameWeb() {
  const params = new URLSearchParams(window.location.search)
  const [code, setCode] = useState(() => (params.get('code') || '').toUpperCase() || pendingJoinCode())
  // Remembered from last time (same phone, probably same person) — prefilled
  // but fully editable, so changing your name is just typing over it.
  const [name, setName] = useState(() => localStorage.getItem('rolligan:name') ?? '')
  const [stage, setStage] = useState('enter') // enter | connecting | live | ended | error
  const [error, setError] = useState('')
  const [game, setGame] = useState(null)
  // Stable per-device seat id: rejoining (refresh, new day, new game) reclaims
  // the SAME seat instead of minting a duplicate player.
  const playerId = useRef(localStorage.getItem('rolligan:pid') || newId())
  const link = useRef(null)
  const lastRev = useRef(-1)
  const joinTimer = useRef(null)
  const seated = useRef(false)
  // ok | reconnecting | hostAway — shown as a small pill so a phone that is
  // catching up says so instead of quietly showing an old pot.
  const [linkState, setLinkState] = useState('ok')
  // Photos: everyone's (by seat id) and our own, remembered in this browser.
  const [photos, setPhotos] = useState({})
  const [myPhoto, setMyPhotoState] = useState(() => localStorage.getItem('rolligan:photo') || '')
  const myPhotoRef = useRef(myPhoto)
  function setMyPhoto(dataUrl) {
    setMyPhotoState(dataUrl)
    myPhotoRef.current = dataUrl
    try {
      if (dataUrl) localStorage.setItem('rolligan:photo', dataUrl)
      else localStorage.removeItem('rolligan:photo')
    } catch { /* storage full or blocked: photo just isn't remembered */ }
  }

  useEffect(() => () => {
    clearTimeout(joinTimer.current)
    link.current?.stop()
    setLiveGame(false)
  }, [])

  // A live game on screen: keep the phone awake, and never reload under it.
  const inGame = stage === 'connecting' || stage === 'live'
  useKeepAwake(inGame)
  useEffect(() => { setLiveGame(inGame) }, [inGame])

  function join() {
    const cleanCode = code.trim().toUpperCase()
    const cleanName = name.trim()
    if (cleanCode.length < 4 || !cleanName) return
    if (!supabase) { setError(t('Live games aren’t configured yet.')); setStage('error'); return }
    localStorage.setItem('rolligan:name', cleanName)
    localStorage.setItem('rolligan:pid', playerId.current)
    try { localStorage.removeItem(PENDING_KEY) } catch { /* fine */ }

    setStage('connecting')
    setLinkState('ok')
    seated.current = false
    lastRev.current = -1
    link.current?.stop()
    const l = new JoinLink(supabase, { code: cleanCode, playerId: playerId.current, name: cleanName, on: {
      state(payload) {
        if (payload.rev <= lastRev.current) return
        lastRev.current = payload.rev
        setGame(payload)
        // Only go live once the host has actually given us a seat — anyone can
        // subscribe to any channel, so receiving state alone doesn't mean we're in.
        if (payload.players?.some((p) => p.id === playerId.current)) {
          seated.current = true
          clearTimeout(joinTimer.current)
          setStage((s) => (s === 'connecting' ? 'live' : s))
        }
      },
      hostBye() { setStage('ended') },
      avatar(payload) {
        if (!payload?.playerId) return
        setPhotos((p) => ({ ...p,
          [payload.playerId]: payload.jpeg ? `data:image/jpeg;base64,${payload.jpeg}` : undefined }))
      },
      link: setLinkState,
      subscribed() {
        // Fires on FIRST subscribe AND on every reconnect (phone slept, network
        // blipped). JoinLink has already re-announced our seat — idempotent on
        // the host — so a sleeping phone rejoins by itself. Send our photo too.
        const photo = myPhotoRef.current
        if (photo) {
          setPhotos((p) => ({ ...p, [playerId.current]: photo }))
          wireFromDataUrl(photo).then((jpeg) => { if (jpeg) l.send('avatar', { jpeg }) })
        }
        if (seated.current) return
        // If no seat arrives, the code is almost certainly wrong (or the game
        // is full / already finished). Don't spin forever.
        clearTimeout(joinTimer.current)
        joinTimer.current = setTimeout(() => {
          if (!seated.current) {
            l.stop()
            setError(t('No live game found for code {0}, or it’s already full. Double-check the code with the banker.', cleanCode))
            setStage('error')
          }
        }, 8000)
      },
      down() {
        // Once seated, NEVER kick the player to the error screen — phones
        // sleep constantly mid-party and JoinLink brings the game back. Only a
        // join that never worked in the first place should error out.
        if (!seated.current) {
          clearTimeout(joinTimer.current)
          l.stop()
          setError(t('Couldn’t reach the game. Check the code and try again.'))
          setStage('error')
        }
      },
    } })
    link.current = l
    l.start()
  }

  // A bank tapped while the banker's phone is away used to vanish. Keep it
  // pending and re-send until a snapshot shows it landed or the round is over.
  // The round number rides along so the host drops one that arrives too late.
  const [pendingBank, setPendingBank] = useState(null)   // null | round number
  function bank() {
    if (!game) return
    setPendingBank(game.round)
    link.current?.send('bank', { round: game.round })
  }

  // The throw we already asked for. A second tap before the banker's screen
  // answers must not become a second throw; after 3 s without an answer the
  // first one was probably lost, and tapping again is right.
  const askedThrow = useRef(null)
  function mayThrow() {
    const rev = lastRev.current, now = Date.now()
    const a = askedThrow.current
    if (a && a.rev === rev && now - a.at < 3000) return false
    askedThrow.current = { rev, at: now }
    return true
  }

  // Virtual dice: ask the host to roll for our seat. The host only honors it
  // when it's actually our turn, so a stray tap can never roll out of turn.
  function roll() { if (mayThrow()) link.current?.send('roll') }

  // Real dice + each-roller mode: send the total we rolled. The host only
  // accepts it from the current roller, in range, at a legal moment.
  function enterRoll(total) {
    if (!mayThrow()) return
    navigator.vibrate?.(40)
    link.current?.send('enterRoll', { total })
  }
  function enterDoubles() {
    if (!mayThrow()) return
    navigator.vibrate?.(40)
    link.current?.send('enterDoubles')
  }

  const me = game?.players?.find((p) => p.id === playerId.current)
  const canBank = game?.bankingOpen && me?.status === 'in'
  const bankSettled = pendingBank != null && (!game || game.phase === 'finished' || game.round !== pendingBank
    || game.roundPhase === 'roundOver' || me?.status !== 'in')
  useEffect(() => {
    if (pendingBank == null) return
    if (bankSettled) { setPendingBank(null); return }
    const timer = setInterval(() => link.current?.send('bank', { round: pendingBank }), 2500)
    return () => clearInterval(timer)
  }, [pendingBank, bankSettled])

  return (
    <PhotosCtx.Provider value={photos}>
    <div style={S.root}>
      {stage === 'enter' && <EnterCard {...{ code, setCode, name, setName, join, myPhoto, setMyPhoto }} />}
      {stage === 'connecting' && <Centered>{t('Joining {0}…', code)}</Centered>}
      {stage === 'error' && (
        <Centered>
          <div style={{ color: C.orange, marginBottom: 12 }}>{error}</div>
          <button style={S.secondary} onClick={() => setStage('enter')}>{t('Back')}</button>
        </Centered>
      )}
      {stage === 'ended' && <Centered>{t('The banker ended the game.')} 👋</Centered>}
      {stage === 'live' && linkState !== 'ok' && game?.phase !== 'finished' && (
        <div role="status" style={S.linkPill}>
          {linkState === 'hostAway' ? t('Waiting for the banker’s phone…') : t('Reconnecting…')}
        </div>
      )}
      {stage === 'live' && game && (
        game.phase === 'finished'
          ? <Results game={game} meId={playerId.current} />
          : <LiveGame game={game} me={me} canBank={canBank && pendingBank == null} banking={pendingBank != null && !bankSettled} bank={bank} roll={roll}
              enterRoll={enterRoll} enterDoubles={enterDoubles} />
      )}
    </div>
    </PhotosCtx.Provider>
  )
}

function EnterCard({ code, setCode, name, setName, join, myPhoto, setMyPhoto }) {
  async function pick(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try { setMyPhoto(await squareJpeg(file, 256, 0.8)) } catch { /* unreadable image: ignore */ }
  }
  return (
    <div style={S.card}>
      <div style={S.eyebrow}>{t('JOIN A GAME')}</div>
      <h1 style={S.wordmark}>Rolligan</h1>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'center' }}>
        {myPhoto
          ? <img src={myPhoto} alt={t('Your photo')} style={{ width: 64, height: 64, borderRadius: 999,
              objectFit: 'cover', boxShadow: `0 0 0 2px ${C.orange}` }} />
          : <span aria-hidden="true" style={{ width: 64, height: 64, borderRadius: 999, flex: 'none',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              border: `2px dashed ${C.orange}`, color: C.orange, fontSize: 28, fontWeight: 800 }}>+</span>}
        <div style={{ display: 'grid', gap: 6 }}>
          <label style={S.photoBtn}>{t('Take a photo')}
            <input type="file" accept="image/*" capture="user" onChange={pick} style={{ display: 'none' }} />
          </label>
          <label style={S.photoBtn}>{t('Choose a photo')}
            <input type="file" accept="image/*" onChange={pick} style={{ display: 'none' }} />
          </label>
          {myPhoto && <button style={{ ...S.photoBtn, border: 'none', color: C.inkDim }}
            onClick={() => setMyPhoto('')}>{t('Use my initial')}</button>}
        </div>
      </div>
      <input style={S.input} value={code} placeholder={t('ROOM CODE')} aria-label={t('Room code')}
        maxLength={4} autoCapitalize="characters"
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
      <input style={S.input} value={name} placeholder={t('Your name')} aria-label={t('Your name')} maxLength={20}
        onChange={(e) => setName(e.target.value)} />
      <button style={{ ...S.primary, opacity: code.length >= 4 && name.trim() ? 1 : 0.4 }}
        disabled={code.length < 4 || !name.trim()} onClick={join}>
        {t('JOIN GAME')} →
      </button>
      <div style={S.hint}>{t('Get the code from whoever’s holding the dice.')}</div>
      <div style={{ ...S.hint, fontSize: 12 }}>{t('Your photo is optional. It stays in this browser and is only shown to the players in your game.')}</div>
    </div>
  )
}

// Round recap on every browser — winner, everyone's points, own row
// highlighted. The host auto-advances after ~7s; the next broadcast
// (roundPhase back to readyToRoll) dismisses this automatically.
function RoundRecap({ game, meId }) {
  const ranked = [...game.players].sort((a, b) => b.score - a.score)
  const banked = game.players.filter((p) => (p.bankedThisRound ?? 0) > 0)
  const top = banked.sort((a, b) => (b.bankedThisRound ?? 0) - (a.bankedThisRound ?? 0))[0]
  const busted = !!game.roundBusted
  useEffect(() => {   // FEAT-ROL-028/029
    playSound(busted ? 'bust' : 'round')
    announce(busted ? t('Bust! A {0} wiped the pot', 7) : t('Round {0} cleared, everyone banked', game.round))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={S.recapWrap}>
      <div className="recap-card" style={{ ...S.recapCard, borderColor: busted ? C.orange : C.mint }}>
        <div style={S.tracker}>{t('ROUND {0} DONE', game.round)}</div>
        <div style={{ ...S.recapHead, color: busted ? C.orange : C.mint }}>
          {busted ? t('💥 BUSTED — pot wiped') : t('🏦 Everyone banked!')}
        </div>
        {top && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 14 }}>
            <span style={{ position: 'relative' }}>
              <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: -22,
                transform: 'translateX(-50%)', fontSize: 22 }}>👑</span>
              <Avatar id={top.id} name={top.name} color={colorFor(game, top.id)} size={72} ring="#F5C24B" ringWidth={3} />
            </span>
            <div style={S.recapWinner}>{top.name} +{top.bankedThisRound}</div>
          </div>
        )}
        <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
          {ranked.map((p, idx) => (
            <div key={p.id} className="recap-row" style={{
              ...S.recapRow,
              animationDelay: `${0.15 + idx * 0.06}s`,
              background: p.id === meId ? 'rgba(255,107,53,0.16)' : C.panelMuted,
              border: `1.5px solid ${p.id === meId ? C.orange : 'transparent'}`,
            }}>
              <span style={{ ...S.recapRank, background: idx === 0 ? C.orange : C.inkDim }}>{idx + 1}</span>
              <span style={{ fontWeight: p.id === meId ? 800 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {p.id === meId ? t('{0} (you)', p.name) : p.name}
              </span>
              <span style={{ marginLeft: 'auto', fontWeight: 800,
                color: (p.bankedThisRound ?? 0) > 0 ? C.mint : C.inkDim }}>
                {(p.bankedThisRound ?? 0) > 0 ? `+${p.bankedThisRound}` : '—'}
              </span>
              <span style={{ fontWeight: 800, minWidth: 44, textAlign: 'right' }}>{p.score}</span>
            </div>
          ))}
        </div>
        <div style={{ color: C.inkDim, fontSize: 12, marginTop: 12 }}>{(game.autoNext === false || game.round >= game.totalRounds) ? t('Waiting for the banker…') : t('Next round starting…')}</div>
      </div>
    </div>
  )
}

// Real dice, "each roller enters": tap the total you rolled. Same keys as the
// iOS RollKeypad: safe rolls show 2–12 (7 = +70, mint); danger shows 3–11
// (7 = bust, orange) plus DOUBLES, since 2 and 12 can only be doubles.
function Keypad({ safe, bonus = 70, onEnter, onDoubles }) {
  const totals = safe ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [3, 4, 5, 6, 7, 8, 9, 10, 11]
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ ...S.tracker, textAlign: 'center' }}>
        {safe ? t('YOUR ROLL — TAP THE TOTAL') : t('YOUR ROLL — TAP THE TOTAL · OR DOUBLES')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
        {totals.map((n) => (
          <button key={n} onClick={() => onEnter(n)}
            aria-label={n === 7 ? `${t('Rolled {0}', 7)}, ${safe ? t('Adds {0} to the pot', bonus) : t('Busts the pot')}` : t('Rolled {0}', n)}
            style={{ height: 44, borderRadius: 12, border: 'none',
            background: C.panel, fontWeight: 900, fontSize: 20, fontFamily: 'inherit',
            color: n === 7 ? (safe ? C.mint : C.orange) : C.ink }}>{n}</button>
        ))}
      </div>
      {!safe && (
        <button onClick={onDoubles} aria-label={`${t('Doubles')}, ${t('Doubles the pot')}`} style={{ height: 46, borderRadius: 999, border: 'none',
          background: C.mint, color: C.charcoal, fontWeight: 800, letterSpacing: 1.5, fontSize: 15,
          fontFamily: 'inherit' }}>{t('DOUBLES  ×2')}</button>
      )}
    </div>
  )
}

function LiveGame({ game, me, canBank, banking, bank, roll, enterRoll, enterDoubles }) {
  // Once you bank (or bust out) you're done for the round — the turn passes on.
  // But the host owns roller advancement, and when it banks a batch that happens
  // to include the current roller it can leave currentRollerId pointing at that
  // now-banked player. Don't take the pointer at face value: a player who isn't
  // 'in' is never the active roller, so we never label a banked player "UP TO
  // ROLL" or hand them the dice again.
  const rollerRaw = game.players.find((p) => p.id === game.currentRollerId)
  const roller = rollerRaw?.status === 'in' ? rollerRaw : null
  const virtual = game.diceMode === 'virtual'
  const canAct = game.roundPhase === 'readyToRoll' || game.roundPhase === 'awaitingAction'
  // It's my turn (either dice mode). Virtual: I get the ROLL button. Real dice
  // with "each roller enters": I get the number keypad, same as the iOS app.
  const myTurn = roller?.id === me?.id && canAct
  const myRoll = virtual && myTurn
  const myKeypad = !virtual && game.scoreEntry === 'eachRoller' && myTurn

  // The broadcast's roll counter is a natural animation key: it changes exactly
  // once per roll, so re-keying on it replays the tumble — and never on banks.
  const rollKey = `${game.round}-${game.rollsThisRound}`
  useEffect(() => {
    // Buzz on each new roll (Android supports vibrate; iOS Safari ignores it).
    if (game.rollsThisRound > 0) navigator.vibrate?.(60)
  }, [game.round, game.rollsThisRound])

  // FEAT-ROL-028/029: a sound + screen-reader line per roll, bank and turn.
  // `seen` starts at the first snapshot, so joining mid-round is silent.
  const soundsOn = useSoundsOn()
  const seen = useRef(null)
  useEffect(() => {
    const prev = seen.current
    const statuses = Object.fromEntries(game.players.map((p) => [p.id, p.status]))
    seen.current = { round: game.round, rolls: game.rollsThisRound, roller: roller?.id ?? null,
      safe: game.inSafePhase, statuses }
    if (!prev || game.phase !== 'playing') return
    const live = game.roundPhase !== 'roundOver' && !game.roundBusted
    if (live && game.round === prev.round && game.rollsThisRound > prev.rolls) {
      const a = game.diceA ?? 0, b = game.diceB ?? 0
      playSound(!prev.safe && a > 0 && a === b ? 'doubles' : 'roll')
      if (a > 0) announce(rollPhrase(a, b, game.diceMode === 'virtual'))
      announce(t('Pot {0}', game.pot))
    }
    const fresh = game.players.filter((p) => p.status === 'banked' && prev.statuses[p.id] === 'in')
    if (fresh.length && game.round === prev.round) {
      playSound('bank')
      fresh.forEach((p) => announce(p.id === me?.id ? t('You banked {0}', p.bankedThisRound ?? '') : t('{0} banked {1}', p.name, p.bankedThisRound ?? '')))
    }
    if (live && roller && roller.id !== prev.roller) {
      announce(roller.id === me?.id ? t('Your turn to roll') : t('{0} is up to roll', roller.name))
    }
  }) // every render: cheap, and it compares against the last snapshot it saw

  // During the first 3 rolls a 7 is the GOOD kind — it pays +70 instead of
  // busting. Celebrate it like the doubles moment. A 7 that didn't end the
  // round can only be a safe-phase seven (in danger a 7 always busts), so
  // that's all we need to check. When the same roll also closes the safe
  // phase, we fold "doubles are live" into the one splash below.
  const sevenTotal = (game.diceA ?? 0) + (game.diceB ?? 0)
  const rolledSeven = sevenTotal === 7
  const [sevenSplash, setSevenSplash] = useState(null) // null | 'good' | 'goodDoubles'
  useEffect(() => {
    if (game.phase !== 'playing') return
    const goodSeven = rolledSeven && !game.roundBusted && game.roundPhase !== 'roundOver'
    // The next roll takes the card down early. (Clearing the old timer without
    // this left the card up when someone rolled again within 2.6 seconds.)
    if (!goodSeven) { setSevenSplash(null); return }
    // Still in the safe phase → plain "good seven". Safe phase just ended on
    // this very roll → combine with the doubles-are-live announcement.
    setSevenSplash(game.inSafePhase ? 'good' : 'goodDoubles')
    navigator.vibrate?.(game.inSafePhase ? 60 : 90)
    const t = setTimeout(() => setSevenSplash(null), 2600)
    return () => clearTimeout(t)
    // Fire once per roll — rollKey (round + rollsThisRound) is the roll identity.
  }, [game.round, game.rollsThisRound]) // eslint-disable-line react-hooks/exhaustive-deps

  // Safe rolls just ended → doubles are live, the bank is open. Announce it —
  // unless that closing roll was itself a 7, which the combined "good seven +
  // doubles" splash above already covers (don't double-pop).
  const [dangerSplash, setDangerSplash] = useState(false)
  const prevSafe = useRef(true)
  useEffect(() => {
    const was = prevSafe.current
    prevSafe.current = game.inSafePhase
    if (was && !game.inSafePhase && game.phase === 'playing' && !rolledSeven) {
      setDangerSplash(true)
      navigator.vibrate?.(80)
    } else if (game.inSafePhase || game.phase !== 'playing') {
      setDangerSplash(false) // an undo back into the safe rolls, or the game ended
    }
  }, [game.inSafePhase, game.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  // Its own timer, so nothing that changes in the game can leave the card up.
  useEffect(() => {
    if (!dangerSplash) return
    const t = setTimeout(() => setDangerSplash(false), 2200)
    return () => clearTimeout(t)
  }, [dangerSplash])

  // Each new round pops a big "ROUND N of M"; the last one is FINAL ROUND —
  // now or never. Keyed on the round so it fires once per round.
  const [roundSplash, setRoundSplash] = useState(null)
  useEffect(() => {
    if (game.phase !== 'playing') return
    const n = game.round
    const last = game.totalRounds > 1 && n >= game.totalRounds
    setRoundSplash(n)
    navigator.vibrate?.(last ? 80 : 40)
    const t = setTimeout(() => setRoundSplash((r) => (r === n ? null : r)), last ? 2400 : 1700)
    return () => clearTimeout(t)
  }, [game.round, game.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const rollerColor = roller ? (myTurn ? C.orange : colorFor(game, roller.id)) : C.inkDim
  return (
    <div style={S.live}>
      {game.roundPhase === 'roundOver' && <RoundRecap game={game} meId={me?.id} />}
      {dangerSplash && (
        <div style={S.dangerWrap}>
          <div className="rol-danger-pop" style={S.dangerCard}>
            <div style={{ fontSize: 36 }}>🎲🎲</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: C.mint, letterSpacing: 1 }}>{t('DOUBLES ARE LIVE')}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>{t('doubles ×2 the pot · a 7 busts it')}</div>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 2, color: C.orange, marginTop: 2 }}>{t('BANK IS OPEN')}</div>
          </div>
        </div>
      )}
      {sevenSplash && (
        <div style={S.dangerWrap}>
          <div className="rol-danger-pop" style={{ ...S.dangerCard,
            borderColor: C.mint, boxShadow: '0 0 40px rgba(78,205,196,0.45)' }}>
            <div style={{ fontSize: 38 }}>😇🎲</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: C.mint, letterSpacing: 1 }}>{t('GOOD SEVEN!')}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>{t('the one 7 that loves you back — +{0} to the pot', game.safeSevenBonus ?? 70)}</div>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.inkDim, marginTop: 2 }}>{t('quick, bank that karma before it turns evil')} 😈</div>
            {sevenSplash === 'goodDoubles' && (
              <>
                <div style={{ height: 1, background: C.rule, margin: '12px 0 4px' }} />
                <div style={{ fontSize: 30 }}>🎲🎲</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: C.mint, letterSpacing: 1 }}>{t('…AND DOUBLES ARE LIVE')}</div>
                <div style={{ fontSize: 12, fontWeight: 600, color: C.ink }}>{t('doubles ×2 the pot · a 7 now busts it')}</div>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 2, color: C.orange, marginTop: 2 }}>{t('BANK IS OPEN')}</div>
              </>
            )}
          </div>
        </div>
      )}
      {roundSplash != null && !sevenSplash && !dangerSplash && game.roundPhase !== 'roundOver'
        && <RoundSplash round={roundSplash} total={game.totalRounds} />}
      {/* Round — big and unmissable */}
      <RoundMeter round={game.round} total={game.totalRounds}>
        <span style={S.tracker}>{t('{0} IN', game.players.filter((p) => p.status === 'in').length)}</span>
        <button onClick={() => setSoundsOn(!soundsOn)} aria-pressed={soundsOn} aria-label={t('Sounds')}
          style={{ background: 'none', border: 'none', fontSize: 18, padding: '0 2px', cursor: 'pointer' }}>
          {soundsOn ? '🔊' : '🔇'}
        </button>
      </RoundMeter>

      <div style={{ ...S.banner,
        background: game.inSafePhase ? 'rgba(78,205,196,0.12)' : 'rgba(255,107,53,0.12)',
        color: game.inSafePhase ? C.mint : C.orange }}>
        {game.inSafePhase
          ? `${t('SAFE · 7 = +{0}', game.safeSevenBonus ?? 70)} ${t('· {0} left', game.safeRollsRemaining)}`
          : t('DANGER · 7 BUSTS THE POT')}
      </div>

      {/* Whose turn — a real banner in the roller's color, not a whisper */}
      {roller && (
        <div className={myTurn ? 'rol-your-roll' : ''} style={{ ...S.rollerBanner,
          background: `${rollerColor}24`, borderColor: rollerColor }}>
          <span className={myTurn ? 'rol-avatar-pulse' : ''}>
            <Avatar id={roller.id} name={roller.name} color={rollerColor}
              size={myTurn ? (myKeypad ? 48 : 64) : 56} ring={rollerColor} ringWidth={myTurn ? 3 : 2} />
          </span>
          <span style={{ minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 800,
              color: myTurn ? C.orange : C.ink,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {myTurn ? t('YOUR ROLL 🎲') : roller.name}
            </div>
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, color: rollerColor }}>
              {myRoll ? t('THE DICE ARE IN YOUR HAND') : myKeypad ? t('ROLL, THEN TAP YOUR TOTAL') : t('UP TO ROLL')}
            </div>
          </span>
          <RaceForFirst race={raceForFirst(game.players, roller.id, game.pot)} canBank={game.bankingOpen} color={rollerColor} />
        </div>
      )}

      {virtual && (
        <div style={S.diceRow} role="img"
          aria-label={game.rollsThisRound && game.diceA ? rolledPhrase(game.diceA, game.diceB) : t('No roll yet')}>
          <Die face={game.diceA ?? 1} body={C.orange} rollKey={`a-${rollKey}`} />
          <Die face={game.diceB ?? 1} body={C.mint} rollKey={`b-${rollKey}`} />
        </div>
      )}

      <div role="group" aria-label={`${t('Pot this round')}, ${game.pot}`}>
        <div style={S.potLabel} aria-hidden="true">{t('POT THIS ROUND')}</div>
        <div style={{ ...S.pot, fontSize: virtual ? 42 : 54 }} aria-hidden="true">{game.pot}</div>
      </div>

      <Leaderboard game={game} meId={me?.id} />

      {myRoll && (
        <button className="rol-roll-btn" style={S.rollBtn} onClick={roll}>
          🎲 {t('ROLL THE DICE')}
        </button>
      )}
      {myKeypad && <Keypad safe={game.inSafePhase} bonus={game.safeSevenBonus ?? 70} onEnter={enterRoll} onDoubles={enterDoubles} />}

      <button style={{ ...S.bank, opacity: canBank ? 1 : 0.35, marginTop: (myRoll || myKeypad) ? 0 : 'auto' }}
        disabled={!canBank} onClick={bank}>
        {me?.status === 'banked' ? t('BANKED ✓')
          : banking ? t('BANKING…')
          : game.bankingOpen ? t('BANK · lock in {0}', game.pot)
          : (game.safeRolls ?? 3) === 1 ? t('BANK OPENS AFTER 1 ROLL') : t('BANK OPENS AFTER {0} ROLLS', game.safeRolls ?? 3)}
      </button>
    </div>
  )
}

// Live leaderboard: rows keep a stable DOM identity (keyed by player) and are
// POSITIONED by rank via translateY — so when a bank shuffles the standings,
// rows visibly glide up and down to their new spots.
const LB_ROW = 58   // 40 px photos: big enough to tell who is who (Brian, 2026-12-12)
function Leaderboard({ game, meId }) {
  const ranked = [...game.players].sort((a, b) => b.score - a.score)
  const rankOf = {}
  ranked.forEach((p, i) => { rankOf[p.id] = i })
  return (
    <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>
      <div style={{ position: 'relative', height: game.players.length * LB_ROW }}>
      {game.players.map((p) => {
        const banked = p.status === 'banked'
        // Party feedback: whoever BANKED (or busted) is out of the round — they
        // fade back, and the vivid rows are the ones still riding the pot.
        const active = p.status === 'in'
        const rank = rankOf[p.id]
        const isMe = p.id === meId
        // The roller's row carries a traveling highlight in THEIR color (the
        // same color as the up-to-roll banner). Orange always means "you". A
        // banked player is out of the round, so drop the highlight even if a
        // stale broadcast still names them the roller.
        const isRoller = p.id === game.currentRollerId && p.status === 'in'
        const rollerColor = colorFor(game, p.id)
        return (
          <div key={p.id} className={`lb-row ${isRoller ? 'lb-roller' : ''}`} role="group"
            aria-label={t('{0}, rank {1}, {2} points, {3}', isMe ? t('{0} (you)', p.name) : p.name, rank + 1, p.score,
              banked ? t('banked {0} this round', p.bankedThisRound ?? '') : isRoller ? t('rolling') : active ? t('still in') : t('out this round'))}
            style={{
            position: 'absolute', left: 0, right: 0, top: 0, height: LB_ROW - 6,
            transform: `translateY(${rank * LB_ROW}px)`,
            opacity: active ? 1 : 0.45,
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '0 10px', borderRadius: 11, fontSize: 14, textAlign: 'left',
            background: isMe ? 'rgba(255,107,53,0.16)'
              : isRoller ? `${rollerColor}1f` : C.panelMuted,
            border: `1.5px solid ${isMe ? C.orange : (isRoller ? rollerColor : 'transparent')}`,
            '--lbc': isMe ? C.orange : rollerColor,
          }}>
            <span style={{ width: 22, height: 22, borderRadius: 999, flex: 'none',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              color: C.charcoal, fontWeight: 800, fontSize: 12,
              background: rank === 0 ? C.orange : C.inkDim }}>{rank + 1}</span>
            <Avatar id={p.id} name={p.name} color={isMe ? C.orange : rollerColor} size={40}
              ring={isRoller ? rollerColor : null} />
            <span style={{ fontWeight: isMe ? 800 : 600, minWidth: 0,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {isRoller ? '🎲 ' : ''}{isMe ? t('{0} (you)', p.name) : p.name}
            </span>
            <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 800, flex: 'none',
              color: active ? C.mint : C.inkDim }}>
              {banked ? t('BANKED +{0}', p.bankedThisRound ?? '') : active ? t('IN') : t('OUT')}
            </span>
            <span style={{ fontWeight: 800, minWidth: 40, textAlign: 'right', flex: 'none',
              color: active ? C.ink : C.inkDim }}>{p.score}</span>
          </div>
        )
      })}
      </div>
    </div>
  )
}

// Full-screen game-over celebration: trophy drop, winner glow, confetti, and
// the final standings staggering in — the web mirror of the iOS WinnerView.
function Results({ game, meId }) {
  const sorted = [...game.players].sort((a, b) => b.score - a.score)
  const top = sorted[0]?.score ?? 0
  const winners = top > 0 ? sorted.filter((p) => p.score === top) : []   // 0–0: no winner
  const iWon = winners.some((p) => p.id === meId)
  useEffect(() => {   // FEAT-ROL-028/029
    if (winners.length === 0) { announce(t('Game over. Nobody scored.')); return }
    playSound('win')
    announce(t(winners.length > 1 ? '{0} win with {1} points' : '{0} wins with {1} points',
      winners.map((p) => p.name).join(t(' and ')), top))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ ...S.card, height: '100dvh', boxSizing: 'border-box',
      overflow: 'hidden', justifyContent: 'center', padding: '24px',
      display: 'flex', flexDirection: 'column', gap: 10 }}>
      {winners.length > 0 && <Confetti extra={iWon ? ['🏆', '👑', '🎉'] : []} />}
      <div className="win-trophy" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1 }}>
        <span aria-hidden="true" style={{ fontSize: 40, marginBottom: -8, zIndex: 1 }}>{winners.length ? '👑' : '🎲'}</span>
        <span style={{ display: 'flex' }}>
          {winners.map((p, i) => (
            <span key={p.id} style={{ marginLeft: i ? -24 : 0 }}>
              <Avatar id={p.id} name={p.name} color={colorFor(game, p.id)}
                size={winners.length > 1 ? 104 : 128} ring="#F5C24B" ringWidth={5} />
            </span>
          ))}
        </span>
      </div>
      <div style={{ ...S.eyebrow, fontSize: 12 }}>{winners.length > 1 ? t('WINNERS') : winners.length ? t('WINNER') : t('GAME OVER')}</div>
      <h1 className="win-name" style={{ ...S.wordmark, fontSize: 44, margin: '2px 0 0' }}>
        {winners.length ? winners.map((p) => p.name).join(' & ') : t('NO WINNER')}
      </h1>
      <div style={{ color: C.mint, textAlign: 'center', fontWeight: 700 }}>
        {winners.length ? t('with {0} points', top) : t('Nobody scored')}{iWon ? ` — ${t('that’s you!')} 🎉` : ''}
      </div>
      <div style={{ flex: '0 1 auto', minHeight: 0, overflowY: 'auto',
        display: 'grid', gap: 6, marginTop: 8 }}>
        {sorted.map((p, idx) => (
          <div key={p.id} className="recap-row" style={{ ...S.resultRow,
            animationDelay: `${0.5 + idx * 0.09}s`, marginBottom: 0,
            border: `1.5px solid ${p.id === meId ? C.orange : 'transparent'}`,
            color: top > 0 && p.score === top ? C.ink : C.inkDim }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ width: 22, height: 22, borderRadius: 999, flex: 'none',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                color: C.charcoal, fontWeight: 800, fontSize: 12,
                background: idx === 0 ? C.orange : C.inkDim }}>{idx + 1}</span>
              <Avatar id={p.id} name={p.name} color={colorFor(game, p.id)} size={28}
                ring={top > 0 && p.score === top ? '#F5C24B' : null} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {top > 0 && p.score === top ? '👑 ' : ''}{p.id === meId ? t('{0} (you)', p.name) : p.name}
              </span>
            </span>
            <span style={{ fontWeight: 800, color: top > 0 && p.score === top ? C.orange : C.inkDim }}>{p.score}</span>
          </div>
        ))}
      </div>
      <GetTheApp iWon={iWon} />
    </div>
  )
}

// Post-game install nudge (FEAT-ROL-023). Shown to every joiner once the
// standings are in: they just played a full game on the host's phone, and this
// is the moment they'd host the next one. One primary badge for their platform,
// the other store as a text link; never shown inside the installed app (TWA).
function GetTheApp({ iWon }) {
  const inApp = typeof document !== 'undefined' && document.referrer.startsWith('android-app://')
  if (inApp) return null
  const primary = IS_ANDROID
    ? { href: PLAY_STORE_URL, label: t('Get Rolligan on Google Play') }
    : { href: APP_STORE_URL, label: t('Get Rolligan on the App Store') }
  const other = IS_ANDROID
    ? { href: APP_STORE_URL, label: t('iPhone? App Store') }
    : { href: PLAY_STORE_URL, label: t('Android? Google Play') }
  return (
    <div className="recap-row" style={{ marginTop: 12, padding: 14, borderRadius: 16,
      background: 'rgba(255,255,255,0.06)', border: `1.5px solid ${C.orange}`,
      display: 'grid', gap: 8, textAlign: 'center', animationDelay: '1.4s' }}>
      <div style={{ fontWeight: 800, color: C.ink }}>
        {iWon ? t('Host the rematch.') : t('Want a rematch? Host it yourself.')}
      </div>
      <div style={{ fontSize: 13, color: C.inkDim }}>
        {t('Your first 3 games are free, then {0}. Friends join from any phone, like you just did.', oncePrice())}
      </div>
      <a href={primary.href} target="_blank" rel="noreferrer"
        style={{ ...S.primary, display: 'block', textAlign: 'center', textDecoration: 'none' }}>
        {primary.label}
      </a>
      <a href={other.href} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: C.inkDim }}>
        {other.label}
      </a>
    </div>
  )
}

const Centered = ({ children }) => <div style={S.centered}>{children}</div>
const colorFor = (game, id) => colorForPlayers(game.players, id)

const S = {
  linkPill: { position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 8px)', left: '50%',
    transform: 'translateX(-50%)', zIndex: 50, padding: '6px 14px', borderRadius: 999,
    background: 'rgba(18,18,23,0.92)', border: `1.5px solid ${C.orange}`, color: C.ink,
    fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', pointerEvents: 'none' },
  root: { minHeight: '100vh', background: C.bg, color: C.ink,
    fontFamily: 'Inter, -apple-system, system-ui, sans-serif',
    display: 'flex', justifyContent: 'center' },
  card: { width: '100%', maxWidth: 420, padding: '64px 24px',
    display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'stretch' },
  centered: { display: 'flex', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', minHeight: '100vh', gap: 12, color: C.inkDim, padding: 24, textAlign: 'center' },
  eyebrow: { color: C.orange, letterSpacing: 2.2, fontSize: 11, fontWeight: 700, textAlign: 'center' },
  wordmark: { color: C.orange, fontSize: 64, fontWeight: 800, textAlign: 'center', margin: '4px 0 16px', letterSpacing: -1.5 },
  photoBtn: { display: 'inline-block', cursor: 'pointer', padding: '8px 14px', borderRadius: 999,
    border: `1.5px solid ${C.mint}`, color: C.mint, fontWeight: 700, fontSize: 14, background: 'transparent',
    fontFamily: 'inherit', textAlign: 'center' },
  input: { background: C.panel, border: `1px solid ${C.rule}`, borderRadius: 12,
    padding: '16px 18px', color: C.ink, fontSize: 18, fontWeight: 600, outline: 'none' },
  primary: { background: C.orange, color: C.charcoal, border: 'none', borderRadius: 999,
    padding: '18px', fontSize: 16, fontWeight: 800, letterSpacing: 1, cursor: 'pointer', marginTop: 6 },
  secondary: { background: 'transparent', color: C.ink, border: `1.5px solid ${C.rule}`,
    borderRadius: 999, padding: '12px 28px', fontWeight: 600, cursor: 'pointer' },
  hint: { color: C.inkDim, fontSize: 13, textAlign: 'center', marginTop: 4 },
  // One screen, no page scroll: the leaderboard is the only flexible region
  // (it scrolls internally only when the roster outgrows the space).
  live: { width: '100%', maxWidth: 460, padding: '12px 18px 14px',
    display: 'flex', flexDirection: 'column', gap: 10,
    height: '100dvh', boxSizing: 'border-box', overflow: 'hidden' },
  topRow: { display: 'flex', justifyContent: 'space-between' },
  tracker: { color: C.inkDim, fontSize: 11, fontWeight: 600, letterSpacing: 1.6 },
  rollerBanner: { display: 'flex', alignItems: 'center', gap: 10, borderRadius: 13,
    border: '2px solid', padding: '6px 12px' },
  rollerAvatar: { width: 30, height: 30, borderRadius: 999, flex: 'none',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    color: C.charcoal, fontWeight: 800, fontSize: 14 },
  banner: { borderRadius: 999, padding: '6px 12px', fontWeight: 800, fontSize: 13, textAlign: 'center' },
  roller: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 16 },
  dot: { width: 12, height: 12, borderRadius: 6, display: 'inline-block' },
  potLabel: { textAlign: 'center', color: C.inkDim, fontSize: 10, letterSpacing: 1.6, fontWeight: 600 },
  pot: { textAlign: 'center', color: C.orange, fontSize: 54, fontWeight: 800, lineHeight: 1 },
  players: { display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', margin: '8px 0' },
  diceRow: { display: 'flex', gap: 14, justifyContent: 'center', padding: '2px 0' },
  dangerWrap: { position: 'fixed', inset: 0, zIndex: 70, display: 'flex',
    alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  dangerCard: { background: 'rgba(26,26,32,0.97)', border: `2px solid ${C.orange}`,
    borderRadius: 18, padding: '20px 30px', textAlign: 'center', display: 'grid', gap: 4,
    boxShadow: '0 0 40px rgba(255,107,53,0.45)' },
  recapWrap: { position: 'fixed', inset: 0, zIndex: 80, display: 'flex',
    alignItems: 'center', justifyContent: 'center', padding: 20,
    background: 'rgba(10,10,14,0.72)' },
  recapCard: { width: '100%', maxWidth: 400, background: C.bg, borderRadius: 18,
    border: '2px solid', padding: '22px 18px', textAlign: 'center',
    boxShadow: '0 24px 70px rgba(0,0,0,0.55)' },
  recapHead: { fontSize: 22, fontWeight: 800, marginTop: 8 },
  recapWinner: { fontSize: 17, fontWeight: 800, marginTop: 6 },
  recapRow: { display: 'flex', alignItems: 'center', gap: 10, borderRadius: 12,
    padding: '8px 12px', textAlign: 'left', fontSize: 15 },
  recapRank: { width: 22, height: 22, borderRadius: 999, flex: 'none',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    color: C.charcoal, fontWeight: 800, fontSize: 12 },
  rollBtn: { background: C.orange, color: C.charcoal, border: 'none', flex: 'none',
    borderRadius: 999, padding: '13px', fontSize: 15, fontWeight: 800, letterSpacing: 0.8,
    cursor: 'pointer', boxShadow: `0 0 24px rgba(255,107,53,0.45)` },
  playerChip: { borderRadius: 12, padding: '8px 12px', textAlign: 'center', minWidth: 64 },
  bank: { background: C.mint, color: C.charcoal, border: 'none', flex: 'none',
    borderRadius: 999, padding: '13px', fontSize: 15, fontWeight: 800, letterSpacing: 0.8, cursor: 'pointer' },
  resultRow: { display: 'flex', justifyContent: 'space-between', padding: '12px 14px',
    background: C.panelMuted, borderRadius: 12, marginBottom: 6 },
}
