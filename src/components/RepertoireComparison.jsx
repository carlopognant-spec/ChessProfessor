import { DIAGNOSTICS } from '../lib/diagnostics.js'
import { useEffect, useMemo, useState } from 'react'
import { detectPlayerOrientation, readBoardView } from '../lib/boardOrientation.js'
import { repertoireCourses } from '../lib/personalRepertoires.js'
import { compareGameToRepertoire } from '../lib/repertoireComparison.js'
import { studyGameId, confirmStudyExercise, revokeStudyExercise, studyCourses, studyExerciseStatus } from '../lib/repertoireStudy.js'
import '../repertoire-comparison.css'

const labels = {
  prepared: 'Nel repertorio', transposition: 'Trasposizione nel repertorio',
  'user-deviation': 'Tua deviazione dal repertorio', 'opponent-uncovered': 'Risposta avversaria non coperta',
  'coverage-ended': 'Fine della linea preparata', uncompared: 'Non confrontata',
}

function ExerciseProposal({ row, courses, disabled, onConfirm }) {
  const [choice, setChoice] = useState('')
  const [ignored, setIgnored] = useState(false)
  const alternatives = row.alternatives.filter(item => courses.some(course => course.id === item.courseId))
  const alternative = alternatives.length === 1 ? alternatives[0] : alternatives[Number(choice)]
  if (ignored || !alternatives.length) return null
  return <div className="repertoire-comparison-proposal">
    <p>Puoi allenare la continuazione salvata da questa posizione. La deviazione non è una valutazione scacchistica.</p>
    {alternatives.length > 1 && <label>Linea esatta da allenare
      <select value={choice} onChange={event => setChoice(event.target.value)}>
        <option value="">Scegli una linea</option>
        {alternatives.map((item, index) => {
          const course = courses.find(course => course.id === item.courseId)
          return <option key={`${item.courseId}:${item.preparedPly}`} value={index}>
            {item.san} · {course.title} · {course.moves.slice(item.preparedPly, item.preparedPly + 6).join(' ')} · revisione {course.lineRevision}
          </option>
        })}
      </select>
    </label>}
    <div className="repertoire-comparison-actions">
      <button type="button" disabled={disabled || !alternative || alternatives.length > 1 && choice === ''}
        onClick={() => onConfirm(alternative)}>Aggiungi all’allenamento</button>
      <button type="button" onClick={() => setIgnored(true)}>Ignora proposta</button>
    </div>
  </div>
}

export default function RepertoireComparison({ document, archiveId, workspace, onNavigate, onTrain }) {
  const { repertoires, readOnly, repertoireError, study, studyError, studyReadOnly, saveStudy } = workspace
  const detected = useMemo(() => detectPlayerOrientation(document.headers, readBoardView().playerName), [document])
  const [colorChoice, setColorChoice] = useState(null)
  const side = colorChoice?.document === document ? colorChoice.side : detected === 'white' ? 'w' : detected === 'black' ? 'b' : ''
  const [selectedIds, setSelectedIds] = useState([])
  const [identity, setIdentity] = useState(null)
  const [notice, setNotice] = useState(''), [error, setError] = useState('')
  const gameId = identity?.document === document && identity.archiveId === archiveId ? identity.id : null
  const activeReps = repertoires.repertoires.filter(rep => !rep.deletedAt && rep.side === side)
  const courses = useMemo(() => repertoireCourses(repertoires), [repertoires])
  const comparisons = useMemo(() => side ? repertoires.repertoires
    .filter(rep => !rep.deletedAt && rep.side === side && selectedIds.includes(rep.id))
    .map(rep => ({ rep, result: compareGameToRepertoire(document, courses.filter(course => course.repertoireId === rep.id), side) })) : [],
  [document, repertoires, courses, selectedIds, side])
  const locked = readOnly || studyReadOnly

  useEffect(() => {
    let current = true
    setNotice(''); setError('')
    studyGameId(document, archiveId).then(id => {
      if (current) setIdentity({ document, archiveId, id })
    }).catch(reason => { if (current) setError(reason.message) })
    return () => { current = false }
  }, [document, archiveId])

  function save(next, message) {
    const saved = saveStudy(next)
    setNotice(saved === false ? `${message} Il salvataggio locale non è riuscito: modifica conservata solo in memoria.` : message)
  }
  function confirm(row, rep, alternative) {
    setError(''); setNotice('')
    try {
      if (locked || !gameId) throw Error('Conferma non disponibile: verifica lo stato dell’archivio.')
      const course = courses.find(item => item.id === alternative.courseId && item.repertoireId === rep.id)
      const next = confirmStudyExercise(study, { document, gameId, row, course,
        preparedPly: alternative.preparedPly, side, repertoire: rep })
      if (next === study) setNotice('Questo allenamento è già confermato.')
      else save(next, 'Allenamento confermato. La pianificazione SRS inizierà dopo il primo completamento effettivo.')
    } catch (reason) { setError(reason.message) }
  }


  function renderRow(row, rep) {
    return <li key={row.ply} className={`repertoire-comparison-row repertoire-comparison-${row.status}`}>
          <p><strong>Semimossa {row.ply} · {row.side === 'w' ? 'Bianco' : 'Nero'}: {row.san}</strong><br />{labels[row.status]}</p>
          {row.alternatives.length > 0 && <p>Continuazioni salvate: {[...new Set(row.alternatives.map(item => item.san))].join(', ')}.</p>}
          {row.status === 'opponent-uncovered' && <p>La risposta avversaria non è presente nelle linee selezionate. Nessun esercizio proposto.</p>}
          {row.status === 'coverage-ended' && <p>Non c’è una continuazione preparata da allenare in questa posizione.</p>}
          <div className="repertoire-comparison-actions">
            <button type="button" onClick={() => onNavigate(row.ply - 1)} aria-label={`Vai prima della semimossa ${row.ply}`}>Prima della mossa</button>
            <button type="button" onClick={() => onNavigate(row.ply)} aria-label={`Vai dopo la semimossa ${row.ply}: ${row.san}`}>Mossa giocata: {row.san}</button>
          </div>
          {row.status === 'user-deviation' && <ExerciseProposal key={`${gameId}:${row.ply}:${row.alternatives.map(item => `${item.courseId}:${item.preparedPly}`).join('|')}`}
            row={row} courses={courses.filter(course => course.repertoireId === rep.id)} disabled={locked || !gameId}
            onConfirm={alternative => confirm(row, rep, alternative)} />}
        </li>
  }


  return <section className="repertoire-comparison" aria-label="Confronto partita e repertori personali">
    <h2>Confronta con i tuoi repertori</h2>
    <p>Confronto della sola linea principale del PGN. Le varianti non entrano nel confronto; le etichette descrivono la tua preparazione salvata, senza giudicare la qualità delle mosse.</p>
    {repertoireError && <p role="alert">{repertoireError}</p>}
    {studyError && <p role="alert">{studyError}</p>}
    {locked && <p role="status">Archivio in sola lettura. Le conferme e le rimozioni sono disabilitate per conservare i dati.</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <label className="repertoire-comparison-color">Il tuo colore in questa partita
      <select value={side} onChange={event => { setColorChoice({ document, side: event.target.value }); setNotice(''); setError('') }}>
        <option value="">Seleziona il tuo colore</option>
        <option value="w">Bianco{document.headers.White ? ` · ${document.headers.White}` : ''}</option>
        <option value="b">Nero{document.headers.Black ? ` · ${document.headers.Black}` : ''}</option>
      </select>
    </label>
    {!side && <p>Il giocatore non è identificabile in modo univoco: scegli il tuo colore per iniziare.</p>}
    {side && <fieldset>
      <legend>Repertori del {side === 'w' ? 'Bianco' : 'Nero'} da confrontare</legend>
      {!activeReps.length && <p>Nessun repertorio salvato per questo colore.</p>}
      {activeReps.map(rep => <label className="repertoire-comparison-check" key={rep.id}>
        <input type="checkbox" checked={selectedIds.includes(rep.id)} onChange={event => setSelectedIds(ids =>
          event.target.checked ? [...ids, rep.id] : ids.filter(id => id !== rep.id))} />
        <span>{rep.name}<small>Revisione {rep.revision}</small></span>
      </label>)}
    </fieldset>}
    {side && activeReps.length > 0 && !comparisons.length && <p>Seleziona uno o più repertori per vedere il confronto.</p>}
    {comparisons.map(({ rep, result }) => <section className="repertoire-comparison-result" key={rep.id} aria-label={`Confronto con ${rep.name}`}>
      <h3>{rep.name}</h3>
      <p>Semimosse preparate o raggiunte per trasposizione: {result.matchedPlies} su {document.moves.length}.</p>
      {result.status === 'unsupported-start' && <p>Posizione iniziale non supportata dal confronto con questi repertori.</p>}
      {!document.moves.length && <p>Nessuna mossa da confrontare.</p>}
      {!courses.some(course => course.repertoireId === rep.id) && <p>Questo repertorio non contiene linee attive.</p>}
      {result.firstDivergence && <p>Primo punto fuori dalla preparazione: semimossa {result.firstDivergence.ply}, {result.firstDivergence.san}. {labels[result.firstDivergence.status]}.</p>}
      {result.firstDivergence && <ol className="repertoire-comparison-focus" aria-label="Primo punto fuori dalla preparazione">
        {renderRow(result.firstDivergence, rep)}
      </ol>}
      {result.rows.some(row => row.ply !== result.firstDivergence?.ply) && <details className="repertoire-comparison-other-moves">
        <summary>Altre mosse della linea principale</summary>
        <ol className="repertoire-comparison-rows">
          {result.rows.filter(row => row.ply !== result.firstDivergence?.ply).map(row => renderRow(row, rep))}
        </ol>
      </details>}
    </section>)}
    <ConfirmedRepertoireStudies workspace={workspace} onTrain={onTrain} />
  </section>
}


export function ConfirmedRepertoireStudies({ workspace, onTrain }) {
  const { repertoires, study, studyError, readOnly, studyReadOnly, saveStudy, targetedCourses } = workspace
  const [notice, setNotice] = useState(''), [error, setError] = useState('')
  const availableCourses = useMemo(() => targetedCourses ?? studyCourses(study, repertoires), [targetedCourses, study, repertoires])
  const locked = readOnly || studyReadOnly
  function revoke(id) {
    setError(''); setNotice('')
    try {
      if (locked) throw Error('Archivio in sola lettura: rimozione non disponibile.')
      const saved = saveStudy(revokeStudyExercise(study, id))
      setNotice(saved === false ? 'Allenamento rimosso solo in memoria: il salvataggio locale non è riuscito.' : 'Allenamento rimosso. La provenienza è conservata e puoi confermarlo di nuovo dal confronto.')
    } catch (reason) { setError(reason.message) }
  }
  if (!DIAGNOSTICS && !studyError && !error && !notice && !study.exercises.some(entry => !entry.revokedAt)) return null
  return (
    <section className="repertoire-comparison repertoire-comparison-studies" aria-label="Allenamenti confermati">
      <h3>Allenamenti confermati</h3>
      {studyError && <p role="alert">{studyError}</p>}
      {locked && <p role="status">Archivio in sola lettura: rimozione non disponibile.</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!study.exercises.some(entry => !entry.revokedAt) && <p>Nessun allenamento confermato. Il confronto da solo non aggiunge esercizi o statistiche SRS.</p>}
      <ul>
        {study.exercises.filter(entry => !entry.revokedAt).map(entry => {
          const availability = studyExerciseStatus(entry, repertoires)
          const course = availableCourses.find(item => item.studyId === entry.id)
          return <li key={entry.id}>
            <strong>{entry.title}</strong>
            <p>Semimossa {entry.source.gamePly} · giocata: {entry.source.playedSan}<br />Repertorio: {entry.source.repertoireName}</p>
            <details><summary>Provenienza della partita</summary><p>{entry.source.gameId}</p></details>
            {!availability.available && <p>{availability.reason || 'Linea di origine non disponibile.'}</p>}
            <div className="repertoire-comparison-actions">
              <button type="button" disabled={!availability.available || !course} onClick={() => onTrain(course)}>Allena</button>
              <button type="button" disabled={locked} onClick={() => revoke(entry.id)}>Rimuovi dall’allenamento</button>
            </div>
          </li>
        })}
      </ul>
    </section>
  )
}
