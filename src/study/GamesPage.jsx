import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { CHESS_COM_LIMITS, importChessComGames } from '../lib/chessComImport.js'
import { describePgn } from '../lib/gameArchive.js'
import { gameSide, theoryReport } from '../lib/theoryExit.js'
import { familyTitle, moveLabel, sideLabel, studyFamilies, theoryIndex } from '../lib/studyCatalog.js'
import { readMyOpenings } from '../lib/studyProgress.js'
import { GameRow, MiniBoard, useSavedGames } from './shared.jsx'

const PAGE = 15

export default function GamesPage({ workspace, onTrain, onOpenGame, onPastePgn, onGo }) {
  const { boardView, updateBoardView } = useGame()
  const { archive, records, error, reload } = useSavedGames()
  const [name, setName] = useState(boardView.playerName)
  const [limit, setLimit] = useState(20)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [problem, setProblem] = useState('')
  const [onlyMine, setOnlyMine] = useState(true)
  const [shown, setShown] = useState(PAGE)
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  async function importGames(event) {
    event.preventDefault()
    const controller = request.current = new AbortController()
    setBusy(true); setProblem(''); setMessage('Cerco le partite su Chess.com…')
    try {
      const result = await importChessComGames(name, { archive, limit, signal: controller.signal,
        onProgress: ({ done, total }) => { if (!controller.signal.aborted) setMessage(`Salvo le partite: ${done} di ${total}.`) } })
      if (controller.signal.aborted) return
      updateBoardView({ playerName: result.username })
      setMessage(!result.total ? 'Non ci sono partite di scacchi classici su questo profilo.'
        : `${result.added === 1 ? 'Una partita nuova' : `${result.added} partite nuove`}. ${result.duplicates} già presenti.${result.failed ? ` ${result.failed} non leggibili.` : ''}`)
      await reload()
    } catch (failure) {
      if (!controller.signal.aborted) { setMessage(''); setProblem(failure.message) }
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }

  const index = useMemo(() => theoryIndex(workspace), [workspace])
  const report = useMemo(() => theoryReport(records ?? [], boardView.playerName, index, record => describePgn(record.pgn).document),
    [records, boardView.playerName, index])
  const mine = useMemo(() => readMyOpenings(studyFamilies.map(row => row.id)), [])
  const exits = report.exits.filter(row => !onlyMine || mine.some(item => item.family === row.family && item.side === row.side))
  return <main className="study-page">
    <header className="study-header"><h1>Le mie partite</h1>
      <div className="study-actions"><button type="button" onClick={onPastePgn}>Incolla un PGN</button>
        <button type="button" onClick={() => onGo('partita')}>Apri la scacchiera di analisi</button></div></header>
    <form className="study-card study-import" onSubmit={importGames}>
      <label>Nome utente su Chess.com<input value={name} onChange={event => setName(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck="false" required /></label>
      <label>Quante partite<select value={limit} onChange={event => setLimit(Number(event.target.value))}>
        {CHESS_COM_LIMITS.map(value => <option key={value} value={value}>Ultime {value}</option>)}</select></label>
      <button className="primary" disabled={busy}>{busy ? 'Importazione in corso…' : 'Importa partite'}</button>
      <p className="study-form-note">Non serve la password: le partite sono pubbliche. Restano salvate in questo browser.</p>
      <p role="status" className="study-form-note">{message}</p>
      {problem && <p role="alert" className="study-form-note">{problem}</p>}
    </form>

    <section aria-labelledby="exits-title">
      <div className="study-section-head"><h2 id="exits-title">Dove esci dalla teoria</h2>
        {report.exits.length > 0 && <label className="study-check"><input type="checkbox" checked={onlyMine} onChange={event => setOnlyMine(event.target.checked)} />Solo le mie aperture</label>}</div>
      {!report.games.length ? <p>{boardView.playerName ? 'Quando avrai partite salvate, qui vedrai la prima mossa diversa da quelle dei corsi.' : 'Importa le partite con il tuo nome utente: così so con quale colore giocavi.'}</p>
        : !exits.length ? <p>In {report.games.length === 1 ? 'una partita' : `${report.games.length} partite`} non sei mai uscito per primo dalla teoria{onlyMine ? ' nelle aperture che hai scelto' : ''}.</p>
        : <><p>Sono le posizioni in cui la tua mossa non è nei corsi. Non è per forza un errore, ma lì ti mancava una preparazione.</p>
          <ul className="study-exits">{exits.slice(0, 12).map((row, i) => <li className="study-card" key={row.key}>
            <MiniBoard id={`exit-${i}`} fen={row.fen} side={row.side} label={`Posizione prima di ${moveLabel(row.ply, row.played)}`} />
            <div><h3>{familyTitle(row.family)}</h3>
              <p>{sideLabel(row.side)[0].toUpperCase() + sideLabel(row.side).slice(1)} hai giocato <strong>{moveLabel(row.ply, row.played)}</strong>{row.games.length > 1 ? ` in ${row.games.length} partite` : ''}. Nei corsi: <strong>{row.prepared.slice(0, 4).join(', ')}</strong>.</p>
              <div className="study-actions"><button type="button" className="primary" onClick={() => onTrain({ courseId: row.exercise.courseId, side: row.side, startPly: row.exercise.startPly })}>Allena questa posizione</button>
                <button type="button" onClick={() => onOpenGame(row.games[0])}>Vedi la partita</button></div></div>
          </li>)}</ul>
          {exits.length > 12 && <p className="notice">Mostro le 12 più frequenti su {exits.length}.</p>}</>}
    </section>

    <section aria-labelledby="saved-title"><h2 id="saved-title">Partite salvate{records?.length ? ` (${records.length})` : ''}</h2>
      {error && <p role="alert">{error}</p>}
      {records && !records.length && !error && <p>Non c’è ancora nessuna partita.</p>}
      {records?.length > 0 && <ul className="study-card study-list">{records.slice(0, shown).map(record => <GameRow key={record.id} record={record}
        side={gameSide({ White: record.players.white, Black: record.players.black }, boardView.playerName)} onOpen={onOpenGame} disabled={busy} />)}</ul>}
      {records?.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)}>Mostra altre partite</button>}
    </section>
  </main>
}
