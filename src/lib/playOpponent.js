import { Chess } from 'chess.js'

// The engine always thinks the same way; a lower level accepts slightly worse moves among its best five.
export const PLAY_LEVELS = [
  { id: 'easy', label: 'Facile', margin: 180 },
  { id: 'medium', label: 'Medio', margin: 70 },
  { id: 'hard', label: 'Forte', margin: 0 },
]

const score = line => Number.isInteger(line.mate) ? (line.mate > 0 ? 100000 - line.mate : -100000 - line.mate) : line.evalCp

export function chooseReply(analysis, fen, levelId, random = Math.random) {
  const legal = new Chess(fen).moves({ verbose: true }).map(move => move.from + move.to + (move.promotion ?? ''))
  if (!legal.length) return null
  const level = PLAY_LEVELS.find(row => row.id === levelId) ?? PLAY_LEVELS[1]
  const lines = (analysis?.lines ?? []).filter(line => legal.includes(line.pv?.[0]) && Number.isFinite(score(line)))
    .sort((a, b) => score(b) - score(a))
  if (!lines.length || !level.margin) return legal.includes(analysis?.bestmove) ? analysis.bestmove : lines[0]?.pv[0] ?? null
  const choices = lines.filter(line => score(lines[0]) - score(line) <= level.margin)
  return choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))].pv[0]
}

export function playedPgn({ moves, side, level, title, player, result, date = new Date() }) {
  const game = new Chess()
  const engine = `Stockfish (${PLAY_LEVELS.find(row => row.id === level)?.label ?? level})`, me = player?.trim() || 'Io'
  const day = `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
  game.setHeader('Event', `Allenamento: ${title}`); game.setHeader('Site', 'ChessProfessor'); game.setHeader('Date', day)
  game.setHeader('White', side === 'w' ? me : engine); game.setHeader('Black', side === 'b' ? me : engine)
  for (const san of moves) game.move(san)
  game.setHeader('Result', result)
  return game.pgn()
}
