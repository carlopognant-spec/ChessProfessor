import { useMemo } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { dueToday, openingProgress, readMyOpenings, readStudyData } from '../lib/studyProgress.js'
import { allStudyCourses, coursesOf, familyTitle, moveLabel, positionAfter, sideLabel, studyFamilies } from '../lib/studyCatalog.js'
import { gameSide } from '../lib/theoryExit.js'
import { GameRow, MiniBoard, ProgressBar, useSavedGames } from './shared.jsx'

export default function HomePage({ workspace, onTrain, onOpenFamily, onOpenGame, onGo }) {
  const { boardView } = useGame()
  const { records, error } = useSavedGames()
  const study = useMemo(() => {
    const data = readStudyData(), courses = allStudyCourses(workspace), due = dueToday(data.srs, courses)
    const openings = readMyOpenings(studyFamilies.map(row => row.id)).map(row => ({ ...row,
      ...openingProgress(coursesOf(row.family), data.progress.trainingAttempts ?? [], row.side) }))
    const dueCourse = due[0] && courses.find(course => course.id === due[0].courseId)
    if (dueCourse) return { data, openings, due, next: { course: dueCourse, side: due[0].side, startPly: due[0].startPly } }
    // Without reviews, continue the chosen opening that is furthest behind.
    const behind = openings.filter(row => row.learned < row.total).sort((a, b) => a.percent - b.percent)[0]
    const course = behind?.rows.find(row => row.status !== 'learned')?.course
    return { data, openings, due, next: course ? { course, side: behind.side } : null }
  }, [workspace])
  const { next, due, openings } = study
  const shown = next ? next.startPly > 1 ? next.startPly : Math.min(next.course.moves.length, 6) : 0
  return <main className="study-page">
    <header className="study-header"><h1>Cosa studiamo oggi?</h1></header>
    {study.data.error && <p className="notice" role="alert">Alcuni progressi salvati non sono leggibili. Sono conservati, ma qui non vengono conteggiati.</p>}
    <div className="study-home-top">
      <section className="study-card study-today" aria-labelledby="today-title">
        {next ? <>
          <MiniBoard id="today-board" fen={positionAfter(next.course.moves, shown)} side={next.side} label={`${next.course.title}, posizione dopo ${shown} semimosse`} />
          <div>
            <p className="study-kicker">{due.length ? `Ripasso di oggi: ${due.length === 1 ? 'una linea' : `${due.length} linee`}` : 'Nessun ripasso in scadenza'}</p>
            <h2 id="today-title">{next.course.title}</h2>
            <p>{familyTitle(next.course.family)}, {sideLabel(next.side)}. {due.length
              ? shown ? `L’ultima mossa è ${moveLabel(shown - 1, next.course.moves[shown - 1])}: ricordi come prosegue?` : 'Ricordi la linea dall’inizio?'
              : 'È la prossima variante da imparare.'}</p>
            <button type="button" className="primary" onClick={() => onTrain({ courseId: next.course.id, side: next.side, startPly: next.startPly })}>
              {due.length ? 'Inizia il ripasso' : 'Studia la variante'}</button>
          </div></> : <div><h2 id="today-title">Hai imparato tutte le varianti scelte</h2>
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
    <section aria-labelledby="openings-title">
      <h2 id="openings-title">Le mie aperture</h2>
      <div className="study-openings">{openings.map(row => <button type="button" className="study-card study-opening" key={`${row.family}-${row.side}`}
        onClick={() => onOpenFamily({ family: row.family, side: row.side })}>
        <MiniBoard id={`opening-${row.family}-${row.side}`} fen={positionAfter(row.rows[0].course.moves, 6)} side={row.side} label={familyTitle(row.family)} />
        <span className="study-opening-text"><strong>{familyTitle(row.family)}</strong><small>{sideLabel(row.side)}</small>
          <ProgressBar percent={row.percent} label={`${familyTitle(row.family)}: varianti imparate`} />
          <small>{row.learned} varianti imparate su {row.total}</small></span>
      </button>)}</div>
    </section>
  </main>
}
