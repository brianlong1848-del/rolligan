// A tiny stand-in for Supabase Realtime (Phoenix channels, vsn 1.0.0 JSON) so the
// real supabase-js client can be exercised in Node: join, heartbeat, broadcast
// fan-out with ack — plus the two failures phones cause all night long:
//   • blackhole(conn): the socket stays "open" but nothing gets through (a
//     half-open socket after the phone slept or changed network)
//   • kill(conn): the socket dies outright
import { WebSocketServer } from 'ws'

export function startFakeRealtime() {
  const wss = new WebSocketServer({ port: 0 })
  const conns = new Set()
  const stats = { connections: 0, broadcasts: 0 }
  wss.on('connection', (ws) => {
    const conn = { ws, topics: new Map(), dead: false, id: ++stats.connections }
    conns.add(conn)
    const out = (m) => { if (!conn.dead && ws.readyState === 1) ws.send(JSON.stringify(m)) }
    conn.out = out
    ws.on('close', () => conns.delete(conn))
    ws.on('message', (raw) => {
      if (conn.dead) return
      let m; try { m = JSON.parse(raw.toString()) } catch { return }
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
