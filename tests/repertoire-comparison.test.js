import { describe, expect, it } from 'vitest'
import { parsePgnDocument } from '../src/lib/pgnDocument.js'
import { compareGameToRepertoire } from '../src/lib/repertoireComparison.js'

const doc = pgn => parsePgnDocument(pgn, { allowEmpty: true })
const course = (id, pgn) => ({ id, moves: doc(pgn).moves })
const compare = (pgn, routes, side = 'w') => compareGameToRepertoire(doc(pgn), routes, side)

describe('personal repertoire comparison', () => {
  it('covers an exact prefix and retains existing route IDs and ply context', () => {
    const result = compare('1. e4 e5 2. Nf3 *', [course('king', '1. e4 e5 2. Nf3 Nc6 *')])
    expect(result.status).toBe('covered')
    expect(result.matchedPlies).toBe(3)
    expect(result.rows.map(row => row.status)).toEqual(['prepared', 'prepared', 'prepared'])
    expect(result.rows[2].alternatives).toEqual([{ courseId: 'king', preparedPly: 2, san: 'Nf3' }])
    expect(result.firstDivergence).toBeNull()
  })

  it('reports one user departure and leaves every later row uncompared', () => {
    const result = compare('1. e4 e5 2. Bc4 Nc6 3. Nf3 *', [course('king', '1. e4 e5 2. Nf3 Nc6 *')])
    expect(result.status).toBe('deviation')
    expect(result.matchedPlies).toBe(2)
    expect(result.rows.map(row => row.status)).toEqual(['prepared', 'prepared', 'user-deviation', 'uncompared', 'uncompared'])
    expect(result.firstDivergence).toBe(result.rows[2])
    expect(result.rows[2].side).toBe('w')
    expect(result.rows[3].alternatives).toEqual([])
  })

  it('separates opponent uncovered responses and the selected player color', () => {
    const routes = [course('king', '1. e4 e5 2. Nf3 *')]
    expect(compare('1. e4 c5 *', routes).firstDivergence.status).toBe('opponent-uncovered')
    expect(compare('1. e4 c5 *', routes, 'b').firstDivergence.status).toBe('user-deviation')
  })

  it('treats exhausted authored coverage as no coverage with no invented continuation', () => {
    const result = compare('1. e4 e5 2. Nf3 Nc6 *', [course('short', '1. e4 e5 *')])
    expect(result.status).toBe('no-coverage')
    expect(result.matchedPlies).toBe(2)
    expect(result.firstDivergence.status).toBe('coverage-ended')
    expect(result.firstDivergence.alternatives).toEqual([])
    expect(result.rows[3].status).toBe('uncompared')
  })

  it('recognizes a move-order transposition and resumes the source continuation', () => {
    const result = compare('1. g3 d5 2. Nf3 Nf6 3. Bg2 *', [course('reti', '1. Nf3 d5 2. g3 Nf6 3. Bg2 *')])
    expect(result.status).toBe('covered')
    expect(result.rows.map(row => row.status)).toEqual(['transposition', 'transposition', 'transposition', 'prepared', 'prepared'])
    expect(result.transpositions).toEqual([{ fromPly: 1, toPly: 3, courseIds: ['reti'] }])
    expect(result.rows[1].alternatives).toEqual([])
    expect(result.rows[3].alternatives).toEqual([{ courseId: 'reti', preparedPly: 3, san: 'Nf6' }])
  })

  it('finds a global rejoin even when an earlier exact choice dropped that route', () => {
    const routes = [course('fianchetto', '1. g3 d5 2. Bg2 e5 *'), course('reti', '1. Nf3 d5 2. g3 Nf6 *')]
    const result = compare('1. g3 d5 2. Nf3 Nf6 *', routes)
    expect(result.status).toBe('covered')
    expect(result.transpositions).toEqual([{ fromPly: 3, toPly: 3, courseIds: ['reti'] }])
    expect(result.rows[2].alternatives).toEqual([{ courseId: 'fianchetto', preparedPly: 2, san: 'Bg2' }])
    expect(result.rows[3].alternatives).toEqual([{ courseId: 'reti', preparedPly: 3, san: 'Nf6' }])
  })

  it('uses the earliest compatible prefix and preserves separate source IDs', () => {
    const routes = [course('a', '1. Nf3 d5 2. g3 Nf6 *'), course('b', '1. Nf3 d5 2. g3 e6 *')]
    const result = compare('1. g3 d5 2. Nf3 e6 *', routes)
    expect(result.transpositions).toEqual([{ fromPly: 1, toPly: 3, courseIds: ['a', 'b'] }])
    expect(result.rows[3].alternatives).toEqual([
      { courseId: 'a', preparedPly: 3, san: 'Nf6' }, { courseId: 'b', preparedPly: 3, san: 'e6' },
    ])
  })

  it('rejects equal-FEN knight loops with repeated positions', () => {
    const actual = doc('1. Nf3 Nf6 2. Ng1 Ng8 3. e4 *')
    const route = course('loop', '1. Nc3 Nc6 2. Nb1 Nb8 3. e4 *')
    expect(actual.fens[4]).toBe(doc('1. Nc3 Nc6 2. Nb1 Nb8 *').fens[4])
    const result = compareGameToRepertoire(actual, [route], 'w')
    expect(result.status).toBe('no-coverage')
    expect(result.transpositions).toEqual([])
    expect(result.rows[4].status).toBe('uncompared')
  })

  it('rejects identical positions at equal ply reached with different UCI histories', () => {
    const actual = doc('1. Nf3 d5 2. Ng5 e6 3. Nh3 a6 *')
    const prepared = doc('1. Nh3 d5 2. Nf4 e6 3. Nh3 a6 *')
    expect(actual.fens[6]).toBe(prepared.fens[6])
    const result = compareGameToRepertoire(actual, [{ id: 'other-history', moves: prepared.moves }], 'w')
    expect(result.transpositions).toEqual([])
    expect(result.matchedPlies).toBe(0)
  })

  it('rejects repeated prefixes even when the final position and UCI multiset agree', () => {
    const actual = doc('1. Nf3 Nf6 2. Ng1 Ng8 3. g3 d5 *')
    const prepared = doc('1. g3 d5 2. Nf3 Nf6 3. Ng1 Ng8 *')
    expect(actual.fens[6].split(' ').slice(0, 4)).toEqual(prepared.fens[6].split(' ').slice(0, 4))
    expect(compareGameToRepertoire(actual, [{ id: 'loop', moves: prepared.moves }], 'w').transpositions).toEqual([])
  })

  it('compares distinct selected repertoires independently', () => {
    const actual = doc('1. d4 d5 *')
    expect(compareGameToRepertoire(actual, [course('d4', '1. d4 d5 *')], 'w').status).toBe('covered')
    expect(compareGameToRepertoire(actual, [course('e4', '1. e4 e5 *')], 'w').status).toBe('no-coverage')
  })

  it('never treats nested PGN variations as the played mainline', () => {
    const result = compare('1. e4 (1. d4 d5 (1... Nf6) 2. c4) e5 2. Bc4 (2. Nf3 Nc6) *', [course('main', '1. e4 e5 2. Nf3 Nc6 *')])
    expect(result.rows.map(row => row.san)).toEqual(['e4', 'e5', 'Bc4'])
    expect(result.firstDivergence.status).toBe('user-deviation')
  })

  it('offers only existing continuations from the matched before-position', () => {
    const result = compare('1. e4 e5 2. d4 *', [course('a', '1. e4 e5 2. Nf3 *'), course('b', '1. e4 e5 2. Bc4 *'), course('other', '1. d4 d5 *')])
    expect(result.firstDivergence.alternatives).toEqual([
      { courseId: 'a', preparedPly: 2, san: 'Nf3' }, { courseId: 'b', preparedPly: 2, san: 'Bc4' },
    ])
  })

  it('accepts incomplete games and handles empty game or routes', () => {
    const routes = [course('a', '1. e4 e5 2. Nf3 *')]
    expect(compare('1. e4 *', routes).status).toBe('covered')
    expect(compare('*', routes).status).toBe('empty')
    expect(compare('1. e4 *', []).status).toBe('empty')
    expect(compare('1. e4 *', [{ id: 'empty', moves: [] }]).status).toBe('empty')
  })

  it('explicitly rejects nonstandard starts and variants', () => {
    const routes = [course('a', '1. e4 e5 *')]
    const custom = '[SetUp "1"]\n[FEN "8/8/8/8/8/8/4K3/7k w - - 0 1"]\n\n1. Kf3 *'
    expect(compare(custom, routes).status).toBe('unsupported-start')
    expect(compare('[Variant "Chess960"]\n\n1. e4 *', routes).status).toBe('unsupported-start')
    expect(compare('[Variant "Standard"]\n\n1. e4 *', routes).status).toBe('covered')
  })

  it('preserves input documents/routes and keeps subsequent comparisons valid', () => {
    const actual = doc('1. g3 d5 2. Nf3 *'), routes = [course('a', '1. Nf3 d5 2. g3 *')]
    const before = JSON.stringify({ actual, routes })
    const result = compareGameToRepertoire(actual, routes, 'w')
    expect(JSON.stringify({ actual, routes })).toBe(before)
    result.rows[0].alternatives[0].san = 'changed'
    expect(compareGameToRepertoire(actual, routes, 'w').rows[0].alternatives[0].san).toBe('Nf3')
    expect(compare('1. e4 *', routes).transpositions).toEqual([])
    expect(compareGameToRepertoire(actual, routes, 'w').status).toBe('covered')
  })

  it('retains actual FENs and rejects an invalid selected side', () => {
    const actual = doc('1. e4 e5 *')
    const routes = [course('a', '1. e4 e5 *')]
    const result = compareGameToRepertoire(actual, routes, 'b')
    expect(result.rows.map(row => row.fenBefore)).toEqual(actual.fens.slice(0, -1))
    expect(result.rows.map(row => row.fenAfter)).toEqual(actual.fens.slice(1))
    expect(() => compareGameToRepertoire(actual, routes, 'x')).toThrow('Colore')
  })
})
