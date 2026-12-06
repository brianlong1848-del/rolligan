/* global process, Buffer */
// Google Play purchase check for the Android app (FEAT-ROL-033, port of
// gagorder-web app/api/play-verify). Rolligan keeps the unlock on the phone, so
// this function grants nothing; it exists for the two things only a server can
// do: confirm the purchase token with Google, and ACKNOWLEDGE the purchase.
// Play refunds a purchase nobody acknowledged within three days.
//
// Needs GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (Vercel env): the JSON key of a service
// account with "View financial data" + "Manage orders" on the Rolligan app in
// Play Console. Without it the function answers 503 not_configured and the app
// unlocks as before (and the purchase stays unacknowledged).
//
//   POST { purchaseToken, productId }  -> { ok, acknowledged } or { error, code }
//   POST { log: {...} }                -> writes one line to the function log
//   GET                                -> set-up check, no secrets in the answer
import { createSign } from 'node:crypto'

const PACKAGE_NAME = 'com.clarendonlabs.rolligan'
const PRODUCT_ID = 'com.clarendonlabs.rolligan.host'
const PUBLISHER_API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications'

function serviceAccount() {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
  if (!raw) return 'missing'
  try {
    const sa = JSON.parse(raw)
    return sa.client_email && sa.private_key ? sa : 'invalid'
  } catch { return 'invalid' }
}

// Service-account JWT -> OAuth2 access token, by hand (no Google SDK).
async function accessToken(sa) {
  const now = Math.floor(Date.now() / 1000)
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  })
  if (!res.ok) throw new Error(`token exchange returned ${res.status}`)
  const data = await res.json()
  if (!data.access_token) throw new Error('no access token in response')
  return data.access_token
}

const clean = (v, n = 200) => String(v ?? '').replace(/[^\x20-\x7e]/g, ' ').slice(0, n)

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  const fail = (status, code, error) => res.status(status).json({ error, code })

  if (req.method === 'GET') {
    const out = { package: PACKAGE_NAME, configured: false, google_auth: false }
    const sa = serviceAccount()
    if (typeof sa === 'string') return res.status(200).json({ ...out, problem: sa })
    out.configured = true
    let token
    try { token = await accessToken(sa) } catch (e) { return res.status(200).json({ ...out, problem: `google_auth: ${e.message}` }) }
    out.google_auth = true
    const auth = { Authorization: `Bearer ${token}` }
    const probe = await fetch(`${PUBLISHER_API}/${PACKAGE_NAME}/purchases/products/${PRODUCT_ID}/tokens/setup-check`, { headers: auth }).catch(() => null)
    out.purchases_api = probe?.status ?? 'network'
    out.purchases_api_allowed = probe ? probe.status === 400 || probe.status === 404 : false
    const p = await fetch(`${PUBLISHER_API}/${PACKAGE_NAME}/oneTimeProducts/${PRODUCT_ID}`, { headers: auth }).catch(() => null)
    if (p?.ok) {
      const d = await p.json().catch(() => ({}))
      out.product = (d.purchaseOptions ?? []).map((o) => `${o.purchaseOptionId}:${o.state}`).join(',') || 'no purchase options'
    } else out.product = `http ${p?.status ?? 'network'}`
    return res.status(200).json(out)
  }
  if (req.method !== 'POST') return fail(405, 'bad_request', 'POST or GET')

  const body = req.body && typeof req.body === 'object' ? req.body : {}

  // Rolligan has no events table: a purchase that failed, was cancelled or is
  // pending is written to this function's log. System values only (failure
  // class, store code, step, the app's billing set-up), never anything typed.
  if (body.log && typeof body.log === 'object') {
    const l = body.log
    console.log('[play-outcome]', JSON.stringify({
      kind: clean(l.kind, 16), failure: clean(l.failure, 40), code: clean(l.code, 40), step: clean(l.step, 40),
      confirmed: clean(l.confirmed, 2), seconds: clean(l.seconds, 6), detail: clean(l.detail, 120), env: clean(l.env),
    }))
    return res.status(200).json({ ok: true })
  }

  const purchaseToken = typeof body.purchaseToken === 'string' ? body.purchaseToken : ''
  if (!purchaseToken) return fail(400, 'bad_request', 'missing purchase token')
  if (body.productId !== PRODUCT_ID) return fail(400, 'unknown_product', 'unknown product')

  const sa = serviceAccount()
  if (typeof sa === 'string') return fail(503, 'not_configured', 'Google Play purchase verification is not configured on the server')
  let token
  try { token = await accessToken(sa) } catch (e) { return fail(502, 'google_auth', `Google auth failed: ${e.message}`) }

  const url = `${PUBLISHER_API}/${PACKAGE_NAME}/purchases/products/${PRODUCT_ID}/tokens/${encodeURIComponent(purchaseToken)}`
  const auth = { Authorization: `Bearer ${token}` }
  const lookup = await fetch(url, { headers: auth }).catch(() => null)
  if (!lookup?.ok) {
    return lookup && (lookup.status === 404 || lookup.status === 400)
      ? fail(404, 'not_found', 'purchase not found')
      : fail(502, 'lookup_failed', `Google Play lookup returned ${lookup?.status ?? 'network'}`)
  }
  const purchase = await lookup.json()
  if (purchase.purchaseState === 2) return fail(402, 'pending', 'purchase is still pending')
  if (purchase.purchaseState !== 0) return fail(402, 'not_purchased', 'purchase was not completed')

  // Acknowledge so Play keeps the money. Checked and retried; the app sends the
  // purchase again on its next open when this still fails.
  let acknowledged = purchase.acknowledgementState === 1
  for (let i = 0; i < 3 && !acknowledged; i++) {
    const ack = await fetch(`${url}:acknowledge`, {
      method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{}',
    }).catch(() => null)
    acknowledged = !!ack?.ok
    if (!acknowledged) {
      console.warn('[play-verify] acknowledge failed:', ack?.status ?? 'network')
      await new Promise((r) => setTimeout(r, 400 * (i + 1)))
    }
  }
  if (!acknowledged) console.log('[play-outcome]', JSON.stringify({ kind: 'failed', failure: 'acknowledge_failed', step: 'acknowledge' }))
  return res.status(200).json({ ok: true, acknowledged })
}
