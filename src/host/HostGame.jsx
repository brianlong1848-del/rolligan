// Rolligan — web host / banker mode (the Android app). Runs the authoritative
// engine (src/engine) in this browser and hosts the room over Supabase
// Realtime exactly like the iOS banker, so iOS and web joiners work unchanged.
//
// Gate: hosting is offered only inside the Android app (Play Billing's Digital
// Goods API is the tell). First 3 games free, then one $2.99 unlock.

import { useEffect, useRef, useState } from 'react'
import { GameState, GamePhase, RoundPhase } from '../engine/GameState.js'
import { RoomHost } from '../engine/RoomHost.js'
import { makeConfig, DiceMode, ScoreEntry, MAX_PLAYERS, MIN_ROUNDS, MAX_ROUNDS,
  PRESET_ROUNDS, BONUS_PRESETS, SAFE_ROLLS_RANGE, DEFAULT_ROUNDS, DEFAULT_SAFE_ROLLS,
  DEFAULT_SAFE_SEVEN_BONUS } from '../engine/GameConfig.js'
import { makePlayer, RosterStore } from '../engine/Player.js'
import { C, PhotosCtx, colorFor, squareJpeg, wireFromDataUrl } from '../ui/shared.js'
import { Avatar, Die, Confetti, RoundMeter, RoundSplash, RaceForFirst } from '../ui/components.jsx'
import { playSound, announce, rolledPhrase, rollPhrase, useSoundsOn, setSoundsOn } from '../ui/feedback.js'
import { hostingAvailable, canStartGame, recordGameStarted, freeGamesLeft, isPro,
  refreshEntitlement } from '../billing/entitlement.js'
import { useObservable } from './useObservable.js'
import { saveHostGame, loadHostGame, clearHostGame } from './hostSave.js'
import { useKeepAwake } from '../ui/awake.js'
import { setLiveGame } from '../fresh.js'
import { raceForFirst } from '../engine/standing.js'
import Paywall from './Paywall.jsx'
import { supabase } from '../supabaseClient.js'
import { usePlayPrice } from '../billing/usePlayPrice.js'
import { t, oncePrice } from '../i18n.js'

export default function HostGame() {
  if (!hostingAvailable()) return <JoinOnly />
  if (!supabase) return <Centered>{t('Live games aren’t configured yet.')}</Centered>
  return <HostApp />
}

function JoinOnly() {
  return (
    <Centered>
      <div style={S.eyebrow}>{t('HOST A GAME')}</div>
      <div style={{ color: C.ink, fontWeight: 700, fontSize: 18 }}>{t('Hosting lives in the Rolligan app.')}</div>
      <div>{t('Get Rolligan on the App Store or Google Play to be the banker. Joining a friend’s game is free right here.')}</div>
      <a href="/join" style={{ ...S.primary, display: 'inline-block', textDecoration: 'none', marginTop: 10 }}>{t('JOIN A GAME')} →</a>
    </Centered>
  )
}

// ── Remembered photos for one-phone players (by name, like iOS roster photos) ──
const PHOTOS_KEY = 'rolligan:hostPhotos'
const loadRosterPhotos = () => { try { return JSON.parse(localStorage.getItem(PHOTOS_KEY) || '{}') } catch { return {} } }
const saveRosterPhotos = (m) => { try { localStorage.setItem(PHOTOS_KEY, JSON.stringify(m)) } catch { /* full */ } }
const nameKey = (n) => (n || '').trim().toLowerCase()

function HostApp() {
  const [game] = useState(() => new GameState())
  const [host] = useState(() => new RoomHost(game))
  useObservable(game)
  useObservable(host)
  const [showPaywall, setShowPaywall] = useState(false)
  const [pro, setPro] = useState(isPro())

  useEffect(() => { refreshEntitlement().then(setPro) }, [])

  // The banker's phone is the table's server: keep it awake for the whole
  // game, and never reload the page for a new build while one is on screen.
  const gameOn = game.phase !== GamePhase.setup
  useKeepAwake(gameOn)
  useEffect(() => { setLiveGame(gameOn); return () => setLiveGame(false) }, [gameOn])

  // Persist the live game (+ room code) so a killed tab can resume on the same channel.
  useEffect(() => game.subscribe(() => {
    if (game.phase === GamePhase.playing && host.code) saveHostGame(host, game)
    else clearHostGame()
  }), [game, host])

  // ?resume=1 → pick the saved game back up on its original code.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('resume')) return
    const save = loadHostGame()
    if (!save || game.phase !== GamePhase.setup) return
    game.restore(save.game)
    // +10: the save is written before the broadcast that follows it bumps rev.
    host.start(save.code, (save.rev ?? 0) + 10)
    const remembered = loadRosterPhotos()
    for (const p of game.players) {
      const d = remembered[nameKey(p.name)]
      if (d) wireFromDataUrl(d).then((w) => w && host.setAvatar(p.id, w))
    }
  }, [game, host])

  // Photos the room knows (remote joiners' + ours), by seat id.
  const photos = {}
  for (const p of game.players) { const d = host.avatarDataUrl(p.id); if (d) photos[p.id] = d }

  function start(config, photosById) {
    if (!canStartGame()) { setShowPaywall(true); return }
    recordGameStarted()
    RosterStore.save(config.players.map((p) => p.name))
    game.startGame(config)
    host.start()
    const remembered = loadRosterPhotos()
    for (const p of config.players) {
      const d = photosById[p.id]
      if (d) remembered[nameKey(p.name)] = d
      else if (photosById[p.id] === '') delete remembered[nameKey(p.name)]
      const use = d ?? remembered[nameKey(p.name)]
      if (use) wireFromDataUrl(use).then((w) => w && host.setAvatar(p.id, w))
    }
    saveRosterPhotos(remembered)
  }

  function leaveToSetup() {
    host.stop()
    clearHostGame()
    game.returnToSetup()
  }

  return (
    <PhotosCtx.Provider value={photos}>
      <div style={S.root}>
        {showPaywall && (
          <Paywall onUnlocked={() => { setPro(true); setShowPaywall(false) }} onClose={() => setShowPaywall(false)} />
        )}
        {!showPaywall && game.phase === GamePhase.setup && <Setup onStart={start} pro={pro} />}
        {!showPaywall && game.phase === GamePhase.playing && <Board game={game} host={host} onQuit={leaveToSetup} />}
        {!showPaywall && game.phase === GamePhase.finished && (
          <Results game={game} host={host} onNewGame={leaveToSetup}
            onPlayAgain={() => {
              const cfg = { ...game.config, players: game.config.players.map((p) => ({ ...p, score: 0 })) }
              host.stop()
              game.returnToSetup()
              start(cfg, {})
            }} />
        )}
      </div>
    </PhotosCtx.Provider>
  )
}

// ── Setup ─────────────────────────────────────────────────────────────────
function Setup({ onStart, pro }) {
  const [players, setPlayers] = useState(() => RosterStore.seedPlayers())
  const [photosById, setPhotosById] = useState({})
  const [remembered] = useState(() => loadRosterPhotos())
  const [photoMenuFor, setPhotoMenuFor] = useState(null) // player id whose photo buttons are open
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS)
  const [safeRolls, setSafeRolls] = useState(DEFAULT_SAFE_ROLLS)
  const [bonus, setBonus] = useState(DEFAULT_SAFE_SEVEN_BONUS)
  const [diceMode, setDiceMode] = useState(DiceMode.physical)
  const [scoreEntry, setScoreEntry] = useState(ScoreEntry.soleBanker)
  const left = pro ? null : freeGamesLeft()
  const resume = loadHostGame()
  const price = usePlayPrice()

  const setName = (i, name) => setPlayers((ps) => ps.map((p, k) => (k === i ? { ...p, name } : p)))
  const remove = (i) => setPlayers((ps) => (ps.length > 1 ? ps.filter((_, k) => k !== i) : ps))
  const add = () => setPlayers((ps) => (ps.length < MAX_PLAYERS ? [...ps, makePlayer('')] : ps))
  async function pick(id, file) {
    if (!file) return
    try { const d = await squareJpeg(file, 256, 0.8); setPhotosById((m) => ({ ...m, [id]: d })); setPhotoMenuFor(null) } catch { /* ignore */ }
  }
  const photoFor = (p) => photosById[p.id] ?? (photosById[p.id] === '' ? null : remembered[nameKey(p.name)])

  function start() {
    const resolved = players.map((p, i) => ({ ...p, name: p.name.trim() || t('Player {0}', i + 1), score: 0 }))
    onStart(makeConfig({ players: resolved, rounds, safeRolls, safeSevenBonus: bonus, diceMode, scoreEntry }), photosById)
  }

  return (
    <div style={S.card}>
      <div style={S.eyebrow}>{t('HOST A GAME')}</div>
      <h1 style={S.wordmark}>Rolligan</h1>
      {resume && (
        <a href="/host?resume=1" style={{ ...S.secondary, textDecoration: 'none', textAlign: 'center', borderColor: C.mint, color: C.mint }}>
          {t('RESUME GAME · ROOM {0}', resume.code)}
        </a>
      )}

      <div style={S.tracker}>{t('PLAYERS ON THIS PHONE · {0}', players.length)}</div>
      <div style={S.hint}>{t('Just you is fine — everyone else joins by code on their own phone. Tap a circle to add a photo.')}</div>
      <div style={{ display: 'grid', gap: 8 }}>
        {players.map((p, i) => {
          const photo = photoFor(p)
          return (
            <div key={p.id} style={{ display: 'grid', gap: 6 }}>
              <div style={S.row}>
                <button type="button" style={S.avatarBtn} aria-label={photo ? t('Change photo') : t('Add a photo')}
                  aria-expanded={photoMenuFor === p.id}
                  onClick={() => setPhotoMenuFor((cur) => (cur === p.id ? null : p.id))}>
                  {photo
                    ? <img src={photo} alt="" style={{ width: 36, height: 36, borderRadius: 999, objectFit: 'cover' }} />
                    : <span style={{ ...S.circle, background: colorFor(players, p.id) }}>{(p.name.trim()[0] || `${i + 1}`).toUpperCase()}</span>}
                  <span aria-hidden="true" style={S.cameraBadge}>📷</span>
                </button>
                <input style={S.input} value={p.name} placeholder={t('Player {0}', i + 1)} aria-label={t('Player {0}', i + 1)} maxLength={20}
                  onChange={(e) => setName(i, e.target.value)} />
                <button style={{ ...S.iconBtn, opacity: players.length > 1 ? 1 : 0.3 }} disabled={players.length <= 1}
                  onClick={() => remove(i)} aria-label={t('Remove player')}>✕</button>
              </div>
              {photoMenuFor === p.id && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 44 }}>
                  <label style={S.photoBtn}>{t('Take a photo')}
                    <input type="file" accept="image/*" capture="user" style={{ display: 'none' }}
                      onChange={(e) => { pick(p.id, e.target.files?.[0]); e.target.value = '' }} />
                  </label>
                  <label style={S.photoBtn}>{t('Choose a photo')}
                    <input type="file" accept="image/*" style={{ display: 'none' }}
                      onChange={(e) => { pick(p.id, e.target.files?.[0]); e.target.value = '' }} />
                  </label>
                  {photo && <button type="button" style={{ ...S.photoBtn, border: 'none', color: C.inkDim }}
                    onClick={() => { setPhotosById((m) => ({ ...m, [p.id]: '' })); setPhotoMenuFor(null) }}>{t('Use initial')}</button>}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <button style={S.secondary} onClick={add} disabled={players.length >= MAX_PLAYERS}>+ {t('Add a player')}</button>

      <div style={S.tracker}>{t('ROUNDS')}</div>
      <Segmented options={PRESET_ROUNDS.map((r) => [r, String(r)])} value={rounds} onChange={setRounds} />
      <Stepper value={rounds} min={MIN_ROUNDS} max={MAX_ROUNDS} onChange={setRounds} label={t('rounds')} />

      <div style={S.tracker}>{t('DICE')}</div>
      <Segmented options={[[DiceMode.physical, t('Real dice')], [DiceMode.virtual, t('Virtual dice')]]} value={diceMode} onChange={setDiceMode} />
      {diceMode === DiceMode.physical ? (
        <>
          <div style={S.hint}>{t('Who types each roll’s total?')}</div>
          <Segmented options={[[ScoreEntry.soleBanker, t('Just the banker')], [ScoreEntry.eachRoller, t('Each roller, own phone')]]}
            value={scoreEntry} onChange={setScoreEntry} />
        </>
      ) : <div style={S.hint}>{t('The app rolls — on this phone or the roller’s own.')}</div>}

      <div style={S.tracker}>{t('HOUSE RULES')}</div>
      <Stepper value={safeRolls} min={SAFE_ROLLS_RANGE[0]} max={SAFE_ROLLS_RANGE[1]} onChange={setSafeRolls} label={t('safe rolls')} />
      <div style={S.hint}>{t('Points a 7 adds during the safe rolls')}</div>
      <Segmented options={BONUS_PRESETS.map((b) => [b, `+${b}`])} value={bonus} onChange={setBonus} />

      <button style={{ ...S.primary, marginTop: 10 }} onClick={start}>{t('START GAME')} →</button>
      <div style={S.hint}>
        {pro ? t('Unlocked ✓ · unlimited games')
          : left > 0 ? `${t('{0} of 3 free games left, then {1}', left, oncePrice(price))}.`
          : t('Free games used · unlock Rolligan to keep hosting')}
      </div>
      <a href="/play" style={{ ...S.hint, display: 'block', color: C.inkDim }}>← {t('Back')}</a>
    </div>
  )
}

function Segmented({ options, value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 6, background: C.panelMuted, borderRadius: 999, padding: 4 }}>
      {options.map(([v, label]) => (
        <button key={String(v)} onClick={() => onChange(v)} style={{
          flex: 1, border: 'none', borderRadius: 999, padding: '10px 6px', fontWeight: 700, fontSize: 13,
          fontFamily: 'inherit', cursor: 'pointer',
          background: v === value ? C.orange : 'transparent', color: v === value ? C.charcoal : C.inkDim,
        }}>{label}</button>
      ))}
    </div>
  )
}

function Stepper({ value, min, max, onChange, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'center' }}>
      <button style={S.stepBtn} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={t('Fewer {0}', label)}>−</button>
      <span style={{ fontWeight: 800, fontSize: 20, minWidth: 110, textAlign: 'center' }}>{value} {label}</span>
      <button style={S.stepBtn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={t('More {0}', label)}>+</button>
    </div>
  )
}

// ── Board ─────────────────────────────────────────────────────────────────
function Board({ game, host, onQuit }) {
  const [sheet, setSheet] = useState(null) // null | 'invite' | 'roster' | 'quit'
  const [splash, setSplash] = useState(null) // null | 'good' | 'goodDoubles' | 'danger'
  const seq = useRef(game.sevenSplashSeq)
  const wasSafe = useRef(game.inSafePhase)
  const soundsOn = useSoundsOn()
  const bankedIds = () => game.players.filter((p) => game.hasBanked(p.id)).map((p) => p.id)
  const prev = useRef({ round: game.roundNumber, rolls: game.rollsThisRound,
    roller: game.currentRollerID, banked: bankedIds() })

  // FEAT-ROL-028/029: a sound and a screen-reader line for every roll (keypad,
  // virtual dice or a joiner's phone), each bank, and whose turn it is.
  useEffect(() => game.subscribe(() => {
    const p = prev.current
    const playing = game.phase === GamePhase.playing && game.roundPhase !== RoundPhase.roundOver
    if (playing && game.roundNumber === p.round && game.rollsThisRound > p.rolls) {
      const doubles = game.rollsThisRound > game.config.safeRolls && game.dice.a === game.dice.b
      playSound(doubles ? 'doubles' : 'roll')
      announce(rollPhrase(game.dice.a, game.dice.b, game.config.diceMode === DiceMode.virtual))
      announce(t('Pot {0}', game.pot))
    }
    const banked = bankedIds()
    const fresh = game.players.filter((x) => banked.includes(x.id) && !p.banked.includes(x.id))
    if (fresh.length && game.roundNumber === p.round) {
      playSound('bank')
      fresh.forEach((x) => announce(t('{0} banked {1}', x.name, game.bankedAmount(x.id))))
    }
    if (playing && game.currentRollerID && game.currentRollerID !== p.roller && game.currentRoller) {
      announce(t('{0} is up to roll', game.currentRoller.name))
    }
    prev.current = { round: game.roundNumber, rolls: game.rollsThisRound,
      roller: game.currentRollerID, banked }
  }), [game]) // eslint-disable-line react-hooks/exhaustive-deps

  // Party moments, driven by engine notifications (an external store).
  useEffect(() => game.subscribe(() => {
    let next = null
    if (game.sevenSplashSeq !== seq.current) {
      seq.current = game.sevenSplashSeq
      next = game.sevenSplashDoubles ? 'goodDoubles' : 'good'
    } else if (wasSafe.current && !game.inSafePhase && game.phase === GamePhase.playing) {
      next = 'danger'
    }
    wasSafe.current = game.inSafePhase
    if (game.roundPhase === RoundPhase.readyToRoll) wasSafe.current = true
    if (next) {
      setSplash(next)
      navigator.vibrate?.(80)
      setTimeout(() => setSplash((s) => (s === next ? null : s)), next === 'danger' ? 2200 : 2600)
    }
  }), [game])

  // Each new round pops a big "ROUND N of M" (the last one gets FINAL ROUND),
  // so nobody at the table loses track of where the game is.
  const [roundSplash, setRoundSplash] = useState(null)
  useEffect(() => {
    if (game.phase !== GamePhase.playing) return
    const n = game.roundNumber
    const last = game.totalRounds > 1 && n >= game.totalRounds
    setRoundSplash(n)
    navigator.vibrate?.(last ? 80 : 40)
    const t = setTimeout(() => setRoundSplash((r) => (r === n ? null : r)), last ? 2400 : 1700)
    return () => clearTimeout(t)
  }, [game.roundNumber, game.phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const virtual = game.config.diceMode === DiceMode.virtual
  const roller = game.currentRoller
  const rollKey = `${game.roundNumber}-${game.rollsThisRound}`
  const inCount = game.activeCount
  const rollerColor = roller ? colorFor(game.players, roller.id) : C.inkDim

  return (
    <div style={S.live}>
      {game.roundPhase === RoundPhase.roundOver && game.roundSummary && <Recap game={game} />}
      {roundSplash != null && !splash && game.roundPhase !== RoundPhase.roundOver
        && <RoundSplash round={roundSplash} total={game.totalRounds} />}
      {splash && <Splash kind={splash} />}
      {sheet === 'invite' && <InviteSheet host={host} onClose={() => setSheet(null)} />}
      {sheet === 'roster' && <RosterSheet game={game} host={host} onClose={() => setSheet(null)} />}
      {sheet === 'quit' && (
        <Sheet onClose={() => setSheet(null)} title={t('END THE GAME?')}>
          <button style={S.primary} onClick={() => { setSheet(null); game.endGameEarly() }}>{t('FINISH NOW · SHOW RESULTS')}</button>
          <div style={S.hint}>{t('Banked points count; the pot in play is forfeit.')}</div>
          <button style={{ ...S.secondary, borderColor: C.orange, color: C.orange }} onClick={onQuit}>{t('QUIT WITHOUT RESULTS')}</button>
          <button style={S.linkBtn} onClick={() => setSheet(null)}>{t('Keep playing')}</button>
        </Sheet>
      )}

      <RoundMeter round={game.roundNumber} total={game.totalRounds}>
        <button onClick={() => setSheet('invite')} style={S.codeChip} aria-label={t('Invite players, room {0}', host.code ?? '')}>
          <span style={{ width: 8, height: 8, borderRadius: 999, background: host.status === 'connected' ? C.mint : C.orange }} />
          {host.code ?? '····'}
        </button>
      </RoundMeter>

      <div style={{ ...S.banner, background: game.inSafePhase ? 'rgba(78,205,196,0.12)' : 'rgba(255,107,53,0.12)',
        color: game.inSafePhase ? C.mint : C.orange }}>
        {game.inSafePhase ? `${t('SAFE · 7 = +{0}', game.config.safeSevenBonus)} ${t('· {0} left', game.safeRollsRemaining)}` : t('DANGER · 7 BUSTS THE POT')}
        <span style={{ marginLeft: 10, color: C.inkDim }}>{t('{0} IN', inCount)}</span>
      </div>

      {roller && (
        <div style={{ ...S.rollerBanner, background: `${rollerColor}24`, borderColor: rollerColor }}>
          <Avatar id={roller.id} name={roller.name} color={rollerColor} size={56} ring={rollerColor} />
          <span style={{ minWidth: 0 }}>
            <div style={{ fontSize: 19, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{roller.name}</div>
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, color: rollerColor }}>
              {virtual ? t('UP TO ROLL · THEIR PHONE OR YOURS') : game.config.scoreEntry === ScoreEntry.eachRoller ? t('ROLLS, THEN ENTERS ON THEIR PHONE') : t('UP TO ROLL')}
            </div>
          </span>
          <RaceForFirst race={raceForFirst(game.players, roller.id, game.pot)} canBank={game.bankingOpen} color={rollerColor} />
        </div>
      )}

      {virtual && (
        <div style={S.diceRow} role="img"
          aria-label={game.rollsThisRound ? rolledPhrase(game.dice.a, game.dice.b) : t('No roll yet')}>
          <Die face={game.dice.a} body={C.orange} rollKey={`a-${rollKey}`} />
          <Die face={game.dice.b} body={C.mint} rollKey={`b-${rollKey}`} />
        </div>
      )}
      <div role="group" aria-label={`${t('Pot this round')}, ${game.pot}`}>
        <div style={S.potLabel} aria-hidden="true">{t('POT THIS ROUND')}</div>
        <div style={{ ...S.pot, fontSize: virtual ? 44 : 54 }} aria-hidden="true">{game.pot}</div>
      </div>

      <PlayerRows game={game} />

      {virtual ? (
        <button className="rol-roll-btn" style={{ ...S.rollBtn, opacity: game.canRoll ? 1 : 0.4 }}
          disabled={!game.canRoll} onClick={() => { navigator.vibrate?.(40); game.roll() }}
          aria-label={roller ? t('Roll the dice for {0}', roller.name) : t('Roll the dice')}>🎲 {t('ROLL THE DICE')}</button>
      ) : (
        <Keypad safe={game.inSafePhase} bonus={game.config.safeSevenBonus} enabled={game.canRoll}
          fallback={game.config.scoreEntry === ScoreEntry.eachRoller}
          onEnter={(t) => { navigator.vibrate?.(40); game.enterRoll(t) }}
          onDoubles={() => { navigator.vibrate?.(40); game.enterDoubles() }} />
      )}

      <div style={S.footer}>
        <button style={{ ...S.footBtn, opacity: game.canUndo ? 1 : 0.35 }} disabled={!game.canUndo} onClick={() => game.undo()} aria-label={t('Undo')}>↶ {t('Undo')}</button>
        <button style={S.footBtn} onClick={() => setSheet('roster')} aria-label={t('Players')}>👥 {t('Players')}</button>
        <button style={S.footBtn} onClick={() => setSheet('invite')} aria-label={t('Invite players')}>🔗 {t('Invite')}</button>
        <button style={S.footBtn} onClick={() => setSoundsOn(!soundsOn)} aria-pressed={soundsOn}
          aria-label={t('Sounds')}>{soundsOn ? '🔊' : '🔇'} {t('Sounds')}</button>
        <button style={{ ...S.footBtn, color: C.orange }} onClick={() => setSheet('quit')}>{t('End')}</button>
      </div>
    </div>
  )
}

/** Everyone at the table; the banker checks players in at the current pot. */
function PlayerRows({ game }) {
  // Rows stay in turn order and never move, so the banker always finds a name
  // in the same place (Brian, 2026-12-13). The badge still shows the standing.
  const rankOf = (p) => 1 + game.players.filter((o) => o.score > p.score).length
  return (
    <div style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', display: 'grid', gap: 6, alignContent: 'start' }}>
      {game.players.map((p) => {
        const rank = rankOf(p)
        const banked = game.hasBanked(p.id)
        const active = game.isActive(p.id)
        const isRoller = p.id === game.currentRollerID && active
        const color = colorFor(game.players, p.id)
        const canBank = game.bankingOpen && active
        return (
          <div key={p.id} role="group"
            aria-label={t('{0}, rank {1}, {2} points, {3}', p.name, rank, p.score,
              banked ? t('banked {0} this round', game.bankedAmount(p.id)) : isRoller ? t('rolling') : active ? t('still in') : t('out this round'))}
            style={{ ...S.lbRow, opacity: active ? 1 : 0.5,
            background: isRoller ? `${color}1f` : C.panelMuted, border: `1.5px solid ${isRoller ? color : 'transparent'}` }}>
            <span style={{ ...S.rank, background: rank === 1 && p.score > 0 ? C.orange : C.inkDim }}>{rank}</span>
            <Avatar id={p.id} name={p.name} color={color} size={40} ring={isRoller ? color : null} />
            <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {isRoller ? '🎲 ' : ''}{p.name}
            </span>
            <span style={{ marginLeft: 'auto', fontWeight: 800, minWidth: 40, textAlign: 'right', flex: 'none' }}>{p.score}</span>
            {canBank
              ? <button style={S.bankBtn} onClick={() => game.bank([p.id])} aria-label={t('Bank {0} for {1}', game.pot, p.name)}>{t('BANK')} {game.pot}</button>
              : <span style={{ ...S.status, color: active ? C.mint : C.inkDim }}>
                  {banked ? t('BANKED +{0}', game.bankedAmount(p.id)) : active ? t('IN') : t('OUT')}</span>}
          </div>
        )
      })}
    </div>
  )
}

// Banker's keypad for real dice. Same keys as iOS: safe rolls 2–12 (7 = bonus,
// mint); danger 3–11 (7 = bust, orange) plus DOUBLES, since 2 and 12 can only be doubles.
function Keypad({ safe, bonus = 70, enabled, fallback, onEnter, onDoubles }) {
  const totals = safe ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [3, 4, 5, 6, 7, 8, 9, 10, 11]
  return (
    <div style={{ display: 'grid', gap: 6, opacity: enabled ? 1 : 0.4, pointerEvents: enabled ? 'auto' : 'none' }}>
      <div style={{ ...S.tracker, textAlign: 'center' }}>
        {fallback ? t('FALLBACK PAD · THE ROLLER ENTERS ON THEIR PHONE') : t('TAP THE TOTAL ROLLED')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6 }}>
        {totals.map((n) => (
          <button key={n} onClick={() => onEnter(n)}
            aria-label={n === 7 ? `${t('Rolled {0}', 7)}, ${safe ? t('Adds {0} to the pot', bonus) : t('Busts the pot')}` : t('Rolled {0}', n)} style={{ height: 42, borderRadius: 11, border: 'none',
            background: C.panel, fontWeight: 900, fontSize: 19, fontFamily: 'inherit', cursor: 'pointer',
            color: n === 7 ? (safe ? C.mint : C.orange) : C.ink }}>{n}</button>
        ))}
        {!safe && (
          <button onClick={onDoubles} aria-label={`${t('Doubles')}, ${t('Doubles the pot')}`} style={{ gridColumn: 'span 3', height: 42, borderRadius: 11, border: 'none',
            background: C.mint, color: C.charcoal, fontWeight: 800, letterSpacing: 1, fontSize: 13, fontFamily: 'inherit', cursor: 'pointer' }}>
            {t('DOUBLES  ×2')}</button>
        )}
      </div>
    </div>
  )
}

function Splash({ kind }) {
  const mint = { ...S.dangerCard, borderColor: C.mint, boxShadow: '0 0 40px rgba(78,205,196,0.45)' }
  return (
    <div style={S.dangerWrap}>
      {kind === 'danger' ? (
        <div className="rol-danger-pop" style={S.dangerCard}>
          <div style={{ fontSize: 36 }}>🎲🎲</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: C.mint, letterSpacing: 1 }}>{t('DOUBLES ARE LIVE')}</div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t('doubles ×2 the pot · a 7 busts it')}</div>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 2, color: C.orange }}>{t('BANK IS OPEN')}</div>
        </div>
      ) : (
        <div className="rol-danger-pop" style={mint}>
          <div style={{ fontSize: 38 }}>😇🎲</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: C.mint, letterSpacing: 1 }}>{t('GOOD SEVEN!')}</div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t('the one 7 that loves you back')}</div>
          {kind === 'goodDoubles' && (
            <>
              <div style={{ height: 1, background: C.rule, margin: '10px 0 4px' }} />
              <div style={{ fontSize: 20, fontWeight: 800, color: C.mint, letterSpacing: 1 }}>{t('…AND DOUBLES ARE LIVE')}</div>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 2, color: C.orange }}>{t('BANK IS OPEN')}</div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Recap({ game }) {
  const s = game.roundSummary
  const top = s.bankers[0]
  useEffect(() => {
    playSound(s.busted ? 'bust' : 'round')
    announce(s.busted ? t('Bust! A {0} wiped the pot', 7) : t('Round {0} cleared, everyone banked', s.roundNumber))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={S.recapWrap}>
      <div className="recap-card" style={{ ...S.recapCard, borderColor: s.busted ? C.orange : C.mint }}>
        <div style={S.tracker}>{t('ROUND {0} DONE', s.roundNumber)}{s.isLastRound ? ` · ${t('THAT WAS THE LAST ONE')}` : ''}</div>
        <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8, color: s.busted ? C.orange : C.mint }}>
          {s.busted ? t('💥 BUSTED — pot wiped') : t('🏦 Everyone banked!')}
        </div>
        {top && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 14 }}>
            <Avatar id={top.id} name={top.name} color={colorFor(game.players, top.id)} size={64} ring={C.gold} ringWidth={3} />
            <div style={{ fontSize: 17, fontWeight: 800 }}>👑 {top.name} +{top.amount}</div>
          </div>
        )}
        <div style={{ display: 'grid', gap: 6, marginTop: 10, maxHeight: '38dvh', overflowY: 'auto' }}>
          {s.standings.map((p, idx) => (
            <div key={p.id} className="recap-row" style={{ ...S.recapRow, animationDelay: `${0.15 + idx * 0.06}s` }}>
              <span style={{ ...S.rank, background: idx === 0 ? C.orange : C.inkDim }}>{idx + 1}</span>
              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
              <span style={{ marginLeft: 'auto', fontWeight: 800, color: p.roundDelta > 0 ? C.mint : C.inkDim }}>
                {p.roundDelta > 0 ? `+${p.roundDelta}` : '—'}</span>
              <span style={{ fontWeight: 800, minWidth: 44, textAlign: 'right' }}>{p.score}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          <button style={S.primary} onClick={() => game.advanceRound()}>{s.isLastRound ? t('SEE RESULTS →') : t('NEXT ROUND →')}</button>
          {game.canRedoBustingSeven && (
            <button style={{ ...S.secondary, borderColor: C.orange, color: C.orange }} onClick={() => game.redoBustingSeven()}>
              ↶ {t('REDO THE 7')} ({t('mis-entered')})</button>
          )}
          <div style={S.hint}>{t('Next round starts on its own in a few seconds.')}</div>
        </div>
      </div>
    </div>
  )
}

function Sheet({ title, children, onClose }) {
  return (
    <div style={S.sheetWrap} onClick={onClose}>
      <div style={S.sheet} onClick={(e) => e.stopPropagation()}>
        <div style={{ ...S.tracker, textAlign: 'center' }}>{title}</div>
        {children}
      </div>
    </div>
  )
}

function InviteSheet({ host, onClose }) {
  const [copied, setCopied] = useState(false)
  const url = host.joinURL ?? ''
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* no clipboard */ }
  }
  async function share() {
    const text = t('Join my Rolligan game — room code {0}. Works on iPhone (opens the app) and Android (plays in your browser).', host.code)
    if (navigator.share) { try { await navigator.share({ title: t('Join my Rolligan game'), text, url }) } catch { /* cancelled */ } }
    else copy()
  }
  return (
    <Sheet title={t('INVITE PLAYERS')} onClose={onClose}>
      <div style={{ textAlign: 'center' }}>
        <div style={S.tracker}>{t('ROOM CODE')}</div>
        <div style={{ fontSize: 64, fontWeight: 900, letterSpacing: 8, color: C.orange, lineHeight: 1.1 }}>{host.code}</div>
        <div style={{ fontSize: 12, color: host.status === 'connected' ? C.mint : C.orange, fontWeight: 700 }}>
          {host.status === 'connected' ? `● ${t('LIVE')}` : host.status === 'connecting' ? `○ ${t('CONNECTING…')}` : `○ ${t('RECONNECTING…')}`}
        </div>
      </div>
      <div style={{ ...S.hint, textAlign: 'center' }}>
        <b style={{ color: C.ink }}>iPhone:</b> {t('open Rolligan → Join a game.')}<br />
        <b style={{ color: C.ink }}>{t('Android / no app:')}</b> {t('rolligan.com/join in any browser.')}<br />{t('Then enter this code.')}
      </div>
      <button style={S.primary} onClick={share}>{t('SHARE INVITE')}</button>
      <button style={S.secondary} onClick={copy}>{copied ? t('LINK COPIED ✓') : t('COPY LINK')}</button>
      <button style={S.linkBtn} onClick={onClose}>{t('Done')}</button>
    </Sheet>
  )
}

function RosterSheet({ game, host, onClose }) {
  const [name, setName] = useState('')
  return (
    <Sheet title={t('PLAYERS')} onClose={onClose}>
      <div style={{ display: 'grid', gap: 6, maxHeight: '45dvh', overflowY: 'auto' }}>
        {game.players.map((p) => (
          <div key={p.id} style={{ ...S.lbRow, background: C.panelMuted }}>
            <Avatar id={p.id} name={p.name} color={colorFor(game.players, p.id)} size={26} />
            <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
            <span style={{ marginLeft: 'auto', fontWeight: 800 }}>{p.score}</span>
            {host.avatarDataUrl(p.id) && (
              <button style={S.iconBtn} title={t('Hide photo for everyone')} aria-label={t('Hide photo for everyone')} onClick={() => host.setAvatar(p.id, '')}>📷✕</button>
            )}
            <button style={{ ...S.iconBtn, opacity: game.players.length > 1 ? 1 : 0.3 }} disabled={game.players.length <= 1}
              onClick={() => game.removePlayer(p.id)} aria-label={t('Remove {0}', p.name)}>✕</button>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <input style={{ ...S.input, flex: 1 }} value={name} placeholder={t('Add a player on this phone')} aria-label={t('Add a player on this phone')} maxLength={20}
          onChange={(e) => setName(e.target.value)} />
        <button style={{ ...S.secondary, padding: '0 16px' }} disabled={game.players.length >= MAX_PLAYERS}
          onClick={() => { if (game.addPlayer(name)) setName('') }}>{t('Add')}</button>
      </div>
      <div style={S.hint}>{t('Others join themselves with the room code.')}</div>
      <button style={S.linkBtn} onClick={onClose}>{t('Done')}</button>
    </Sheet>
  )
}

// ── Results ───────────────────────────────────────────────────────────────
function Results({ game, host, onNewGame, onPlayAgain }) {
  const sorted = [...game.players].sort((a, b) => b.score - a.score)
  const top = sorted[0]?.score ?? 0
  const winners = top > 0 ? sorted.filter((p) => p.score === top) : []   // 0–0: no winner
  useEffect(() => {
    if (winners.length === 0) { announce(t('Game over. Nobody scored.')); return }
    playSound('win')
    announce(t(winners.length > 1 ? '{0} win with {1} points' : '{0} wins with {1} points',
      winners.map((p) => p.name).join(t(' and ')), top))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ ...S.card, minHeight: '100dvh', justifyContent: 'center', padding: 24, overflow: 'hidden' }}>
      {winners.length > 0 && <Confetti extra={['🏆', '👑']} />}
      <div className="win-trophy" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1 }}>
        <span aria-hidden="true" style={{ fontSize: 40, marginBottom: -8, zIndex: 1 }}>{winners.length ? '👑' : '🎲'}</span>
        <span style={{ display: 'flex' }}>
          {winners.map((p, i) => (
            <span key={p.id} style={{ marginLeft: i ? -24 : 0 }}>
              <Avatar id={p.id} name={p.name} color={colorFor(game.players, p.id)} size={winners.length > 1 ? 96 : 120} ring={C.gold} ringWidth={5} />
            </span>
          ))}
        </span>
      </div>
      <div style={{ ...S.eyebrow, fontSize: 12 }}>{winners.length > 1 ? t('WINNERS') : winners.length ? t('WINNER') : t('GAME OVER')}</div>
      <h1 className="win-name" style={{ ...S.wordmark, fontSize: 42, margin: '2px 0 0' }}>{winners.length ? winners.map((p) => p.name).join(' & ') : t('NO WINNER')}</h1>
      <div style={{ color: C.mint, textAlign: 'center', fontWeight: 700 }}>{winners.length ? `${t('with {0} points', top)} · ${t('biggest pot {0}', game.biggestPot)}` : t('Nobody scored')}</div>
      <div style={{ display: 'grid', gap: 6, marginTop: 8, maxHeight: '36dvh', overflowY: 'auto' }}>
        {sorted.map((p, idx) => (
          <div key={p.id} className="recap-row" style={{ ...S.recapRow, animationDelay: `${0.5 + idx * 0.09}s`,
            background: C.panelMuted, color: top > 0 && p.score === top ? C.ink : C.inkDim }}>
            <span style={{ ...S.rank, background: idx === 0 ? C.orange : C.inkDim }}>{idx + 1}</span>
            <Avatar id={p.id} name={p.name} color={colorFor(game.players, p.id)} size={26} ring={top > 0 && p.score === top ? C.gold : null} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{top > 0 && p.score === top ? '👑 ' : ''}{p.name}</span>
            <span style={{ marginLeft: 'auto', fontWeight: 800, color: top > 0 && p.score === top ? C.orange : C.inkDim }}>{p.score}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
        <button style={S.primary} onClick={onPlayAgain}>{t('PLAY AGAIN · SAME TABLE')}</button>
        <button style={S.secondary} onClick={onNewGame}>{t('NEW GAME')}</button>
        <div style={S.hint}>{t('Room {0} stays open until you leave this screen.', host.code)}</div>
      </div>
    </div>
  )
}

const Centered = ({ children }) => <div style={S.centered}>{children}</div>

const S = {
  root: { minHeight: '100vh', background: C.bg, color: C.ink, display: 'flex', justifyContent: 'center',
    fontFamily: 'Inter, -apple-system, system-ui, sans-serif' },
  card: { width: '100%', maxWidth: 440, padding: '40px 22px 48px', display: 'flex', flexDirection: 'column', gap: 12 },
  centered: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    minHeight: '100vh', gap: 12, color: C.inkDim, padding: 24, textAlign: 'center', maxWidth: 420 },
  eyebrow: { color: C.orange, letterSpacing: 2.2, fontSize: 11, fontWeight: 700, textAlign: 'center' },
  wordmark: { color: C.orange, fontSize: 56, fontWeight: 800, textAlign: 'center', margin: '0 0 6px', letterSpacing: -1.5 },
  tracker: { color: C.inkDim, fontSize: 11, fontWeight: 700, letterSpacing: 1.6, marginTop: 10 },
  hint: { color: C.inkDim, fontSize: 13, textAlign: 'center' },
  row: { display: 'flex', alignItems: 'center', gap: 8 },
  circle: { width: 36, height: 36, borderRadius: 999, display: 'inline-flex', alignItems: 'center',
    justifyContent: 'center', color: C.charcoal, fontWeight: 900, fontSize: 15, flex: 'none' },
  input: { background: C.panel, border: `1px solid ${C.rule}`, borderRadius: 12, padding: '12px 14px',
    color: C.ink, fontSize: 16, fontWeight: 600, outline: 'none', minWidth: 0, flex: 1, fontFamily: 'inherit' },
  iconBtn: { background: 'transparent', border: 'none', color: C.inkDim, fontSize: 16, cursor: 'pointer', padding: 6, fontFamily: 'inherit' },
  avatarBtn: { position: 'relative', background: 'transparent', border: 'none', padding: 0, cursor: 'pointer',
    width: 36, height: 36, flex: 'none', display: 'inline-flex', fontFamily: 'inherit' },
  cameraBadge: { position: 'absolute', right: -4, bottom: -4, width: 18, height: 18, borderRadius: 999,
    background: C.panel, border: `1px solid ${C.rule}`, fontSize: 10, display: 'inline-flex',
    alignItems: 'center', justifyContent: 'center', lineHeight: 1 },
  photoBtn: { display: 'inline-block', cursor: 'pointer', padding: '8px 14px', borderRadius: 999,
    border: `1.5px solid ${C.mint}`, color: C.mint, fontWeight: 700, fontSize: 14, background: 'transparent',
    fontFamily: 'inherit', textAlign: 'center' },
  stepBtn: { width: 44, height: 44, borderRadius: 999, border: `1.5px solid ${C.rule}`, background: C.panel,
    color: C.ink, fontSize: 22, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' },
  primary: { background: C.orange, color: C.charcoal, border: 'none', borderRadius: 999, padding: '16px',
    fontSize: 15, fontWeight: 800, letterSpacing: 1, cursor: 'pointer', fontFamily: 'inherit' },
  secondary: { background: 'transparent', color: C.ink, border: `1.5px solid ${C.rule}`, borderRadius: 999,
    padding: '12px 18px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14 },
  linkBtn: { background: 'none', border: 'none', color: C.inkDim, fontWeight: 600, cursor: 'pointer', padding: 8, fontFamily: 'inherit', fontSize: 14 },
  live: { width: '100%', maxWidth: 480, padding: '12px 16px 12px', display: 'flex', flexDirection: 'column', gap: 8,
    height: '100dvh', boxSizing: 'border-box', overflow: 'hidden' },
  codeChip: { marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8, background: C.panel,
    border: `1.5px solid ${C.rule}`, borderRadius: 999, padding: '6px 12px', color: C.orange, fontWeight: 900,
    letterSpacing: 3, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit' },
  banner: { borderRadius: 999, padding: '6px 12px', fontWeight: 800, fontSize: 13, textAlign: 'center' },
  rollerBanner: { display: 'flex', alignItems: 'center', gap: 10, borderRadius: 13, border: '2px solid', padding: '6px 12px' },
  diceRow: { display: 'flex', gap: 14, justifyContent: 'center', padding: '2px 0' },
  potLabel: { textAlign: 'center', color: C.inkDim, fontSize: 10, letterSpacing: 1.6, fontWeight: 600 },
  pot: { textAlign: 'center', color: C.orange, fontWeight: 800, lineHeight: 1 },
  lbRow: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 11, fontSize: 14, minHeight: 52 },
  rank: { width: 22, height: 22, borderRadius: 999, flex: 'none', display: 'inline-flex', alignItems: 'center',
    justifyContent: 'center', color: C.charcoal, fontWeight: 800, fontSize: 12 },
  bankBtn: { background: C.mint, color: C.charcoal, border: 'none', borderRadius: 999, padding: '7px 12px',
    fontWeight: 800, fontSize: 12, letterSpacing: 0.5, cursor: 'pointer', fontFamily: 'inherit', flex: 'none' },
  status: { fontSize: 11, fontWeight: 800, flex: 'none', minWidth: 64, textAlign: 'right' },
  rollBtn: { background: C.orange, color: C.charcoal, border: 'none', flex: 'none', borderRadius: 999, padding: '14px',
    fontSize: 16, fontWeight: 800, letterSpacing: 0.8, cursor: 'pointer', boxShadow: '0 0 24px rgba(255,107,53,0.45)', fontFamily: 'inherit' },
  // Five buttons share 328 px at 360 wide; German and Spanish labels need them sized to content.
  footer: { display: 'flex', gap: 4, justifyContent: 'space-between', flex: 'none' },
  footBtn: { background: C.panel, color: C.ink, border: 'none', borderRadius: 999, padding: '9px 6px', fontWeight: 700,
    fontSize: 11, cursor: 'pointer', fontFamily: 'inherit', flex: '1 1 auto', minWidth: 0 },
  dangerWrap: { position: 'fixed', inset: 0, zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' },
  dangerCard: { background: 'rgba(26,26,32,0.97)', border: `2px solid ${C.orange}`, borderRadius: 18, padding: '20px 30px',
    textAlign: 'center', display: 'grid', gap: 4, boxShadow: '0 0 40px rgba(255,107,53,0.45)' },
  recapWrap: { position: 'fixed', inset: 0, zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: 20, background: 'rgba(10,10,14,0.72)' },
  recapCard: { width: '100%', maxWidth: 400, background: C.bg, borderRadius: 18, border: '2px solid', padding: '22px 18px',
    textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,0.55)' },
  recapRow: { display: 'flex', alignItems: 'center', gap: 10, borderRadius: 12, padding: '8px 12px', textAlign: 'left', fontSize: 15, background: C.panelMuted },
  sheetWrap: { position: 'fixed', inset: 0, zIndex: 90, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', background: 'rgba(10,10,14,0.6)' },
  sheet: { width: '100%', maxWidth: 480, background: C.bg, borderRadius: '22px 22px 0 0', padding: '18px 18px 28px',
    display: 'flex', flexDirection: 'column', gap: 10, boxShadow: '0 -20px 60px rgba(0,0,0,0.5)', maxHeight: '88dvh', overflowY: 'auto' },
}
