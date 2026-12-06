// Rolligan unlock paywall for the Android app: first 3 hosted games are free,
// then a one-time Play Billing purchase (com.clarendonlabs.rolligan.host).
import { useState } from 'react'
import { C } from '../ui/shared.js'
import { FREE_GAME_LIMIT, markPro } from '../billing/entitlement.js'
import { buyProWithPlay, restoreProFromPlay, isPlayBillingAvailable } from '../billing/playBilling.js'
import { usePlayPrice } from '../billing/usePlayPrice.js'
import { t, oncePrice } from '../i18n.js'

export default function Paywall({ onUnlocked, onClose }) {
  const price = usePlayPrice()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [retry, setRetry] = useState(false)
  const [detail, setDetail] = useState('')
  const available = isPlayBillingAvailable()


  // FEAT-ROL-033: a failure reads differently from a cancel, and offers Try again.
  function outcomeMessage(r) {
    if (r.kind === 'pending') return t('Your payment is pending. Rolligan unlocks as soon as Google confirms it.')
    if (r.kind === 'cancelled') return r.confirmed ? t('No charge — maybe next time.') : t('The purchase didn’t finish. You weren’t charged.')
    switch (r.failure) {
      case 'billing_unavailable': return t('Google Play isn’t available on this device right now. You weren’t charged.')
      case 'item_unavailable': return t('The unlock isn’t available on Google Play for this account right now.')
      case 'network': return t('No connection. Check your internet and try again.')
      case 'already_owned': return t('Google Play says this account already owns the unlock. Tap Restore purchase.')
      case 'timeout': return t('Google Play didn’t answer. Try again in a moment.')
      case 'request_busy': return t('Google Play is still busy with another purchase. Close this app, then force stop Chrome (Settings > Apps > Chrome > Force stop) and try again.')
      case 'verify_failed': return t('Google Play couldn’t confirm the purchase. Tap Try again. You won’t be charged twice.')
      default: return t('Google Play couldn’t complete the purchase. You weren’t charged.')
    }
  }
  async function buy() {
    setBusy(true); setMsg(''); setRetry(false); setDetail('')
    const r = await buyProWithPlay()
    setBusy(false)
    if (r.ok) { markPro(); onUnlocked(r.restored); return }
    setMsg(outcomeMessage(r))
    if (r.kind === 'failed' || (r.kind === 'cancelled' && !r.confirmed)) {
      setRetry(true)
      // No events table here: the code on screen is what a tester reads back.
      if (r.kind === 'failed') setDetail([r.failure, r.code, r.step, r.env].filter(Boolean).join(' · '))
    }
  }
  async function restore() {
    setBusy(true); setMsg(''); setRetry(false); setDetail('')
    const owned = await restoreProFromPlay()
    setBusy(false)
    if (owned) { markPro(); onUnlocked(true) }
    else setMsg(t('No Rolligan purchase found on this Google account.'))
  }

  const perks = [
    ['♾️', t('Unlimited games'), t('Host as many games as the table can take.')],
    ['📱', t('Everyone on their own phone'), t('Friends join free, in the app or at rolligan.com/join.')],
    ['🎲', t('Every house rule'), t('Real or virtual dice, each-roller tracking, safe-roll bonuses.')],
  ]
  return (
    <div style={P.wrap}>
      <div style={P.card}>
        <div style={P.eyebrow}>{t('UNLOCK ROLLIGAN')}</div>
        <h1 style={P.title}>{t('Your {0} free games are up.', FREE_GAME_LIMIT)}</h1>
        <p style={P.lede}>{t('One unlock keeps you playing forever. No subscription, no ads.')}</p>
        <div style={{ display: 'grid', gap: 10, margin: '14px 0 18px' }}>
          {perks.map(([ic, h, b]) => (
            <div key={h} style={P.perk}>
              <span style={{ fontSize: 24 }}>{ic}</span>
              <span><strong style={{ display: 'block', color: C.ink }}>{h}</strong>
                <span style={{ color: C.inkDim, fontSize: 13 }}>{b}</span></span>
            </div>
          ))}
        </div>
        <button style={{ ...P.primary, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={buy}>
          {busy ? t('ONE MOMENT…') : t('UNLOCK ROLLIGAN · {0}', oncePrice(price).toUpperCase())}
        </button>
        <button style={P.secondary} disabled={busy} onClick={restore}>{t('Restore purchase')}</button>
        {!available && <div style={P.note}>{t('Purchases happen through Google Play inside the Rolligan Android app.')}</div>}
        {msg && <div style={{ ...P.note, color: C.orange }} role="status">{msg}</div>}
        {retry && !busy && <button style={P.secondary} onClick={buy}>{t('Try again')}</button>}
        {detail && <div style={{ ...P.note, fontSize: 10, opacity: 0.7, wordBreak: 'break-word' }}>{detail}</div>}
        <button style={P.link} onClick={onClose}>{t('Not now')}</button>
        <div style={P.note}>{t('Joining a friend’s game is always free.')}</div>
      </div>
    </div>
  )
}

const P = {
  wrap: { minHeight: '100dvh', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'center' },
  eyebrow: { color: C.orange, letterSpacing: 2.2, fontSize: 11, fontWeight: 700 },
  title: { fontSize: 30, fontWeight: 800, letterSpacing: -0.5, margin: '2px 0 0', color: C.ink },
  lede: { color: C.inkDim, margin: 0, fontSize: 15 },
  perk: { display: 'flex', gap: 12, alignItems: 'center', textAlign: 'left', background: C.panel,
    borderRadius: 14, padding: '12px 14px' },
  primary: { background: C.orange, color: C.charcoal, border: 'none', borderRadius: 999,
    padding: '17px', fontSize: 15, fontWeight: 800, letterSpacing: 0.8, cursor: 'pointer', fontFamily: 'inherit' },
  secondary: { background: 'transparent', color: C.mint, border: `1.5px solid ${C.mint}`, borderRadius: 999,
    padding: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' },
  link: { background: 'none', border: 'none', color: C.inkDim, fontWeight: 600, cursor: 'pointer',
    padding: 10, fontFamily: 'inherit', fontSize: 14 },
  note: { color: C.inkDim, fontSize: 12 },
}
