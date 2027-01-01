import { Chess } from 'chess.js'
import { analysisMetadataKey, isAnalysisCurrent } from './analysisMetadata.js'
import { historyKey, normalizeHistory, playUci } from './analysisHistory.js'
import { normalizeEvalToWhite } from './evaluation.js'
import { formatAnalysisScore } from './mateComparison.js'

const bounded = line => line?.bound || line?.lowerbound || line?.upperbound
  || /\b(?:lowerbound|upperbound)\b/.test(line?.raw ?? '')

function positionKey(fen, history) {
  try {
    if (typeof fen !== 'string' || historyKey(normalizeHistory(history, fen)) !== historyKey(history)) return null
    return `selected-position:${analysisMetadataKey()}:${fen}:${historyKey(history)}`
  } catch { return null }
}

function compatible(data, fen, history) {
  try {
    return Boolean(data && data.fen === fen && historyKey(data.history) === historyKey(history)
      && isAnalysisCurrent(data) && !data.searchMoves && !data.analysisMetadata?.searchMoves && !bounded(data))
  } catch { return false }
}

// Keep the engine packet raw; the UI's normalized primary score is display-only.
export function rememberPositionAnalysis(session, data) {
  const key = positionKey(data?.fen, data?.history)
  if (!key || !compatible(data, data.fen, data.history)) return null
  session.set(key, data)
  return data
}

export function cachedPositionAnalysis(session, fen, history, entries = []) {
  const key = positionKey(fen, history)
  if (!key) return null
  const cached = session.get(key)
  if (compatible(cached, fen, history)) return cached
  for (const entry of entries) {
    for (const data of [entry?.engine, entry?.playedEngine]) {
      if (!compatible(data, fen, history)) continue
      return rememberPositionAnalysis(session, data)
    }
  }
  return null
}

export function enginePvRows(normalizedData) {
  if (!normalizedData?.fen || !Array.isArray(normalizedData.lines)) return []
  const rows = []
  for (const line of normalizedData.lines) {
    if (!line || bounded(line) || !Number.isInteger(line.multipv) || line.multipv < 1 || !line.pv?.length) continue
    if (!Number.isFinite(line.evalCp) && !Number.isInteger(line.mate)) continue
    try {
      const game = new Chess(normalizedData.fen), side = game.turn() === 'b' ? 'black' : 'white'
      const sans = line.pv.map(uci => playUci(game, uci).san)
      rows.push({ multipv: line.multipv,
        score: formatAnalysisScore(normalizeEvalToWhite(line.evalCp, side), normalizeEvalToWhite(line.mate, side)),
        san: sans.slice(0, 12).join(' ') })
    } catch { /* A PV for another position or with an illegal continuation is not displayed. */ }
  }
  return rows.sort((a, b) => a.multipv - b.multipv)
}
