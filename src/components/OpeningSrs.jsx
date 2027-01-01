import { OPENING_SRS_GRADES } from '../lib/openingSrs.js'

const calendarDate = day => new Date(day + 'T12:00:00').toLocaleDateString('it-IT')

export function OpeningDueReviews({ items, courses, total, onStart, history = [] }) {
  return <section className="opening-srs" aria-labelledby="opening-due-title">
    <h2 id="opening-due-title">Ripassa oggi</h2>
    <p>{items.length ? `${items.length} ripassi in scadenza o scaduti.` : 'Nessun ripasso in scadenza.'} Percorsi programmati: {total}.</p>
    {!total && <p className="opening-small">Completa un percorso o un esercizio per programmare il primo ripasso. Lo storico precedente resta invariato.</p>}
    {items.length > 0 && <ul>{items.map(item => {
      const course = courses.find(row => row.id === item.courseId)
      return <li key={item.id}>
        <span><strong>{course.title}</strong> · {item.side === 'w' ? 'Bianco' : 'Nero'}
          {item.startPly > 1 && ` · dalla semimossa ${item.startPly + 1}`}<br/>
          <span className="opening-small">Scadenza: <time dateTime={item.dueDate}>{calendarDate(item.dueDate)}</time> · Ripetizioni: {item.repetitions}</span></span>
        <button onClick={() => onStart(item, course)} aria-label={`Ripassa ${course.title}, ${item.side === 'w' ? 'Bianco' : 'Nero'}`}>Ripassa</button>
      </li>
    })}</ul>}
    {history.some(row=>row.historical)&&<details><summary>Revisioni precedenti e progressi conservati</summary>
      <ul className="opening-srs-history">{history.filter(row=>row.historical).map(({item,course,current,prefix,label,reviews})=><li key={item.latestAttemptId}>
        <div><strong>{course?.title??item.courseId}</strong> · {item.side==='w'?'Bianco':'Nero'} · dalla semimossa {item.startPly+1}<br/>
          {label}<br/>Scadenza: <time dateTime={item.dueDate}>{calendarDate(item.dueDate)}</time> · Ripetizioni: {item.repetitions} · Intervallo: {item.intervalDays} giorni
          <details><summary>Eventi SRS ({reviews.length})</summary><ul>{reviews.map(review=><li key={review.attempt.id}>
            <time dateTime={review.at}>{calendarDate(review.day)}</time> · {OPENING_SRS_GRADES[review.manualGrade??review.autoGrade]}
            {review.manualGrade?' · correzione manuale':''} · {review.attempt.hints.length?'con aiuto':'autonomo'}
          </li>)}</ul></details></div>
        {course?<button onClick={()=>onStart(item,course)}>Ripassa revisione precedente</button>:<span>Fonte non disponibile; storico conservato.</span>}
        {prefix&&current.moves.some((_,ply)=>ply>=course.moves.length&&ply%2===(item.side==='w'?0:1))&&<button onClick={()=>onStart({...item,startPly:course.moves.length},current)}>Studia le nuove mosse</button>}
      </li>)}</ul>
    </details>}
    <details><summary>Come vengono programmati i ripassi</summary><p className="opening-small">Politica locale v1: un completamento autonomo senza difficoltà propone Facile (1, 3, 7, 14, 30, 60, poi massimo 90 giorni). Un indizio o una deviazione legale propone Difficile (intervallo dimezzato, minimo un giorno); la soluzione mostrata propone Da ripetere (un giorno e ripartenza). Gli aiuti non sono errori e le deviazioni non sono giudizi scacchistici. Puoi correggere la proposta al termine. Non è una politica scientificamente calibrata.</p></details>
  </section>
}

export function OpeningReviewResult({ review, item, onGrade }) {
  if (!review || !item || item.latestAttemptId !== review.attempt.id) return null
  return <section className="opening-srs" aria-label="Risultato del ripasso">
    <h3>Prossimo ripasso</h3>
    <p>Valutazione automatica: <strong>{OPENING_SRS_GRADES[review.autoGrade]}</strong>.
      {review.manualGrade ? ` Correzione: ${OPENING_SRS_GRADES[review.manualGrade]}.` : ' Applicata automaticamente.'}</p>
    <p>Prossima data: <time dateTime={item.dueDate}>{calendarDate(item.dueDate)}</time> · Intervallo: {item.intervalDays} {item.intervalDays === 1 ? 'giorno' : 'giorni'} · Ripetizioni: {item.repetitions}</p>
    <p className="opening-small">La correzione cambia il calendario, conservando il risultato dell’esercizio.</p>
    <div className="opening-srs-grades" role="group" aria-label="Correggi la difficoltà">{Object.entries(OPENING_SRS_GRADES).map(([grade, label]) =>
      <button key={grade} aria-pressed={review.manualGrade === grade} onClick={() => onGrade(grade)}>{label}</button>)}</div>
  </section>
}
