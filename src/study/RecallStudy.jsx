import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { Chessboard } from 'react-chessboard'
import './study.css'
import MoveSound from '../components/MoveSound.jsx'
import { boardSquares } from '../lib/boardTheme.js'
import { localDay } from '../lib/openingSrs.js'
import { addDays, defaultSide, dueItems, gameMisses, gradeItem, lineProgress, markPunished, mistakesToPlay, noteGameMiss, recallDeck, updateRecall } from '../lib/recall.js'
import { answerTask, buildSession, forkView, missFork, nextCourse, nextTask, showAnswer } from '../lib/recallSession.js'
import { readStudyData } from '../lib/studyProgress.js'
import { familyTitle, moveLabel, positionAfter } from '../lib/studyCatalog.js'
import { mistakesOf } from '../data/recallMistakes.js'
import PunishMistake from './PunishMistake.jsx'
import { MiniBoard, ProgressBar } from './shared.jsx'
import { useMyOpenings } from './myOpenings.jsx'

const PHASES = [['learn', 'Impara'], ['link', 'Collega'], ['mix', 'Mischia']]
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`
const ARROW = '#2f7fd6', LAST = { backgroundColor: 'rgba(111,183,255,.45)' }, PICKED = { backgroundColor: 'rgba(255,214,102,.6)' }
const RIGHT = { backgroundColor: 'rgba(129,182,76,.55)' }, TARGET = { backgroundImage: 'radial-gradient(circle, rgba(8,32,58,.45) 22%, transparent 24%)' }

/** @param request {id, courseId, startPly, start} what another page asked to open */
export default function RecallStudy({ family, side, onSide, workspace, request, active, onBack, extra }) {
  const deck = useMemo(() => recallDeck(family, side), [family, side])
  const [recall, setRecall] = useState(() => readStudyData().recall)
  const [saved, setSaved] = useState(true)
  const [session, setSession] = useState(null), [punishing, setPunishing] = useState(null)
  const { report, loading } = useMyOpenings(workspace)
  const today = localDay()
  useEffect(() => { if (active) setRecall(readStudyData().recall) }, [active])
  useEffect(() => { window.scrollTo(0, 0) }, [Boolean(session), Boolean(punishing)])

  const begin = options => setSession(buildSession({ state: recall, deck, exits: report.exits, today, ...options }))
  const handled = useRef(null)
  useEffect(() => {
    if (!request || loading || handled.current === request.id) return
    handled.current = request.id
    setPunishing(null)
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

  if (punishing) return <main className="study-page">{warning}<PunishMistake rows={punishing} side={side} titleOf={id => deck.course(id).title}
    onSolved={id => record(state => markPunished(state, id))} onExit={() => setPunishing(null)} /></main>

  const mistakes = side === defaultSide(family) ? mistakesOf(family) : [], punished = mistakes.filter(row => recall.punished?.[row.id]).length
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
          <li><strong>Collega</strong>Rigiochi la variante e impari a riconoscerla da una che le somiglia.</li>
          <li><strong>Mischia</strong>{reviews ? `${plural(reviews, 'posizione', 'posizioni')} da ripassare, senza sapere quale variante arriva.` : 'Posizioni a sorpresa da quello che hai studiato.'}</li>
        </ol>
        <div className="study-actions"><button type="button" className="primary" onClick={() => begin({})}>Comincia</button>
          {reviews > 0 && <button type="button" onClick={() => begin({ reviewOnly: true })}>Solo ripasso</button>}</div></div>
    </section>
    {mistakes.length > 0 && <section className="study-card recall-punish" aria-labelledby="recall-punish">
      <div><h2 id="recall-punish">Punisci l’errore</h2><p>{side === 'b' ? 'Il Bianco' : 'Il Nero'} sbaglia in apertura: trova la mossa che ne approfitta.</p>
        <ProgressBar percent={Math.round(100 * punished / mistakes.length)} label="Errori puniti" /><small>{punished} su {mistakes.length} puniti senza aiuto</small></div>
      <button type="button" onClick={() => setPunishing(mistakesToPlay(recall, mistakes))}>Trova gli errori</button></section>}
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
    {task.kind === 'fork' ? <Fork key={session.index} deck={deck} task={task} record={record} onMiss={row => setSession(current => missFork(current, row))} onNext={() => setSession(current => nextTask(current))} />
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
  const continues = index => { const now = session.tasks[index], old = session.tasks[index - 1]; return old?.kind === 'move' && old.courseId === now.courseId && old.ply === now.ply - 2 }
  const follows = continues(session.index)
  // A position that does not follow gets a new board: a piece still sliding would stay drawn on the wrong square.
  let boardStart = session.index
  while (continues(boardStart)) boardStart--
  // The reason of the last move stays readable, unless it gives this answer away.
  const memoFits = memo?.note && task.help !== 2 && (follows || (task.phase === 'mix' && previous?.kind === 'move' && previous.id === memo.id && memo.ply < task.ply))
  // A new move, or one just missed, stays on screen until its reason has been read.
  const [slipped, setSlipped] = useState(-1)
  const waits = task.help === 2 || slipped === session.index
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
    if (outcome.session.status === 'wrong') setSlipped(session.index)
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
    setMemo({ label: moveLabel(task.ply, item.san), note: item.note, id: task.id, ply: task.ply })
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
  if (done) squares[answer.from] = squares[answer.to] = RIGHT
  else if (task.help === 1 && !shown) squares[answer.from] = PICKED
  if (!done && from) { squares[from] = PICKED
    for (const move of new Chess(before).moves({ square: from, verbose: true })) squares[move.to] = { ...squares[move.to], ...TARGET } }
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
      <Chessboard key={boardStart} options={{ id: 'recall-board', position: done ? after : before, boardOrientation: side === 'b' ? 'black' : 'white', allowDragging: !done, allowDrawingArrows: false,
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
      {!done && memoFits && <p className="recall-memo">{!follows && 'Posizione di prima: '}<strong>{memo.label}</strong> {memo.note}</p>}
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
    <div><p className="study-kicker">{course.title}</p><h2>Il piano</h2><p className="recall-line">{(deck.side === 'w' ? course.whitePlan : course.blackPlan).replace(/…(?=\S)/g, '…\u2060')}</p>
      <button type="button" className="primary" autoFocus onClick={onNext}>Avanti</button></div></section>
}

// One board: the opponent moves, the learner names the variation and then answers. Then the same with the other move.
function Fork({ deck, task, record, onMiss, onNext }) {
  const rows = useMemo(() => forkView(deck, task), [deck, task])
  const [index, setIndex] = useState(0), [stage, setStage] = useState('wait'), [named, setNamed] = useState(null)
  const [from, setFrom] = useState(null), [other, setOther] = useState(null)
  const row = rows[index], item = deck.items.get(row.id), done = stage === 'right', playing = stage === 'move' || stage === 'wrong'
  const last = useMemo(() => new Chess(row.before).move(row.move), [row])
  const answer = useMemo(() => new Chess(row.fen).move(item.san), [row, item])
  const names = deck.courses.filter(course => rows.some(branch => branch.courseId === course.id))
  const white = deck.side === 'b' ? 'Il Bianco' : 'Il Nero', label = moveLabel(row.ply - 1, row.move)
  // The common position stays still for a moment, so the move that decides is seen.
  useEffect(() => { if (stage !== 'wait') return
    const timer = setTimeout(() => setStage(index ? 'move' : 'name'), index ? 1400 : 900)
    return () => clearTimeout(timer) }, [stage, index])
  function miss() {
    if (stage === 'move') { record(state => gradeItem(state, row.id, false)); onMiss(row) }
    setOther(null); setStage('wrong')
  }
  function play(move) {
    if (!playing) return false
    let played
    try { played = new Chess(row.fen).move(move) } catch { return false }
    setFrom(null)
    if (played.san === item.san) { if (stage === 'move') record(state => gradeItem(state, row.id, true)); setOther(null); setStage('right'); return true }
    const prepared = [...deck.prepared.get(item.key)].map(key => deck.items.get(key)).find(known => known.san === played.san)
    if (prepared) setOther(prepared); else miss()
    return false
  }
  function click({ square }) {
    if (!playing || (from && from !== square && play({ from, to: square, promotion: 'q' }))) return
    setFrom(new Chess(row.fen).get(square)?.color === deck.side ? square : null)
  }
  function next() { if (index) onNext(); else { setIndex(1); setNamed(null); setStage('wait') } }
  const squares = done ? { [answer.from]: RIGHT, [answer.to]: RIGHT } : stage === 'wait' ? {} : { [last.from]: LAST, [last.to]: LAST }
  if (from) { squares[from] = PICKED
    for (const move of new Chess(row.fen).moves({ square: from, verbose: true })) squares[move.to] = { ...squares[move.to], ...TARGET } }
  const position = done ? answer.after : stage === 'wait' ? row.before : row.fen
  const title = done ? 'Giusto.' : stage === 'wrong' ? `Qui si gioca ${item.san}.` : stage === 'move' ? 'E tu che cosa giochi?'
    : stage === 'name' ? 'Che variante è?' : index ? 'Torniamo indietro di una mossa' : `Guarda che cosa gioca ${white.toLowerCase()}`
  return <div className="study-play">
    <div><div className="study-play-board" data-position={position}><Chessboard options={{ id: 'fork-board', position, boardOrientation: deck.side === 'b' ? 'black' : 'white',
      allowDragging: playing, allowDrawingArrows: false, animationDurationInMs: 250, ...boardSquares, squareStyles: squares, onSquareClick: click,
      onPieceDrop: ({ sourceSquare, targetSquare }) => Boolean(targetSquare) && play({ from: sourceSquare, to: targetSquare, promotion: 'q' }),
      arrows: stage === 'wrong' ? [{ startSquare: answer.from, endSquare: answer.to, color: ARROW }] : [] }} /></div></div>
    <section className="study-card recall-side" aria-label="Riconosci la variante">
      <p className="study-kicker">Riconosci la variante, {index + 1} di 2</p>
      <div role="status"><h2>{title}</h2>
        {stage === 'wait' ? <p>{index ? `Stavolta ${white.toLowerCase()} cambia mossa.` : 'La sua mossa decide la variante.'}</p>
          : stage === 'name' ? <p>{white} ha giocato <strong>{label}</strong>.</p>
          : <p>{index ? 'Ora con' : named === row.courseId ? 'Sì: con' : 'No: con'} <strong>{label}</strong> è «{row.course.title}».</p>}
        {done && <p className="recall-line">{item.note}</p>}
        {other && <p>Va bene anche {other.san}, ma qui alleniamo «{row.course.title}».</p>}</div>
      <div className="study-actions">
        {stage === 'name' && names.map(course => <button type="button" key={course.id} data-name={course.id} onClick={() => { setNamed(course.id); setStage('move') }}>{course.title}</button>)}
        {stage === 'move' && <button type="button" onClick={miss}>Mostra la mossa</button>}
        {done && <button type="button" className="primary" autoFocus onClick={next}>{index ? 'Avanti' : 'E se cambia mossa?'}</button>}</div>
    </section>
  </div>
}

function Summary({ deck, session, recall, onAgain, onExit }) {
  const missed = session.missed.map(id => deck.items.get(id)).sort((a, b) => a.ply - b.ply), tomorrow = dueItems(recall, deck, addDays(localDay(), 1)).length
  return <section className="study-card recall-summary"><h1>Sessione finita</h1>
    <p>{session.learned ? `Hai studiato ${plural(session.learned, 'mossa nuova', 'mosse nuove')}. ` : ''}{missed.length ? `${plural(missed.length, 'mossa è sfuggita', 'mosse sono sfuggite')}:` : 'Non hai sbagliato nessuna mossa.'}</p>
    {missed.length > 0 && <ul className="study-list">{missed.map(item => <li className="study-row" key={item.id}><span><strong>{moveLabel(item.ply, item.san)}</strong><small>{deck.course(item.courseId).title}{item.note ? `. ${item.note}` : ''}</small></span></li>)}</ul>}
    <p>{tomorrow ? `Domani ${tomorrow === 1 ? 'torna una posizione' : `tornano ${tomorrow} posizioni`}. Quelle che ricordi si ripresentano sempre più di rado.` : 'Domani non hai ripassi.'}</p>
    <div className="study-actions"><button type="button" className="primary" onClick={onExit}>Ho finito</button><button type="button" onClick={onAgain}>Un’altra sessione</button></div></section>
}
