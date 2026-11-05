import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { createGameAnalysisSession } from '../src/lib/gameAnalysis.js'
import { createAnalysisMetadata } from '../src/lib/analysisMetadata.js'
import { historyFromSan } from '../src/lib/analysisHistory.js'
import { cachedPositionAnalysis, rememberPositionAnalysis, enginePvRows } from '../src/lib/selectedPositionAnalysis.js'

function result(moves = ['e4']) {
  const game = new Chess()
  for (const move of moves) game.move(move)
  return { fen: game.fen(), history: historyFromSan(new Chess().fen(), moves),
    analysisMetadata: createAnalysisMetadata(), evalCp: 20, mate: null,
    lines: [{ multipv: 1, evalCp: 20, mate: null, pv: game.moves({ verbose: true }).slice(0, 1).map(move => move.from + move.to) }] }
}

describe('selected position analysis in the existing game session', () => {
  it('remembers raw results under a separate namespace and reuses the session object', () => {
    const cache = new Map(), session = createGameAnalysisSession({ cache }), data = result()
    session.set('analysis:existing', { unrelated: true })
    expect(rememberPositionAnalysis(session, data)).toBe(data)
    expect(cachedPositionAnalysis(session, data.fen, data.history)).toBe(data)
    expect(session.get('analysis:existing')).toEqual({ unrelated: true })
    expect([...cache.keys()].filter(key => key.startsWith('selected-position:'))).toHaveLength(1)
    expect(session.size()).toBe(2)
    session.clear()
    expect(cachedPositionAnalysis(session, data.fen, data.history)).toBeNull()
  })

  it('checks session before entries, then admits compatible root or played mainline evidence', () => {
    for (const field of ['engine', 'playedEngine']) {
      const session = createGameAnalysisSession(), mainline = result()
      expect(cachedPositionAnalysis(session, mainline.fen, mainline.history, [{ [field]: mainline }])).toBe(mainline)
      expect(session.size()).toBe(1)
      const other = { ...mainline, evalCp: 900 }
      expect(cachedPositionAnalysis(session, mainline.fen, mainline.history, [{ [field]: other }])).toBe(mainline)
    }
  })

  it('does not alias distinct histories that lead to exactly the same FEN and counters', () => {
    const session = createGameAnalysisSession()
    const a = result(['Nf3', 'Nf6', 'Ng1', 'Ng8']), b = result(['Nc3', 'Nc6', 'Nb1', 'Nb8'])
    expect(a.fen).toBe(b.fen)
    rememberPositionAnalysis(session, a)
    expect(cachedPositionAnalysis(session, b.fen, b.history, [{ engine: a }])).toBeNull()
    rememberPositionAnalysis(session, b)
    expect(cachedPositionAnalysis(session, a.fen, a.history)).toBe(a)
    expect(cachedPositionAnalysis(session, b.fen, b.history)).toBe(b)
    expect(cachedPositionAnalysis(session, a.fen, { initialFen: a.fen, moves: [] })).toBeNull()
    expect(session.size()).toBe(2)
  })

  it.each([
    ['schema', data => { data.analysisMetadata.schemaVersion++ }],
    ['engine version', data => { data.analysisMetadata.engine.version = '18' }],
    ['build', data => { data.analysisMetadata.engine.build = 'other' }],
    ['budget', data => { data.analysisMetadata.budget.value++ }],
    ['budget kind', data => { data.analysisMetadata.budget.kind = 'depth' }],
    ['MultiPV', data => { data.analysisMetadata.multiPv-- }],
    ['threads', data => { data.analysisMetadata.threads++ }],
    ['hash', data => { data.analysisMetadata.hashMb++ }],
    ['hash policy', data => { data.analysisMetadata.hashPolicy = 'shared' }],
    ['restricted metadata', data => { data.analysisMetadata.searchMoves = ['a7a6'] }],
    ['restricted raw', data => { data.searchMoves = ['a7a6'] }],
    ['missing metadata', data => { delete data.analysisMetadata }],
    ['missing history', data => { delete data.history }],
    ['wrong history', data => { data.history.moves = ['d2d4'] }],
    ['wrong FEN', data => { data.fen = new Chess().fen() }],
    ['bound', data => { data.bound = true }],
  ])('rejects %s data without poisoning the session', (_, alter) => {
    const session = createGameAnalysisSession(), expected = result(), incompatible = structuredClone(expected)
    alter(incompatible)
    expect(rememberPositionAnalysis(session, incompatible)).toBeNull()
    expect(cachedPositionAnalysis(session, expected.fen, expected.history, [{ engine: incompatible }])).toBeNull()
    expect(session.size()).toBe(0)
  })

  it('accepts a diagnostic engine id and rejects a poisoned session value before falling back to compatible entries', () => {
    const cache = new Map(), session = createGameAnalysisSession({ cache }), data = result()
    data.analysisMetadata.engine.actualEngineId = 'Stockfish 19 diagnostic identity'
    rememberPositionAnalysis(session, data)
    const key = [...cache.keys()][0]
    cache.set(key, { ...data, history: { initialFen: data.fen, moves: [] } })
    expect(cachedPositionAnalysis(session, data.fen, data.history)).toBeNull()
    expect(cachedPositionAnalysis(session, data.fen, data.history, [{ playedEngine: data }])).toBe(data)
    expect(cache.get(key)).toBe(data)
  })

  it('rejects invalid requested histories and positions', () => {
    const session = createGameAnalysisSession(), data = result()
    expect(cachedPositionAnalysis(session, data.fen, null)).toBeNull()
    expect(cachedPositionAnalysis(session, 'invalid fen', data.history)).toBeNull()
    expect(cachedPositionAnalysis(session, data.fen, { initialFen: data.history.initialFen, moves: ['e2e5'] })).toBeNull()
  })
})

describe('engine PV rows from raw lines and the selected FEN', () => {
  it('normalizes black raw lines once, ignoring the already-normalized primary score', () => {
    const game = new Chess(); game.move('e4')
    const data = { fen: game.fen(), evalCp: -120, mate: null, lines: [
      { multipv: 2, evalCp: -35, mate: null, pv: ['c7c5', 'g1f3'] },
      { multipv: 1, evalCp: 120, mate: null, pv: ['e7e5', 'g1f3'] },
    ] }
    expect(enginePvRows(data)).toEqual([
      { multipv: 1, score: 'Eval -1.20', san: 'e5 Nf3' },
      { multipv: 2, score: 'Eval 0.35', san: 'c5 Nf3' },
    ])
  })

  it('shows legal mate and promotion SAN with the white-perspective mate score', () => {
    const game = new Chess(); game.loadPgn('1. f3 e5 2. g4')
    expect(enginePvRows({ fen: game.fen(), lines: [{ multipv: 1, mate: 1, pv: ['d8h4'] }] }))
      .toEqual([{ multipv: 1, score: 'Matto subito in 1', san: 'Qh4#' }])
    expect(enginePvRows({ fen: '7k/P7/8/8/8/8/8/7K w - - 0 1', lines: [{ multipv: 1, evalCp: 800, pv: ['a7a8q'] }] }))
      .toEqual([{ multipv: 1, score: 'Eval 8.00', san: 'a8=Q+' }])
  })

  it('limits display to twelve plies while validating the entire continuation', () => {
    const game = new Chess(), pv = []
    for (let i = 0; i < 16; i++) {
      const move = game.move(['Nf3', 'Nf6', 'Ng1', 'Ng8'][i % 4])
      pv.push(move.from + move.to)
    }
    const data = { fen: new Chess().fen(), lines: [{ multipv: 1, evalCp: 0, pv }] }
    expect(enginePvRows(data)[0].san.split(' ')).toHaveLength(12)
    expect(enginePvRows({ ...data, lines: [{ ...data.lines[0], pv: [...pv, 'e2e5'] }] })).toEqual([])
  })

  it('drops illegal, stale, empty, malformed and bounded PVs, including continuations beyond checkmate', () => {
    const game = new Chess(); game.loadPgn('1. f3 e5 2. g4')
    const valid = { multipv: 1, mate: 1, pv: ['d8h4'] }
    const bad = [
      { ...valid, pv: ['d8h4', 'e1e2'] }, { ...valid, pv: ['e2e4'] }, { ...valid, pv: [] },
      null, { ...valid, multipv: 0 }, { ...valid, multipv: 1.5 }, { ...valid, mate: null },
      ...['bound', 'lowerbound', 'upperbound'].map(flag => ({ ...valid, [flag]: true })),
      { ...valid, raw: 'info depth 12 score mate 1 lowerbound pv d8h4' },
    ]
    expect(enginePvRows({ fen: game.fen(), lines: bad })).toEqual([])
    expect(enginePvRows({ fen: 'invalid', lines: [valid] })).toEqual([])
    expect(enginePvRows({ fen: game.fen(), lines: [] })).toEqual([])
    expect(enginePvRows(null)).toEqual([])
  })
})
