// Google Play Billing for the Android app (port of gagorder-web/lib/playBilling.ts).
// The Play listing is a Trusted Web Activity (../rolligan-android) around this
// site, and Chrome exposes the Digital Goods API only to pages running inside
// that TWA with Play Billing enabled — so `window.getDigitalGoodsService` is the
// switch: hosting (and the Rolligan unlock purchase) exist only inside the app;
// every ordinary browser stays join-only.
//
// The entitlement is client-side: a successful purchase (or a restore via
// listPurchases) marks Pro in localStorage. /api/play-verify confirms the
// purchase token with Google and acknowledges it (Play refunds a purchase
// nobody acknowledged within three days).
//
// FEAT-ROL-033 (ported from YulePick FEAT-YUL-063): a failure is told apart
// from a cancel. Inside the Android app Chrome reports every ending of the Play
// screen without a purchase as AbortError, so the app (1.0.2, build 3, and
// later) keeps Play's own result and hands it over through getDetails; a
// purchase that completed or is pending is confirmed without Restore.

export const PLAY_PRO_PRODUCT_ID = 'com.clarendonlabs.rolligan.host'
export const PLAY_PRO_NAME = 'Rolligan unlock'
export const PLAY_PRO_FALLBACK_PRICE = '$2.99'
const PLAY_BILLING_METHOD = 'https://play.google.com/billing'

/** True only inside the Android TWA (Chrome exposes the API nowhere else). */
export function isPlayBillingAvailable() {
  return typeof window !== 'undefined'
    && typeof window.getDigitalGoodsService === 'function'
    && typeof PaymentRequest !== 'undefined'
}

async function playService() {
  if (!isPlayBillingAvailable()) throw new Error('Play Billing is not available here')
  return window.getDigitalGoodsService(PLAY_BILLING_METHOD)
}

/** Localized price from the Play listing (e.g. "$2.99"), or null if unknown. */
export async function getPlayProPrice() {
  try {
    const [item] = await limit((await limit(playService(), STEP_MS, 'service')).getDetails([PLAY_PRO_PRODUCT_ID]), STEP_MS, 'details')
    if (!item) return null
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: item.price.currency })
      .format(Number(item.price.value))
  } catch {
    return null
  }
}

const short = (x, n = 80) => String(x ?? '').replace(/\s+/g, ' ').slice(0, n)
const errName = (e) => short(e?.name || 'Error')
const errText = (e) => short(e?.message)
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false
/** A purchase that did not happen. `kind`: 'cancelled' | 'failed' | 'pending'.
 *  `failure` is the class (billing_unavailable, item_unavailable, already_owned,
 *  network, service_disconnected, store_error, verify_failed, unknown), `code`
 *  the store's or server's own code, `step` where it stopped. `confirmed` is
 *  false when the store only said "aborted" (app before 1.0.2). */
const failed = (step, failure, code, detail) =>
  ({ ok: false, kind: 'failed', confirmed: true, failure, code, step, detail: short(detail), env: '', seconds: 0 })

// Every step of a purchase has a time limit, so the paywall can never sit on
// "ONE MOMENT…" forever.
class StepTimeout extends Error {
  constructor(step) { super(`${step} did not answer in time`); this.name = 'TimeoutError'; this.step = step }
}
function limit(p, ms, step) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new StepTimeout(step)), ms)
    p.then((v) => { clearTimeout(timer); resolve(v) }, (e) => { clearTimeout(timer); reject(e) })
  })
}
const STEP_MS = 10_000  // Play answering a question (service, owned purchases, details)
const SHEET_MS = 30_000 // the Play screen not showing while our page stays in front
/** The Play payment screen covers the page, so the page loses focus while the
 *  person is on it and they can take as long as they need. Time only counts
 *  while our page is still in front: then the screen never opened, or closed
 *  without telling us. */
function limitSheet(p) {
  return new Promise((resolve, reject) => {
    let inFront = 0
    const tick = setInterval(() => {
      const front = document.visibilityState === 'visible' && document.hasFocus()
      inFront = front ? inFront + 1000 : 0
      if (inFront >= SHEET_MS) { clearInterval(tick); reject(new StepTimeout('sheet')) }
    }, 1000)
    p.then((v) => { clearInterval(tick); resolve(v) }, (e) => { clearInterval(tick); reject(e) })
  })
}
/** The browser allows one payment request at a time across every tab and app it
 *  runs, and holds it until the page answers with complete() (2026-12-06: a request
 *  left open on a Pixel blocked three apps until Chrome was force stopped). So
 *  ours is closed the moment Play answers, before the server check; closing has
 *  its own time limit; and a request still waiting when the page goes away is
 *  aborted. A page can only close its own request, never another app's. */
const close = (r, how) => limit(r.complete(how), 5_000, 'complete').catch(() => {})
let waiting = null // shown, not answered yet
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { waiting?.abort().catch(() => {}); waiting = null })
const isTimeout = (e) => e instanceof StepTimeout
const timedOut = (e) => failed(e.step, 'timeout', 'timeout', e.message)

// Play Billing response codes (BillingClient.BillingResponseCode) → failure class.
const PLAY_CODES = {
  2: 'network', 12: 'network', '-3': 'network',
  3: 'billing_unavailable', '-2': 'billing_unavailable',
  4: 'item_unavailable', 7: 'already_owned',
  '-1': 'service_disconnected', 5: 'store_error', 6: 'store_error',
}

// Two made-up item ids the Android app (1.0.2+) answers itself, never Play:
// the last Play Billing result, and the app's billing set-up (installer,
// verified browser, ready-to-pay answer). Older builds answer with nothing.
const LAST_RESULT_ID = 'rolligan.last_payment_result'
const ENV_ID = 'rolligan.billing_env'
async function lastPlayResult(svc, started) {
  try {
    const [d] = await limit(svc.getDetails([LAST_RESULT_ID]), STEP_MS, 'last_result')
    const m = /^v1\|(-?\d+)\|([a-z_]+)\|(\d+)$/.exec(d?.title ?? '')
    if (!m || d.itemId !== LAST_RESULT_ID) return null
    if (Number(m[3]) < started - 2000) return null // an older attempt's result
    return { code: m[1], step: m[2], detail: short(d.description) }
  } catch { return null }
}
async function billingEnv(svc) {
  if (!svc) return ''
  try {
    const [d] = await limit(svc.getDetails([ENV_ID]), STEP_MS, 'env')
    return d?.itemId === ENV_ID ? short(d.description, 200) : ''
  } catch { return '' }
}

async function ownedPurchase(svc) {
  return (await limit(svc.listPurchases(), STEP_MS, 'owned')).find((p) => p.itemId === PLAY_PRO_PRODUCT_ID) ?? null
}

/** Confirm a purchase token with Google and acknowledge it (server). The
 *  unlock itself lives on the phone, so a server that is not set up or not
 *  reachable does not block it: only Google saying "pending" or "no such
 *  purchase" does. */
async function verifyWithServer(purchaseToken, step) {
  let res
  try {
    res = await limit(fetch('/api/play-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purchaseToken, productId: PLAY_PRO_PRODUCT_ID }),
    }), 20_000, step)
  } catch {
    return { ok: true, acknowledged: false, unverified: 'network' }
  }
  const data = await res.json().catch(() => ({}))
  if (res.ok) return { ok: true, acknowledged: data.acknowledged !== false }
  if (data.code === 'pending') {
    return { ok: false, kind: 'pending', confirmed: true, failure: 'pending', code: 'pending', step, detail: '', env: '', seconds: 0 }
  }
  if (data.code === 'not_found' || data.code === 'not_purchased') {
    return failed(step, 'verify_failed', data.code, data.error)
  }
  return { ok: true, acknowledged: false, unverified: data.code ?? String(res.status) }
}

/** Write a purchase outcome to the server log (Rolligan has no events table). */
export function logPlayOutcome(r) {
  try {
    fetch('/api/play-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ log: {
        kind: r.kind, failure: r.failure, code: r.code, step: r.step, detail: r.detail,
        confirmed: r.confirmed ? '1' : '0', seconds: String(r.seconds ?? ''), env: r.env,
      } }),
    }).catch(() => {})
  } catch { /* never blocks the paywall */ }
}

/** Restore: true when this Google account already owns Rolligan unlock. Sends
 *  the purchase to the server again, which retries Google's acknowledgement. */
export async function restoreProFromPlay() {
  try {
    const owned = await ownedPurchase(await limit(playService(), STEP_MS, 'service'))
    if (!owned) return false
    const v = await verifyWithServer(owned.purchaseToken, 'restore')
    if (v.ok && !v.acknowledged && !v.unverified) logPlayOutcome({ kind: 'failed', failure: 'acknowledge_failed', code: 'ack', step: 'restore', confirmed: true })
    return v.ok
  } catch {
    return false
  }
}

/**
 * Buy (or silently restore) Rolligan unlock through Google Play.
 * Resolves `{ ok: true, restored }` or a failure (see `failed` above) with
 * `kind` one of 'cancelled' | 'failed' | 'pending'.
 */
let openAttempt = null
/** One purchase at a time: a second tap while an attempt is open gets that
 *  attempt's answer and never starts another payment request. */
export function buyProWithPlay() {
  if (openAttempt) return openAttempt
  const mine = buyOnce().finally(() => { if (openAttempt === mine) openAttempt = null })
  openAttempt = mine
  return mine
}
async function buyOnce() {
  const started = Date.now()
  const box = { svc: null }
  const r = await attempt(started, box)
  if (r.ok) return r
  const out = { ...r, env: await billingEnv(box.svc), seconds: Math.round((Date.now() - started) / 1000) }
  logPlayOutcome(out)
  return out
}

async function attempt(started, box) {
  let svc
  try {
    svc = box.svc = await limit(playService(), STEP_MS, 'service')
  } catch (e) {
    return isTimeout(e) ? timedOut(e) : failed('service', 'billing_unavailable', errName(e), errText(e))
  }

  // Already bought on this Google account (reinstall, new phone, cleared
  // storage)? Restore instead of asking Play to charge again.
  try {
    const owned = await ownedPurchase(svc)
    if (owned) { const v = await verifyWithServer(owned.purchaseToken, 'owned'); return v.ok ? { ok: true, restored: true } : v }
  } catch { /* buy fresh */ }

  // Play has no such product for this account (not active, wrong country): the
  // payment screen would only close again, so say it here.
  try {
    const d = await limit(svc.getDetails([PLAY_PRO_PRODUCT_ID]), STEP_MS, 'details')
    if (!d.length) return failed('details', 'item_unavailable', 'no_details', 'getDetails returned no item')
  } catch { /* let the payment screen decide */ }

  let response
  let gaveUp = false
  let giveUp = () => {}
  let shownAt = Date.now()
  try {
    const request = new PaymentRequest(
      [{ supportedMethods: PLAY_BILLING_METHOD, data: { sku: PLAY_PRO_PRODUCT_ID } }],
      // Play takes the price from the Console listing and ignores this total,
      // but the Payment Request API requires one.
      { total: { label: PLAY_PRO_NAME, amount: { currency: 'USD', value: '0' } } },
    )
    shownAt = Date.now()
    const shown = request.show()
    waiting = request
    shown.then(() => { waiting = null }, () => { waiting = null })
    giveUp = () => { request.abort().catch(() => {}) }
    // If the limit passes and Play answers later after all, still confirm and
    // acknowledge the purchase; the next open (or Try again) unlocks it.
    shown.then(async (late) => {
      if (!gaveUp) return
      const lateToken = late.details?.purchaseToken
      await close(late, lateToken ? 'success' : 'fail')
      if (lateToken) await verifyWithServer(lateToken, 'late')
    }, () => {})
    response = await limitSheet(shown)
  } catch (e) {
    gaveUp = true
    // A request the browser still holds open blocks every later one ("another
    // payment UI is already showing"): release it when our limit passed.
    if (isTimeout(e)) giveUp()
    return afterSheetClosed(svc, e, started, Date.now() - shownAt)
  }

  const token = response.details?.purchaseToken
  if (!token) {
    await close(response, 'fail')
    return failed('token', 'unknown', 'no_token', 'payment response without purchaseToken')
  }
  // Play has charged: release the browser's payment request now. The server
  // check that follows can take seconds and must not keep it open.
  await close(response, 'success')
  const v = await verifyWithServer(token, 'verify')
  if (v.ok && !v.acknowledged) {
    logPlayOutcome({ kind: 'failed', failure: v.unverified ? 'verify_unavailable' : 'acknowledge_failed', code: v.unverified ?? 'ack', step: 'verify', confirmed: true })
  }
  return v.ok ? { ok: true, restored: false } : v
}

/** The Play payment screen closed without a purchase token. Chrome reports every
 *  such ending as AbortError, a real cancel and a Play error alike, so ask the app
 *  what Play said, then check whether the purchase exists after all. */
async function afterSheetClosed(svc, e, started, ms) {
  if (isTimeout(e)) return timedOut(e)
  const name = errName(e)
  const last = await lastPlayResult(svc, started)
  // Play says "already owned", or the purchase finished although the screen
  // reported a failure: grant it rather than leave a paid unlock locked.
  if (!last || last.code !== '1') {
    try {
      const owned = await ownedPurchase(svc)
      if (owned) { const v = await verifyWithServer(owned.purchaseToken, 'owned_after_sheet'); return v.ok ? { ok: true, restored: true } : v }
    } catch { /* fall through */ }
  }
  if (last) {
    if (last.code === '1') return { ok: false, kind: 'cancelled', confirmed: true, failure: 'user_cancelled', code: '1', step: last.step, detail: '', env: '', seconds: 0 }
    return failed(last.step, PLAY_CODES[last.code] ?? 'unknown', last.code, last.detail)
  }
  // Chrome found no payment app for the Play method ("The payment method … is
  // not supported"): the Play screen never opened.
  if (name !== 'AbortError') return failed('sheet', name === 'NotSupportedError' ? 'billing_unavailable' : 'unknown', name, errText(e))
  if (offline()) return failed('sheet', 'network', name, 'offline')
  // The browser refused before any payment screen: another request is still open
  // (this app or another one in the same browser), or the screen shut at once.
  // Nobody cancels in under a second, so neither is a cancel.
  if (/already showing/i.test(errText(e))) return failed('sheet', 'request_busy', name, `${ms} ms: ${errText(e)}`)
  if (ms < 1000) return failed('sheet', 'closed_at_once', name, `${ms} ms: ${errText(e)}`)
  // Older Android app: the store only said "aborted". Counted as a cancel, marked unconfirmed.
  return { ok: false, kind: 'cancelled', confirmed: false, failure: 'abort_unclassified', code: name, step: 'sheet', detail: errText(e), env: '', seconds: 0 }
}
