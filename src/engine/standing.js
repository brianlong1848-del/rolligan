// "What do I need for first place?" (Brian, 2026-12-12) — shown on the
// up-to-roll banner so the roller can tell whether to bank or keep rolling.
// Scores already include what a player has banked this round.
//
//   { need, short }  behind: `need` points take first outright; `short` is
//                    what is still missing after banking the current pot
//                    (0 = this pot does it)
//   { tied: true }   level with the leader
//   { ahead }        in first, by this many
//   null             nothing to say yet (one player, or nobody has scored)
export function raceForFirst(players, id, pot = 0) {
  const me = players.find((p) => p.id === id)
  const others = players.filter((p) => p.id !== id)
  if (!me || !others.length) return null
  const top = Math.max(...others.map((p) => p.score))
  if (top === 0 && me.score === 0) return null
  if (me.score > top) return { ahead: me.score - top }
  if (me.score === top) return { tied: true }
  const need = top - me.score + 1
  return { need, short: Math.max(0, need - pot) }
}
