import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n.js'
import { rolledPair } from '../engine/dice.js'
import { createDiceScene } from './diceScene.js'
import { newRound, applyRoll, applyBank, applyNext, SAFE, BONUS } from './round.js'

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }
/** Plain dice for browsers without WebGL. */
const FlatDie = ({ face, color }) => (
  <svg viewBox="0 0 100 100" className="flat-die" aria-hidden="true">
    <rect width="100" height="100" rx="22" fill={color} />
    {PIPS[face].map((n) => <circle key={n} cx={22 + ((n - 1) % 3) * 28} cy={22 + Math.floor((n - 1) / 3) * 28} r="9" fill="#1A1A20" />)}
  </svg>
)

function line(s) {
  const n = s.rolls.length, r = s.rolls.at(-1)
  if (s.phase === 'ready') return t('Your roll. The first three are safe.')
  if (s.phase === 'bust') return t('A 7. {0} points gone.', s.lost)
  if (s.phase === 'banked') {
    if (!s.next) return t('Banked. Now see what you missed…')
    if (s.next.kind === 'bust') return t('The next roll was a 7. Perfect timing.')
    if (s.next.kind === 'double') return t('The next roll was doubles. The pot would have doubled.')
    return t('The next roll was {0}. You had more in you.', s.next.sum)
  }
  if (n === SAFE) return r.kind === 'bonus' ? t('An early 7 pays {0}. The next one ends it.', BONUS) : t('Safe rolls are over. From here a 7 takes the pot.')
  if (n < SAFE) {
    if (r.kind === 'bonus') return t('An early 7 pays {0}.', BONUS)
    return n === SAFE - 1 ? t('One safe roll left.') : t('Two safe rolls left.')
  }
  return r.kind === 'double' ? t('Doubles! The pot just doubled.') : t('Still alive. Roll again or bank it?')
}

export default function TryRound({ onPhase }) {
  const canvas = useRef(null), scene = useRef(null), alive = useRef(true)
  const [flat, setFlat] = useState(false)
  const [faces, setFaces] = useState([6, 6])
  const [s, setS] = useState(newRound)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    alive.current = true
    const c = canvas.current
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    scene.current = createDiceScene(c, { still })
    const lost = () => setFlat(true)
    c.addEventListener('traylost', lost)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!scene.current) setFlat(true)
    else scene.current.roll(6, 6) // the one entrance on the page: the dice land
    return () => { alive.current = false; c.removeEventListener('traylost', lost); scene.current?.destroy(); scene.current = null }
  }, [])

  useEffect(() => {
    onPhase?.(s.phase)
    scene.current?.heat(s.phase === 'live' ? 0.16 + Math.min(0.84, s.pot / 260) : 0)
  }, [s, onPhase])

  async function toss() {
    const p = rolledPair()
    setBusy(true)
    if (scene.current && !flat) await scene.current.roll(p.a, p.b)
    if (!alive.current) return null
    setFaces([p.a, p.b])
    return p
  }
  async function roll() {
    if (busy) return
    const from = s.phase === 'live' || s.phase === 'ready' ? s : newRound()
    if (from !== s) setS(from)
    const p = await toss()
    if (p) { setS(applyRoll(from, p)); setBusy(false) }
  }
  async function bank() {
    if (busy || s.phase !== 'live') return
    const kept = applyBank(s)
    setS(kept); setBusy(true)
    await new Promise((r) => setTimeout(r, 700))
    const p = alive.current && await toss()
    if (p) { setS(applyNext(kept, p)); setBusy(false) }
  }

  const over = s.phase === 'bust' || s.phase === 'banked'
  const danger = s.phase === 'live' && s.rolls.length >= SAFE
  return (
    <div className={`tray is-${s.phase}${danger ? ' is-danger' : ''}`} role="group" aria-label={t('Try a round')}>
      <canvas ref={canvas} className="tray-dice" hidden={flat} aria-hidden="true" />
      {flat && <div className="tray-flat"><FlatDie face={faces[0]} color="#FF6B35" /><FlatDie face={faces[1]} color="#4ECDC4" /></div>}
      <div className="tray-top">
        <ol className="tray-rolls" aria-label={t('Rolls so far')}>
          {s.rolls.slice(-7).map((r, i) => <li key={s.rolls.length - Math.min(7, s.rolls.length) + i} className={`roll-${r.kind}`}>{r.sum}</li>)}
        </ol>
      </div>
      <div className="tray-pot">
        <span className="tray-pot-label">{s.phase === 'banked' ? t('You banked') : t('The pot')}</span>
        <strong key={`${s.phase}${s.pot}`} className="tray-pot-n">{s.phase === 'banked' ? s.banked : s.pot}</strong>
      </div>
      <p className="tray-line" role="status">{line(s)}</p>
      <div className="tray-btns">
        <button type="button" className="tray-btn tray-btn--roll" onClick={roll} aria-disabled={busy}>
          {over ? t('Play another round') : t('Roll the dice')}
        </button>
        {!over && (
          <button type="button" className="tray-btn tray-btn--bank" onClick={bank} disabled={s.phase !== 'live'} aria-disabled={busy || s.phase !== 'live'}>
            {s.pot > 0 ? t('Bank {0}', s.pot) : t('Bank')}
          </button>
        )}
        {over && <a className="tray-btn tray-btn--app" href="#get">{t('Play it with friends')}</a>}
      </div>
    </div>
  )
}
