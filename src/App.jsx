import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { GameProvider, useGame } from './context/GameContext.jsx'
import Board from './components/Board.jsx'
import OpeningPanel from './components/OpeningPanel.jsx'
import EnginePanel from './components/EnginePanel.jsx'
import UndoButton from './components/UndoButton.jsx'
import BoardOrientationControls from './components/BoardOrientationControls.jsx'
import MoveNavigation from './components/MoveNavigation.jsx'
import MoveSound from './components/MoveSound.jsx'
import ChatPanel from './components/ChatPanel.jsx'
import AnalysisSummary from './components/AnalysisSummary.jsx'
import PositionEditor from './components/PositionEditor.jsx'
import PgnImportDialog from './components/PgnImportDialog.jsx'
import GameArchive from './components/GameArchive.jsx'
import ReviewPracticePanel from './components/ReviewPracticePanel.jsx'
import { buildPracticeCandidates, prepareLegacyPracticeEntries } from './lib/reviewPractice.js'
import { archiveAnalysisStatus, createGameArchive, describePgn } from './lib/gameArchive.js'
import { reclassifyAnalysisMoves } from './lib/reviewMoves.js'
import { setPieceAtFen } from './lib/positionEditor.js'
import { getKeyboardNavigationTarget, resolveAnalysisEntryForPosition } from './lib/analysisPresentation.js'
import { parsePgnDocument } from './lib/pgnDocument.js'
import { gameSide } from './lib/theoryExit.js'
import { useRepertoireWorkspace } from './lib/useRepertoireWorkspace.js'
import RepertoireComparison from './components/RepertoireComparison.jsx'
import { useAccount } from './lib/useAccount.js'
import AccountPage, { AccountNotice } from './study/AccountPage.jsx'
import { DIAGNOSTICS } from './lib/diagnostics.js'

const OpeningLibrary = lazy(() => import('./components/OpeningLibrary.jsx'))
const HomePage = lazy(() => import('./study/HomePage.jsx'))
const GamesPage = lazy(() => import('./study/GamesPage.jsx'))
const PlayPage = lazy(() => import('./study/PlayPage.jsx'))
const ProgressPage = lazy(() => import('./study/ProgressPage.jsx'))

const EngineGuide = lazy(() => import('./study/EngineGuide.jsx'))
// The editor implementation remains available for a future advanced entry point.
const EDITOR_AVAILABLE = false

function AppContent({ active = true, workspace, onTrainStudy, onLibraryEngine, gameRequest, onGameRequestHandled }) {
  const { fen, moveHistorySan, navigationHistorySan, analysisHistorySan, importPgn, resetGame, loadMoveSequence, exportPgn, isExploring, returnToGame, rapidNavigation, activeLineId, boardView } = useGame()
  const [comparisonOpen, setComparisonOpen] = useState(false)
  const [archiveSource, setArchiveSource] = useState(null)
  const headers = useMemo(() => { try { return describePgn(exportPgn()).headers } catch { return {} } }, [analysisHistorySan, archiveSource])
  const named = name => name && name !== '?' ? name : null
  const players = named(headers.White) && named(headers.Black) ? { white: headers.White, black: headers.Black } : null
  const comparisonPgn = comparisonOpen ? exportPgn() : null
  const comparisonDocument = useMemo(() => comparisonPgn?.trim() ? parsePgnDocument(comparisonPgn, { allowEmpty: true }) : null, [comparisonPgn])
  const comparisonArchiveId = comparisonDocument && archiveSource?.mainline === JSON.stringify([comparisonDocument.baseFen, comparisonDocument.moves]) ? archiveSource.id : null
  function navigateComparison(ply) {
    returnToGame()
    loadMoveSequence(analysisHistorySan.slice(0, ply))
    boardSection.current?.scrollIntoView({ block: 'start' })
    boardSection.current?.focus({ preventScroll: true })
  }
  const [opening, setOpening] = useState(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [evaluationHost, setEvaluationHost] = useState(null)
  const [engineData, setEngineData] = useState(null)
  const [pgnInput, setPgnInput] = useState('')
  const [pgnError, setPgnError] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [archiveRevision, setArchiveRevision] = useState(0)
  const pendingFileImport = useRef(false)
  const [gameNotice, setGameNotice] = useState('')
  const gameTools = useRef(null)
  const leavePracticeDialog = useRef(null)
  const boardSection = useRef(null)
  const reviewSection = useRef(null)
  const [analysisEntries, setAnalysisEntries] = useState([])
  const [archiveEntries, setArchiveEntries] = useState([])
  const [editorPiece, setEditorPiece] = useState(null)
  const [positionDraft, setPositionDraft] = useState(fen)
  const [gameGeneration, setGameGeneration] = useState(0)
  const [savedAnalysis, setSavedAnalysis] = useState(null)
  const [legacyPracticeEntries, setLegacyPracticeEntries] = useState([])
  const [practice, setPractice] = useState(null)
  const [practiceEngine, setPracticeEngine] = useState(null)
  const [boardSound, setBoardSound] = useState(null)
  const playedBoardMove = useCallback(san => setBoardSound({ id: crypto.randomUUID(), san }), [])
  const [practiceSide, setPracticeSide] = useState('w')
  const [practiceMessage, setPracticeMessage] = useState('')
  const [practiceLaunching, setPracticeLaunching] = useState(false)
  const practiceLaunchRef = useRef(0)
  const closePractice = useCallback(() => {
    practiceLaunchRef.current++
    setPractice(null)
    setPracticeLaunching(false)
  }, [])
  useEffect(() => { closePractice() }, [active, navigationHistorySan, gameGeneration, closePractice])
  useEffect(() => {
    if (!active) { setImportOpen(false); leavePracticeDialog.current?.close() }
  }, [active])
  const practiceEntries = analysisEntries.length ? analysisEntries : archiveEntries.length ? archiveEntries : legacyPracticeEntries
  const startPractice = async ({ ply = null, side = practiceSide } = {}) => {
    const token = ++practiceLaunchRef.current
    setPracticeLaunching(true)
    setPracticeMessage('')
    try {
      const candidates = await buildPracticeCandidates({ pgn: exportPgn(), entries: practiceEntries, side, ply })
      if (token !== practiceLaunchRef.current) return
      if (!candidates.length) setPracticeMessage(practiceEntries.length < navigationHistorySan.length
        ? 'Analisi ancora incompleta: nessun errore ripassabile disponibile per questo colore.'
        : 'Nessun errore ripassabile per questo colore nell’analisi disponibile.')
      else setPractice({ token, candidates })
    } catch (error) {
      if (token === practiceLaunchRef.current) setPracticeMessage(`Ripasso non disponibile: ${error.message}`)
    } finally {
      if (token === practiceLaunchRef.current) setPracticeLaunching(false)
    }
  }
  const [toolsOpen, setToolsOpen] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const editing = EDITOR_AVAILABLE && toolsOpen && editorOpen

  useEffect(() => {
    if (editing) setPositionDraft(fen)
  }, [fen, editing])

  useEffect(() => {
    if (!active || practice) return
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || boardSection.current?.querySelector('[data-dragging="true"]')) return
      const target = event.target
      if (target instanceof HTMLElement && (
        target.isContentEditable || target.closest('dialog[open]') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      )) return

      const nextMoves = getKeyboardNavigationTarget(event.key, moveHistorySan.length, navigationHistorySan)
      if (!nextMoves) return
      event.preventDefault()
      loadMoveSequence(nextMoves, { rapid: event.repeat })
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [active, practice, loadMoveSequence, moveHistorySan.length, navigationHistorySan])

  const handleEditorSquare = (square, piece = editorPiece) => {
    try {
      setPositionDraft(setPieceAtFen(positionDraft, square, piece))
    } catch (error) {
      setPgnError(error.message)
    }
  }

  const handleImportPgn = async (fromFile = false) => {
    setImporting(true)
    try {
      if (fromFile) {
        const archive = createGameArchive()
        try {
          const result = await archive.save({ pgn: pgnInput })
          handleOpenArchive(result.record)
          setArchiveRevision(value => value + 1)
          setGameNotice(result.duplicate ? 'Partita già presente, aperta.' : 'PGN importato e salvato.')
          finishImport()
        } finally { await archive.close() }
        return
      }
      const ok = importPgn(pgnInput)
      if (!ok) {
        setPgnError('PGN vuoto o non valido.')
        return
      }
      closePractice()
      setPgnError('')
      setGameNotice('Partita importata.')
      setAnalysisEntries([])
      setArchiveEntries([])
      setEngineData(null)
      setSavedAnalysis(null)
      setArchiveSource(null)
      setLegacyPracticeEntries([])
      finishImport()
    } catch (error) {
      setPgnError(`PGN non valido o importazione non disponibile: ${error.message}`)
    } finally { setImporting(false) }
  }

  const handleResetGame = () => {
    setArchiveSource(null)
    closePractice()
    resetGame()
    setPgnError('')
    setGameNotice('Scacchiera pronta per una nuova partita. Le partite salvate sono al sicuro.')
    setAnalysisEntries([])
    setArchiveEntries([])
    setEngineData(null)
    setSavedAnalysis(null)
    setLegacyPracticeEntries([])
  }

  const handleOpenArchive = record => {
    const document = describePgn(record.pgn)
    const entries = archiveAnalysisStatus(record) === 'current' ? reclassifyAnalysisMoves(record.analysisEntries) : []
    const legacyEntries = entries.length ? entries : prepareLegacyPracticeEntries(record.analysisEntries ?? [])
    if (!importPgn(record.pgn)) throw new Error('PGN salvato non valido.')
    setArchiveSource({ id: record.id, mainline: JSON.stringify([document.baseFen, document.moves]) })
    closePractice()
    setPracticeSide(gameSide(document.headers, boardView.playerName) ?? practiceSide)
    setSavedAnalysis(entries.length ? { entries, moves: document.moves, baseFen: document.baseFen } : null)
    setAnalysisEntries(entries)
    setArchiveEntries(entries)
    // Old scores only select candidates; practice still requires fresh engine evidence.
    setLegacyPracticeEntries(legacyEntries)
    setEngineData(null)
    setGameNotice('Partita aperta dall’archivio.')
    setPgnInput(record.pgn)
    setPgnError('')
    setGameGeneration(value => value + 1)
  }

  // A game or the PGN window requested from another section.
  useEffect(() => {
    if (!gameRequest || !active) return
    onGameRequestHandled()
    setArchiveRevision(value => value + 1)
    if (gameRequest.paste) { setImportOpen(true); return }
    const archive = createGameArchive()
    archive.get(gameRequest.recordId).then(record => {
      if (!record) throw Error('Partita non più presente nell’archivio.')
      handleOpenArchive(record)
    }).catch(error => setGameNotice(`Partita non aperta: ${error.message}`)).finally(() => archive.close())
  }, [gameRequest, active])

  const savedWork = useRef(null)
  const saveGame = async (entries = archiveEntries) => {
    const archive = createGameArchive()
    try {
      const { record } = await archive.save({ pgn: exportPgn(), analysisEntries: entries })
      const document = describePgn(record.pgn)
      savedWork.current = entries
      setArchiveSource({ id: record.id, mainline: JSON.stringify([document.baseFen, document.moves]) })
      setGameNotice('Partita salvata in Le mie partite.')
    } catch (error) { setGameNotice(`Partita non salvata: ${error.message}`) } finally { await archive.close() }
  }
  // A finished analysis is kept with its game, without a button to remember.
  useEffect(() => {
    if (DIAGNOSTICS || isExploring || !archiveEntries.length || archiveEntries.length !== analysisHistorySan.length
      || archiveEntries === savedWork.current || archiveEntries === savedAnalysis?.entries) return
    const timer = setTimeout(() => { void saveGame(archiveEntries) }, 600)
    return () => clearTimeout(timer)
  }, [archiveEntries, analysisHistorySan, isExploring, savedAnalysis])

  const goTo = ref => {
    const target = ref === reviewSection ? ref.current?.querySelector('.selected-move') ?? ref.current : ref.current
    target?.scrollIntoView({ block: 'start' })
    target?.focus({ preventScroll: true })
  }
  const finishImport = () => {
    setImportOpen(false)
    requestAnimationFrame(() => {
      boardSection.current?.scrollIntoView({ block: 'start' })
      boardSection.current?.focus({ preventScroll: true })
    })
  }
  const importAction = <footer className="analysis-actions">
    <button type="button" onClick={() => setImportOpen(true)}>Importa partita</button>
  </footer>
  const heading = <header className="workspace-heading">
        <div><h1>Analisi partita</h1>
          {players ? <p className="game-players">{players.white} – {players.black}{/\d/.test(headers.Result ?? '') && <span>{headers.Result.replace('1/2-1/2', '½-½')}</span>}</p>
            : <p className="notice">{analysisHistorySan.length ? 'Scorri le mosse o avvia l’analisi.' : 'Importa una partita, oppure muovi i pezzi.'}</p>}</div>
        {!DIAGNOSTICS && !practice && <div className="heading-actions">
          <button type="button" onClick={() => setImportOpen(true)}>Importa partita</button>
          {analysisHistorySan.length > 0 && <><button type="button" onClick={() => saveGame()}>Salva</button>
            <button type="button" onClick={handleResetGame}>Nuova</button></>}
        </div>}
      </header>
  return (
    <main className="app-shell analysis-shell">
      <PgnImportDialog open={importOpen} draft={pgnInput} error={pgnError} busy={importing}
        onDraftChange={value => { setPgnInput(value); setPgnError('') }}
        onClose={() => setImportOpen(false)} onImport={fromFile => {
          if (practice) { pendingFileImport.current = fromFile; leavePracticeDialog.current.showModal() }
          else void handleImportPgn(fromFile)
        }} />
      <dialog ref={leavePracticeDialog} className="promotion-dialog" aria-labelledby="leave-practice-title">
        <h2 id="leave-practice-title">Aprire un’altra partita?</h2>
        <p>I progressi già salvati non verranno eliminati. Il tentativo corrente e il testo non inviato verranno lasciati.</p>
        <button type="button" autoFocus onClick={() => leavePracticeDialog.current.close()}>Continua la pratica</button>
        <button type="button" onClick={() => { leavePracticeDialog.current.close(); void handleImportPgn(pendingFileImport.current) }}>Conferma importazione</button>
      </dialog>
      {practice && heading}
      <div className="workspace-panel">
        <div hidden={Boolean(practice)}>
          <nav className="mobile-workspace-nav" aria-label="Scorciatoie analisi">
            <button type="button" onClick={() => goTo(boardSection)}>Vai alla scacchiera</button>
            <button type="button" onClick={() => goTo(reviewSection)}>Vai alla spiegazione</button>
          </nav>
          <div className="workspace-grid">
            {heading}
            <section className="panel board-column" aria-label="Posizione e navigazione" ref={boardSection} tabIndex={-1}>
              <Board editorPiece={editing ? editorPiece : null} displayFen={editing ? positionDraft : fen} active={active} onPlayedMove={playedBoardMove}
                onEditorSquare={handleEditorSquare} analysisEntries={analysisEntries} engineData={engineData}
                evaluationSlot={<div className="board-evaluation" ref={setEvaluationHost} />} />
              <MoveNavigation />
              {isExploring && <div className="exploration-notice" role="status">
                <p>{activeLineId === 'draft' ? 'Stai provando una continuazione: la partita originale resta invariata.' : 'Variante salvata nella partita. Salva anche nell’archivio prima di chiudere. La partita giocata resta invariata.'}</p>
                <button type="button" onClick={returnToGame}>Torna alla partita</button>
              </div>}
            </section>
            <section className="panel review-column" aria-label="Analisi e spiegazioni" ref={reviewSection} tabIndex={-1}>
              <details className="engine-workspace" open={!DIAGNOSTICS}>
                <summary>Analisi con Stockfish</summary>
                <EnginePanel key={gameGeneration} savedAnalysis={savedAnalysis} onEngineData={setEngineData}
                  onAnalysisData={setAnalysisEntries} onAnalysisArchiveData={setArchiveEntries}
                  practiceActive={Boolean(practice)} onPracticeEngine={setPracticeEngine} evaluationHost={evaluationHost}
                  libraryActive={!active} onLibraryEngine={onLibraryEngine} />
              </details>
              {!DIAGNOSTICS && gameNotice && <p className="game-notice" role="status">{gameNotice}</p>}
              <AnalysisSummary entries={analysisEntries} onPractice={startPractice} players={players} />
              <section className="practice-workspace" aria-label="Ripasso della partita">
                <div className="controls-row practice-launcher">
                  <label>Il mio colore <select aria-label="Il mio colore" value={practiceSide} onChange={e => setPracticeSide(e.target.value)}>
                    <option value="w">Bianco</option><option value="b">Nero</option>
                  </select></label>
                  <button disabled={isExploring || practiceLaunching || !practiceEntries.length} onClick={() => startPractice()}>Ripassa i miei errori</button>
                </div>
                <p className="notice">Rigiochi fino a cinque posizioni in cui hai sbagliato.</p>
                {practiceMessage && <p role="status">{practiceMessage}</p>}
              </section>
              <button type="button" disabled={!analysisHistorySan.length} aria-expanded={comparisonOpen}
                onClick={() => setComparisonOpen(open => !open)}>Confronta con il repertorio</button>
              {comparisonOpen && comparisonDocument && <RepertoireComparison document={comparisonDocument}
                archiveId={comparisonArchiveId} workspace={workspace} onNavigate={navigateComparison} onTrain={onTrainStudy} />}
              <details className="board-settings"><summary>Vista e suoni</summary>
                <BoardOrientationControls />
                <MoveSound event={boardSound} active={active} rapid={rapidNavigation} editing={editing} />
              </details>
              {DIAGNOSTICS && !practice && importAction}
            </section>
          </div>
        </div>
        {practice && <ReviewPracticePanel key={practice.token} candidates={practice.candidates}
          engine={practiceEngine} onClose={closePractice} />}
        <div hidden={Boolean(practice)}>
          {DIAGNOSTICS && gameNotice && <p className="game-notice" role="status">{gameNotice}</p>}
          {DIAGNOSTICS && <details className="tools-menu panel" open={toolsOpen} onToggle={event => {
            if (event.target === event.currentTarget) setToolsOpen(event.currentTarget.open)
          }}>
            <summary>Strumenti</summary>
            <details className="tools-section tools-game" ref={gameTools}>
              <summary>Partita e analisi</summary>
              <div className="game-tools-grid">
                <div>
                  <div className="controls-row"><UndoButton /><button type="button" onClick={handleResetGame}>Reset partita</button></div>
                  <p className="notice">Reset partita azzera la partita e l’analisi attive. Conserva la bozza PGN e l’archivio.</p>
                </div>
                <GameArchive getPgn={exportPgn} analysisEntries={archiveEntries} onOpen={handleOpenArchive} revision={archiveRevision} />
              </div>
            </details>
            <details hidden={!EDITOR_AVAILABLE} className="tools-section tools-editor" onToggle={event => {
              if (event.target === event.currentTarget) setEditorOpen(event.currentTarget.open)
            }}>
              <summary>Editor scacchiera</summary>
              <PositionEditor draft={positionDraft} onDraftChange={setPositionDraft}
                selectedPiece={editorPiece} onPieceSelect={setEditorPiece} />
            </details>
            <details className="tools-section tools-chat" onToggle={event => {
              if (event.target === event.currentTarget) setChatOpen(event.currentTarget.open)
            }}><summary>Chatbot</summary>
              {chatOpen && <details><summary>Contesto di apertura per la chat</summary><OpeningPanel onOpeningData={setOpening} /></details>}
              <ChatPanel opening={opening} engineData={engineData}
                analysisEntry={resolveAnalysisEntryForPosition(fen, moveHistorySan, analysisEntries)} />
            </details>
          </details>}
        </div>
      </div>
      {practice && importAction}
    </main>
  )
}

// Each section has its own address, so the browser's back button works.
const SECTIONS = { oggi: 'home', aperture: 'openings', partite: 'games', partita: 'analysis', allenamento: 'play', progressi: 'progress', motore: 'engine', account: 'account' }
const currentSection = () => SECTIONS[window.location.hash.slice(1)] ?? 'home'
const NAVIGATION = [
  { hash: 'oggi', label: 'Oggi', icon: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z' },
  { hash: 'aperture', label: 'Aperture', icon: 'M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-1H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-1h6z' },
  { hash: 'partite', label: 'Le mie partite', short: 'Partite', icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5' },
  { hash: 'partita', label: 'Analisi', sub: true },
  { hash: 'allenamento', label: 'Allenamento', short: 'Allenati', icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z' },
  { hash: 'progressi', label: 'Progressi', icon: 'M5 20v-7M12 20V5M19 20v-11' },
]

export default function App() {
  const workspace = useRepertoireWorkspace()
  const account = useAccount()
  const [libraryEngine, setLibraryEngine] = useState(null)
  const [trainingRequest, setTrainingRequest] = useState(null)
  const [gameRequest, setGameRequest] = useState(null)
  const [section, setSection] = useState(currentSection)
  const [visited, setVisited] = useState(() => new Set([section]))
  const show = next => { setSection(next); setVisited(previous => previous.has(next) ? previous : new Set([...previous, next])) }
  useEffect(() => {
    const navigate = () => { show(currentSection()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const go = hash => { show(SECTIONS[hash]); window.location.hash = `#${hash}` }
  const train = request => { setTrainingRequest({ id: crypto.randomUUID(), origin: window.location.hash.slice(1) || 'oggi', ...request }); go('aperture') }
  const openGame = id => { setGameRequest({ id: crypto.randomUUID(), recordId: id }); go('partita') }
  const study = { workspace, onTrain: train, onGo: go, onOpenGame: openGame }
  return (
    <GameProvider>
      <nav className="app-navigation" aria-label="Sezioni dell’app">
        <span className="app-brand">ChessProfessor</span>
        {NAVIGATION.map(item => <a key={item.hash} href={`#${item.hash}`} className={item.sub ? 'app-navigation-sub' : undefined}
          aria-label={item.label} aria-current={section === SECTIONS[item.hash] ? 'page' : undefined}
          data-parent={item.hash === 'partite' && section === 'analysis' ? '' : undefined}>
          {item.icon && <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon} /></svg>}
          <span className="app-navigation-long">{item.label}</span><span className="app-navigation-short">{item.short ?? item.label}</span></a>)}
        {account.enabled && <a className="app-navigation-account" href="#account" aria-label="Account" aria-current={section === 'account' ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 20c0-4 3.5-6 8-6s8 2 8 6" /></svg>
          <span className="app-navigation-long">{account.user ? 'Account' : 'Accedi'}</span><span className="app-navigation-short">Account</span></a>}
        <a className="app-navigation-help" href="#motore" aria-current={section === 'engine' ? 'page' : undefined}>Come funziona l’analisi</a>
      </nav>
      <div className="app-content">
      {account.enabled && <AccountNotice account={account} />}
      {!workspace.readOnly && workspace.repertoireError && <p className="notice" role="alert">
        Repertori non salvati: le modifiche sono solo in memoria.{' '}
        <button type="button" onClick={() => workspace.saveRepertoires(workspace.repertoires)}>Riprova salvataggio dei repertori</button>
      </p>}
      {!workspace.studyReadOnly && workspace.studyError && <p className="notice" role="alert">
        Allenamenti non salvati: le modifiche sono solo in memoria.{' '}
        <button type="button" onClick={() => workspace.saveStudy(workspace.study)}>Riprova salvataggio degli allenamenti</button>
      </p>}
      <div hidden={section !== 'analysis'}><AppContent active={section === 'analysis'} workspace={workspace} onLibraryEngine={setLibraryEngine}
        gameRequest={gameRequest} onGameRequestHandled={() => setGameRequest(null)} onTrainStudy={course => train({ courseId: course.id })} /></div>
      {visited.has('openings') && <div hidden={section !== 'openings'}><Suspense fallback={<p className="notice">Caricamento biblioteca…</p>}>
        <OpeningLibrary workspace={workspace} engine={libraryEngine} active={section === 'openings'} trainingRequest={trainingRequest} onTrainingHandled={success => {
          const origin = trainingRequest?.origin ?? 'partita'
          setTrainingRequest(null)
          if (!success) go(origin)
        }} /></Suspense></div>}
      {/* The game against Stockfish survives a visit to another section. */}
      {visited.has('play') && <div hidden={section !== 'play'}><Suspense fallback={<p className="notice">Caricamento…</p>}>
        <PlayPage {...study} engine={libraryEngine} active={section === 'play'} /></Suspense></div>}
      <Suspense fallback={<p className="notice">Caricamento…</p>}>
        {section === 'home' && <HomePage {...study} onOpenFamily={train} />}
        {section === 'games' && <GamesPage {...study} signedIn={Boolean(account.user)} onPastePgn={() => { setGameRequest({ id: crypto.randomUUID(), paste: true }); go('partita') }} />}
        {section === 'progress' && <ProgressPage {...study} />}
        {section === 'engine' && <EngineGuide onGo={go} />}
        {section === 'account' && account.enabled && <AccountPage account={account} />}
      </Suspense>
      </div>
    </GameProvider>
  )
}
