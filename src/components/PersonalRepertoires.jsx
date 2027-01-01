import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import OpeningBoard from './OpeningBoard.jsx'
import { historyFromSan } from '../lib/analysisHistory.js'
import { useBoardNavigation } from '../lib/useBoardNavigation.js'
import MoveSound from './MoveSound.jsx'
import { ALL_OPENING_JOURNEYS } from '../lib/openingJourneys.js'
import { courseRevision } from '../lib/openingTrainingSession.js'
import { addPgnLine } from '../lib/pgnDocument.js'
import { emptyPgnDocument, indexPgnTree, nextTreeNode } from '../lib/pgnTreeNavigation.js'
import { createRepertoire, updateRepertoire, deleteRepertoire, saveRepertoireDocument,
  deleteRepertoireDocument, repertoireCourses, previewRepertoirePgn } from '../lib/personalRepertoires.js'
import { NotationLine } from './MoveList.jsx'
import '../personal-repertoires.css'

const noEntries = new Map()
const active = rows => rows.filter(row => !row.deletedAt)

function downloadPgn(pgn, name) {
  const url = URL.createObjectURL(new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url; link.download = `${name.replace(/[^\p{L}\p{N}_-]/gu, '-').slice(0, 80) || 'repertorio'}.pgn`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function PersonalRepertoires({ state, onChange, onTrain, onBack, storageError, readOnly, engine, active: boardActive = true }) {
  const [selectedId, setSelectedId] = useState(null)
  const [name, setName] = useState(''), [side, setSide] = useState('w')
  const [draft, setDraft] = useState(null), [nodeId, setNodeId] = useState('')
  const [audioEvent, setAudioEvent] = useState(null)
  const [san, setSan] = useState(''), [from, setFrom] = useState(null), [promotion, setPromotion] = useState('q')
  const [importText, setImportText] = useState(''), [libraryQuery, setLibraryQuery] = useState('')
  const [libraryIds, setLibraryIds] = useState([]), [notice, setNotice] = useState(''), [error, setError] = useState('')
  const reps = active(state.repertoires)
  const rep = reps.find(row => row.id === selectedId)
  const courses = useMemo(() => repertoireCourses(state), [state])
  const repCourses = courses.filter(course => course.repertoireId === rep?.id)
  const index = useMemo(() => draft ? indexPgnTree(draft.document) : null, [draft?.document])
  const entry = index?.nodes.get(nodeId)
  const fen = entry?.node.fenAfter ?? draft?.document.baseFen
  const dirty = Boolean(draft && (draft.source !== draft.saved || !readOnly && storageError))
  const previewCurrent = draft && draft.source === draft.document.sourcePgn
  const visibleLibrary = ALL_OPENING_JOURNEYS.filter(course =>
    `${course.title} ${course.family}`.toLocaleLowerCase('it').includes(libraryQuery.toLocaleLowerCase('it')))

  useEffect(() => {
    if (!dirty) return
    const leave = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [dirty])

  function mayLeave() {
    return !dirty || window.confirm('Ci sono modifiche non salvate. Scartarle e continuare?')
  }
  function perform(action) {
    setError(''); setNotice('')
    try { return action() } catch (reason) { setError(reason.message); return null }
  }
  function change(next) {
    if (readOnly) throw Error('Archivio non leggibile: le modifiche sono disabilitate per conservare i dati originali.')
    const saved = onChange(next)
    setNotice(saved === false ? 'Modifiche mantenute in memoria. Il salvataggio locale non è riuscito.' : 'Modifiche salvate nel browser.')
    return next
  }
  function selectRep(id) {
    if (!mayLeave()) return
    setSelectedId(id); setDraft(null); setNodeId(''); setError(''); setNotice(''); setLibraryIds([])
  }
  function create(event) {
    event.preventDefault()
    if (!mayLeave()) return
    perform(() => {
      const next = change(createRepertoire(state, { name, side }))
      setSelectedId(next.repertoires.at(-1).id); setName(''); setDraft(null); setLibraryIds([])
    })
  }
  function openDocument(doc = null) {
    if (!mayLeave()) return
    perform(() => {
      const document = doc ? previewRepertoirePgn(doc.pgn).document : emptyPgnDocument()
      if (!document.sourcePgn.trim()) document.sourcePgn = '*'
      setDraft({ id: doc?.id, document, source: document.sourcePgn, saved: doc?.pgn ?? '', provenance: doc?.provenance ?? { kind: 'manual' } })
      setNodeId(''); setFrom(null); setSan(''); setNotice('')
    })
  }
  function previewImport() {
    if (!mayLeave()) return
    perform(() => {
      const preview = previewRepertoirePgn(importText)
      setDraft({ document: preview.document, source: importText, saved: '', provenance: { kind: 'pgn' } })
      setNodeId(''); setFrom(null); setNotice(`Anteprima: ${preview.lineCount} linee. Verifica la notazione prima di salvare.`)
    })
  }
  async function readFile(event) {
    const file = event.target.files[0]
    if (!file) return
    try {
      if (file.size > 200000) throw Error('File PGN troppo grande: massimo 200.000 byte.')
      setImportText(await file.text()); setError('')
    } catch (reason) { setError(reason.message) }
    event.target.value = ''
  }
  function previewText() {
    perform(() => {
      const preview = previewRepertoirePgn(draft.source)
      setDraft(current => ({ ...current, document: preview.document }))
      setNodeId(''); setFrom(null)
      setNotice(`PGN verificato: ${preview.lineCount} linee. Le modifiche richiedono Salva modifiche.`)
    })
  }
  function saveDocument() {
    perform(() => {
      if (!previewCurrent) throw Error('Verifica prima il PGN modificato per aggiornare l’anteprima.')
      const next = change(saveRepertoireDocument(state, rep.id, { id: draft.id, pgn: draft.source, provenance: draft.provenance }))
      const savedDoc = active(next.repertoires.find(row => row.id === rep.id).documents)
        .find(doc => doc.id === draft.id || doc.pgn === draft.source)
      if (savedDoc) setDraft(current => ({ ...current, id: savedDoc.id, saved: savedDoc.pgn }))
    })
  }
  function selectNode(id) { setNodeId(id); setFrom(null); setSan('') }
  function play(move) {
    if (readOnly || !previewCurrent) return false
    try {
      const game = new Chess(fen), played = game.move(move)
      const existing = nextTreeNode(index, nodeId, played.san)
      if (existing) selectNode(existing.id)
      else {
        const document = addPgnLine(draft.document, entry?.path ?? [], [played.san], { preserveMainline: false })
        const next = nextTreeNode(indexPgnTree(document), nodeId, played.san)
        setDraft(current => ({ ...current, document, source: document.sourcePgn }))
        selectNode(next?.id ?? '')
      }
      setAudioEvent({ id: crypto.randomUUID(), san: played.san })
      setError(''); return true
    } catch { setError('Mossa illegale o variante non inseribile: la posizione e i rami salvati sono conservati.'); return false }
  }
  function drop({ sourceSquare, targetSquare }) {
    if (!targetSquare) return false
    return play({ from: sourceSquare, to: targetSquare, promotion })
  }
  function click({ square }) {
    if (!previewCurrent || readOnly) return
    if (from && square !== from && drop({ sourceSquare: from, targetSquare: square })) return
    const game = new Chess(fen)
    setFrom(game.get(square)?.color === game.turn() ? square : null)
  }
  function addLibrary() {
    perform(() => {
      let next = state
      for (const id of libraryIds) {
        const course = ALL_OPENING_JOURNEYS.find(row => row.id === id), game = new Chess()
        for (const move of course.moves) game.move(move)
        game.setHeader('Event', course.title)
        next = saveRepertoireDocument(next, rep.id, { pgn: game.pgn(), provenance: {
          kind: 'library', courseId: course.id, sourceRevision: courseRevision(course) } })
      }
      change(next); setLibraryIds([])
    })
  }
  function train(course, all = false) {
    if (mayLeave()) onTrain(course, { all, side: rep.side })
  }
  const pathIds = entry?.line.ids ?? index?.mainline.ids ?? []
  const ply = entry?.ply ?? 0
  useBoardNavigation({active:boardActive&&Boolean(draft),current:ply,last:pathIds.length,onNavigate:target=>selectNode(pathIds[target-1]??'')})
  const squareStyles = {}
  if (from && fen) {
    squareStyles[from] = { background: 'rgba(201,162,75,.7)' }
    for (const move of new Chess(fen).moves({ square: from, verbose: true }))
      squareStyles[move.to] = { background: 'radial-gradient(circle, rgba(40,50,35,.4) 24%, transparent 26%)' }
  }

  return <main className="opening-library personal-repertoires">
    <header className="opening-course-header"><div><p className="opening-eyebrow">PREPARAZIONE PERSONALE</p><h1>I miei repertori</h1>
      <p>Linee personali modificabili, separate dai corsi pubblicati e dall’archivio delle partite.</p></div>
      <button onClick={() => { if (mayLeave()) onBack() }}>Torna ai corsi</button></header>
    {readOnly && <p role="alert">L’archivio dei repertori non è leggibile o compatibile. I dati originali sono conservati; le modifiche sono disabilitate.</p>}
    {storageError && <p role="alert">{typeof storageError === 'string' ? storageError : 'Il browser non ha salvato i repertori. I dati restano in memoria: esporta i PGN prima di chiudere.'}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="personal-layout">
      <aside className="personal-sidebar" aria-label="Elenco repertori">
        <form onSubmit={create} className="personal-form"><h2>Nuovo repertorio</h2>
          <label>Nome del repertorio<input value={name} maxLength={120} required onChange={event => setName(event.target.value)} disabled={readOnly}/></label>
          <label>Colore di gioco<select value={side} onChange={event => setSide(event.target.value)} disabled={readOnly}><option value="w">Bianco</option><option value="b">Nero</option></select></label>
          <button type="submit" disabled={readOnly || !name.trim()}>Crea repertorio</button></form>
        <nav aria-label="Scegli repertorio">{reps.map(row => <button key={row.id} aria-pressed={row.id === selectedId}
          onClick={() => selectRep(row.id)}>{row.name} · {row.side === 'w' ? 'Bianco' : 'Nero'}</button>)}</nav>
        {!reps.length && <p>Nessun repertorio personale. Creane uno per aggiungere le tue linee.</p>}
      </aside>
      {rep && <section className="personal-content" aria-label="Repertorio selezionato">
        <h2>{rep.name}</h2>
        <p className="opening-small">Revisione {rep.revision} · {rep.side === 'w' ? 'Bianco' : 'Nero'} · {repCourses.length} linee allenabili</p>
        <form key={rep.id + rep.revision} className="personal-form personal-metadata" onSubmit={event => {
          event.preventDefault(); const values = new FormData(event.currentTarget)
          perform(() => change(updateRepertoire(state, rep.id, { name: values.get('name'), side: values.get('side') })))
        }}><label>Rinomina repertorio<input name="name" defaultValue={rep.name} maxLength={120} required disabled={readOnly}/></label>
          <label>Colore del repertorio<select name="side" defaultValue={rep.side} disabled={readOnly}><option value="w">Bianco</option><option value="b">Nero</option></select></label>
          <button disabled={readOnly}>Salva nome e colore</button>
        </form>
        <div className="personal-actions"><button disabled={!repCourses.length} className="opening-primary" onClick={() => train(repCourses[0], true)}>Allena tutte le linee</button>
          <button disabled={readOnly} onClick={() => {
            if (!mayLeave() || !window.confirm(`Eliminare il repertorio “${rep.name}”? Le revisioni e lo storico di allenamento saranno conservati.`)) return
            perform(() => { change(deleteRepertoire(state, rep.id)); setSelectedId(null); setDraft(null) })
          }}>Elimina repertorio</button></div>
        <section aria-label="Linee del repertorio"><h3>Le tue linee</h3>
          <p className="opening-small">Ogni percorso mantiene la propria identità. Modifiche ed eliminazioni conservano le revisioni e lo storico precedente.</p>
          {repCourses.map(course => <article className="personal-line" key={course.id} data-personal-course={course.id}>
            <span><strong>{course.title}</strong><br/><span className="opening-small">{course.moves.join(' ')} · Revisione {course.lineRevision}</span></span>
            <button onClick={() => train(course)}>Allena linea</button></article>)}
        </section>
        <section aria-label="Documenti del repertorio"><h3>Documenti e varianti</h3>
          {active(rep.documents).map((doc, i) => <article className="personal-line" key={doc.id}>
            <span>Documento {i + 1} · {doc.provenance.kind === 'library' ? 'Biblioteca' : doc.provenance.kind === 'pgn' ? 'PGN' : 'Scacchiera'} · Revisione {doc.revision}</span>
            <div className="personal-actions"><button onClick={() => openDocument(doc)}>Apri documento {i + 1}</button>
              <button onClick={() => downloadPgn(doc.pgn, `${rep.name}-${i + 1}`)}>Esporta PGN {i + 1}</button>
              <button disabled={readOnly} onClick={() => {
                if (!mayLeave() || !window.confirm('Eliminare questo documento e le sue linee? Lo storico e le revisioni saranno conservati.')) return
                perform(() => { change(deleteRepertoireDocument(state, rep.id, doc.id)); if (draft?.id === doc.id) setDraft(null) })
              }}>Elimina documento {i + 1}</button></div></article>)}
          <button disabled={readOnly} onClick={() => openDocument()}>Nuova linea dalla scacchiera</button>
        </section>
        <details className="personal-source"><summary>Aggiungi dalla biblioteca</summary>
          <p>Seleziona le varianti da copiare nel repertorio. I corsi pubblicati restano invariati; le linee già presenti non vengono duplicate.</p>
          <label>Cerca corsi<input type="search" value={libraryQuery} onChange={event => setLibraryQuery(event.target.value)}/></label>
          <fieldset disabled={readOnly}><legend>Varianti della biblioteca ({ALL_OPENING_JOURNEYS.length})</legend>
            <div className="personal-library-list">{visibleLibrary.map(course => <label key={course.id}>
              <input type="checkbox" checked={libraryIds.includes(course.id)} onChange={event => setLibraryIds(previous => event.target.checked ? [...previous, course.id] : previous.filter(id => id !== course.id))}/>
              <span>{course.title}</span></label>)}</div></fieldset>
          <button disabled={readOnly || !libraryIds.length} onClick={addLibrary}>Aggiungi varianti selezionate ({libraryIds.length})</button>
        </details>
        <details className="personal-source"><summary>Importa PGN</summary>
          <p>Testo o file PGN, con varianti RAV e commenti. L’anteprima usa il parser già presente; i costrutti non supportati vengono rifiutati.</p>
          <label>File PGN<input type="file" accept=".pgn,text/plain,application/x-chess-pgn" onChange={readFile} disabled={readOnly}/></label>
          <label>Testo PGN<textarea value={importText} onChange={event => setImportText(event.target.value)} rows={6} disabled={readOnly}/></label>
          <button disabled={readOnly || !importText.trim()} onClick={previewImport}>Verifica e mostra anteprima</button>
        </details>
        {draft && <section className="personal-editor" aria-label="Editor del repertorio">
          <h3>{draft.id ? 'Modifica documento' : 'Anteprima nuova linea'}</h3>
          <p role="status">{dirty ? 'Modifiche non salvate.' : storageError ? 'Documento in memoria: verifica il salvataggio locale.' : 'Documento salvato.'} {previewCurrent ? 'PGN verificato.' : 'Il testo è cambiato: verifica il PGN per aggiornare la scacchiera.'}</p>
          <p className="opening-small">Seleziona una mossa o torna all’inizio, poi gioca un’alternativa: gli altri rami vengono conservati. Per correggere o rimuovere mosse, modifica il PGN e verifica l’anteprima.</p>
          <div className="personal-editor-grid"><div>
            <OpeningBoard className="opening-board personal-board" data-fen={fen} positionKey={`${rep.id}:${draft.id}:${nodeId}:${fen}`}
              engine={engine} active={boardActive} audioControl={<MoveSound event={audioEvent} active={boardActive}/>} history={historyFromSan(draft.document.baseFen, entry ? entry.line.moves.slice(0, entry.ply) : [])} options={{ id: 'personal-repertoire-board', position: fen,
              boardOrientation: rep.side === 'b' ? 'black' : 'white', allowDragging: !readOnly && previewCurrent,
              onPieceDrop: drop, onSquareClick: click, squareStyles, allowDrawingArrows: false,
              animationDurationInMs: 120, lightSquareStyle: { backgroundColor: '#EDE6D6' }, darkSquareStyle: { backgroundColor: '#7C6A53' } }}/>
            <div className="opening-board-controls"><button aria-label="Posizione iniziale repertorio" onClick={() => selectNode('')}>Inizio</button>
              <button aria-label="Mossa precedente repertorio" disabled={!ply} onClick={() => selectNode(pathIds[ply - 2] ?? '')}>Indietro</button>
              <span>{ply} / {pathIds.length}</span><button aria-label="Mossa successiva repertorio" disabled={ply >= pathIds.length} onClick={() => selectNode(pathIds[ply])}>Avanti</button>
              <button aria-label="Ultima posizione repertorio" disabled={ply >= pathIds.length} onClick={() => selectNode(pathIds.at(-1) ?? '')}>Fine</button></div>
            <form className="personal-form personal-play" onSubmit={event => { event.preventDefault(); play(san) }}>
              <label>Mossa del repertorio<input value={san} onChange={event => setSan(event.target.value)} disabled={readOnly || !previewCurrent} placeholder="e4, Cf3 in SAN: Nf3"/></label>
              <button disabled={readOnly || !previewCurrent || !san.trim()}>Gioca mossa</button>
              <label>Promozione<select value={promotion} onChange={event => setPromotion(event.target.value)}><option value="q">Donna</option><option value="r">Torre</option><option value="b">Alfiere</option><option value="n">Cavallo</option></select></label>
            </form>
          </div><div className="personal-notation" aria-label="Notazione del repertorio">
            {index.mainline.nodes.length ? <NotationLine line={index.mainline} activeLineId={entry?.line.id ?? 'main'} activeNodeId={nodeId}
              entries={noEntries} onSelect={selectNode}/> : <p>Nessuna mossa: gioca sulla scacchiera o inserisci una SAN.</p>}
          </div></div>
          <details className="personal-source"><summary>Modifica PGN e annotazioni</summary>
            <label>PGN del documento<textarea value={draft.source} rows={10} disabled={readOnly} onChange={event => setDraft(current => ({ ...current, source: event.target.value }))}/></label>
            <button disabled={readOnly} onClick={previewText}>Verifica PGN modificato</button>
          </details>
          <div className="personal-actions"><button className="opening-primary" disabled={readOnly || !dirty || !previewCurrent} onClick={saveDocument}>Salva modifiche</button>
            <button disabled={!previewCurrent} onClick={() => downloadPgn(draft.source, rep.name)}>Esporta anteprima PGN</button>
            <button onClick={() => { if (mayLeave()) setDraft(null) }}>Chiudi editor</button></div>
        </section>}
      </section>}
    </div>
  </main>
}
