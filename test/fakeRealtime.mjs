// A tiny stand-in for Supabase Realtime (Phoenix channels; vsn 1.0.0 JSON objects
// or vsn 2.0.0 arrays + binary broadcast pushes, picked from the URL) so the
// real supabase-js client can be exercised in Node: join, heartbeat, broadcast
// fan-out with ack — plus the two failures phones cause all night long:
//   • blackhole(conn): the socket stays "open" but nothing gets through (a
//     half-open socket after the phone slept or changed network)
//   • kill(conn): the socket dies outright
import { WebSocketServer } from 'ws'

// vsn 2.0.0 sends user broadcasts as a binary frame: kind 3, five length bytes,
// an encoding byte, then joinRef · ref · topic · event · metadata · payload.
function decodeBroadcastPush(buf) {
  if (buf[0] !== 3) return null
  const [jl, rl, tl, el, ml, enc] = [buf[1], buf[2], buf[3], buf[4], buf[5], buf[6]]
  let o = 7
  const take = (n) => { const s = buf.subarray(o, o + n).toString('latin1'); o += n; return s }
  const join_ref = take(jl), ref = take(rl), topic = take(tl), event = take(el); take(ml)
  const body = buf.subarray(o)
  return { join_ref, ref, topic, event: 'broadcast',
    payload: { type: 'broadcast', event, payload: enc === 1 ? JSON.parse(body.toString('utf8')) : {} } }
}

export function startFakeRealtime({ port = 0 } = {}) {
  const wss = new WebSocketServer({ port })
  const conns = new Set()
  const stats = { connections: 0, broadcasts: 0 }
  wss.on('connection', (ws, req) => {
    const v2 = /[?&]vsn=2/.test(req.url || '')
    const conn = { ws, topics: new Map(), dead: false, id: ++stats.connections }
    conns.add(conn)
    const out = (m) => {
      if (conn.dead || ws.readyState !== 1) return
      ws.send(JSON.stringify(v2 ? [m.join_ref ?? null, m.ref ?? null, m.topic, m.event, m.payload] : m))
    }
    conn.out = out
    ws.on('close', () => conns.delete(conn))
    ws.on('message', (raw, isBinary) => {
      if (conn.dead) return
      let m
      try {
        if (isBinary) m = decodeBroadcastPush(raw)
        else {
          m = JSON.parse(raw.toString())
          if (Array.isArray(m)) m = { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4] }
        }
      } catch { return }
      if (!m) return
      const reply = (status = 'ok', response = {}) =>
        out({ topic: m.topic, event: 'phx_reply', payload: { status, response }, ref: m.ref, join_ref: m.join_ref })
      if (m.event === 'heartbeat') return reply()
      if (m.event === 'phx_join') {
        conn.topics.set(m.topic, m.payload?.config?.broadcast ?? {})
        return reply('ok', { postgres_changes: [] })
      }
      if (m.event === 'phx_leave') {
        conn.topics.delete(m.topic); reply()
        return out({ topic: m.topic, event: 'phx_close', payload: {}, ref: m.ref })
      }
      if (m.event === 'broadcast' && conn.topics.has(m.topic)) {
        stats.broadcasts += 1
        const cfg = conn.topics.get(m.topic)
        for (const c of conns) {
          if (!c.topics.has(m.topic)) continue
          if (c === conn && !cfg.self) continue
          c.out({ topic: m.topic, event: 'broadcast', payload: m.payload, ref: null })
        }
        if (cfg.ack) reply()
      }
    })
  })
  const url = () => `http://127.0.0.1:${wss.address().port}`
  return {
    url, stats, conns,
    /** Connections currently joined to a room, newest last. */
    on(topic) { return [...conns].filter((c) => !c.dead && c.topics.has(`realtime:${topic}`)) },
    blackhole(conn) { conn.dead = true },
    kill(conn) { conn.dead = true; conn.ws.terminate() },
    close() { for (const c of conns) c.ws.terminate(); return new Promise((r) => wss.close(r)) },
  }
}
