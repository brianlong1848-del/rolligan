// JoinLink — a joiner's connection to a room, and what keeps it honest on a
// phone at a party (2026-12-12, room KCEY: 7 players made 51 socket connections
// in 37 minutes and most screens ran behind the banker's).
//
// Phones lock, switch apps and hop networks all night. Each time, the socket
// either dies or — worse — stays "open" with nothing getting through, and the
// board silently shows an old pot. So this link does not trust the socket:
//
//   • Waking up (tab visible again, back online): check the link at once and
//     re-announce, so the banker re-sends the live game right away.
//   • The banker's phone re-sends the game every few seconds (`ka` in the
//     snapshot says how often). If we hear nothing for 2.5 beats, check the
//     link: send a small acked message. No ack → the socket is dead → open a
//     fresh one. Ack but still silence → our side is fine and the banker's
//     phone is the quiet one; say so instead of reconnecting in a loop.
//
// Works with older hosts too: they just never advertise `ka`, so only the
// wake-up check runs for them.
import { roomChannel } from '../supabaseClient.js'

const PROBE_MS = 2500          // how long to wait for the server's ack
const RECONNECT_GAP_MS = 2500  // never open sockets faster than this
const TICK_MS = 2000
const HERE_MS = 15_000         // "still here": a friend with our name is not us on a new phone
const HOST_AWAY_RECHECK_MS = 10_000

export class JoinLink {
  /**
   * @param client supabase-js client
   * @param opts.code room code · opts.playerId our seat id · opts.name our name
   * @param opts.on { state, hostBye, avatar, subscribed, down, link } callbacks
   */
  constructor(client, { code, playerId, name, on = {} }) {
    this.client = client
    this.code = code
    this.playerId = playerId
    this.name = name
    this.on = on
    this.channel = null
    this.link = 'connecting'    // connecting | ok | reconnecting | hostAway
    this.ka = 0                 // host's re-send beat in seconds (0 = older host)
    this._lastHeard = 0
    this._lastReconnect = 0
    this._nextCheck = 0
    this._checking = false
    this._stopped = false
    this.hadSeat = false        // we have been at this table
    this._lastHere = Date.now()
  }

  start() {
    // A channel left over from an earlier try at this code (Back → Join again)
    // can't be subscribed twice: clear it out first.
    const topic = `realtime:${roomChannel(this.code)}`
    const stale = this.client.getChannels?.().find((c) => c.topic === topic)
    if (stale) {
      this.client.removeChannel(stale).catch(() => {}).finally(() => { if (!this._stopped) this._open() })
    } else {
      this._open()
    }
  }

  _open() {
    const ch = this.client.channel(roomChannel(this.code), { config: { broadcast: { ack: true } } })
    this.channel = ch
    const live = (fn) => (msg) => { if (!this._stopped && ch === this.channel) fn(msg?.payload ?? {}) }
    ch.on('broadcast', { event: 'state' }, live((payload) => {
      if (Number.isFinite(payload.ka)) this.ka = payload.ka
      this._heard()
      if (payload.players?.some((p) => p.id === this.playerId)) this.hadSeat = true
      this.on.state?.(payload)
    }))
    ch.on('broadcast', { event: 'host-bye' }, live(() => this.on.hostBye?.()))
    ch.on('broadcast', { event: 'avatar' }, live((payload) => { this._heard(); this.on.avatar?.(payload) }))
    ch.subscribe((status) => {
      if (this._stopped || ch !== this.channel) return
      if (status === 'SUBSCRIBED') {
        // First subscribe AND every rejoin: announce ourselves. It is
        // idempotent — the host keeps our seat and answers with the live game.
        this.announce()
        this.on.subscribed?.()
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (this._lastHeard) this._setLink('reconnecting')
        this.on.down?.(status)
      }
    })
    this._tick = setInterval(() => this._watch(), TICK_MS)
    if (typeof document !== 'undefined') {
      this._wake = () => { if (document.visibilityState === 'visible') this.foreground() }
      document.addEventListener('visibilitychange', this._wake)
      window.addEventListener('online', this._wake)
      window.addEventListener('pageshow', this._wake)
    }
  }

  stop() {
    this._stopped = true
    clearInterval(this._tick)
    if (this._wake) {
      document.removeEventListener('visibilitychange', this._wake)
      window.removeEventListener('online', this._wake)
      window.removeEventListener('pageshow', this._wake)
    }
    const ch = this.channel
    this.channel = null
    if (ch) this.client.removeChannel(ch).catch(() => {})
  }

  /** Send one of our intents (join / bank / roll / …) to the host. */
  send(event, extra = {}, opts) {
    const ch = this.channel
    if (!ch) return Promise.resolve('error')
    return ch.send({ type: 'broadcast', event, payload: { playerId: this.playerId, ...extra } }, opts)
  }

  _hello() { return this.hadSeat ? { name: this.name, back: true } : { name: this.name } }

  announce() { return this.send('join', this._hello()) }

  /** The phone just woke up / came back online: don't wait, check now. */
  foreground() {
    if (this._stopped || !this._lastHeard) return
    this._nextCheck = 0
    this._check('join', this._hello())
  }

  // ── Internals ────────────────────────────────────────────────────────────

  _hidden() { return typeof document !== 'undefined' && document.visibilityState === 'hidden' }
  _quietLimit() { return this.ka > 0 ? this.ka * 2000 + 500 : Infinity }
  _quiet() { return Date.now() - this._lastHeard > this._quietLimit() }

  _heard() {
    this._lastHeard = Date.now()
    this._setLink('ok')
  }

  _setLink(link) {
    if (this.link === link) return
    this.link = link
    this.on.link?.(link)
  }

  _watch() {
    if (this._stopped || this._hidden() || !this._lastHeard) return
    if (Date.now() - this._lastHere >= HERE_MS) { this._lastHere = Date.now(); this.send('here') }
    if (this._quiet() && Date.now() >= this._nextCheck) this._check('sync')
  }

  async _check(event, extra) {
    if (this._checking || this._stopped) return
    this._checking = true
    try {
      const ch = this.channel
      const rt = this.client.realtime
      let alive = rt.isConnected() && ch?.state === 'joined'
      if (alive) alive = (await this.send(event, extra, { timeout: PROBE_MS })) === 'ok'
      if (this._stopped) return
      if (!alive) return await this._reconnect()
      // Our socket answered. If the room is still silent, it's the banker's
      // phone that is away — wait for it rather than churning sockets.
      await new Promise((r) => setTimeout(r, 400))
      if (!this._stopped && this._quiet()) {
        this._setLink('hostAway')
        this._nextCheck = Date.now() + HOST_AWAY_RECHECK_MS
      }
    } finally {
      this._checking = false
    }
  }

  /** Throw the socket away and open a fresh one; the channel rejoins itself. */
  async _reconnect() {
    const now = Date.now()
    if (now - this._lastReconnect < RECONNECT_GAP_MS) return
    this._lastReconnect = now
    this._setLink('reconnecting')
    const rt = this.client.realtime
    try { await rt.disconnect() } catch { /* already gone */ }
    if (!this._stopped) rt.connect()
  }
}
