import test from 'node:test'
import assert from 'node:assert/strict'
import { newRound, applyRoll, applyBank, applyNext } from '../src/home/round.js'

const play = (...pairs) => pairs.reduce((s, [a, b]) => applyRoll(s, { a, b }), newRound())

test('the round shown on the home page really adds up to 348', () => {
  const pots = []
  let s = newRound()
  for (const [a, b] of [[3, 4], [5, 6], [2, 4], [3, 3], [6, 6]]) { s = applyRoll(s, { a, b }); pots.push(s.pot) }
  assert.deepEqual(pots, [70, 81, 87, 174, 348])
  s = applyRoll(s, { a: 1, b: 6 })
  assert.equal(s.phase, 'bust'); assert.equal(s.pot, 0); assert.equal(s.lost, 348)
})

test('doubles only add their face value while the rolls are safe', () => {
  assert.equal(play([5, 5], [1, 1], [2, 2]).pot, 16)
})

test('a bank keeps the pot, and the next roll never changes it', () => {
  let s = applyBank(play([3, 4], [1, 2], [1, 2]))
  assert.equal(s.phase, 'banked'); assert.equal(s.banked, 76)
  s = applyNext(s, { a: 3, b: 4 })
  assert.equal(s.next.kind, 'bust'); assert.equal(s.banked, 76); assert.equal(s.pot, 76)
})

test('nothing to bank before the first roll', () => {
  assert.equal(applyBank(newRound()).phase, 'ready')
})
