// Live-sync tests: the REAL supabase-js client against a local stand-in for
// Supabase Realtime (test/fakeRealtime.mjs). Run: npm test   (takes ~1 minute)
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { startFakeRealtime } from './fakeRealtime.mjs'
import { GameState } from '../src/engine/GameState.js'
import { makeConfig, DiceMode } from '../src/engine/GameConfig.js'
import { makePlayer } from '../src/engine/Player.js'
import { RoomHost, KEEPALIVE_S } from '../src/engine/RoomHost.js'
import { JoinLink } from '../src/engine/JoinLink.js'
import { REALTIME_OPTS } from '../src/supabaseClient.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms, what) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (fn()) return Date.now() - t0; await sleep(50) }
  assert.fail(`timed out after ${ms} ms waiting for: ${what}`)
}
const clients = []
const mkClient = (srv) => {
  const c = createClient(srv.url(), 'test-key', { realtime: REALTIME_OPTS })
  clients.push(c)
  return c
}
test.after(async () => { for (const c of clients) { try { await c.removeAllChannels() } catch { /* closed */ } } })
const ID = (n) => `00000000-0000-4000-8000-00000000000${n}`.toUpperCase()

function mkHost(srv, code) {
  const game = new GameState()
  game.startGame(makeConfig({ players: [makePlayer('Banker')], diceMode: DiceMode.virtual }))
  const client = mkClient(srv)
  const host = new RoomHost(game, client)
  host.start(code)
  return { game, host, client }
}
function mkJoiner(srv, code, n, name) {
  const client = mkClient(srv)
  const seen = { state: null, links: [], subscribed: 0 }
  const link = new JoinLink(client, { code, playerId: ID(n), name, on: {
    state: (s) => { if (!seen.state || s.rev > seen.state.rev) seen.state = s },
    link: (l) => seen.links.push(l),
    subscribed: () => { seen.subscribed += 1 },
  } })
  link.start()
  return { client, link, seen }
}
const seated = (j, n) => j.seen.state?.players.some((p) => p.id === ID(n))
test('joiners get a seat, the live game, and the keepalive beat', async () => {
  const srv = startFakeRealtime()
  const h = mkHost(srv, 'AAAA')
  await sleep(300)
  const a = mkJoiner(srv, 'AAAA', 1, 'Ana'), b = mkJoiner(srv, 'AAAA', 2, 'Ben')
  await until(() => seated(a, 1) && seated(a, 2) && seated(b, 2), 3000, 'both seated')
  assert.equal(a.seen.state.ka, KEEPALIVE_S)
  assert.equal(a.link.link, 'ok')
  h.game.roll({ a: 3, b: 5 })
  await until(() => a.seen.state.pot === h.game.pot && b.seen.state.pot === h.game.pot, 2000, 'pot on both phones')
  // The beat re-sends the same rev; nobody's game moves, the link stays ok.
  const rev = a.seen.state.rev
  await sleep(KEEPALIVE_S * 1000 + 600)
  assert.equal(a.seen.state.rev, rev)
  assert.equal(a.link.link, 'ok')
  a.link.stop(); b.link.stop(); h.host.stop(); await srv.close()
})

test('a joiner whose socket silently died catches up by itself', async () => {
  const srv = startFakeRealtime()
  const h = mkHost(srv, 'BBBB'); await sleep(300)
  const before = new Set(srv.conns)
  const a = mkJoiner(srv, 'BBBB', 1, 'Ana')
  await until(() => seated(a, 1), 3000, 'seated')
  const conn = [...srv.conns].find((c) => !before.has(c))
  srv.blackhole(conn)                       // phone slept: socket "open", nothing gets through
  h.game.roll({ a: 2, b: 3 }); h.game.roll({ a: 4, b: 4 })
  const pot = h.game.pot
  assert.notEqual(a.seen.state.pot, pot)
  const ms = await until(() => a.seen.state.pot === pot, 20000, 'stale joiner to catch up')
  console.log(`    silent-socket recovery: ${(ms / 1000).toFixed(1)} s (no tap, no rejoin)`)
  assert.ok(a.seen.links.includes('reconnecting'))
  assert.equal(a.link.link, 'ok')
  // …and its BANK still reaches the host afterwards.
  h.game.roll({ a: 1, b: 2 })
  await until(() => a.seen.state.bankingOpen, 3000, 'banking open')
  a.link.send('bank')
  await until(() => h.game.bankedAmount(ID(1)) != null, 3000, 'bank applied')
  a.link.stop(); h.host.stop(); await srv.close()
})

test('waking the phone checks the link at once', async () => {
  const srv = startFakeRealtime()
  const h = mkHost(srv, 'CCCC'); await sleep(300)
  const before = new Set(srv.conns)
  const a = mkJoiner(srv, 'CCCC', 1, 'Ana')
  await until(() => seated(a, 1), 3000, 'seated')
  srv.blackhole([...srv.conns].find((c) => !before.has(c)))
  h.game.roll({ a: 2, b: 3 })
  const pot = h.game.pot
  a.link.foreground()                       // what visibilitychange / online call
  const ms = await until(() => a.seen.state.pot === pot, 8000, 'catch-up after wake')
  console.log(`    wake-up recovery: ${(ms / 1000).toFixed(1)} s`)
  assert.ok(ms < 6000)
  a.link.stop(); h.host.stop(); await srv.close()
})

test('a banker whose socket silently died is noticed and replaced', async () => {
  const srv = startFakeRealtime()
  const before = new Set(srv.conns)
  const h = mkHost(srv, 'DDDD')
  await until(() => srv.conns.size > before.size, 3000, 'host socket')
  const hostConn = [...srv.conns][0]
  const a = mkJoiner(srv, 'DDDD', 1, 'Ana')
  await until(() => seated(a, 1), 3000, 'seated')
  srv.blackhole(hostConn)                   // the banker's screen still looks perfect
  h.game.roll({ a: 2, b: 3 }); h.game.roll({ a: 5, b: 1 })
  const pot = h.game.pot
  const ms = await until(() => a.seen.state.pot === pot, 30000, 'joiner to get the game after host recovers')
  console.log(`    silent banker-socket recovery: ${(ms / 1000).toFixed(1)} s`)
  a.link.stop(); h.host.stop(); await srv.close()
})

test('when the banker is really gone, joiners wait instead of churning sockets', async () => {
  const srv = startFakeRealtime()
  const h = mkHost(srv, 'EEEE'); await sleep(300)
  const a = mkJoiner(srv, 'EEEE', 1, 'Ana')
  await until(() => seated(a, 1), 3000, 'seated')
  // Banker's phone dies mid-game: no goodbye, nothing more from it.
  clearInterval(h.host._beat); h.host._unsubGame?.(); h.host.channel = null
  await h.client.realtime.disconnect()
  await until(() => a.link.link === 'hostAway', 20000, 'hostAway')
  const conns = srv.stats.connections
  await sleep(12000)
  assert.equal(srv.stats.connections, conns, 'no new sockets while waiting for the banker')
  assert.equal(a.link.link, 'hostAway')
  a.link.stop(); await srv.close()
})

test('older hosts (no keepalive) are left alone: no sync probes', async () => {
  const srv = startFakeRealtime()
  const hostClient = mkClient(srv)
  const ch = hostClient.channel('rolligan:room:FFFF', { config: { broadcast: { self: false, ack: false } } })
  let syncs = 0, joins = 0
  const state = (rev) => ({ rev, code: 'FFFF', phase: 'playing', pot: 0, players: [{ id: ID(1), name: 'Ana', score: 0, status: 'in' }] })
  ch.on('broadcast', { event: 'sync' }, () => { syncs += 1 })
  ch.on('broadcast', { event: 'join' }, () => { joins += 1; ch.send({ type: 'broadcast', event: 'state', payload: state(joins) }) })
  await new Promise((r) => ch.subscribe((s) => s === 'SUBSCRIBED' && r()))
  const a = mkJoiner(srv, 'FFFF', 1, 'Ana')
  await until(() => seated(a, 1), 3000, 'seated')
  await sleep(12000)
  assert.equal(syncs, 0); assert.equal(joins, 1); assert.equal(a.link.link, 'ok')
  a.link.stop(); await hostClient.removeAllChannels(); await srv.close()
})

test('Back, then Join again with the same code works', async () => {
  const srv = startFakeRealtime()
  const h = mkHost(srv, 'GGGG'); await sleep(300)
  const client = mkClient(srv)
  const mk = () => {
    const seen = { state: null }
    const link = new JoinLink(client, { code: 'GGGG', playerId: ID(1), name: 'Ana',
      on: { state: (s) => { seen.state = s } } })
    link.start()
    return { link, seen }
  }
  const first = mk()
  await until(() => first.seen.state, 3000, 'first join')
  first.link.stop()
  const second = mk()                      // straight away, same browser, same code
  await until(() => second.seen.state, 4000, 'second join')
  h.game.roll({ a: 2, b: 3 })
  await until(() => second.seen.state.pot === h.game.pot, 2000, 'live after rejoin')
  second.link.stop(); h.host.stop(); await srv.close()
})

test('a re-sent bank lands in its own round only, and the recap says whether it moves on by itself', async () => {
  const srv = startFakeRealtime()
  const h = mkHost(srv, 'GGGG'); await sleep(300)
  const a = mkJoiner(srv, 'GGGG', 1, 'Ana')
  await until(() => seated(a, 1), 3000, 'seated')
  for (let i = 0; i < 3; i++) h.game.roll({ a: 3, b: 5 })
  await until(() => a.seen.state.bankingOpen, 2000, 'banking open')
  const round = h.game.roundNumber
  a.link.send('bank', { round: round + 1 })            // a late copy from another round
  await sleep(500)
  assert.equal(h.game.hasBanked(ID(1)), false, 'wrong round: ignored')
  a.link.send('bank', { round }); a.link.send('bank', { round })   // re-sends are harmless
  await until(() => h.game.hasBanked(ID(1)), 2000, 'banked')
  const score = h.game.players.find((p) => p.id === ID(1)).score
  h.game.roll({ a: 3, b: 4 })                           // bust → recap, timer running
  await until(() => a.seen.state.roundPhase === 'roundOver', 2000, 'recap')
  assert.equal(a.seen.state.autoNext, true)
  h.game.advanceRound(); h.game.undo()                  // banker undoes back onto the recap
  await until(() => a.seen.state.roundPhase === 'roundOver' && a.seen.state.autoNext === false, 2000, 'recap waits')
  assert.equal(h.game.players.find((p) => p.id === ID(1)).score, score)
  a.link.stop(); h.host.stop(); await srv.close()
})
