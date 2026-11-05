import { describe, expect, it } from 'vitest'
import { addPgnLine, parsePgnDocument } from '../src/lib/pgnDocument.js'
import { emptyPgnDocument, indexPgnTree, nextTreeNode } from '../src/lib/pgnTreeNavigation.js'
import { nestedPgn } from './fixtures/pgn-rav.js'

describe('cached navigation over the PGN tree', () => {
  it('indexes imported branches with the original prefix, FEN and move numbering', () => {
    const document = parsePgnDocument(nestedPgn), index = indexPgnTree(document)
    expect(index.mainline.moves).toEqual(document.moves)
    expect(index.mainline.fens).toEqual(document.fens)
    const rootAlternative = nextTreeNode(index, null, 'd4')
    expect(rootAlternative.line.moves).toEqual(['d4', 'd5', 'c4'])
    const nested = nextTreeNode(index, rootAlternative.id, 'Nf6')
    expect(nested.line.moves).toEqual(['d4', 'Nf6', 'c4'])
    expect(nested.line.fens[nested.ply]).toBe(nested.node.fenAfter)
    expect(nested.side).toBe('b'); expect(nested.moveNumber).toBe(1)
    expect(index.byHistory.get(JSON.stringify(['e4', 'e5', 'Bc4', 'Nf6'])).san).toBe('Nf6')
  })
  it('has a reusable initial route for an empty game', () => {
    const index = indexPgnTree(emptyPgnDocument())
    expect(index.mainline.moves).toEqual([])
    expect(index.mainline.fens).toHaveLength(1)
  })
  it('prefers the main continuation over a RAV repeating the final SAN', () => {
    const doc = addPgnLine(parsePgnDocument('1. e4 e5 *'), [0, 0], ['Nf3'])
    const index = indexPgnTree(doc)
    expect(nextTreeNode(index, '0', 'e5').id).toBe('0.0')
  })
  it('does not replay or parse when reading precomputed routes repeatedly', () => {
    const document = parsePgnDocument(nestedPgn), index = indexPgnTree(document)
    const routes = [...index.lines.values()]
    for (let i = 0; i < 1000; i++) for (const line of routes) {
      expect(line.fens).toHaveLength(line.moves.length + 1)
      expect(index.lines.get(line.id)).toBe(line)
    }
  })
})
