import { describe, expect, it, vi } from 'vitest'
import { Chess } from 'chess.js'
import { addPgnLine, parsePgnDocument } from '../src/lib/pgnDocument.js'
import { nestedPgn, documentStructure } from './fixtures/pgn-rav.js'
import { emptyRepertoires, validateRepertoires, createRepertoire, updateRepertoire, deleteRepertoire,
  saveRepertoireDocument, deleteRepertoireDocument, repertoireCourses, previewRepertoirePgn } from '../src/lib/personalRepertoires.js'

const copy = value => JSON.parse(JSON.stringify(value))
function initial(pgn = '1. e4 (1. d4 d5 2. c4) e5 2. Nf3 *') {
  let state = createRepertoire(emptyRepertoires(), { name: 'Bianco', side: 'w' })
  const repId = state.repertoires[0].id
  state = saveRepertoireDocument(state, repId, { pgn, provenance: { kind: 'pgn' } })
  return { state, repId, doc: state.repertoires[0].documents[0] }
}

describe('local versioned personal repertoire data', () => {
  it('keeps all mutation timestamps valid after the system clock moves backward', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-11-05T12:45:00.000Z'))
      const { state, repId, doc } = initial()
      vi.setSystemTime(new Date('2026-11-05T11:00:00.000Z'))
      const renamed = updateRepertoire(state, repId, { name: 'Rinominato' })
      const edited = saveRepertoireDocument(renamed, repId, { id: doc.id, pgn: '1. d4 d5 *' })
      const added = saveRepertoireDocument(edited, repId, { pgn: '1. c4 e5 *' })
      const deletedDoc = deleteRepertoireDocument(added, repId, doc.id)
      const deletedRep = deleteRepertoire(deletedDoc, repId)
      for (const next of [renamed, edited, added, deletedDoc, deletedRep]) {
        expect(validateRepertoires(copy(next))).toEqual(next)
        expect(next.repertoires[0].updatedAt).toBe('2026-11-05T12:45:00.000Z')
      }
      expect(edited.repertoires[0].documents[0].createdAt).toBe(doc.createdAt)
      expect(edited.repertoires[0].documents[0].history[0].at).toBe(doc.updatedAt)
    } finally { vi.useRealTimers() }
  })

  it('creates independent multiple UUID repertoires and keeps metadata through reload', () => {
    const one = createRepertoire(emptyRepertoires(), { name: ' Bianco ', side: 'w' })
    const two = createRepertoire(one, { name: 'Nero', side: 'b' })
    expect(two.repertoires).toHaveLength(2)
    expect(two.repertoires[0].id).not.toBe(two.repertoires[1].id)
    expect(two.repertoires.map(rep => rep.name)).toEqual(['Bianco', 'Nero'])
    expect(validateRepertoires(copy(two))).toEqual(two)
    expect(one.repertoires).toHaveLength(1)
    const changed = updateRepertoire(two, two.repertoires[0].id, { name: 'Italiane', side: 'b' })
    expect(changed.repertoires[0]).toMatchObject({ name: 'Italiane', side: 'b', revision: 2 })
    expect(changed.repertoires[0].createdAt).toBe(two.repertoires[0].createdAt)
    expect(two.repertoires[0].name).toBe('Bianco')
    expect(() => createRepertoire(two, { name: '', side: 'w' })).toThrow()
    expect(() => updateRepertoire(two, two.repertoires[0].id, { side: 'x' })).toThrow()
  })

  it('preserves nested RAV, comments, annotations and exact PGN roundtrip', () => {
    const { state, doc } = initial(nestedPgn)
    expect(doc.pgn).toBe(nestedPgn)
    expect(documentStructure(parsePgnDocument(doc.pgn))).toEqual(documentStructure(parsePgnDocument(nestedPgn)))
    expect(previewRepertoirePgn(doc.pgn).lineCount).toBe(6)
    expect(repertoireCourses(state)).toHaveLength(6)
    expect(repertoireCourses(state).some(course => course.moves.join(' ') === 'd4 Nf6 c4')).toBe(true)
    expect(repertoireCourses(state).some(course => course.moves.join(' ') === 'e4 e5 Bc4 Nf6')).toBe(true)
    expect(validateRepertoires(copy(state))).toEqual(state)
    const imported = initial(doc.pgn)
    expect(repertoireCourses(imported.state).map(course => course.moves)).toEqual(repertoireCourses(state).map(course => course.moves))
  })

  it('retains unchanged line identities and archives changed/removed sequences without assigning their history', () => {
    const { state, repId, doc } = initial()
    const courses = repertoireCourses(state), branch = courses.find(course => course.moves[0] === 'd4')
    const old = courses.find(course => course.moves[0] === 'e4')
    const changed = saveRepertoireDocument(state, repId, { id: doc.id, pgn: '1. e4 (1. d4 d5 2. c4) c5 2. Nf3 *' })
    const current = repertoireCourses(changed)
    expect(current.find(course => course.moves[0] === 'd4').id).toBe(branch.id)
    expect(current.find(course => course.moves[0] === 'e4').id).not.toBe(old.id)
    expect(current.find(course => course.moves[0] === 'e4').lineRevision).toBe(2)
    expect(changed.repertoires[0].documents[0].history[0]).toMatchObject({ pgn: doc.pgn, lines: doc.lines, revision: 1 })
    expect(validateRepertoires(copy(changed))).toEqual(changed)
    const removed = saveRepertoireDocument(changed, repId, { id: doc.id, pgn: '1. d4 d5 2. c4 *' })
    expect(repertoireCourses(removed).map(course => course.id)).toEqual([branch.id])
    expect(removed.repertoires[0].documents[0].history).toHaveLength(2)
    expect(validateRepertoires(copy(removed))).toEqual(removed)
    expect(state.repertoires[0].documents[0].history).toEqual([])
  })

  it('does not invalidate an identical sequence when renaming, reordering or editing comments', () => {
    const { state, repId, doc } = initial()
    const before = repertoireCourses(state)
    const renamed = updateRepertoire(state, repId, { name: 'Nuovo nome' })
    expect(repertoireCourses(renamed).map(course => course.id)).toEqual(before.map(course => course.id))
    const updated = saveRepertoireDocument(renamed, repId, { id: doc.id,
      pgn: '{Commento personale} 1. d4 (1. e4 e5 2. Nf3) d5 2. c4 *' })
    expect(repertoireCourses(updated).map(course => course.id).sort()).toEqual(before.map(course => course.id).sort())
    expect(validateRepertoires(copy(updated))).toEqual(updated)
  })

  it('adds a variation through the existing editor without losing siblings or changing their IDs', () => {
    const { state, repId, doc } = initial(nestedPgn)
    const before = repertoireCourses(state)
    const added = addPgnLine(parsePgnDocument(doc.pgn), [], ['g3', 'd5', 'Bg2'])
    const next = saveRepertoireDocument(state, repId, { id: doc.id, pgn: added.sourcePgn })
    expect(repertoireCourses(next)).toHaveLength(before.length + 1)
    for (const course of before) expect(repertoireCourses(next).find(row => row.id === course.id)?.moves).toEqual(course.moves)
    expect(next.repertoires[0].documents[0].pgn).toContain('Nf6!? $5 {Indian}')
    expect(validateRepertoires(copy(next))).toEqual(next)
  })

  it('tombstones documents and repertoires while retaining content and previous revisions', () => {
    const { state, repId, doc } = initial()
    const updated = saveRepertoireDocument(state, repId, { id: doc.id, pgn: '1. d4 d5 *' })
    const deletedDoc = deleteRepertoireDocument(updated, repId, doc.id)
    expect(repertoireCourses(deletedDoc)).toEqual([])
    expect(deletedDoc.repertoires[0].documents[0]).toMatchObject({ pgn: '1. d4 d5 *', history: [{ pgn: doc.pgn }] })
    expect(deletedDoc.repertoires[0].documents[0].deletedAt).toBeTruthy()
    const deletedRep = deleteRepertoire(updated, repId)
    expect(repertoireCourses(deletedRep)).toEqual([])
    expect(deletedRep.repertoires[0].documents).toEqual(updated.repertoires[0].documents)
    expect(validateRepertoires(copy(deletedDoc))).toEqual(deletedDoc)
    expect(validateRepertoires(copy(deletedRep))).toEqual(deletedRep)
    expect(() => saveRepertoireDocument(deletedRep, repId, { pgn: '1. e4 *' })).toThrow()
  })

  it('deduplicates library sequences and exact imports without mutating library course objects', () => {
    const { state, repId, doc } = initial('1. e4 e5 *')
    const original = copy(state)
    const provenance = { kind: 'library', courseId: 'italian', sourceRevision: '{"moves":["e4","e5"]}' }
    expect(saveRepertoireDocument(state, repId, { pgn: '1. e4 e5 *', provenance })).toBe(state)
    expect(saveRepertoireDocument(state, repId, { pgn: '1. e4 1... e5 *', provenance })).toBe(state)
    expect(saveRepertoireDocument(state, repId, { id: doc.id, pgn: doc.pgn })).toBe(state)
    expect(state).toEqual(original)
    const other = saveRepertoireDocument(state, repId, { pgn: '1. d4 d5 *', provenance })
    expect(repertoireCourses(other)).toHaveLength(2)
    expect(other.repertoires[0].documents[1].provenance).toEqual(provenance)
  })

  it('distinguishes transposed full sequences in the same repertoire and independent repertoire contexts', () => {
    const { state, repId } = initial('1. Nf3 d5 2. g3 *')
    let next = saveRepertoireDocument(state, repId, { pgn: '1. g3 d5 2. Nf3 *' })
    next = createRepertoire(next, { name: 'Altro', side: 'b' })
    next = saveRepertoireDocument(next, next.repertoires[1].id, { pgn: '1. Nf3 d5 2. g3 *' })
    const courses = repertoireCourses(next)
    expect(courses).toHaveLength(3)
    expect(new Set(courses.map(course => course.id)).size).toBe(3)
    const positions = courses.map(course => { const game = new Chess(); course.moves.forEach(san => game.move(san)); return game.fen().split(' ').slice(0, 4).join(' ') })
    expect(new Set(positions).size).toBe(1)
    expect(validateRepertoires(copy(next))).toEqual(next)
  })

  it('allows an empty manual board while refusing illegal, malformed, multiple-game and unsupported PGN', () => {
    const { state } = initial('*')
    expect(repertoireCourses(state)).toEqual([])
    expect(validateRepertoires(copy(state))).toEqual(state)
    for (const pgn of ['1. e5 *', '1. e4 (1. d4', '1. e4 *\n\n1. d4 *', '[Variant "Chess960"]\n1. e4 *',
      '[SetUp "1"]\n[FEN "7k/8/8/8/8/8/8/K7 b - - 0 40"]\n40... Kh7 *', ' '.repeat(200001)]) {
      expect(() => previewRepertoirePgn(pgn), pgn.slice(0, 50)).toThrow()
    }
  })

  it('rejects corrupted and unknown schema versions without changing the original value', () => {
    const { state } = initial()
    expect(validateRepertoires(null)).toEqual(emptyRepertoires())
    for (const change of [raw => { raw.version = 0 }, raw => { raw.version = 2 }, raw => { raw.repertoires[0].side = 'x' },
      raw => { raw.repertoires[0].documents[0].lines[0].moves = ['e5'] },
      raw => { raw.repertoires[0].documents[0].lines[0].id = raw.repertoires[0].id },
      raw => { raw.repertoires[0].documents[0].revision = 2 },
      raw => { raw.repertoires.push(copy(raw.repertoires[0])) }]) {
      const corrupted = copy(state); change(corrupted)
      const original = JSON.stringify(corrupted)
      expect(() => validateRepertoires(corrupted)).toThrow()
      expect(JSON.stringify(corrupted)).toBe(original)
    }
  })
})
