// One solo round on the home page, by the app's own default rules
// (GameState.roll): three safe rolls where a 7 pays 70, then doubles double the
// pot and a 7 ends it.
import { pairSum, isSeven, isDoubles } from '../engine/dice.js'
import { DEFAULT_SAFE_ROLLS, DEFAULT_SAFE_SEVEN_BONUS } from '../engine/GameConfig.js'

export const SAFE = DEFAULT_SAFE_ROLLS
export const BONUS = DEFAULT_SAFE_SEVEN_BONUS

export const newRound = () => ({ phase: 'ready', pot: 0, rolls: [], lost: 0, banked: 0, next: null })

export function applyRoll(s, pair) {
  const sum = pairSum(pair), n = s.rolls.length + 1, safe = n <= SAFE
  const kind = safe ? (isSeven(pair) ? 'bonus' : 'safe') : isSeven(pair) ? 'bust' : isDoubles(pair) ? 'double' : 'add'
  const rolls = [...s.rolls, { sum, kind }]
  if (kind === 'bust') return { ...s, phase: 'bust', rolls, lost: s.pot, pot: 0 }
  const pot = kind === 'bonus' ? s.pot + BONUS : kind === 'double' ? s.pot * 2 : s.pot + sum
  return { ...s, phase: 'live', rolls, pot }
}

export const applyBank = (s) => (s.phase === 'live' && s.pot > 0 ? { ...s, phase: 'banked', banked: s.pot } : s)

/** What the roll after your bank would have done, for the "should I have stayed" line. */
export function applyNext(s, pair) {
  const after = applyRoll({ ...s, phase: 'live' }, pair)
  return { ...s, next: { sum: pairSum(pair), kind: after.rolls.at(-1).kind } }
}
