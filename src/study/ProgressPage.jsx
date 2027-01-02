import { useMemo, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { gameErrors, readMyOpenings, repeatedDifficulties, saveMyOpenings } from '../lib/studyProgress.js'
import { allStudyCourses, familyTitle, moveLabel, sideLabel, studyFamilies } from '../lib/studyCatalog.js'
import { ProgressBar } from './shared.jsx'
import { playedLabel, useMyOpenings } from './myOpenings.jsx'

const STATUS = { learned: 'Imparata', started: 'Completata con aiuto', partial: 'In corso', new: 'Da studiare' }

export default function ProgressPage({ workspace, onTrain, onGo }) {
  const { boardView } = useGame()
  const [openings, setOpenings] = useState(() => readMyOpenings(studyFamilies.map(row => row.id)))
  const [family, setFamily] = useState('italian'), [side, setSide] = useState('w'), [saved, setSaved] = useState(true)
  const { records, error, report, openings: rows, data, loading } = useMyOpenings(workspace, openings)
  const attempts = data.progress.trainingAttempts ?? []
  const difficulties = useMemo(() => repeatedDifficulties(attempts, allStudyCourses(workspace)), [attempts, workspace])
  const exits = report.exits.filter(row => row.games.length > 1)
  const errors = useMemo(() => gameErrors(records ?? [], boardView.playerName), [records, boardView.playerName])
  const change = next => { setOpenings(next); setSaved(saveMyOpenings(next)) }
  const learned = rows.reduce((sum, row) => sum + row.learned, 0), total = rows.reduce((sum, row) => sum + row.total, 0)
  return <main className="study-page">
    <header className="study-header"><h1>Progressi</h1></header>
    {data.error && <p className="notice" role="alert">Alcuni progressi salvati non sono leggibili. Sono conservati, ma qui non vengono conteggiati.</p>}
    {!rows.length && !loading && <p>Importa le partite da Chess.com e qui compariranno le aperture che giochi. Puoi anche aggiungerne una tu.</p>}
    {rows.length > 0 && <p className="study-lead">{learned === 1 ? 'Hai imparato una variante' : `Hai imparato ${learned} varianti`} su {total}. Una variante è imparata quando la completi senza indizi. Per la Caro-Kann contano le singole mosse.</p>}
    <section aria-labelledby="mine-title"><h2 id="mine-title">Le mie aperture</h2>
      <div className="study-stack">{rows.map(row => <details className="study-card study-progress" key={`${row.family}-${row.side}`}>
        <summary><span><strong>{familyTitle(row.family)}</strong> <small>{sideLabel(row.side)} · {playedLabel(row)}</small></span><span>{row.moves ? `${row.moves.learned} mosse su ${row.moves.total}` : `${row.learned} su ${row.total}`}</span>
          <ProgressBar percent={row.percent} label={`${familyTitle(row.family)}: varianti imparate`} /></summary>
        <ul className="study-list">{row.rows.map(({ course, status }) => <li className="study-row" key={course.id}>
          <span><strong>{course.title}</strong><small>{STATUS[status]}</small></span>
          <button type="button" onClick={() => onTrain({ courseId: course.id, side: row.side })}>{status === 'new' ? 'Studia' : status === 'partial' ? 'Continua' : 'Ripeti'}</button></li>)}</ul>
        {row.added && !row.games && <button type="button" onClick={() => change(openings.filter(item => item.family !== row.family || item.side !== row.side))}>Togli dalle mie aperture</button>}
      </details>)}</div>
      <form className="study-add" onSubmit={event => { event.preventDefault()
        if (openings.length < 12 && !rows.some(row => row.family === family && row.side === side)) change([...openings, { family, side }]) }}>
        <label>Apertura<select value={family} onChange={event => setFamily(event.target.value)}>{studyFamilies.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
        <label>Colore<select value={side} onChange={event => setSide(event.target.value)}><option value="w">Bianco</option><option value="b">Nero</option></select></label>
        <button disabled={openings.length >= 12 || rows.some(row => row.family === family && row.side === side)}>Aggiungi alle mie aperture</button>
      </form>
      {!saved && <p role="alert">Il browser non permette di salvare questa scelta.</p>}
    </section>
    <section aria-labelledby="errors-title"><h2 id="errors-title">Errori che si ripetono</h2>
      {error && <p role="alert">{error}</p>}
      {!difficulties.length && !exits.length && <p>Per ora nessuno. Qui compaiono le posizioni in cui chiedi aiuto o sbagli più di una volta, negli esercizi e nelle partite.</p>}
      {(difficulties.length > 0 || exits.length > 0) && <ul className="study-card study-list">
        {exits.slice(0, 8).map(row => <li className="study-row" key={row.key}><span><strong>{familyTitle(row.family)}: {moveLabel(row.ply, row.played)}</strong>
          <small>Giocata in {row.games.length} partite. Nei corsi: {row.prepared.slice(0, 3).join(', ')}</small></span>
          <button type="button" onClick={() => onTrain({ courseId: row.exercise.courseId, side: row.side, startPly: row.exercise.startPly })}>Allena</button></li>)}
        {difficulties.slice(0, 8).map(row => <li className="study-row" key={row.key}><span><strong>{row.course.title}, mossa {Math.floor(row.ply / 2) + 1}</strong>
          <small>{row.count} volte con un indizio o una mossa fuori linea</small></span>
          <button type="button" onClick={() => onTrain({ courseId: row.course.id, side: row.side, startPly: row.ply })}>Allena</button></li>)}
      </ul>}
    </section>
    <section aria-labelledby="games-title"><h2 id="games-title">Nelle partite analizzate</h2>
      {errors.games ? <><p>{errors.games === 1 ? 'In una partita' : `In ${errors.games} partite`} hai fatto {errors.total} {errors.total === 1 ? 'errore' : 'errori'} tra normali e gravi.</p>
        <ul className="study-card study-list">{errors.phases.map(row => <li className="study-row" key={row.label}><span><strong>{row.label}</strong></span><span>{row.count}</span></li>)}</ul></>
        : <><p>Analizza una partita e salvala: qui vedrai in quale momento sbagli di più.</p><button type="button" onClick={() => onGo('partite')}>Vai alle partite</button></>}
    </section>
  </main>
}
