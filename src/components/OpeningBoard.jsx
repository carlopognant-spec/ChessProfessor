import { useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import EvaluationBar from './EvaluationBar.jsx'
import { historyKey } from '../lib/analysisHistory.js'
import { normalizeEvalToWhite } from '../lib/evaluation.js'
import BoardAnnotations, { useBoardAnnotations } from './BoardAnnotations.jsx'
import MoveClassificationBadge from './MoveClassificationBadge.jsx'
import '../opening-board.css'

export default function OpeningBoard({ options, positionKey, navigation, progress, engine, history, active = true, evaluate = true, moveFeedback, audioControl, ...boardProps }) {
  const annotations = useBoardAnnotations(positionKey, active)
  const boardElement = useRef(null)
  const [evaluated, setEvaluated] = useState(null)
  const [evaluationNote, setEvaluationNote] = useState('')
  const requestKey = `${options.position}:${historyKey(history)}`
  useEffect(() => {
    setEvaluated(null); setEvaluationNote('')
    if (!active || !history) return
    const controller = new AbortController()
    const show = data => {
      if (controller.signal.aborted || data?.fen !== options.position || historyKey(data.history) !== historyKey(history)) return
      const side = options.position.split(' ')[1] === 'b' ? 'black' : 'white'
      setEvaluated({ key: requestKey, data: { ...data,
        evalCp: normalizeEvalToWhite(data.evalCp, side), mate: normalizeEvalToWhite(data.mate, side) } })
      setEvaluationNote('')
    }
    const cached = engine?.cached(options.position, history)
    if (cached) { show(cached); return () => controller.abort() }
    if (!evaluate) return () => controller.abort()
    if (!engine?.ready) { setEvaluationNote(engine?.error ? `Valutazione non disponibile: ${engine.error}` : engine?.loading ? 'Caricamento del motore…' : 'Valutazione non disponibile.'); return }
    setEvaluationNote('Valutazione della posizione in corso…')
    const timer = setTimeout(() => {
      engine.analyze(options.position, history, controller.signal).then(show).catch(error => {
        if (!controller.signal.aborted) setEvaluationNote(error.name === 'AbortError' ? '' : 'Valutazione non disponibile.')
      })
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [engine, active, requestKey, evaluate])
  const squareStyles = { ...options.squareStyles }
  for (const [square, style] of Object.entries(annotations.squareStyles)) squareStyles[square] = { ...squareStyles[square], ...style }
  const data = active && evaluated?.key === requestKey ? evaluated.data : null
  const orientation = options.boardOrientation ?? 'white'
  return <div className="opening-board-panel">
    <div className="opening-board-row">
      <div className="board-evaluation"><EvaluationBar data={data} fen={options.position} orientation={orientation} /></div>
      <div {...boardProps} ref={boardElement} data-manual-squares={annotations.squares.join(',')}
        data-manual-arrows={annotations.arrows.map(arrow => `${arrow.startSquare}-${arrow.endSquare}`).join(',')}>
        <Chessboard options={{ ...options, ...annotations.options, squareStyles, arrows: [...(options.arrows ?? []), ...annotations.arrows],
          onSquareClick: args => { annotations.clear(); options.onSquareClick?.(args) },
          onPieceDrag: () => boardElement.current?.setAttribute('data-dragging','true'),
          onPieceDragCancel: () => boardElement.current?.removeAttribute('data-dragging'),
          onPieceDrop: args => { boardElement.current?.removeAttribute('data-dragging');return options.onPieceDrop?.(args)??false },
        }} />
        {moveFeedback?.fen === options.position && <MoveClassificationBadge
          entry={{ playedMove: moveFeedback.san, classification: moveFeedback.kind }} move={{ to: moveFeedback.to }} orientation={orientation}
          appearance={moveFeedback.kind === 'accepted' ? { color: '#81b64c', icon: 'check' } : { color: '#df5148', icon: 'cross' }}
          label={moveFeedback.kind === 'accepted' ? `${moveFeedback.san}: mossa accettata` : `${moveFeedback.san}: fuori percorso, riprova`} />}
      </div>
    </div>
    <div className="opening-evaluation-controls"><p className="opening-evaluation-note" role="status">{evaluationNote}</p>
    <div className="opening-evaluation-start">{!engine?.ready && engine?.start && <>
      <button type="button" disabled={engine.loading} onClick={engine.start}>{engine.loading ? 'Caricamento valutazione…' : 'Avvia valutazione'}</button>
      {!engine.loading && <span>Il primo avvio può scaricare circa 100 MB.</span>}
    </>}</div></div>
    {progress}
    {navigation}
    {audioControl}
    <BoardAnnotations annotations={annotations} />
  </div>
}
