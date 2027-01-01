import { Chess } from 'chess.js'
import { ENGINE_CONFIG } from './engineConfig.js'
import { appendHistory, normalizeHistory, playUci, uciOf } from './analysisHistory.js'
import { validPracticeSearch } from './reviewPractice.js'

const value = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
const pieceName = { n: 'il cavallo', b: 'l’alfiere', r: 'la torre', q: 'la donna' }
const bounded = line => line?.bound || line?.lowerbound || line?.upperbound
  || /\b(?:lowerbound|upperbound)\b/.test(line?.raw ?? '')
const material = (game, side) => game.board().flat().reduce((sum, piece) =>
  sum + (piece ? value[piece.type] * (piece.color === side ? 1 : -1) : 0), 0)

function primary(data, fen, history) {
  if (data?.searchMoves || data?.analysisMetadata?.searchMoves || bounded(data)
    || !validPracticeSearch(data, { fen, history }, ENGINE_CONFIG.multiPv)) return null
  const line = data.specialLines[0]
  if (data.evalCp !== line.evalCp || data.mate !== line.mate) return null
  const game = new Chess(fen), moves = line.pv.map(uci => playUci(game, uci))
  return { line, game, moves }
}

// This verifies a concrete engine line, not that every legal defense loses material.
export function explainOpeningRefutation({ beforeFen, history, playedSan, before, after }) {
  try {
    normalizeHistory(history, beforeFen)
    const game = new Chess(beforeFen), side = game.turn(), played = game.move(playedSan)
    const fen = game.fen(), opponent = game.turn()
    const root = primary(before, beforeFen, history)
    const response = primary(after, fen, appendHistory(history, uciOf(played)))
    if (!root || !response || !Number.isFinite(root.line.evalCp) || root.line.mate != null || root.line.evalCp < -50) return null
    const { line, moves, game: end } = response
    const reply = moves[0]
    const result = { fen, arrow: { startSquare: reply.from, endSquare: reply.to, color: '#d94d45' },
      pvSan: moves.map(move => move.san) }
    if (Number.isInteger(line.mate)) {
      if (line.mate <= 0 || !end.isCheckmate() || end.turn() !== side) return null
      return { ...result, summary: `Nella linea calcolata, ${reply.san} conduce al matto: ${result.pvSan.join(' ')}.` }
    }
    if (line.evalCp < 200 || root.line.evalCp + line.evalCp < 200 || !pieceName[reply.captured]
      || value[reply.captured] < 3 || moves.length < 2 || moves.at(-1).color !== side
      || moves.at(-1).captured || moves.at(-1).promotion || end.isCheck()
      || material(end, opponent) - material(game, opponent) < 3) return null
    return { ...result, summary: `Nella linea calcolata, ${reply.san} cattura ${pieceName[reply.captured]} in ${reply.to}; dopo ${result.pvSan.join(' ')} l’avversario conserva un guadagno materiale nella sequenza.` }
  } catch { return null }
}
