import { useCallback, useEffect, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import './study.css'
import { boardSquares } from '../lib/boardTheme.js'
import { createGameArchive } from '../lib/gameArchive.js'

export function MiniBoard({ id, fen, side = 'w', label }) {
  return <div className="mini-board" role="img" aria-label={label ?? 'Posizione sulla scacchiera'}>
    <Chessboard options={{ id, position: fen, boardOrientation: side === 'b' ? 'black' : 'white', allowDragging: false,
      allowDrawingArrows: false, showNotation: false, animationDurationInMs: 0, ...boardSquares }} />
  </div>
}

export function ProgressBar({ percent, label }) {
  return <div className="study-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span style={{ width: `${percent}%` }} />
  </div>
}

export function useSavedGames() {
  const archive = useMemo(() => createGameArchive(), [])
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const reload = useCallback(() => archive.list().then(rows => { setRecords(rows); setError('') })
    .catch(problem => { setRecords(rows => rows ?? []); setError(problem.message) }), [archive])
  useEffect(() => { void reload(); return () => { void archive.close() } }, [archive, reload])
  return { archive, records, error, reload }
}

export function gameOutcome(record, side) {
  if (!['1-0', '0-1', '1/2-1/2'].includes(record.result)) return { text: 'Non conclusa', tone: '' }
  if (record.result === '1/2-1/2') return { text: 'Patta', tone: '' }
  if (!side) return { text: record.result, tone: '' }
  return (record.result === '1-0') === (side === 'w') ? { text: 'Vinta', tone: 'good' } : { text: 'Persa', tone: 'bad' }
}

function gameDate(value) {
  const parts = String(value ?? '').match(/^(\d{4})\.(\d{2})\.(\d{2})$/)
  return parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : 'Data non indicata'
}

export function GameRow({ record, side, onOpen, disabled }) {
  const outcome = gameOutcome(record, side)
  return <li className="study-row">
    <span><strong>{record.players.white} – {record.players.black}</strong>
      <small>{gameDate(record.date)}{side ? ` · ${side === 'w' ? 'Bianco' : 'Nero'}` : ''}</small></span>
    <span className={`study-outcome ${outcome.tone}`}>{outcome.text}</span>
    <button type="button" disabled={disabled} onClick={() => onOpen(record.id)}>Analizza</button>
  </li>
}
