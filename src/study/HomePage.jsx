import { useMemo } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { dueToday } from '../lib/studyProgress.js'
import { recallDue, recallStarted } from '../lib/recall.js'
import { allStudyCourses, coursesOf, familyTitle, moveLabel, positionAfter, sideLabel } from '../lib/studyCatalog.js'
import { gameSide } from '../lib/theoryExit.js'
import { GameRow, MiniBoard } from './shared.jsx'
import { OpeningCards, useMyOpenings } from './myOpenings.jsx'

export default function HomePage({ workspace, onTrain, onOpenFamily, onOpenGame, onGo }) {
  const { boardView } = useGame()
  const { records, error, openings, data, loading } = useMyOpenings(workspace)
  const study = useMemo(() => {
    const courses = allStudyCourses(workspace), due = dueToday(data.srs, courses)
    const positions = recallDue(data.recall)[0]
    if (positions) return { due, positions, next: null }
    const dueCourse = due[0] && courses.find(course => course.id === due[0].courseId)
    if (dueCourse) return { due, next: { course: dueCourse, side: due[0].side, startPly: due[0].startPly } }
    // Without reviews, go on with the opening already begun.
    const begun = recallStarted(data.recall)[0]
    if (begun) return { due, next: null, begun }
    // Otherwise take the most played opening that still has something to learn.
    const behind = openings.find(row => row.learned < row.total)
    const course = behind?.rows.find(row => row.status !== 'learned')?.course
    return { due, next: course ? { course, side: behind.side } : null }
  }, [workspace, data, openings])
  const { next, due, positions, begun } = study
  const shown = next ? next.startPly > 1 ? next.startPly : Math.min(next.course.moves.length, 6) : 0
  return <main className="study-page">
    <header className="study-header"><h1>Cosa studiamo oggi?</h1></header>
    {data.error && <p className="notice" role="alert">Alcuni progressi salvati non sono leggibili. Sono conservati, ma qui non vengono conteggiati.</p>}
    <div className="study-home-top">
      <section className="study-card study-today" aria-labelledby="today-title">
        {positions ? <><MiniBoard fen={positionAfter(coursesOf(positions.family)[0].moves, 6)} side={positions.side} label={familyTitle(positions.family)} />
          <div><p className="study-kicker">Ripasso di oggi</p><h2 id="today-title">{familyTitle(positions.family)}</h2>
            <p>{positions.count === 1 ? 'Una posizione torna' : `${positions.count} posizioni tornano`} oggi, {sideLabel(positions.side)}.{due.length > 0 && ` Hai anche ${due.length === 1 ? 'una linea' : `${due.length} linee`} di altre aperture.`}</p>
            <div className="study-actions"><button type="button" className="primary" onClick={() => onOpenFamily({ family: positions.family, side: positions.side, start: true })}>Inizia il ripasso</button>
              {due.length > 0 && <button type="button" onClick={() => onTrain({ courseId: due[0].courseId, side: due[0].side, startPly: due[0].startPly })}>Ripassa le altre</button>}</div></div></>
          : begun ? <><MiniBoard fen={positionAfter(coursesOf(begun.family)[0].moves, 6)} side={begun.side} label={familyTitle(begun.family)} />
          <div><p className="study-kicker">Nessun ripasso in scadenza</p><h2 id="today-title">{familyTitle(begun.family)}</h2>
            <p>Hai studiato {begun.count === 1 ? 'una mossa' : `${begun.count} mosse`} {sideLabel(begun.side)}. Il prossimo ripasso arriva da solo: intanto puoi andare avanti.</p>
            <button type="button" className="primary" onClick={() => onOpenFamily({ family: begun.family, side: begun.side })}>Continua</button></div></>
          : next ? <>
          <MiniBoard id="today-board" fen={positionAfter(next.course.moves, shown)} side={next.side} label={`${next.course.title}, posizione dopo ${shown} semimosse`} />
          <div>
            <p className="study-kicker">{due.length ? `Ripasso di oggi: ${due.length === 1 ? 'una linea' : `${due.length} linee`}` : 'Nessun ripasso in scadenza'}</p>
            <h2 id="today-title">{next.course.title}</h2>
            <p>{familyTitle(next.course.family)}, {sideLabel(next.side)}. {due.length
              ? shown ? `L’ultima mossa è ${moveLabel(shown - 1, next.course.moves[shown - 1])}: ricordi come prosegue?` : 'Ricordi la linea dall’inizio?'
              : 'È la prossima variante da imparare.'}</p>
            <button type="button" className="primary" onClick={() => onTrain({ courseId: next.course.id, side: next.side, startPly: next.startPly })}>
              {due.length ? 'Inizia il ripasso' : 'Studia la variante'}</button>
          </div></> : loading ? <h2 id="today-title">Carico le tue partite…</h2> : !openings.length ? <div><h2 id="today-title">Comincia dalle tue partite</h2>
            <p>Scrivi il tuo nome utente di Chess.com: vedrai le aperture che giochi, dove esci dalla teoria e cosa conviene studiare.</p>
            <div className="study-actions"><button type="button" className="primary" onClick={() => onGo('partite')}>Importa le partite</button>
              <button type="button" onClick={() => onGo('aperture')}>Scegli un’apertura</button></div></div>
          : <div><h2 id="today-title">Hai imparato tutte le varianti scelte</h2>
            <p>Aggiungi un’altra apertura dalla pagina dei progressi, oppure gioca contro Stockfish.</p>
            <button type="button" className="primary" onClick={() => onGo('allenamento')}>Gioca contro Stockfish</button></div>}
      </section>
      <section className="study-card" aria-labelledby="recent-title">
        <h2 id="recent-title">Ultime partite</h2>
        {error && <p className="notice" role="alert">{error}</p>}
        {records?.length ? <ul className="study-list">{records.slice(0, 3).map(record =>
          <GameRow key={record.id} record={record} side={gameSide({ White: record.players.white, Black: record.players.black }, boardView.playerName)} onOpen={onOpenGame} />)}</ul>
          : records && <p>Importa le tue partite da Chess.com: vedrai dove esci dalla teoria e potrai farne esercizi.</p>}
        <button type="button" onClick={() => onGo('partite')}>{records?.length ? 'Tutte le partite' : 'Importa le partite'}</button>
      </section>
    </div>
    {openings.length > 0 && <section aria-labelledby="openings-title">
      <h2 id="openings-title">Le aperture che giochi</h2>
      <OpeningCards openings={openings.slice(0, 6)} onOpen={onOpenFamily} />
    </section>}
  </main>
}
