import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { addPgnLine, parsePgnDocument, pgnArchiveIdentity } from '../src/lib/pgnDocument.js'
import { documentStructure, nestedPgn } from './fixtures/pgn-rav.js'

function roundtrip(document) {
  expect(documentStructure(parsePgnDocument(document.sourcePgn))).toEqual(documentStructure(document))
  return document
}
const first = node => node.move ? node : node.variations[0]

describe('explicit persistent PGN line additions', () => {
  it('adds siblings without promoting them, retaining every existing annotated branch and source payload', () => {
    const original = parsePgnDocument(nestedPgn), before = JSON.stringify(original)
    const added = roundtrip(addPgnLine(original, [], ['g3', 'd5', 'Bg2']))
    expect(added.moves).toEqual(original.moves)
    expect(added.result).toBe(original.result)
    expect(added.headers).toEqual(original.headers)
    expect(added.root.variations.slice(0, 3)).toEqual(original.root.variations)
    expect(first(added.root.variations[3]).san).toBe('g3')
    expect(added.sourcePgn).toContain('e4! $1 {main e4 [%clk 0:10:00]}')
    expect(added.sourcePgn).toContain('Nf6!? $5 {Indian}')
    expect(added.sourcePgn).toContain('({Queen pawn} 1. d4 d5 (1... Nf6!? $5 {Indian} 2. c4) 2. c4)')
    const other = roundtrip(addPgnLine(added, [], ['b3', 'e5']))
    expect(first(other.root.variations[4]).san).toBe('b3')
    expect(other.root.variations.slice(0, 4)).toEqual(added.root.variations)
    expect(pgnArchiveIdentity(other)).not.toBe(pgnArchiveIdentity(added))
    expect(JSON.stringify(original)).toBe(before)
  })

  it('follows existing sibling and nested SANs and appends at the chosen branch leaf', () => {
    const original = parsePgnDocument(nestedPgn)
    const added = roundtrip(addPgnLine(original, [], ['d4', 'Nf6', 'c4', 'g6']))
    const indian = added.root.variations[1].variations[0].variations[1].variations[0]
    expect(indian.san).toBe('Nf6')
    expect(indian.comment).toBe('Indian')
    expect(indian.variations[0].san).toBe('c4')
    expect(indian.variations[0].variations[0].san).toBe('g6')
    expect(added.moves).toEqual(original.moves)
    expect(added.root.variations).toHaveLength(3)
    expect(addPgnLine(added, [], ['d4', 'Nf6', 'c4', 'g6']).sourcePgn).toBe(added.sourcePgn)
    expect(addPgnLine(original, [], ['e2e4', 'e7e5']).sourcePgn).toBe(original.sourcePgn)
  })

  it('adds a nested alternative while keeping its existing continuation', () => {
    const original = parsePgnDocument('1. e4 (1. d4 d5 2. c4) e5 *')
    const added = roundtrip(addPgnLine(original, [1, 0], ['Nf6', 'c4']))
    const queenPawn = added.root.variations[1].variations[0]
    expect(queenPawn.variations[0].san).toBe('d5')
    expect(queenPawn.variations[0].variations[0].san).toBe('c4')
    expect(queenPawn.variations[1].variations[0].san).toBe('Nf6')
    expect(queenPawn.variations[1].variations[0].variations[0].san).toBe('c4')
    expect(added.moves).toEqual(['e4', 'e5'])
  })

  it('preserves an imported finished mainline and result using a repeated last-move RAV, deduplicated on later saves', () => {
    const original = parsePgnDocument('[Event "Resigned"]\n[Result "1-0"]\n\n1. e4 e5 1-0 {after result}')
    const added = roundtrip(addPgnLine(original, [0, 0], ['Nf3', 'Nc6']))
    expect(added.moves).toEqual(original.moves)
    expect(added.fens).toEqual(original.fens)
    expect(added.result).toBe('1-0')
    expect(added.headers).toEqual(original.headers)
    expect(added.root.variations[0].variations[0]).toEqual(original.root.variations[0].variations[0])
    const repeated = added.root.variations[0].variations[1].variations[0]
    expect(repeated.san).toBe('e5')
    expect(repeated.variations[0].san).toBe('Nf3')
    expect(repeated.variations[0].variations[0].san).toBe('Nc6')
    expect(added.sourcePgn).toContain('1-0 {after result}')
    expect(addPgnLine(added, [0, 0], ['Nf3', 'Nc6']).sourcePgn).toBe(added.sourcePgn)
    expect(addPgnLine(added, [], ['e4', 'e5', 'Nf3', 'Nc6']).sourcePgn).toBe(added.sourcePgn)
    const sibling = roundtrip(addPgnLine(added, [0, 0], ['Bc4']))
    expect(sibling.moves).toEqual(original.moves)
    expect(sibling.root.variations[0].variations).toHaveLength(2)
    expect(first(sibling.root.variations[0].variations[1]).variations).toHaveLength(2)
  })

  it('extends a persistent non-mainline branch normally, without repeating its endpoint', () => {
    const original = parsePgnDocument('1. e4 (1. d4 d5) e5 *')
    const added = roundtrip(addPgnLine(original, [1, 0, 0], ['c4', 'e6']))
    const d5 = added.root.variations[1].variations[0].variations[0]
    expect(d5.variations[0].san).toBe('c4')
    expect(d5.variations[0].variations[0].san).toBe('e6')
    expect(added.root.variations[1].variations[0].variations).toHaveLength(1)
    expect(added.moves).toEqual(original.moves)
  })

  it('preserves comments both before and after the result even when the parser folds the latter', () => {
    const original = parsePgnDocument('1. e4 {before result} * {after result}')
    expect(original.root.variations[0].comment).toBe('after result')
    const added = roundtrip(addPgnLine(original, [], ['d4']))
    expect(added.sourcePgn).toContain('{before result}')
    expect(added.sourcePgn).toContain('* {after result}')
    expect(added.root.variations[0]).toEqual(original.root.variations[0])
    expect(added.sourcePgn.match(/\{before result\}/g)).toHaveLength(1)
    expect(added.sourcePgn.match(/\{after result\}/g)).toHaveLength(1)
  })

  it('handles compact numbering, suffixes, NAGs and adjacent result markers without touching their payloads', () => {
    const source = '[Event "Headers (x) {y}; payload"]\n\n{start}1.e4!?$1{a (b) [c]; }(1.d4{d})1...e5*{end}'
    const original = parsePgnDocument(source)
    const added = roundtrip(addPgnLine(original, [], ['d4', 'd5']))
    expect(added.moves).toEqual(original.moves)
    expect(added.headers).toEqual(original.headers)
    expect(added.root.variations[0]).toEqual(original.root.variations[0])
    expect(added.sourcePgn).toContain('1.e4!?$1{a (b) [c]; }')
    expect(added.sourcePgn).toContain('1...e5*{end}')
  })

  it('accepts standalone and compact black ellipses supported by the installed grammar', () => {
    for (const source of ['1. e4 ... e5 *', '1.e4 ...e5*']) {
      const original = parsePgnDocument(source)
      const added = roundtrip(addPgnLine(original, [], ['d4']))
      expect(added.moves).toEqual(original.moves)
      expect(added.root.variations[0]).toEqual(original.root.variations[0])
    }
  })

  it('reuses the matching continuation when imported siblings repeat the same first SAN', () => {
    const source = '1. e4 e5 (1... e5 2. Nf3) (1... e5 2. Bc4) *'
    const original = parsePgnDocument(source)
    expect(addPgnLine(original, [0, 0], ['Bc4']).sourcePgn).toBe(source)
    const extended = roundtrip(addPgnLine(original, [0, 0], ['Bc4', 'Nf6']))
    expect(extended.moves).toEqual(original.moves)
    expect(extended.root.variations[0].variations).toHaveLength(3)
    const matching = extended.root.variations[0].variations[2].variations[0]
    expect(matching.variations[0].san).toBe('Bc4')
    expect(matching.variations[0].variations[0].san).toBe('Nf6')
    expect(extended.root.variations[0].variations[1]).toEqual(original.root.variations[0].variations[1])
  })

  it('keeps an EOF semicolon comment and its whitespace when appending or adding a sibling', () => {
    const source = '1. e4 ;EOF payload  ', original = parsePgnDocument(source)
    const branch = roundtrip(addPgnLine(original, [], ['d4']))
    expect(branch.sourcePgn.startsWith(source)).toBe(true)
    expect(branch.root.variations[0].comment).toBe(original.root.variations[0].comment)
    const appended = roundtrip(addPgnLine(original, [0], ['e5'], { preserveMainline: false }))
    expect(appended.sourcePgn.startsWith(source)).toBe(true)
    expect(appended.moves).toEqual(['e4', 'e5'])
    expect(appended.root.variations[0].comment).toBe(original.root.variations[0].comment)
  })

  it.each([new Chess(), new Chess('7k/8/8/8/8/8/8/K7 b - - 0 40')])('starts a free empty document and grows its mainline explicitly', game => {
    const baseFen = game.fen(), sourcePgn = game.pgn()
    const empty = { schemaVersion: 1, headers: game.getHeaders(), result: '*', baseFen, sourcePgn,
      root: { variations: [], fenBefore: baseFen, fenAfter: baseFen }, moves: [], fens: [baseFen] }
    const sans = game.turn() === 'w' ? ['e4', 'e5'] : ['Kh7', 'Kb2']
    const added = roundtrip(addPgnLine(empty, [], sans, { preserveMainline: false }))
    expect(added.moves).toEqual(sans)
    expect(added.baseFen).toBe(baseFen)
    const next = game.turn() === 'w' ? 'Nf3' : 'Kh6'
    const grown = roundtrip(addPgnLine(added, [0, 0], [next], { preserveMainline: false }))
    expect(grown.moves).toEqual([...sans, next])
    expect(empty.moves).toEqual([])
  })

  it('rejects stale paths and illegal continuations before changing any source or node', () => {
    const original = parsePgnDocument(nestedPgn), before = JSON.stringify(original)
    expect(() => addPgnLine(original, [999], ['e4'])).toThrow()
    expect(() => addPgnLine(original, [-1], ['e4'])).toThrow()
    expect(() => addPgnLine(original, [], ['e5'])).toThrow()
    expect(() => addPgnLine(original, [], ['e4', 'e4'])).toThrow()
    expect(() => addPgnLine(original, [], [null])).toThrow()
    expect(JSON.stringify(original)).toBe(before)
  })
})
