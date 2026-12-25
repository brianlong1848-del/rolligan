// RoomHost — port of rolligan-ios/Rolligan/Models/RoomHost.swift (+ the host
// half of RoomSession.swift) on top of supabase-js Realtime broadcast.
//
//   • Generates the room code and opens channel `rolligan:room:{CODE}`.
//   • Broadcasts a fresh `state` snapshot (monotonic `rev`) on every engine
//     change, coalesced per tick, and again on every inbound intent and on
//     every (re)subscribe so late / reconnecting joiners sync at once.
//   • Re-sends the latest snapshot every KEEPALIVE_S seconds (same `rev`), so a
//     phone that missed a message catches up by itself, and checks the
//     server's ack on it: two misses and the socket is replaced. The banker's
//     own screen always looks right, so nothing else would reveal a dead link.
//   • Applies `join` / `bank` / `leave` / `roll` / `enterRoll` / `enterDoubles`
//     intents to the local engine, which stays the single authority. `sync`
//     changes nothing and just gets the snapshot re-sent.
//   • Relays player photos (`avatar` events) the way iOS does: keeps every
//     photo it has seen and re-sends the whole table to newcomers.

import { supabase, roomChannel } from '../supabaseClient.js'
import { roomStateFrom } from './RoomState.js'
import { DiceMode, ScoreEntry } from './GameConfig.js'

/** Unambiguous 4-letter code (no I/O/0/1) — same alphabet as iOS. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
export function makeCode() {
  const a = CODE_ALPHABET
  return Array.from({ length: 4 }, () => a[Math.floor(Math.random() * a.length)]).join('')
}

/** Seats silent this long may be reclaimed by a same-name joiner with a new id. */
const RECLAIM_AFTER_MS = 45_000
/** How often the live snapshot is re-sent. Joiners read it as `ka` and treat
 *  2.5 beats of silence as "check the connection". */
export const KEEPALIVE_S = 4
const ACK_MS = 3000

export class RoomHost {
  constructor(game, client = supabase) {
    this.game = game
    this.client = client
    this.code = null
    this.channel = null
    this.status = 'idle'           // idle | connecting | connected | disconnected
    this.rev = 0
    this._lastSeen = new Map()     // seat id → last intent time
    this._lastThrow = null         // { id, at } of the last throw taken from a phone
    this.repeatThrowWindowMs = 800
    this._avatars = new Map()      // seat id → base64 JPEG wire string ('' = cleared)
    this._pending = false
    this._unsubGame = null
    this._listeners = new Set()
    this._timers = new Set()
    this._misses = 0
    this._beating = false
    this._beat = null
    this._wake = null
  }

  subscribe(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn) }
  _notify() { for (const fn of this._listeners) fn(this) }

  get isHosting() { return this.channel != null }
  get joinURL() { return this.code ? `https://rolligan.com/join?code=${this.code}` : null }

  /** Photos known to the room (data URLs for the host UI). */
  avatarDataUrl(id) {
    const w = this._avatars.get(id)
    return w ? `data:image/jpeg;base64,${w}` : null
  }

  // ── Control ──────────────────────────────────────────────────────────────

  /** Open a room (new code, or the given one when resuming) and start
   *  broadcasting. `rev` continues a resumed game's revision counter: joiners
   *  drop snapshots older than the last one they saw, so a restarted host
   *  must keep counting up on the same channel. */
  start(code = makeCode(), rev = 0) {
    if (this.channel || !this.client) return
    this.code = code.toUpperCase()
    this.rev = Math.max(0, rev)
    this.status = 'connecting'

    // ack: the server confirms each message, which is how the keepalive below
    // can tell a live socket from one that only looks open.
    const ch = this.client.channel(roomChannel(this.code), {
      config: { broadcast: { self: false, ack: true } },
    })
    this.channel = ch
    const pid = (p) => (typeof p?.playerId === 'string' ? p.playerId.toUpperCase() : null)
    ch.on('broadcast', { event: 'join' }, ({ payload }) => {
      const id = pid(payload); if (id) this._apply({ kind: 'join', id, name: String(payload.name ?? ''), back: payload.back === true })
    })
    ch.on('broadcast', { event: 'bank' }, ({ payload }) => {
      // `round` (optional): a bank re-sent by a phone that was cut off must never
      // land in a later round at a different pot.
      const id = pid(payload); if (id) this._apply({ kind: 'bank', id, round: payload?.round })
    })
    ch.on('broadcast', { event: 'leave' }, ({ payload }) => {
      const id = pid(payload); if (id) this._apply({ kind: 'leave', id })
    })
    ch.on('broadcast', { event: 'roll' }, ({ payload }) => {
      const id = pid(payload); if (id) this._apply({ kind: 'roll', id })
    })
    ch.on('broadcast', { event: 'enterRoll' }, ({ payload }) => {
      const id = pid(payload); const total = Number(payload?.total)
      if (id && Number.isInteger(total)) this._apply({ kind: 'enterRoll', id, total })
    })
    ch.on('broadcast', { event: 'enterDoubles' }, ({ payload }) => {
      const id = pid(payload); if (id) this._apply({ kind: 'enterDoubles', id })
    })
    ch.on('broadcast', { event: 'here' }, ({ payload }) => {
      const id = pid(payload); if (id) this._lastSeen.set(id, Date.now())
    })
    ch.on('broadcast', { event: 'sync' }, ({ payload }) => {
      const id = pid(payload); if (id) this._lastSeen.set(id, Date.now())
      this._resend()
    })
    ch.on('broadcast', { event: 'avatar' }, ({ payload }) => {
      const id = pid(payload); if (!id) return
      this._avatars.set(id, typeof payload.jpeg === 'string' ? payload.jpeg : '')
      this._notify()
    })
    ch.subscribe((s) => {
      if (s === 'SUBSCRIBED') {
        this.status = 'connected'
        this._misses = 0
        // First subscribe AND every auto-reconnect: re-send the live snapshot
        // so any waiting / dropped joiner recovers, then the table's photos.
        this._snapshotAndSend()
        this._after(1500, () => this.sendAllAvatars())
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') {
        this.status = 'disconnected'   // supabase-js retries on its own
      } else if (s === 'CLOSED') {
        this.status = this.channel ? 'disconnected' : 'idle'
      }
      this._notify()
    })

    this._unsubGame = this.game.subscribe(() => this._scheduleBroadcast())
    this._beat = setInterval(() => this._keepalive(), KEEPALIVE_S * 1000)
    if (typeof document !== 'undefined') {
      // Banker's phone woke up or came back online: check the link right away.
      this._wake = () => { if (document.visibilityState === 'visible') this._keepalive(true) }
      document.addEventListener('visibilitychange', this._wake)
      window.addEventListener('online', this._wake)
    }
    this._notify()
  }

  /** Close the room (tells joiners the host left). */
  stop() {
    const ch = this.channel
    if (!ch) return
    for (const t of this._timers) clearTimeout(t)
    this._timers.clear()
    this._unsubGame?.(); this._unsubGame = null
    clearInterval(this._beat); this._beat = null
    if (this._wake) {
      document.removeEventListener('visibilitychange', this._wake)
      window.removeEventListener('online', this._wake)
      this._wake = null
    }
    try { ch.send({ type: 'broadcast', event: 'host-bye', payload: { code: this.code } }) } catch { /* closing */ }
    this.channel = null
    this.status = 'idle'
    this.code = null
    this.client?.removeChannel(ch)
    this._notify()
  }

  // ── Broadcast ────────────────────────────────────────────────────────────

  _scheduleBroadcast() {
    if (this._pending) return
    this._pending = true
    queueMicrotask(() => { this._pending = false; this._snapshotAndSend() })
  }

  _snapshotAndSend() {
    if (!this.channel || !this.code) return
    this.rev += 1
    this.lastState = { ...roomStateFrom(this.game, this.code, this.rev), ka: KEEPALIVE_S }
    this.channel.send({ type: 'broadcast', event: 'state', payload: this.lastState })
  }

  /** Send the latest snapshot again, unchanged (same rev): clients that have it
   *  ignore it, a client that missed it catches up. */
  _resend(opts) {
    if (!this.channel || !this.code) return Promise.resolve('error')
    if (!this.lastState) { this._snapshotAndSend(); return Promise.resolve('ok') }
    return this.channel.send({ type: 'broadcast', event: 'state', payload: this.lastState }, opts)
  }

  /** The beat: re-send the game and make sure the server heard it. */
  async _keepalive(force = false) {
    const ch = this.channel
    if (!ch || this._beating) return
    if (!force && typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    this._beating = true
    try {
      const rt = this.client.realtime
      const up = rt.isConnected() && ch.state === 'joined'
      // Socket down: send() goes out over HTTPS instead, so joiners still get
      // the game while the library reconnects. A miss either way is counted.
      const heard = (await this._resend({ timeout: ACK_MS })) === 'ok'
      if (ch !== this.channel) return
      if (up && heard) { this._misses = 0; return }
      this._misses += 1
      if (this._misses >= 2) await this._reconnect()
    } finally {
      this._beating = false
    }
  }

  /** Replace the socket; the channel rejoins and SUBSCRIBED re-sends the game. */
  async _reconnect() {
    this._misses = 0
    this.status = 'disconnected'
    this._notify()
    const rt = this.client.realtime
    try { await rt.disconnect() } catch { /* already gone */ }
    if (this.channel) rt.connect()
  }

  _after(ms, fn) {
    const t = setTimeout(() => { this._timers.delete(t); if (this.channel) fn() }, ms)
    this._timers.add(t)
  }

  // ── Photos ───────────────────────────────────────────────────────────────

  /** Record a local player's photo (base64 128 px JPEG, or '' to clear) and share it. */
  setAvatar(id, jpeg) {
    this._avatars.set(id, jpeg || '')
    this.channel?.send({ type: 'broadcast', event: 'avatar', payload: { playerId: id, jpeg: jpeg || '' } })
    this._notify()
  }

  /** Send every photo we know so a newcomer sees the whole table; one small
   *  message per photo, spaced out to stay under the channel's rate limit. */
  sendAllAvatars() {
    if (!this.channel) return
    let i = 0
    for (const p of this.game.players) {
      const jpeg = this._avatars.get(p.id)
      if (!jpeg) continue
      this._after(i++ * 120, () => this.channel?.send({ type: 'broadcast', event: 'avatar', payload: { playerId: p.id, jpeg } }))
    }
  }

  // ── Inbound intents ──────────────────────────────────────────────────────

  /** When one rider is left it is always their turn, so a double tap (or a tap
   *  repeated on a slow link) would throw twice, and the second could bust
   *  them. A throw from the seat that threw a moment ago is dropped. */
  _isRepeatThrow(id) {
    const now = Date.now()
    const l = this._lastThrow
    if (l && l.id === id && now - l.at < this.repeatThrowWindowMs) return true
    this._lastThrow = { id, at: now }
    return false
  }

  _apply(intent) {
    const game = this.game
    const { id } = intent
    switch (intent.kind) {
      case 'join': {
        // The banker took them out; their phone waking up is not them asking back in.
        if (intent.back && game.takenOut.has(id) && !game.players.some((p) => p.id === id)) break
        // SEAT RECLAIM: an unknown id joining with a name that exactly matches a
        // seat gone quiet (no intents for 45 s) is that player back with a fresh
        // device id — rebind their old seat (score and all) instead of seating
        // them twice. Two ACTIVE players sharing a name both stay recent.
        const trimmed = intent.name.trim().toLowerCase()
        const unknown = !game.players.some((p) => p.id === id)
        const now = Date.now()
        const zombie = unknown && trimmed
          ? game.players.find((p) => p.name.trim().toLowerCase() === trimmed
              && (!this._lastSeen.has(p.id) || now - this._lastSeen.get(p.id) > RECLAIM_AFTER_MS))
          : null
        if (zombie) {
          game.rebindPlayer(zombie.id, id)
          this._lastSeen.delete(zombie.id)
          if (this._avatars.has(zombie.id)) { this._avatars.set(id, this._avatars.get(zombie.id)); this._avatars.delete(zombie.id) }
        } else {
          game.addRemotePlayer(id, intent.name)
        }
        this._after(800, () => this.sendAllAvatars())
        break
      }
      case 'bank':
        if (Number.isInteger(intent.round) && intent.round !== game.roundNumber) break
        game.bank([id])
        break
      case 'leave':
        game.leaveFromPhone(id)
        break
      case 'roll':
        if (game.config.diceMode === DiceMode.virtual && game.currentRollerID === id
            && !this._isRepeatThrow(id)) game.roll()
        break
      case 'enterRoll':
        if (game.config.diceMode === DiceMode.physical && game.config.scoreEntry === ScoreEntry.eachRoller
            && game.currentRollerID === id && intent.total >= 2 && intent.total <= 12
            && !this._isRepeatThrow(id)) game.enterRoll(intent.total)
        break
      case 'enterDoubles':
        if (game.config.diceMode === DiceMode.physical && game.config.scoreEntry === ScoreEntry.eachRoller
            && game.currentRollerID === id && !this._isRepeatThrow(id)) game.enterDoubles()
        break
    }
    // Stamp activity AFTER applying, so a reclaim join can't be blocked by its own arrival.
    this._lastSeen.set(id, Date.now())
    // A reconnecting joiner whose seat already exists may cause no engine
    // change, so always force a snapshot: any new or returning client
    // immediately receives the live state.
    this._scheduleBroadcast()
    this._notify()
  }
}
