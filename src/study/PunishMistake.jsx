import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import { boardSquares } from '../lib/boardTheme.js'
import { moveLabel, positionAfter } from '../lib/studyCatalog.js'
import { ProgressBar } from './shared.jsx'

const ARROW = '#2f7fd6', LAST = { backgroundColor: 'rgba(224,92,76,.5)' }, PICKED = { backgroundColor: 'rgba(255,214,102,.6)' }
const RIGHT = { backgroundColor: 'rgba(129,182,76,.55)' }, TARGET = { backgroundImage: 'radial-gradient(circle, rgba(8,32,58,.45) 22%, transparent 24%)' }

/** The opponent leaves the course with a mistake: find the move that takes advantage of it. */
export default function PunishMistake({ rows, side, titleOf, onSolved, onExit }) {
  const [index, setIndex] = useState(0), [solved, setSolved] = useState(0)
  const bar = <header className="recall-bar"><ol><li aria-current="step">Punisci l’errore</li></ol>
    <ProgressBar percent={Math.round(100 * index / rows.length)} label="Avanzamento degli errori" /><button type="button" onClick={onExit}>Esci</button></header>
  if (index === rows.length) return <section className="study-card recall-summary"><h1>Errori finiti</h1>
    <p>{solved === rows.length ? 'Li hai puniti tutti senza aiuto.' : `Ne hai puniti ${solved} su ${rows.length} senza aiuto. Gli altri tornano la prossima volta.`}</p>
    <div className="study-actions"><button type="button" className="primary" onClick={onExit}>Ho finito</button></div></section>
  return <>{bar}<Mistake key={rows[index].id} row={rows[index]} side={side} title={titleOf(rows[index].courseId)}
    onDone={clean => { if (clean) { onSolved(rows[index].id); setSolved(count => count + 1) } setIndex(index + 1) }} /></>
}

function Mistake({ row, side, title, onDone }) {
  const moves = useMemo(() => [...row.setup, row.error, ...row.answer], [row])
  const start = row.setup.length + 1
  // ply: moves already on the board. The course position stays still for a moment, then the mistake is played.
  const [ply, setPly] = useState(start - 1), [from, setFrom] = useState(null), [help, setHelp] = useState(0), [clean, setClean] = useState(true), [tried, setTried] = useState(null)
  const done = ply === moves.length, mine = ply >= start && (ply - start) % 2 === 0 && !done
  const position = useMemo(() => positionAfter(moves, ply), [moves, ply])
  const last = useMemo(() => new Chess(positionAfter(moves, ply - 1)).move(moves[ply - 1]), [moves, ply])
  const answer = useMemo(() => mine ? new Chess(position).move(moves[ply]) : null, [mine, position, moves, ply])
  useEffect(() => {
    if (mine || done) return
    const timer = setTimeout(() => setPly(now => now + 1), 1000)
    return () => clearTimeout(timer)
  }, [mine, done, ply])

  function play(move) {
    if (!mine) return false
    let played
    try { played = new Chess(position).move(move) } catch { return false }
    setFrom(null)
    if (played.san !== answer.san) { setTried(played.san); setClean(false); return false }
    setTried(null); setHelp(0); setPly(ply + 1)
    return true
  }
  function click({ square }) {
    if (!mine || (from && from !== square && play({ from, to: square, promotion: 'q' }))) return
    setFrom(new Chess(position).get(square)?.color === side ? square : null)
  }
  function ask() { setClean(false); setHelp(help + 1) }

  const squares = ply < start ? {} : { [last.from]: done ? RIGHT : LAST, [last.to]: done ? RIGHT : LAST }
  if (mine && help === 1) squares[answer.from] = PICKED
  if (from) { squares[from] = PICKED
    for (const move of new Chess(position).moves({ square: from, verbose: true })) squares[move.to] = { ...squares[move.to], ...TARGET } }
  const opponent = side === 'b' ? 'Il Bianco' : 'Il Nero'
  return <div className="study-play">
    <div><div className="study-play-board" data-position={position}><Chessboard options={{ id: 'punish-board', position, boardOrientation: side === 'b' ? 'black' : 'white',
      allowDragging: mine, allowDrawingArrows: false, animationDurationInMs: 250, ...boardSquares, squareStyles: squares, onSquareClick: click,
      onPieceDrop: ({ sourceSquare, targetSquare }) => Boolean(targetSquare) && play({ from: sourceSquare, to: targetSquare, promotion: 'q' }),
      arrows: mine && help > 1 ? [{ startSquare: answer.from, endSquare: answer.to, color: ARROW }] : [] }} /></div></div>
    <section className="study-card recall-side" aria-label="Punisci l’errore">
      <p className="study-kicker">{title}</p>
      <div role="status"><h2>{done ? 'Punito.' : ply < start ? 'Guarda la prossima mossa' : ply === start ? 'È un errore. Come lo punisci?' : mine ? 'E adesso?' : 'Giusto.'}</h2>
        {ply >= start && !done && <p>{opponent} ha giocato <strong>{moveLabel(mine ? ply - 1 : ply - 2, moves[mine ? ply - 1 : ply - 2])}</strong>.</p>}
        {tried && mine && <p>{tried} non basta: c’è di meglio. Riprova.</p>}
        {done && <><p className="recall-line">{row.why}</p><p>Invece di {moveLabel(start - 1, row.error)} qui si gioca {row.usual}.</p></>}</div>
      <div className="study-actions">
        {mine && help < 2 && <button type="button" onClick={ask}>{help ? 'Mostra la mossa' : 'Un indizio'}</button>}
        {done && <button type="button" className="primary" autoFocus onClick={() => onDone(clean)}>Avanti</button>}</div>
    </section>
  </div>
}
