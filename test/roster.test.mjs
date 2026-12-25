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
