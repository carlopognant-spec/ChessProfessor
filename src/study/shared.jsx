import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { defaultPieces } from 'react-chessboard'
import './study.css'
import { BOARD_DARK, BOARD_LIGHT } from '../lib/boardTheme.js'
import { archiveAnalysisStatus, createGameArchive } from '../lib/gameArchive.js'
import { readyTheoryIndex } from '../lib/studyCatalog.js'
import { GAMES_EVENT } from '../lib/cloudSync.js'

// A still picture of a position: many can stay on one page without slowing it down.
export const MiniBoard = memo(function MiniBoard({ fen, side = 'w', label }) {
  const pieces = []
  fen.split(' ')[0].split('/').forEach((row, y) => {
    let x = 0
    for (const sign of row) {
      if (/\d/.test(sign)) { x += Number(sign); continue }
      const Piece = defaultPieces[(sign === sign.toUpperCase() ? 'w' : 'b') + sign.toUpperCase()]
      pieces.push(<svg key={`${x}${y}`} x={side === 'b' ? 7 - x : x} y={side === 'b' ? 7 - y : y} width="1" height="1" viewBox="0 0 45 45">{Piece()}</svg>)
      x++
    }
  })
  return <svg className="mini-board" viewBox="0 0 8 8" role="img" aria-label={label ?? 'Posizione sulla scacchiera'}>
    <rect width="8" height="8" fill={BOARD_LIGHT} />
    <path fill={BOARD_DARK} d={Array.from({ length: 32 }, (_, i) => `M${(i % 4) * 2 + (Math.floor(i / 4) % 2 ? 0 : 1)} ${Math.floor(i / 4)}h1v1h-1z`).join('')} />
    {pieces}
  </svg>
})

export function ProgressBar({ percent, label }) {
  return <div className="study-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span style={{ width: `${percent}%` }} />
  </div>
}

/** For who prefers writing a move to touching the board. */
export function TypeMove({ onPlay, disabled }) {
  const [typed, setTyped] = useState('')
  return <form className="recall-type" onSubmit={event => { event.preventDefault(); if (typed.trim()) { onPlay(typed.trim()); setTyped('') } }}>
    <label>Scrivi la mossa<input value={typed} onChange={event => setTyped(event.target.value)} placeholder="es. Nf6" autoComplete="off" disabled={disabled} /></label><button disabled={disabled || !typed.trim()}>Gioca</button></form>
}

const gameDay = record => /^\d{4}\.\d{2}\.\d{2}$/.test(record.date) ? record.date : ''
const newestFirst = (a, b) => gameDay(b).localeCompare(gameDay(a)) || b.importedAt.localeCompare(a.importedAt)
export function useSavedGames() {
  const archive = useMemo(() => createGameArchive(), [])
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')
  const reload = useCallback(() => archive.list().then(rows => { setRecords(rows.sort(newestFirst)); setError('') })
    .catch(problem => { setRecords(rows => rows ?? []); setError(problem.message) }), [archive])
  useEffect(() => {
    void reload()
    window.addEventListener(GAMES_EVENT, reload)
    return () => { window.removeEventListener(GAMES_EVENT, reload); void archive.close() }
  }, [archive, reload])
  return { archive, records, error, reload }
}

const NOT_READY = new Map()
/** The positions of every course. Empty until they are ready. */
export function useTheoryIndex(workspace) {
  const [index, setIndex] = useState(NOT_READY)
  useEffect(() => {
    let live = true
    void readyTheoryIndex(workspace).then(ready => { if (live) setIndex(ready) })
    return () => { live = false }
  }, [workspace])
  return index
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

function exportPgn(record) {
  const url = URL.createObjectURL(new Blob([record.pgn], { type: 'application/x-chess-pgn;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${record.title.replace(/[^\p{L}\p{N}_ -]/gu, '_').slice(0, 80) || 'partita'}.pgn`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function GameRow({ record, side, onOpen, disabled, onRemove }) {
  const outcome = gameOutcome(record, side)
  return <li className="study-row">
    <span><strong>{record.players.white} – {record.players.black}</strong>
      <small>{gameDate(record.date)}{side ? ` · ${side === 'w' ? 'Bianco' : 'Nero'}` : ''}</small></span>
    <span className={`study-outcome ${outcome.tone}`}>{outcome.text}</span>
    <button type="button" disabled={disabled} onClick={() => onOpen(record.id)}>{archiveAnalysisStatus(record) === 'current' ? 'Rivedi' : 'Analizza'}</button>
    {onRemove && <>
      <button type="button" className="study-icon" aria-label="Scarica il PGN" title="Scarica il PGN" onClick={() => exportPgn(record)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg></button>
      <button type="button" className="study-icon" aria-label="Elimina la partita" title="Elimina la partita" disabled={disabled} onClick={() => {
        if (window.confirm(`Eliminare la partita ${record.players.white} – ${record.players.black}?`)) onRemove(record.id)
      }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg></button></>}
  </li>
}
