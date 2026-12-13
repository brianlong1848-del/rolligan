// The next round starts by itself, after a bank-out and after a bust (FEAT-ROL-043).
import test from 'node:test'
import assert from 'node:assert/strict'
import { GameState, RoundPhase, AUTO_ADVANCE_MS, AUTO_ADVANCE_BUST_MS } from '../src/engine/GameState.js'
import { makeConfig, DiceMode } from '../src/engine/GameConfig.js'
import { makePlayer } from '../src/engine/Player.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function start() {
  const g = new GameState()
  g.startGame(makeConfig({ players: [makePlayer('A'), makePlayer('B')], rounds: 3, safeRolls: 1, diceMode: DiceMode.physical }))
  return g
}

test('everyone banked: the next round starts by itself', async () => {
  const g = start()
  g.roll({ a: 3, b: 5 }); g.roll({ a: 2, b: 4 })
  g.bank(g.players.map((p) => p.id))
  assert.equal(g.roundPhase, RoundPhase.roundOver)
  assert.equal(g.roundSummary.busted, false)
  const round = g.roundNumber
  await sleep(AUTO_ADVANCE_MS + 300)
  assert.equal(g.roundNumber, round + 1)
  assert.notEqual(g.roundPhase, RoundPhase.roundOver)
})

test('a busting 7: moves on by itself too, and undo still gets the 7 back', async () => {
  const g = start()
  g.roll({ a: 3, b: 5 }); g.roll({ a: 2, b: 4 })
  const pot = g.pot
  g.roll({ a: 3, b: 4 })                       // danger-phase 7
  assert.equal(g.roundSummary.busted, true)
  const round = g.roundNumber
  await sleep(AUTO_ADVANCE_MS - 500)
  assert.equal(g.roundNumber, round, 'the bust gets its moment')
  await sleep(AUTO_ADVANCE_BUST_MS - AUTO_ADVANCE_MS + 900)
  assert.equal(g.roundNumber, round + 1, 'then the next round starts by itself')
  // "That 7 was a mistake": undo → back on the bust recap, which now waits.
  g.undo()
  assert.equal(g.roundNumber, round)
  assert.equal(g.roundPhase, RoundPhase.roundOver)
  assert.equal(g.canRedoBustingSeven, true)
  await sleep(AUTO_ADVANCE_BUST_MS + 600)
  assert.equal(g.roundNumber, round, 'no timer after an undo: the banker decides')
  g.redoBustingSeven()
  assert.equal(g.pot, pot)
  assert.equal(g.roundNumber, round)
})

test('the last round waits for the banker, so a mistyped 7 can still be fixed', async () => {
  const g = new GameState()
  g.startGame(makeConfig({ players: [makePlayer('A'), makePlayer('B')], rounds: 1, safeRolls: 1, diceMode: DiceMode.physical }))
  g.roll({ a: 3, b: 5 }); g.roll({ a: 2, b: 4 })
  const pot = g.pot
  g.roll({ a: 3, b: 4 })
  assert.equal(g.roundSummary.isLastRound, true)
  await sleep(AUTO_ADVANCE_BUST_MS + 600)
  assert.equal(g.phase, 'playing', 'no winner screen by itself')
  assert.equal(g.roundPhase, RoundPhase.roundOver)
  g.redoBustingSeven()
  assert.equal(g.pot, pot)
  g.bank(g.players.map((p) => p.id))
  await sleep(AUTO_ADVANCE_MS + 400)
  assert.equal(g.phase, 'playing', 'last round waits after a bank-out too')
  g.advanceRound()
  assert.equal(g.phase, 'finished')
  assert.equal(g.winnerIDs.length, 2)
})

test('ending a game at 0–0 names no winner', () => {
  const g = start()
  g.endGameEarly()
  assert.equal(g.phase, 'finished')
  assert.deepEqual(g.winnerIDs, [])
})
