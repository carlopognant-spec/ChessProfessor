import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { useGame } from '../context/GameContext.jsx'
import { boardSquares } from '../lib/boardTheme.js'
import './study.css'
import { historyFromSan } from '../lib/analysisHistory.js'
import { createGameArchive } from '../lib/gameArchive.js'
import { chooseReply, PLAY_LEVELS, playedPgn } from '../lib/playOpponent.js'
import { dueToday, readStudyData } from '../lib/studyProgress.js'
import { recallDue } from '../lib/recall.js'
import { allStudyCourses, coursesOf, familyTitle, moveLabel, studyFamilies } from '../lib/studyCatalog.js'
import { theoryExit } from '../lib/theoryExit.js'
import { useMyOpenings } from './myOpenings.jsx'
import { useTheoryIndex } from './shared.jsx'

const PLAY_KEY = 'chessprofessor.play.v1'
const DEPTHS = [{ id: '4', label: 'Dopo 2 mosse' }, { id: '8', label: 'Dopo 4 mosse' }, { id: 'all', label: 'Alla fine della linea' }]

function replay(moves) { const game = new Chess(); for (const san of moves) game.move(san); return game }
function readGame() {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAY_KEY))
    if (!saved || !['w', 'b'].includes(saved.side) || !PLAY_LEVELS.some(row => row.id === saved.level) || !Number.isInteger(saved.base)
      || saved.base < 0 || saved.base > saved.moves.length || typeof saved.title !== 'string') return null
    replay(saved.moves)
    return saved
  } catch { return null }
}

export default function PlayPage({ workspace, engine, active, onTrain, onOpenGame }) {
  const { boardView } = useGame()
  const { openings: mine, reload } = useMyOpenings(workspace)
  const [family, setFamily] = useState('italian')
  const [side, setSide] = useState('w')
  const chosen = useRef(false)
  useEffect(() => { if (active) void reload() }, [active, reload])
  useEffect(() => { if (!chosen.current && mine.length) { setFamily(mine[0].family); setSide(mine[0].side) } }, [mine])
  const [courseId, setCourseId] = useState('')
  const [depth, setDepth] = useState('8')
  const [level, setLevel] = useState('medium')
  const [game, setGame] = useState(readGame)
  const [from, setFrom] = useState(null)
  const [promotion, setPromotion] = useState(null)
  const [hint, setHint] = useState(false)
  const [problem, setProblem] = useState('')
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const engineRef = useRef(engine)
  engineRef.current = engine
  useEffect(() => {
    try { game ? localStorage.setItem(PLAY_KEY, JSON.stringify(game)) : localStorage.removeItem(PLAY_KEY) } catch { /* The game goes on without being saved. */ }
  }, [game])
  const { due, positions } = useMemo(() => {
    if (!active) return { due: [], positions: [] }
    const data = readStudyData()
    return { due: dueToday(data.srs, allStudyCourses(workspace)), positions: recallDue(data.recall) }
  }, [active, workspace])

  const chess = useMemo(() => game ? replay(game.moves) : null, [game])
  const over = Boolean(chess && (game.resigned || chess.isGameOver()))
  const myTurn = Boolean(chess && !over && chess.turn() === game.side)
  const waiting = Boolean(chess && !over && !myTurn)
  const index = useTheoryIndex(workspace)
  const theory = useMemo(() => game && theoryExit({ moves: game.moves, baseFen: new Chess().fen(), fens: fensOf(game.moves) }, game.side, index), [game, index])

  useEffect(() => {
    setFrom(null); setPromotion(null); setHint(false)
    if (!waiting || !active || !engine?.ready) return
    const controller = new AbortController(), fen = chess.fen()
    setProblem('')
    const timer = setTimeout(() => {
      engineRef.current.analyze(fen, historyFromSan(new Chess().fen(), game.moves), controller.signal).then(data => {
        if (controller.signal.aborted) return
        const reply = chooseReply(data, fen, game.level)
        if (!reply) throw Error('Nessuna risposta dal motore.')
        const san = new Chess(fen).move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] }).san
        setGame(current => current === game ? { ...current, moves: [...current.moves, san] } : current)
      }).catch(() => { if (!controller.signal.aborted) setProblem('Stockfish non ha risposto.') })
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [game, waiting, active, engine?.ready, retry])

  function start(event) {
    event.preventDefault()
    const options = coursesOf(family)
    const course = options.find(row => row.id === courseId) ?? options[Math.floor(Math.random() * options.length)]
    const moves = depth === 'all' ? course.moves : course.moves.slice(0, Number(depth))
    setProblem('')
    setGame({ side, level, title: course.title, moves: [...moves], base: moves.length, resigned: false })
    if (!engine?.ready && !engine?.loading) engine?.start?.()
  }
  function play(move) {
    if (!myTurn) return false
    const options = chess.moves({ verbose: true }).filter(item => item.from === move.from && item.to === move.to)
    if (!options.length) return false
    if (options[0].promotion && !move.promotion) { setPromotion(move); return false }
    const next = replay(game.moves), san = next.move(move).san
    setGame({ ...game, moves: [...game.moves, san] })
    return true
  }
  function click({ square }) {
    if (!myTurn) return
    if (from && play({ from, to: square })) return
    setFrom(chess.get(square)?.color === game.side ? square : null)
  }
  function takeBack() {
    let moves = game.moves.slice(0, -1)
    while (moves.length > game.base && moves.length % 2 !== (game.side === 'w' ? 0 : 1)) moves = moves.slice(0, -1)
    setGame({ ...game, moves, resigned: false })
  }
  async function save() {
    setSaving(true); setProblem('')
    const archive = createGameArchive()
    try {
      const result = await archive.save({ pgn: playedPgn({ ...game, player: boardView.playerName, result: resultOf() }) })
      onOpenGame(result.record.id)
    } catch (error) { setProblem(error.message) } finally { await archive.close(); setSaving(false) }
  }
  function resultOf() {
    if (game.resigned) return game.side === 'w' ? '0-1' : '1-0'
    if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0'
    return chess.isGameOver() ? '1/2-1/2' : '*'
  }

  const engineNote = !engine?.ready && (engine?.loading ? 'Carico Stockfish…' : engine?.error || 'Stockfish è spento.')
  const ending = over && (game.resigned ? 'Hai abbandonato.' : chess.isCheckmate() ? (chess.turn() === game.side ? 'Scacco matto: ha vinto Stockfish.' : 'Scacco matto: hai vinto!') : 'Partita patta.')
  const squares = {}
  const last = game && chess.history({ verbose: true }).at(-1)
  if (last) for (const square of [last.from, last.to]) squares[square] = { backgroundColor: 'rgba(111,183,255,.45)' }
  if (from) { squares[from] = { backgroundColor: 'rgba(255,214,102,.55)' }
    for (const move of chess.moves({ square: from, verbose: true })) squares[move.to] = { ...squares[move.to], backgroundImage: 'radial-gradient(circle, rgba(8,32,58,.45) 22%, transparent 24%)' } }

  return <main className="study-page">
    <header className="study-header"><h1>Allenamento</h1></header>
    {!game ? <div className="study-home-top">
      <form className="study-card study-play-form" onSubmit={start} onChange={() => { chosen.current = true }}>
        <h2>Gioca contro Stockfish</h2>
        <p>La partita comincia già dentro la tua apertura, così alleni le posizioni che incontri davvero.</p>
        {mine.length > 0 && <div className="study-choice" role="group" aria-label="Le aperture che giochi">{mine.slice(0, 6).map(row => <button type="button" key={`${row.family}-${row.side}`} aria-pressed={family === row.family && side === row.side}
          onClick={() => { chosen.current = true; setFamily(row.family); setSide(row.side); setCourseId('') }}>{familyTitle(row.family)}</button>)}</div>}
        <div className="study-fields">
          <label>Apertura<select value={family} onChange={event => { setFamily(event.target.value); setCourseId('') }}>{studyFamilies.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
          <label>Variante<select value={courseId} onChange={event => setCourseId(event.target.value)}><option value="">A sorpresa</option>{coursesOf(family).map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
          <label>Gioco con<select value={side} onChange={event => setSide(event.target.value)}><option value="w">Il Bianco</option><option value="b">Il Nero</option></select></label>
          <label>Si comincia<select value={depth} onChange={event => setDepth(event.target.value)}>{DEPTHS.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select></label>
          <label>Livello<select value={level} onChange={event => setLevel(event.target.value)}>{PLAY_LEVELS.map(row => <option key={row.id} value={row.id}>{row.label}</option>)}</select></label>
        </div>
        <button className="primary">Comincia la partita</button>
        {!engine?.ready && <p className="study-form-note">La prima volta il browser scarica Stockfish, circa 100 MB.</p>}
      </form>
      <section className="study-card" aria-labelledby="due-title"><h2 id="due-title">Ripassi di oggi</h2>
        {due.length + positions.length ? <ul className="study-list">{positions.map(row => <li className="study-row" key={row.family + row.side}>
          <span><strong>{familyTitle(row.family)}</strong><small>{row.side === 'w' ? 'Bianco' : 'Nero'}, {row.count === 1 ? 'una posizione' : `${row.count} posizioni`}</small></span>
          <button type="button" onClick={() => onTrain({ family: row.family, side: row.side, start: true })}>Ripassa</button></li>)}{due.slice(0, 6).map(item => { const course = allStudyCourses(workspace).find(row => row.id === item.courseId)
          return <li className="study-row" key={item.id}><span><strong>{course?.title}</strong><small>{item.side === 'w' ? 'Bianco' : 'Nero'}{item.startPly > 1 ? `, dalla mossa ${Math.floor(item.startPly / 2) + 1}` : ''}</small></span>
            <button type="button" onClick={() => onTrain({ courseId: item.courseId, side: item.side, startPly: item.startPly })}>Ripassa</button></li> })}</ul>
          : <p>Oggi non hai ripassi in scadenza. Le linee che completi tornano qui al momento giusto.</p>}
      </section>
    </div> : <div className="study-play">
      <div className="study-play-board" data-position={chess.fen()}>
        <Chessboard options={{ id: 'play-board', position: chess.fen(), boardOrientation: game.side === 'b' ? 'black' : 'white', allowDragging: myTurn, allowDrawingArrows: false,
          animationDurationInMs: 150, ...boardSquares, squareStyles: squares, onSquareClick: click,
          onPieceDrop: ({ sourceSquare, targetSquare }) => targetSquare ? play({ from: sourceSquare, to: targetSquare }) : false }} />
      </div>
      <section className="study-card study-play-side" aria-label="Partita in corso">
        <p className="study-kicker">{game.side === 'w' ? 'Giochi con il Bianco' : 'Giochi con il Nero'} · {PLAY_LEVELS.find(row => row.id === game.level).label}</p>
        <h2>{game.title}</h2>
        <p role="status"><strong>{ending || (myTurn ? 'Tocca a te.' : engine?.ready ? 'Stockfish sta pensando…' : engineNote)}</strong></p>
        {problem && <p role="alert">{problem} <button type="button" onClick={() => setRetry(retry + 1)}>Riprova</button></p>}
        {waiting && !engine?.ready && !engine?.loading && <button type="button" className="primary" onClick={() => engine?.start?.()}>Avvia Stockfish</button>}
        {promotion && <div className="study-actions" role="group" aria-label="Promuovi a">{[['q', 'Donna'], ['r', 'Torre'], ['b', 'Alfiere'], ['n', 'Cavallo']].map(([piece, label]) =>
          <button type="button" key={piece} onClick={() => play({ ...promotion, promotion: piece })}>{label}</button>)}</div>}
        {theory && <p>{theory.ply === game.moves.length ? theory.prepared.length ? 'Sei ancora dentro la teoria dei corsi.' : 'La linea del corso finisce qui: ora decidi tu.'
          : theory.reason === 'covered' ? 'La preparazione del corso è finita: ora decidi tu.'
          : `Fuori dalla teoria da ${moveLabel(theory.ply, theory.played)}: l’ha giocata ${theory.reason === 'player' ? 'tu' : 'Stockfish'}.`.replace('l’ha giocata tu', 'l’hai giocata tu')}</p>}
        {myTurn && theory?.ply === game.moves.length && theory.prepared.length > 0 && (hint ? <p>Nei corsi qui si gioca <strong>{theory.prepared.slice(0, 4).join(', ')}</strong>.</p>
          : <button type="button" onClick={() => setHint(true)}>Cosa giocano i corsi?</button>)}
        <ol className="study-moves" aria-label="Mosse">{Array.from({ length: Math.ceil(game.moves.length / 2) }, (_, i) =>
          <li key={i}>{i + 1}. {game.moves[2 * i]} {game.moves[2 * i + 1] ?? ''}</li>)}</ol>
        <div className="study-actions">
          <button type="button" disabled={game.moves.length <= game.base || waiting} onClick={takeBack}>Riprendi la mossa</button>
          {!over && <button type="button" onClick={() => setGame({ ...game, resigned: true })}>Abbandona</button>}
          <button type="button" className={over ? 'primary' : ''} disabled={saving || game.moves.length <= game.base} onClick={save}>Salva e analizza</button>
          <button type="button" onClick={() => { if (over || game.moves.length <= game.base || window.confirm('Lasciare questa partita senza salvarla?')) setGame(null) }}>Nuova partita</button>
        </div>
      </section>
    </div>}
  </main>
}

function fensOf(moves) {
  const game = new Chess(), fens = [game.fen()]
  for (const san of moves) { game.move(san); fens.push(game.fen()) }
  return fens
}
