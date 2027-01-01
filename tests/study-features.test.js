import { describe, expect, it, vi } from 'vitest'
import { Chess } from 'chess.js'
import { IDBFactory } from 'fake-indexeddb'
import { chessComUsername, importChessComGames, latestChessComGames } from '../src/lib/chessComImport.js'
import { createTheoryIndex, theoryExit, theoryReport } from '../src/lib/theoryExit.js'
import { openingProgress, playedOpenings, chosenOpenings, readMyOpenings, repeatedDifficulties, saveMyOpenings } from '../src/lib/studyProgress.js'
import { chooseReply, playedPgn } from '../src/lib/playOpponent.js'
import { createGameArchive, describePgn } from '../src/lib/gameArchive.js'
import { parsePgnDocument } from '../src/lib/pgnDocument.js'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'
import { createOpeningAttempt } from '../src/lib/openingTrainingSession.js'

const pgn = (moves, white = 'Alfa', black = 'Beta') => `[Event "Live Chess"]\n[Site "Chess.com"]\n[White "${white}"]\n[Black "${black}"]\n[Result "1-0"]\n\n${moves} 1-0`
const timed = '1. e4 {[%clk 0:09:58]} 1... c6 {[%clk 0:09:57]} 2. d4 {[%clk 0:09:50]} 2... d5 {[%clk 0:09:49]}'
const archive = () => createGameArchive({ indexedDB: new IDBFactory() })
const server = routes => vi.fn(async url => {
  const key = Object.keys(routes).find(path => url.endsWith(path))
  return key ? { ok: true, status: 200, json: async () => routes[key] } : { ok: false, status: 404 }
})

describe('Chess.com import', () => {
  const games = { '/games/archives': { archives: ['x/games/2026/11', 'x/games/2026/12'] },
    '/2026/12': { games: [{ rules: 'chess', end_time: 5, pgn: pgn(timed) }, { rules: 'chess960', end_time: 9, pgn: 'no' }, { rules: 'chess', end_time: 8, pgn: pgn('1. c4 e5') }] },
    '/2026/11': { games: [{ rules: 'chess', end_time: 2, pgn: pgn('1. d4 Nf6') }] } }
  it('rejects names that are not usernames', () => {
    expect(chessComUsername(' @Alfa_1 ')).toBe('Alfa_1')
    for (const bad of ['', 'a', 'a b', '../x', 'https://x']) expect(() => chessComUsername(bad)).toThrow()
  })
  it('reads only the months it needs, newest standard games first', async () => {
    const fetcher = server(games), result = await latestChessComGames('Alfa', { limit: 2, fetcher })
    expect(result.pgns.map(text => parsePgnDocument(text).moves[0])).toEqual(['c4', 'e4'])
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('saves each game once, including clock comments', async () => {
    const store = archive(), options = { archive: store, limit: 10, fetcher: server(games) }
    expect(await importChessComGames('Alfa', options)).toMatchObject({ added: 3, duplicates: 0, failed: 0 })
    expect(await importChessComGames('Alfa', options)).toMatchObject({ added: 0, duplicates: 3 })
    expect(await store.list()).toHaveLength(3)
  })
  it('explains an unknown player and a missing connection', async () => {
    await expect(latestChessComGames('Nessuno', { fetcher: server({}) })).rejects.toThrow('non trovato')
    await expect(latestChessComGames('Alfa', { fetcher: async () => { throw TypeError('x') } })).rejects.toThrow('raggiungibile')
  })
})

describe('theory exit', () => {
  const index = createTheoryIndex(ALL_OPENING_JOURNEYS)
  const exit = (moves, side) => theoryExit(parsePgnDocument(pgn(moves)), side, index)
  it('finds the player leaving the Caro-Kann and offers that exact position', () => {
    const row = exit('1. e4 c6 2. d4 d5 3. e5 a6 4. Nf3 h6', 'b')
    expect(row).toMatchObject({ ply: 5, played: 'a6', reason: 'player', family: 'caro' })
    expect(row.prepared).toContain('Bf5')
    const course = ALL_OPENING_JOURNEYS.find(item => item.id === row.exercise.courseId), board = new Chess()
    course.moves.slice(0, row.exercise.startPly).forEach(san => board.move(san))
    expect(board.fen().split(' ').slice(0, 4)).toEqual(row.fen.split(' ').slice(0, 4))
    expect(board.turn()).toBe('b')
  })
  it('does not blame the player for an opponent move and recognises transpositions', () => {
    expect(exit('1. e4 c6 2. a4 d5', 'b')).toMatchObject({ reason: 'opponent', played: 'a4', exercise: null })
    expect(exit('1. d4 c6 2. e4 d5 3. e5 a6', 'b')).toMatchObject({ ply: 5, reason: 'player' })
  })
  it('groups the same exit across games and ignores games of other people', () => {
    const records = ['1. e4 c6 2. d4 d5 3. e5 a6', '1. e4 c6 2. d4 d5 3. e5 a6 4. Nf3'].map((moves, i) => ({ id: String(i), pgn: pgn(moves) }))
    records.push({ id: 'x', pgn: pgn('1. e4 c6', 'Gamma', 'Delta') }, { id: 'rotta', pgn: '???' })
    const report = theoryReport(records, 'beta', index, record => describePgn(record.pgn).document)
    expect(report.games).toHaveLength(2)
    expect(report.exits).toMatchObject([{ played: 'a6', games: ['0', '1'] }])
  })
})

describe('progress', () => {
  const course = ALL_OPENING_JOURNEYS.find(item => item.id === 'caro:advance')
  const done = (patch = {}) => ({ ...createOpeningAttempt(course, 'b', 1), ply: course.moves.length, status: 'completed', ...patch })
  const hint = { courseId: course.id, ply: 5, level: 1 }
  it('counts a variation only after a complete run without hints for that colour', () => {
    expect(openingProgress([course], [done({ hints: [hint] })], 'b')).toMatchObject({ learned: 0, rows: [{ status: 'started' }] })
    expect(openingProgress([course], [done()], 'b').percent).toBe(100)
    expect(openingProgress([course], [done()], 'w').percent).toBe(0)
    expect(openingProgress([course], [done({ startPly: 9 })], 'b').percent).toBe(0)
  })
  it('finds the played openings in the latest games and adds the chosen ones', () => {
    const game = (family, side, result) => ({ family, side, result })
    const played = playedOpenings([game('english', 'w', '1/2-1/2'), game('caro', 'b', '0-1'), game(null, 'w', '1-0'), game('caro', 'b', '1-0')])
    expect(played).toEqual([{ family: 'caro', side: 'b', games: 2, won: 1, lost: 1 }, { family: 'english', side: 'w', games: 1, won: 0, lost: 0 }])
    expect(playedOpenings([game('caro', 'b', '*'), game('english', 'w', '*')], 1)).toHaveLength(1)
    expect(chosenOpenings(played, [{ family: 'caro', side: 'b' }, { family: 'italian', side: 'w' }]).map(row => [row.family, row.games, row.added]))
      .toEqual([['caro', 2, true], ['english', 1, false], ['italian', 0, true]])
  })
  it('lists only difficulties that come back', () => {
    expect(repeatedDifficulties([done({ hints: [hint] })], [course])).toEqual([])
    expect(repeatedDifficulties([done({ hints: [hint, hint] }), done({ hints: [hint] })], [course])).toMatchObject([{ ply: 5, count: 2 }])
  })
  it('keeps the chosen openings and ignores an unusable saved value', () => {
    const data = {}, storage = { getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = value } }
    expect(readMyOpenings(['caro'], storage)).toEqual([])
    saveMyOpenings([{ family: 'caro', side: 'b' }], storage)
    expect(readMyOpenings(['caro'], storage)).toEqual([{ family: 'caro', side: 'b' }])
    expect(readMyOpenings(['english'], storage)).toEqual([])
  })
})

describe('playing against the engine', () => {
  const fen = new Chess().fen()
  const analysis = { bestmove: 'e2e4', lines: [{ evalCp: 40, pv: ['e2e4'] }, { evalCp: 0, pv: ['g1f3'] }, { evalCp: -120, pv: ['a2a3'] }, { evalCp: 90, pv: ['e2e5'] }] }
  it('weakens the move choice by level and never plays an illegal move', () => {
    expect(chooseReply(analysis, fen, 'hard', () => .99)).toBe('e2e4')
    expect(chooseReply(analysis, fen, 'medium', () => .99)).toBe('g1f3')
    expect(chooseReply(analysis, fen, 'easy', () => .99)).toBe('a2a3')
  })
  it('does not throw away a forced mate', () => {
    expect(chooseReply({ bestmove: 'e2e4', lines: [{ evalCp: null, mate: 2, pv: ['e2e4'] }, { evalCp: 900, pv: ['g1f3'] }] }, fen, 'easy', () => .99)).toBe('e2e4')
  })
  it('creates a game that can be saved with the right players', async () => {
    const text = playedPgn({ moves: ['e4', 'c6'], side: 'b', level: 'easy', title: 'Difesa Caro-Kann', player: 'Beta', result: '*' })
    expect(describePgn(text)).toMatchObject({ moves: ['e4', 'c6'], headers: { Black: 'Beta', White: 'Stockfish (Facile)' } })
    expect((await archive().save({ pgn: text })).duplicate).toBe(false)
  })
})
