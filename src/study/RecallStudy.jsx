import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import './study.css'
import MoveSound from '../components/MoveSound.jsx'
import { boardSquares } from '../lib/boardTheme.js'
import { localDay } from '../lib/openingSrs.js'
import { addDays, dueItems, gameMisses, gradeItem, lineProgress, noteGameMiss, recallDeck, updateRecall } from '../lib/recall.js'
import { answerTask, buildSession, forkView, nextCourse, nextTask, showAnswer } from '../lib/recallSession.js'
import { readStudyData } from '../lib/studyProgress.js'
import { familyTitle, moveLabel, positionAfter } from '../lib/studyCatalog.js'
import { MiniBoard, ProgressBar } from './shared.jsx'
import { useMyOpenings } from './myOpenings.jsx'

const PHASES = [['learn', 'Impara'], ['link', 'Collega'], ['mix', 'Mischia']]
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`
const ARROW = '#2f7fd6', LAST = { backgroundColor: 'rgba(111,183,255,.45)' }, PICKED = { backgroundColor: 'rgba(255,214,102,.6)' }

/** @param request {id, courseId, startPly, start} what another page asked to open */
export default function RecallStudy({ family, side, onSide, workspace, request, active, onBack, extra }) {
  const deck = useMemo(() => recallDeck(family, side), [family, side])
  const [recall, setRecall] = useState(() => readStudyData().recall)
  const [saved, setSaved] = useState(true)
  const [session, setSession] = useState(null)
  const { report, loading } = useMyOpenings(workspace)
  const today = localDay()
  useEffect(() => { if (active) setRecall(readStudyData().recall) }, [active])
  useEffect(() => { window.scrollTo(0, 0) }, [Boolean(session)])

  const begin = options => setSession(buildSession({ state: recall, deck, exits: report.exits, today, ...options }))
  const handled = useRef(null)
  useEffect(() => {
    if (!request || loading || handled.current === request.id) return
    handled.current = request.id
    if (request.startPly > 1) begin({ focus: { courseId: request.courseId, ply: request.startPly } })
    else if (request.courseId) begin({ courseId: request.courseId })
    else if (request.start) begin({ reviewOnly: true })
    else setSession(null)
  }, [request, loading])
  function record(change) {
    const result = updateRecall(change)
    setRecall(result.state); setSaved(result.saved)
  }

  const warning = !saved && <p className="notice" role="alert">Questi progressi non si possono salvare nel browser: restano validi solo finché la pagina è aperta.</p>
  if (session) return <main className="study-page">{warning}
    {session.index < session.tasks.length
      ? <Session deck={deck} session={session} setSession={setSession} record={record} active={active} onExit={() => setSession(null)} />
      : <Summary deck={deck} session={session} recall={recall} onAgain={() => begin({})} onExit={() => setSession(null)} />}
  </main>

  const due = dueItems(recall, deck, today), misses = gameMisses(recall, deck, report.exits), next = nextCourse(recall, deck)
  const reviews = new Set([...due.map(item => item.id), ...misses.map(row => row.item.id)]).size
  return <main className="study-page">{warning}
    <header className="study-header"><div><button type="button" className="study-back" onClick={onBack}>← Tutte le aperture</button><h1>{familyTitle(family)}</h1></div>
      <div className="study-choice" role="group" aria-label="Con quale colore">{[['b', 'Con il Nero'], ['w', 'Con il Bianco']].map(([value, label]) =>
        <button type="button" key={value} aria-pressed={side === value} onClick={() => onSide(value)}>{label}</button>)}</div></header>
    <section className="study-card recall-today" aria-labelledby="recall-today">
      <MiniBoard fen={positionAfter((next ?? deck.courses[0]).moves, 6)} side={side} label={familyTitle(family)} />
      <div><h2 id="recall-today">La sessione di oggi</h2>
        <ol className="recall-steps">
          <li><strong>Impara</strong>{next ? `Poche mosse nuove: ${next.title}. Prima con la freccia, poi da solo.` : 'Hai già studiato tutte le mosse.'}</li>
          <li><strong>Collega</strong>Rigiochi la variante e trovi il bivio con una che le somiglia.</li>
          <li><strong>Mischia</strong>{reviews ? `${plural(reviews, 'posizione', 'posizioni')} da ripassare, senza sapere quale variante arriva.` : 'Posizioni a sorpresa da quello che hai studiato.'}</li>
        </ol>
        <div className="study-actions"><button type="button" className="primary" onClick={() => begin({})}>Comincia</button>
          {reviews > 0 && <button type="button" onClick={() => begin({ reviewOnly: true })}>Solo ripasso</button>}</div></div>
    </section>
    {misses.length > 0 && <section aria-labelledby="recall-games"><h2 id="recall-games">Dalle tue partite</h2>
      <p>Qui non hai giocato la mossa del corso. Queste posizioni entrano da sole nel ripasso.</p>
      <ul className="study-card study-list">{misses.slice(0, 5).map(({ item, played, games }) => <li className="study-row" key={item.id}>
        <span><strong>{moveLabel(item.ply, played)}</strong><small>{games > 1 ? `In ${games} partite. ` : ''}Dopo {moveLabel(item.ply - 1, deck.course(item.courseId).moves[item.ply - 1])}</small></span>
        <button type="button" onClick={() => begin({ focus: { courseId: item.courseId, ply: item.ply } })}>Allena</button></li>)}</ul></section>}
    <section aria-labelledby="recall-lines"><h2 id="recall-lines">Le varianti</h2>
      <div className="study-openings">{deck.courses.map(course => { const { learned, total } = lineProgress(recall, deck, course.id)
        const split = course.moves.findIndex((san, i) => san !== deck.courses[0].moves[i])
        return <button type="button" className="study-card study-opening" data-course={course.id} key={course.id} onClick={() => begin({ courseId: course.id })}>
          <MiniBoard fen={positionAfter(course.moves, split < 0 ? 8 : Math.max(split + 1, 4))} side={side} label={course.title} />
          <span className="study-opening-text"><strong>{course.title}</strong><ProgressBar percent={Math.round(100 * learned / total)} label={`${course.title}: mosse studiate`} />
            <small>{learned} mosse su {total}</small></span></button> })}</div></section>
    <section>{extra}</section>
  </main>
}

function Session({ deck, session, setSession, record, active, onExit }) {
  const task = session.tasks[session.index]
  const [memo, setMemo] = useState(null)
  return <>
    <header className="recall-bar">
      <ol aria-label="Fasi della sessione">{PHASES.filter(([id]) => session.tasks.some(row => row.phase === id)).map(([id, label]) =>
        <li key={id} aria-current={task.phase === id ? 'step' : undefined}>{label}</li>)}</ol>
      <ProgressBar percent={Math.round(100 * session.index / session.tasks.length)} label="Avanzamento della sessione" />
      <button type="button" onClick={onExit}>Esci</button>
    </header>
    {task.kind === 'fork' ? <Fork key={session.index} deck={deck} task={task} onNext={() => setSession(nextTask(session))} />
      : task.kind === 'plan' ? <Plan deck={deck} session={session} task={task} onNext={() => setSession(nextTask(session))} />
      : <MoveTask deck={deck} session={session} task={task} setSession={setSession} record={record} active={active} memo={memo} setMemo={setMemo} />}
  </>
}

function MoveTask({ deck, session, task, setSession, record, active, memo, setMemo }) {
  const { side } = deck, course = deck.course(task.courseId), item = deck.items.get(task.id)
  const [from, setFrom] = useState(null), [typed, setTyped] = useState(''), [sound, setSound] = useState(null)
  const before = useMemo(() => positionAfter(course.moves, task.ply), [course, task.ply])
  const after = useMemo(() => positionAfter(course.moves, task.ply + 1), [course, task.ply])
  const answer = useMemo(() => new Chess(before).move(item.san), [before, item])
  const opponent = useMemo(() => task.ply ? new Chess(positionAfter(course.moves, task.ply - 1)).move(course.moves[task.ply - 1]) : null, [course, task.ply])
  const done = session.status === 'right', previous = session.tasks[session.index - 1]
  const follows = previous?.kind === 'move' && previous.courseId === task.courseId && previous.ply === task.ply - 2
  // The first meeting with a move stays on screen until its reason has been read.
  const waits = task.help === 2
  useEffect(() => { setFrom(null); setTyped('') }, [session.index])
  useEffect(() => {
    if (!done || waits || !active) return
    const timer = setTimeout(() => setSession(current => current === session ? nextTask(current) : current), 1100)
    return () => clearTimeout(timer)
  }, [done, waits, active, session, setSession])

  function finish(outcome) {
    if (outcome.grade) record(state => {
      const next = gradeItem(state, task.id, outcome.grade === 'right')
      return task.miss ? noteGameMiss(next, task.miss) : next
    })
    setSession(outcome.session)
  }
  function play(move) {
    if (done) return false
    let played
    try { played = new Chess(before).move(move) } catch { return false }
    setFrom(null); setTyped('')
    const outcome = answerTask(session, deck, played.san)
    finish(outcome)
    if (outcome.result !== 'right') return false
    setSound({ id: `${session.index}`, san: item.san })
    setMemo({ label: moveLabel(task.ply, item.san), note: item.note, title: course.title })
    return true
  }
  const drop = ({ sourceSquare, targetSquare }) => Boolean(targetSquare) && play({ from: sourceSquare, to: targetSquare, promotion: 'q' })
  function click({ square }) {
    if (done) return
    if (from && from !== square && play({ from, to: square, promotion: 'q' })) return
    setFrom(new Chess(before).get(square)?.color === side ? square : null)
  }

  const shown = session.status === 'wrong' || task.help === 2
  const squares = {}
  if (!done && opponent) squares[opponent.from] = squares[opponent.to] = LAST
  if (done) squares[answer.from] = squares[answer.to] = { backgroundColor: 'rgba(129,182,76,.55)' }
  else if (task.help === 1 && !shown) squares[answer.from] = PICKED
  if (!done && from) { squares[from] = PICKED
    for (const move of new Chess(before).moves({ square: from, verbose: true })) squares[move.to] = { ...squares[move.to], backgroundImage: 'radial-gradient(circle, rgba(8,32,58,.45) 22%, transparent 24%)' } }
  const several = deck.prepared.get(item.key).size > 1
  const title = done ? 'Giusto.' : session.status === 'wrong' ? `Qui si gioca ${item.san}.`
    : task.help === 2 ? `Nuova mossa: ${item.san}` : task.help === 1 ? 'Dove va il pezzo evidenziato?'
    : task.miss ? 'Da una tua partita' : task.phase === 'learn' ? 'Adesso senza aiuti' : task.phase === 'link' ? 'Continua la variante' : 'Che cosa giochi?'
  const line = done ? item.note : session.status === 'wrong' ? 'Giocala per continuare: la ritrovi fra poco.'
    : task.help === 2 ? 'Segui la freccia.'
    : task.miss ? `Qui avevi giocato ${task.miss.played}. Qual è la mossa del corso?`
    : several && task.phase === 'mix' ? `Gioca la mossa di «${course.title}».` : null
  return <div className="study-play">
    <div><div className="study-play-board" data-position={done ? after : before}>
      <Chessboard options={{ id: 'recall-board', position: done ? after : before, boardOrientation: side === 'b' ? 'black' : 'white', allowDragging: !done, allowDrawingArrows: false,
        showAnimations: done || follows, animationDurationInMs: 180, ...boardSquares, squareStyles: squares, onPieceDrop: drop, onSquareClick: click,
        arrows: shown && !done ? [{ startSquare: answer.from, endSquare: answer.to, color: ARROW }] : [] }} />
    </div></div>
    <section className="study-card recall-side" aria-label="Esercizio">
      <p className="study-kicker">{task.phase === 'mix' && !done ? 'Posizione a sorpresa' : course.title}</p>
      <div role="status"><h2>{title}</h2>{line && <p className="recall-line">{line}</p>}
        {session.other && <p>Va bene anche {session.other.san}: è la mossa di «{deck.course(session.other.courseId).title}». Qui alleniamo «{course.title}».</p>}</div>
      {opponent && !done && <p>{side === 'b' ? 'Il Bianco' : 'Il Nero'} ha giocato <strong>{moveLabel(task.ply - 1, opponent.san)}</strong>.</p>}
      <div className="study-actions">
        {done && waits && <button type="button" className="primary" autoFocus onClick={() => setSession(nextTask(session))}>Avanti</button>}
        {!shown && !done && <button type="button" onClick={() => finish(showAnswer(session))}>Mostra la mossa</button>}</div>
      {!done && memo && task.help !== 2 && <p className="recall-memo"><strong>{memo.label}</strong> {memo.note}</p>}
      <details><summary>Altre opzioni</summary>
        <form className="recall-type" onSubmit={event => { event.preventDefault(); if (typed.trim()) play(typed.trim()) }}>
          <label>Scrivi la mossa<input value={typed} onChange={event => setTyped(event.target.value)} placeholder="es. Nf6" autoComplete="off" disabled={done} /></label><button disabled={done || !typed.trim()}>Gioca</button></form>
        <MoveSound event={sound} active={active} /></details>
    </section>
  </div>
}

function Plan({ deck, session, task, onNext }) {
  const course = deck.course(task.courseId)
  const last = session.tasks.slice(0, session.index).filter(row => row.courseId === task.courseId && row.kind === 'move').reduce((ply, row) => Math.max(ply, row.ply), 0)
  return <section className="study-card study-today"><MiniBoard fen={positionAfter(course.moves, last + 1)} side={deck.side} label={`${course.title}, fin dove sei arrivato`} />
    <div><p className="study-kicker">{course.title}</p><h2>Il piano</h2><p className="recall-line">{deck.side === 'w' ? course.whitePlan : course.blackPlan}</p>
      <button type="button" className="primary" autoFocus onClick={onNext}>Avanti</button></div></section>
}

function Fork({ deck, task, onNext }) {
  const { sides, squares } = useMemo(() => forkView(deck, task), [deck, task])
  const [found, setFound] = useState(false), [missed, setMissed] = useState(false)
  const styles = found ? Object.fromEntries(squares.map(square => [square, PICKED])) : {}
  const ply = task.a.ply - 1
  return <section className="recall-fork" data-found={found || undefined}><div role="status"><h2>{found ? 'Ecco il bivio' : 'Trova il bivio'}</h2>
    <p>{found ? 'Fin qui era tutto uguale. Ora gioca la risposta giusta a ciascuna.' : missed ? 'Quella casa è uguale nelle due scacchiere. Riprova.'
      : `Le due posizioni differiscono solo per l’ultima mossa ${deck.side === 'b' ? 'del Bianco' : 'del Nero'}. Tocca una casa che è cambiata.`}</p></div>
    <div className="recall-fork-boards">{sides.map((side, i) => <article className="study-card" key={side.courseId}>
      <div className="study-play-board"><Chessboard options={{ id: `fork-${i}`, position: side.fen, boardOrientation: deck.side === 'b' ? 'black' : 'white', allowDragging: false, allowDrawingArrows: false,
        showNotation: false, ...boardSquares, squareStyles: styles, onSquareClick: ({ square }) => { if (!found) { setFound(squares.includes(square)); setMissed(!squares.includes(square)) } } }} /></div>
      <h3>{found ? side.course.title : i ? 'Seconda posizione' : 'Prima posizione'}</h3>{found && <p><strong>{moveLabel(ply, side.move)}</strong></p>}</article>)}</div>
    <div className="study-actions">{found ? <button type="button" className="primary" autoFocus onClick={onNext}>Gioca le risposte</button>
      : <button type="button" onClick={() => setFound(true)}>Mostra il bivio</button>}</div></section>
}

function Summary({ deck, session, recall, onAgain, onExit }) {
  const missed = session.missed.map(id => deck.items.get(id)).sort((a, b) => a.ply - b.ply), tomorrow = dueItems(recall, deck, addDays(localDay(), 1)).length
  return <section className="study-card recall-summary"><h1>Sessione finita</h1>
    <p>{session.learned ? `Hai studiato ${plural(session.learned, 'mossa nuova', 'mosse nuove')}. ` : ''}{missed.length ? `${plural(missed.length, 'mossa è sfuggita', 'mosse sono sfuggite')}:` : 'Non hai sbagliato nessuna mossa.'}</p>
    {missed.length > 0 && <ul className="study-list">{missed.map(item => <li className="study-row" key={item.id}><span><strong>{moveLabel(item.ply, item.san)}</strong><small>{deck.course(item.courseId).title}{item.note ? `. ${item.note}` : ''}</small></span></li>)}</ul>}
    <p>{tomorrow ? `Domani ${tomorrow === 1 ? 'torna una posizione' : `tornano ${tomorrow} posizioni`}. Quelle che ricordi si ripresentano sempre più di rado.` : 'Domani non hai ripassi.'}</p>
    <div className="study-actions"><button type="button" className="primary" onClick={onExit}>Ho finito</button><button type="button" onClick={onAgain}>Un’altra sessione</button></div></section>
}
