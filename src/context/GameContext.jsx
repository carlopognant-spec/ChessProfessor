import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { parseAndValidateFen } from '../lib/positionEditor.js'
import { replayGame } from '../lib/gameNavigation.js'
import { detectPlayerOrientation, readBoardView, saveBoardView } from '../lib/boardOrientation.js'
import { addPgnLine, parsePgnDocument } from '../lib/pgnDocument.js'
import { emptyPgnDocument, indexPgnTree, nextTreeNode, nodeId } from '../lib/pgnTreeNavigation.js'

const GameContext = createContext(null)

const sameMoves = (a, b) => a.length === b.length && a.every((san, i) => san === b[i])

export function GameProvider({ children }) {
  const documentRef = useRef(null)
  if (!documentRef.current) documentRef.current = emptyPgnDocument()
  const [treeIndex, setTreeIndex] = useState(() => indexPgnTree(documentRef.current))
  const indexRef = useRef(treeIndex)
  const routeRef = useRef(treeIndex.mainline)
  const plyRef = useRef(0)
  const lockedMainlineRef = useRef(false)
  const draftRef = useRef(null)
  const [draft, setDraft] = useState(null)
  const [variantError, setVariantError] = useState('')
  const [activeLineId, setActiveLineId] = useState('main')
  const [activeNodeId, setActiveNodeId] = useState(null)
  const lastNavigationRef = useRef(0)
  const rapidTimerRef = useRef(null)
  useEffect(() => () => clearTimeout(rapidTimerRef.current), [])
  const [rapidNavigation, setRapidNavigation] = useState(false)
  const [isExploring, setIsExploring] = useState(false)
  const [analysisHistorySan, setAnalysisHistorySan] = useState([])
  const [fen, setFen] = useState(documentRef.current.baseFen)
  const [moveHistorySan, setMoveHistorySan] = useState([])
  const [navigationHistorySan, setNavigationHistorySan] = useState([])
  const [undoStack, setUndoStack] = useState([])
  const [boardView, setBoardView] = useState(readBoardView)
  const [boardViewError, setBoardViewError] = useState('')
  const updateBoardView = useCallback(patch => {
    const next = { ...boardView, ...patch }
    setBoardView(next)
    setBoardViewError(saveBoardView(next) ? '' : 'Il browser non permette di salvare la preferenza. La vista resta utilizzabile.')
  }, [boardView])
  const detectedOrientation = detectPlayerOrientation(documentRef.current.headers, boardView.playerName)
  const boardOrientation = boardView.mode === 'auto' ? detectedOrientation ?? 'white' : boardView.mode

  const installDocument = useCallback((document, index = indexPgnTree(document)) => {
    documentRef.current = document
    indexRef.current = index
    setTreeIndex(index)
    // Branch-only edits must not restart analysis of an unchanged mainline.
    setAnalysisHistorySan(previous => sameMoves(previous, document.moves) ? previous : document.moves)
    return index
  }, [])

  const showPosition = useCallback((route, ply, { rapid = false, navigation = true } = {}) => {
    const now = performance.now()
    clearTimeout(rapidTimerRef.current)
    setRapidNavigation(navigation && (rapid || now - lastNavigationRef.current < 160))
    lastNavigationRef.current = now
    if (navigation) rapidTimerRef.current = setTimeout(() => setRapidNavigation(false), 180)
    routeRef.current = route
    plyRef.current = ply
    setNavigationHistorySan(route.moves)
    setMoveHistorySan(route.moves.slice(0, ply))
    setFen(route.fens[ply])
    setActiveLineId(route.id)
    setActiveNodeId(route.ids[ply - 1] ?? null)
    setIsExploring(route.id !== 'main')
    setVariantError('')
  }, [])

  const selectTreeNode = useCallback(id => {
    const entry = indexRef.current.nodes.get(id)
    if (entry) { showPosition(entry.line, entry.ply); setUndoStack([]) }
  }, [showPosition])

  const selectDraft = useCallback(() => {
    if (draftRef.current) showPosition(draftRef.current.route, draftRef.current.route.moves.length)
  }, [showPosition])

  const applyMove = useCallback((sanOrMoveObj, fromChat = false) => {
    try {
      const route = routeRef.current, ply = plyRef.current
      const prefix = route.moves.slice(0, ply)
      const next = replayGame(documentRef.current.baseFen, prefix)
      if (next.isGameOver()) return false
      const snapshot = fromChat ? { document: documentRef.current, route, ply,
        draft: draftRef.current, locked: lockedMainlineRef.current } : null
      const move = next.move(sanOrMoveObj)
      if (!move) return false
      const existing = nextTreeNode(indexRef.current, route.ids[ply - 1], move.san)
      if (route.moves[ply] === move.san) {
        showPosition(route, ply + 1, { navigation: false })
      } else if (existing && (ply === 0 || route.ids[ply - 1])) {
        showPosition(existing.line, existing.ply, { navigation: false })
      } else if (!lockedMainlineRef.current && route.id === 'main' && ply === route.moves.length) {
        const parentPath = indexRef.current.nodes.get(route.ids[ply - 1])?.path ?? []
        const document = addPgnLine(documentRef.current, parentPath, [move.san], { preserveMainline: false })
        const index = installDocument(document)
        showPosition(index.mainline, document.moves.length, { navigation: false })
      } else {
        const continuingDraft = route.id === 'draft' && ply >= draftRef.current.anchorPly
        const anchorPly = continuingDraft ? draftRef.current.anchorPly : ply
        const anchorPath = continuingDraft ? draftRef.current.anchorPath
          : indexRef.current.nodes.get(route.ids[ply - 1])?.path ?? []
        const nextRoute = { id: 'draft', moves: [...prefix, move.san],
          fens: [...route.fens.slice(0, ply + 1), next.fen()],
          ids: [...route.ids.slice(0, ply), null] }
        const nextDraft = { anchorPly, anchorPath, route: nextRoute }
        lockedMainlineRef.current = true
        draftRef.current = nextDraft; setDraft(nextDraft)
        showPosition(nextRoute, ply + 1, { navigation: false })
      }
      if (fromChat) setUndoStack(stack => [...stack, snapshot])
      else setUndoStack([])
      return true
    } catch (error) { setVariantError(error.message); return false }
  }, [installDocument, showPosition])

  const applyMoveFromChat = useCallback(san => applyMove(san, true), [applyMove])

  const resetToDocument = useCallback((document, locked) => {
    const index = installDocument(document)
    lockedMainlineRef.current = locked
    draftRef.current = null; setDraft(null)
    showPosition(index.mainline, document.moves.length, { navigation: false })
    setUndoStack([])
  }, [installDocument, showPosition])

  const resetGame = useCallback(() => resetToDocument(emptyPgnDocument(), false), [resetToDocument])
  const loadFen = useCallback(nextFen => {
    const validated = parseAndValidateFen(nextFen)
    resetToDocument(emptyPgnDocument(validated.fen), false)
  }, [resetToDocument])

  const loadMoveSequence = useCallback((moves = [], options = {}) => {
    const route = routeRef.current
    if (moves.every((san, i) => route.moves[i] === san) && moves.length <= route.moves.length) {
      if (moves.length !== plyRef.current) showPosition(route, moves.length, options)
      return
    }
    const entry = indexRef.current.byHistory.get(JSON.stringify(moves))
    if (entry) showPosition(entry.line, entry.ply, options)
  }, [showPosition])

  const importPgn = useCallback(pgn => {
    const document = parsePgnDocument(pgn)
    resetToDocument(document, true)
    return true
  }, [resetToDocument])
  const exportPgn = useCallback(() => documentRef.current.sourcePgn, [])
  const returnToGame = useCallback(() => {
    const line = indexRef.current.mainline
    showPosition(line, line.moves.length, { navigation: false })
    setUndoStack([])
  }, [showPosition])

  const saveDraft = useCallback(() => {
    const pending = draftRef.current
    if (!pending) return
    try {
      const document = addPgnLine(documentRef.current, pending.anchorPath, pending.route.moves.slice(pending.anchorPly))
      if (!sameMoves(document.moves, documentRef.current.moves)) throw new Error('Salvataggio annullato: la mainline originale deve restare invariata.')
      const index = indexPgnTree(document)
      const entry = index.byHistory.get(JSON.stringify(pending.route.moves))
      if (!entry) throw new Error('Variante salvata non selezionabile.')
      installDocument(document, index)
      const ply = routeRef.current.id === 'draft' ? plyRef.current : entry.ply
      draftRef.current = null; setDraft(null)
      showPosition(entry.line, ply, { navigation: false })
      setUndoStack([])
    } catch (error) { setVariantError(error.message) }
  }, [installDocument, showPosition])

  const discardDraft = useCallback(() => {
    const pending = draftRef.current
    if (!pending) return
    if (routeRef.current.id === 'draft') {
      const anchor = indexRef.current.nodes.get(nodeId(pending.anchorPath))
      showPosition(anchor?.line ?? indexRef.current.mainline, pending.anchorPly, { navigation: false })
    }
    draftRef.current = null; setDraft(null); setVariantError(''); setUndoStack([])
  }, [showPosition])

  const undo = useCallback(() => {
    const last = undoStack.at(-1)
    if (!last) return
    if (documentRef.current !== last.document) installDocument(last.document)
    lockedMainlineRef.current = last.locked
    draftRef.current = last.draft; setDraft(last.draft)
    showPosition(last.route, last.ply, { navigation: false })
    setUndoStack(stack => stack.slice(0, -1))
  }, [undoStack, installDocument, showPosition])

  const analysisPositionKey = JSON.stringify([documentRef.current.baseFen, activeLineId, activeNodeId, fen])
  const value = useMemo(() => ({
    analysisHistorySan, isExploring, rapidNavigation, returnToGame, boardView, boardOrientation,
    updateBoardView, boardViewError, fen, moveHistorySan, navigationHistorySan,
    baseFen: documentRef.current.baseFen, exportPgn, applyMove, applyMoveFromChat, undo,
    resetGame, importPgn, loadFen, loadMoveSequence, canUndo: undoStack.length > 0,
    treeIndex, activeLineId, activeNodeId, analysisPositionKey, selectTreeNode, draft, selectDraft, saveDraft, discardDraft, variantError,
  }), [analysisHistorySan, isExploring, rapidNavigation, returnToGame, boardView, boardOrientation,
    updateBoardView, boardViewError, fen, moveHistorySan, navigationHistorySan, exportPgn, applyMove,
    applyMoveFromChat, undo, resetGame, importPgn, loadFen, loadMoveSequence, undoStack, treeIndex,
    activeLineId, activeNodeId, analysisPositionKey, selectTreeNode, draft, selectDraft, saveDraft, discardDraft, variantError])

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame va usato dentro <GameProvider>')
  return ctx
}
