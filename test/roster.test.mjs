// People joining and leaving mid-game, and a double tap on ROLL from a phone.
// Same fixes as the iOS app (FEAT-ROL-045).
import test from 'node:test'
import assert from 'node:assert/strict'
import { GameState, GamePhase, RoundPhase } from '../src/engine/GameState.js'
import { makeConfig, DiceMode, ScoreEntry } from '../src/engine/GameConfig.js'
import { makePlayer } from '../src/engine/Player.js'
import { RoomHost } from '../src/engine/RoomHost.js'

function start(names, extra = {}) {
  const g = new GameState()
  g.startGame(makeConfig({ players: names.map((n) => makePlayer(n)), rounds: 3, safeRolls: 1, diceMode: DiceMode.physical, ...extra }))
  return g
}
const id = (g, name) => g.players.find((p) => p.name === name).id
const names = (g) => g.players.map((p) => p.name)

test('undo takes back the roll, not the person who joined after it', () => {
  const g = start(['A', 'B'])
  g.roll({ a: 3, b: 5 })
  g.roll({ a: 2, b: 4 })
  assert.equal(g.addRemotePlayer('C-ID', 'C'), true)
  g.undo()                                  // the second roll
  assert.equal(g.rollsThisRound, 1)
  assert.deepEqual(names(g), ['A', 'B', 'C'])
  assert.equal(g.isActive('C-ID'), true, 'the newcomer is still in the round')
  g.undo()                                  // the first roll
  assert.equal(g.rollsThisRound, 0)
  assert.deepEqual(names(g), ['A', 'B', 'C'])
  assert.equal(g.canUndo, false, 'joining left nothing of its own to undo')
})

test('undo keeps a player who came back on a new device id', () => {
  const g = start(['A', 'B'])
  const old = id(g, 'B')
  g.roll({ a: 3, b: 5 })
  g.roll({ a: 2, b: 4 })
  g.bank([old])
  g.rebindPlayer(old, 'B-NEW')
  g.undo()                                  // the bank
  assert.equal(g.players.some((p) => p.id === old), false)
  assert.equal(g.isActive('B-NEW'), true)
  assert.equal(g.hasBanked('B-NEW'), false)
  g.undo(); g.undo()
  assert.deepEqual(g.players.map((p) => p.id), [id(g, 'A'), 'B-NEW'])
})

test('when the roller leaves, the dice go to the next person, not to the top', () => {
  const g = start(['A', 'B', 'C', 'D'])
  g.roll({ a: 3, b: 5 })                    // A threw: B is up
  g.roll({ a: 2, b: 4 })                    // B threw: C is up
  assert.equal(g.currentRollerID, id(g, 'C'))
  g.removePlayer(id(g, 'C'))
  assert.equal(g.currentRollerID, id(g, 'D'))
})

test('the last thrower leaving does not send the next round back to the top', () => {
  const g = start(['A', 'B', 'C', 'D'])
  g.roll({ a: 3, b: 5 })                    // A
  g.roll({ a: 2, b: 4 })                    // B
  g.roll({ a: 2, b: 6 })                    // C threw last: D is up
  g.removePlayer(id(g, 'C'))
  g.bank(g.players.map((p) => p.id))
  g.advanceRound()
  assert.equal(g.currentRollerID, id(g, 'D'), 'the next round starts with whoever was up next')
})

test('the last rider leaving shows the round recap', () => {
  const g = start(['A', 'B', 'C'])
  g.roll({ a: 3, b: 5 }); g.roll({ a: 2, b: 4 })
  g.bank([id(g, 'A'), id(g, 'B')])
  const round = g.roundNumber
  g.removePlayer(id(g, 'C'))
  assert.equal(g.roundPhase, RoundPhase.roundOver)
  assert.equal(g.roundNumber, round)
  assert.equal(g.roundSummary.busted, false)
  assert.equal(g.roundSummary.bankers.length, 2)
  g.advanceRound()
  assert.equal(g.roundNumber, round + 1)
})

test('the last rider leaving in the last round waits for SEE RESULTS', () => {
  const g = start(['A', 'B', 'C'], { rounds: 1 })
  g.roll({ a: 3, b: 5 }); g.roll({ a: 2, b: 4 })
  g.bank([id(g, 'A'), id(g, 'B')])
  g.removePlayer(id(g, 'C'))
  assert.equal(g.phase, GamePhase.playing)
  assert.equal(g.roundSummary.isLastRound, true)
  assert.equal(g.autoAdvancePending, false)
  g.advanceRound()
  assert.equal(g.phase, GamePhase.finished)
})

test('a double tap on ROLL from a phone throws once', () => {
  const g = start(['A', 'B'], { scoreEntry: ScoreEntry.eachRoller })
  const host = new RoomHost(g)
  const a = id(g, 'A'), b = id(g, 'B')
  host._apply({ kind: 'enterRoll', id: a, total: 8 })
  host._apply({ kind: 'enterRoll', id: b, total: 6 })
  host._apply({ kind: 'bank', id: b })      // A is the only rider: always A's turn
  assert.equal(g.currentRollerID, a)
  const before = g.rollsThisRound
  host._apply({ kind: 'enterRoll', id: a, total: 8 })
  host._apply({ kind: 'enterRoll', id: a, total: 8 })   // the second tap
  assert.equal(g.rollsThisRound, before + 1)
  host.repeatThrowWindowMs = 0              // a moment later it is a new throw
  host._apply({ kind: 'enterRoll', id: a, total: 8 })
  assert.equal(g.rollsThisRound, before + 2)
})

test('the winner leaving on the results stays on them, and sits out the next game', () => {
  const g = start(['A', 'B', 'C'])
  g.roll({ a: 3, b: 5 }); g.bank([id(g, 'B')])
  const b = id(g, 'B')
  g.endGameEarly()
  g.leaveFromPhone(b)
  assert.deepEqual(names(g), ['A', 'B', 'C'])
  assert.deepEqual(g.winnerIDs, [b])
  g.startGame(g.rematchConfig())
  assert.deepEqual(names(g), ['A', 'C'])
  assert.equal(g.currentRollerID, id(g, 'A'))
})

test('undo after someone left takes back the roll and does not bring them back', () => {
  const g = start(['A', 'B', 'C'])
  g.roll({ a: 3, b: 5 }); g.roll({ a: 2, b: 4 })     // C is up
  g.leaveFromPhone(id(g, 'B'))
  g.undo()
  assert.equal(g.rollsThisRound, 1)
  assert.deepEqual(names(g), ['A', 'C'])
  assert.equal(g.currentRollerID, id(g, 'C'))
})

test('leaving by accident and coming back keeps the place, the points and the bank', () => {
  const g = start(['A', 'B', 'C'])
  const b = id(g, 'B')
  g.roll({ a: 3, b: 5 }); g.bank([b])
  g.leaveFromPhone(b)
  g.addRemotePlayer(b, 'B')
  assert.deepEqual(names(g), ['A', 'B', 'C'])
  assert.equal(g.players[1].score, 8)
  assert.equal(g.hasBanked(b), true)
  assert.equal(g.isActive(b), false)
})

test('a phone waking up does not undo the banker taking it out; asking to join does', () => {
  const g = start(['A', 'B', 'C'])
  const h = new RoomHost(g, null)
  const b = id(g, 'B')
  g.removePlayer(b)
  h._apply({ kind: 'join', id: b, name: 'B', back: true })
  assert.deepEqual(names(g), ['A', 'C'])
  h._apply({ kind: 'join', id: b, name: 'B' })
  assert.deepEqual(names(g), ['A', 'C', 'B'])
})

test('5,000 wild evenings: the dice are always with someone who is in', () => {
  let seed = 7
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n) }
  for (let e = 0; e < 5000; e++) {
    const g = start(['A', 'B', 'C', 'D'].slice(0, 2 + rnd(3)))
    const known = new Set(g.players.map((p) => p.id)); let n = 0
    for (let k = 0; k < 60; k++) {
      const ps = g.players, any = ps[rnd(ps.length)].id, all = [...known], back = all[rnd(all.length)]
      const what = rnd(20)
      if (what < 9) g.roll({ a: 1 + rnd(6), b: 1 + rnd(6) })
      else if (what < 13) g.bank([any])
      else if (what < 14) g.undo()
      else if (what < 15) g.leaveFromPhone(any)
      else if (what < 16) g.removePlayer(any)
      else if (what < 17) g.addRemotePlayer(back, 'X')
      else if (what < 18 && ps.length < 8) { const x = `E${e}N${n++}`; known.add(x); g.addRemotePlayer(x, x) }
      else if (what < 19) g.movePlayer(rnd(ps.length), rnd(ps.length))
      else g.advanceRound()
      const at = `evening ${e} step ${k} what ${what}`
      assert.equal(new Set(g.players.map((p) => p.id)).size, g.players.length, at)
      if (g.phase === GamePhase.playing && g.roundPhase !== RoundPhase.roundOver) {
        assert.ok(g.activePlayerIDs.has(g.currentRollerID), at)
        for (const id of g.activePlayerIDs) assert.ok(g.players.some((p) => p.id === id) && !g.hasBanked(id), at)
      }
      if (g.phase === GamePhase.finished) break
    }
    g._cancelAutoAdvance()
  }
})
