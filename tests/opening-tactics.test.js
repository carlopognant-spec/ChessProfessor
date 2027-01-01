import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { appendHistory, historyFromSan, playUci, uciOf } from '../src/lib/analysisHistory.js'
import { createAnalysisMetadata } from '../src/lib/analysisMetadata.js'
import { explainOpeningRefutation } from '../src/lib/openingTactics.js'

function packet(fen, history, pv, evalCp = 0, mate = null) {
  const line = { multipv: 1, depth: 15, evalCp, mate, pv }
  const alternatives = new Chess(fen).moves({ verbose: true }).map(uciOf).filter(uci => uci !== pv[0]).slice(0, 4)
    .map((uci, index) => ({ multipv: index + 2, depth: 15, evalCp: 0, mate: null, pv: [uci] }))
  return { ...line, fen, history, bestmove: pv[0], lines: [line], actualNodes: 200000,
    specialLines: [line, ...alternatives], analysisMetadata: createAnalysisMetadata() }
}
function fixture({ fen = 'k6r/8/8/8/8/8/4R3/K7 w - - 0 1', playedSan = 'Rh2',
  rootPv = ['e2e3', 'h8h7'], replyPv = ['h8h2', 'a1b1', 'h2h8', 'b1a1'] } = {}) {
  const game = new Chess(fen), beforeFen = game.fen(), history = { initialFen: beforeFen, moves: [] }
  const played = game.move(playedSan), afterFen = game.fen()
  return { beforeFen, history, playedSan, before: packet(beforeFen, history, rootPv),
    after: packet(afterFen, appendHistory(history, uciOf(played)), replyPv, 400) }
}
const copy = value => JSON.parse(JSON.stringify(value))

describe('conservative opening tactical feedback from matching raw engine evidence', () => {
  it('explains a legal rook capture from the actual attempted position without changing evidence', () => {
    const input = fixture(), saved = copy(input), result = explainOpeningRefutation(input)
    expect(result).toMatchObject({ fen: input.after.fen, arrow: { startSquare: 'h8', endSquare: 'h2', color: '#d94d45' },
      pvSan: ['Rxh2', 'Kb1', 'Rh8', 'Ka1'] })
    expect(result.summary).toContain('Nella linea calcolata')
    expect(result.summary).toContain('la torre in h2')
    expect(result.summary).not.toMatch(/forzat|fuori percorso|errore scacchistico/)
    expect(input).toEqual(saved)
  })

  it('uses mover-relative raw scores and produces the correct response for Black too', () => {
    const input = fixture({ fen: 'k7/4r3/8/8/8/8/8/K6R b - - 0 1', playedSan: 'Rh7',
      rootPv: ['e7e6', 'h1h2'], replyPv: ['h1h7', 'a8b8', 'h7h1', 'b8a8'] })
    expect(explainOpeningRefutation(input)).toMatchObject({ arrow: { startSquare: 'h1', endSquare: 'h7' } })
  })

  it.each([
    ['wrong before FEN', x => { x.before.fen = x.after.fen }],
    ['wrong after FEN', x => { x.after.fen = x.beforeFen }],
    ['missing root history', x => { delete x.before.history }],
    ['wrong after history', x => { x.after.history.moves = [] }],
    ['wrong requested history', x => { x.history = { initialFen: new Chess().fen(), moves: [] } }],
    ['wrong metadata', x => { x.after.analysisMetadata.engine.version = '18' }],
    ['wrong budget', x => { x.after.analysisMetadata.budget.value++ }],
    ['wrong MultiPV', x => { x.before.analysisMetadata.multiPv = 2 }],
    ['restricted packet', x => { x.after.searchMoves = ['h8h2'] }],
    ['restricted metadata', x => { x.after.analysisMetadata.searchMoves = ['h8h2'] }],
    ['bounded packet', x => { x.after.lowerbound = true }],
    ['bounded line', x => { x.after.lines[0].raw = 'score cp 400 upperbound' }],
    ['incomplete MultiPV', x => { x.after.specialLines.pop() }],
    ['incoherent MultiPV depth', x => { x.after.specialLines[1].depth++ }],
    ['illegal alternative PV', x => { x.after.specialLines[1].pv.push('h1h8') }],
    ['no node count', x => { delete x.after.actualNodes }],
    ['excess budget', x => { x.after.actualNodes = 205001 }],
    ['illegal tail PV', x => { x.after.lines[0].pv.push('a8a1') }],
    ['illegal root PV', x => { x.before.lines[0].pv = ['e2e8'] }],
    ['mismatched score', x => { x.after.evalCp = 9999 }],
    ['mismatched best move', x => { x.after.bestmove = 'h8h7' }],
    ['invalid attempted move', x => { x.playedSan = 'Qh5' }],
    ['already losing', x => { x.before.evalCp = x.before.lines[0].evalCp = -51 }],
    ['small loss', x => { x.after.evalCp = x.after.lines[0].evalCp = 199 }],
    ['loss below two pawns', x => { x.before.evalCp = x.before.lines[0].evalCp = -50; x.after.evalCp = x.after.lines[0].evalCp = 200 }],
  ])('rejects %s rather than presenting a tactical explanation', (_, mutate) => {
    const input = fixture(); mutate(input)
    expect(explainOpeningRefutation(input)).toBeNull()
  })

  it('rejects a rook exchange and a capture-only truncated PV', () => {
    const exchange = fixture({ fen: 'k6r/8/8/8/8/8/4R3/K6R w - - 0 1', playedSan: 'Reh2', replyPv: ['h8h2', 'h1h2'] })
    expect(explainOpeningRefutation(exchange)).toBeNull()
    const truncated = fixture()
    truncated.after.lines[0].pv = ['h8h2']
    expect(explainOpeningRefutation(truncated)).toBeNull()
  })

  it('does not mistake a quiet out-of-repertoire move for a material tactic', () => {
    const input = fixture({ playedSan: 'Re3', rootPv: ['e2e4', 'h8h7'], replyPv: ['h8h7', 'a1b1'] })
    expect(explainOpeningRefutation(input)).toBeNull()
  })

  it('requires the whole PV to end in actual checkmate against the player, not just a mate score', () => {
    const game = new Chess(), history = historyFromSan(game.fen(), ['f3', 'e5'])
    for (const uci of history.moves) playUci(game, uci)
    const beforeFen = game.fen(), played = game.move('g4'), afterFen = game.fen()
    const input = { beforeFen, history, playedSan: 'g4', before: packet(beforeFen, history, ['e2e4', 'b8c6']),
      after: packet(afterFen, appendHistory(history, uciOf(played)), ['d8h4'], null, 1) }
    expect(explainOpeningRefutation(input)).toMatchObject({ fen: afterFen, pvSan: ['Qh4#'],
      arrow: { startSquare: 'd8', endSquare: 'h4' } })
    const unsupported = copy(input)
    unsupported.after.pv = unsupported.after.lines[0].pv = ['b8c6']
    unsupported.after.bestmove = 'b8c6'
    expect(explainOpeningRefutation(unsupported)).toBeNull()
    input.after.mate = input.after.lines[0].mate = -1
    expect(explainOpeningRefutation(input)).toBeNull()
  })

  it('certifies a mating response against Black without inverting its raw score', () => {
    const game = new Chess(), history = historyFromSan(game.fen(), ['e4', 'f6', 'd4'])
    for (const uci of history.moves) playUci(game, uci)
    const beforeFen = game.fen(), played = game.move('g5'), afterFen = game.fen()
    const input = { beforeFen, history, playedSan: 'g5', before: packet(beforeFen, history, ['g7g6', 'd1d2']),
      after: packet(afterFen, appendHistory(history, uciOf(played)), ['d1h5'], null, 1) }
    expect(explainOpeningRefutation(input)).toMatchObject({ fen: afterFen, pvSan: ['Qh5#'],
      arrow: { startSquare: 'd1', endSquare: 'h5' } })
  })
})
