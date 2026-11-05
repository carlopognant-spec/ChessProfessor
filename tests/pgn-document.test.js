import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { IDBFactory } from 'fake-indexeddb'
import { webcrypto, createHash } from 'node:crypto'
import { parsePgnDocument } from '../src/lib/pgnDocument.js'
import { createGameArchive, describePgn } from '../src/lib/gameArchive.js'
import { documentStructure, nestedPgn, pgnCases } from './fixtures/pgn-rav.js'

const options = () => ({ indexedDB: new IDBFactory(), crypto: webcrypto })

describe('lossless structured PGN documents', () => {
  it.each(pgnCases)('%s survives archive close, reopen, export and import', async (_, pgn) => {
    const original = parsePgnDocument(pgn), opts = options()
    const archive = createGameArchive(opts)
    const { record } = await archive.save({ pgn })
    expect(documentStructure(record.pgnDocument)).toEqual(documentStructure(original))
    await archive.close()
    const reopened = createGameArchive(opts)
    const saved = await reopened.get(record.id)
    const imported = describePgn(saved.pgn)
    expect(documentStructure(imported.document)).toEqual(documentStructure(original))
    expect(imported.document.sourcePgn).toBe(pgn)
    expect((await reopened.save({ pgn: imported.pgn })).duplicate).toBe(true)
    await reopened.close()
  })

  it('associates siblings and nested alternatives with their actual starting positions', () => {
    const doc = parsePgnDocument(nestedPgn)
    const [e4, queenPawn, english] = doc.root.variations
    const d4 = queenPawn.variations[0]
    const [d5, indian] = d4.variations
    const nf6 = indian.variations[0]
    expect(doc.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])
    expect(doc.root.comment).toBe('Initial comment')
    expect(e4.suffix).toEqual(['!']); expect(e4.nag).toEqual(['1'])
    expect(e4.comment).toContain('[%clk 0:10:00]')
    expect(queenPawn.comment).toBe('Queen pawn')
    expect(e4.fenBefore).toBe(d4.fenBefore)
    expect(english.variations[0].fenBefore).toBe(doc.baseFen)
    expect(nf6.fenBefore).toBe(d5.fenBefore)
    expect(nf6.comment).toBe('Indian'); expect(nf6.nag).toEqual(['5'])
    const game = new Chess(); game.move('d4'); game.move('Nf6')
    expect(nf6.fenAfter).toBe(game.fen())
    expect(doc.result).toBe('1-0')
  })

  it('does not deduplicate different RAV trees or annotation payloads', async () => {
    const archive = createGameArchive(options())
    const first = await archive.save({ pgn: '1. e4 (1. d4) e5 *' })
    const other = await archive.save({ pgn: '1. e4 (1. c4) e5 *' })
    expect(other.record.id).not.toBe(first.record.id)
    const annotated = await archive.save({ pgn: '1. e4 {a  b} e5 *' })
    const changedComment = await archive.save({ pgn: '1. e4 {a b} e5 *' })
    expect(annotated.record.id).not.toBe(changedComment.record.id)
    const eofComment = await archive.save({ pgn: '1. e4 ;payload  ' })
    const changedEofComment = await archive.save({ pgn: '1. e4 ;payload' })
    expect(eofComment.record.pgn).toBe('1. e4 ;payload  ')
    expect(eofComment.record.id).not.toBe(changedEofComment.record.id)
    expect((await archive.save({ pgn: '1.   e4 (1. d4)  e5 *' })).duplicate).toBe(true)
    await archive.close()
  })

  it.each([
    '', 'not PGN', '1. e4 (1. e5) e5 *', '1. e4 (1. d4 d5 (1... e4)) e5 *',
    '1. e4 () e5 *', '1. e4 (1. d4 e5 *', '1. e4 * 1. d4 *',
    '[Result "1-0"]\n\n1. e4 0-1', '[SetUp "1"]\n\n1. e4 *',
    '[Result "unknown"]\n\n1. e4',
    '[Event "escaped \\"quote\\""]\n\n1. e4 *', '1. e4 $1 {a} {b} e5 *',
    '1. e4 (1. d4 1/2-1/2) e5 *', '%escape line\n1. e4 *',
  ])('rejects invalid or unsupported PGN without writing archive: %s', async pgn => {
    const archive = createGameArchive(options())
    const previous = await archive.save({ pgn: '1. e4 e5 *' })
    await expect(archive.save({ pgn })).rejects.toThrow()
    expect(await archive.list()).toEqual([previous.record])
    await archive.close()
  })

  it('reopens old records without a document field, keeping their ID and metadata on save', async () => {
    const opts = options(), game = new Chess()
    game.loadPgn('1. e4 {old comment} e5 *')
    const pgn = game.pgn(), id = createHash('sha256').update(pgn).digest('hex')
    const legacy = { id, schemaVersion: 1, pgn, title: 'Old archive', importedAt: '2026-01-01', updatedAt: '2026-01-01' }
    await new Promise((resolve, reject) => {
      const request = opts.indexedDB.open('chessprofessor-games', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('games', { keyPath: 'id' })
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('games', 'readwrite')
        tx.objectStore('games').put(legacy)
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => reject(tx.error)
      }
    })
    const archive = createGameArchive(opts), reopened = await archive.get(id)
    expect(reopened).toEqual(legacy)
    expect(describePgn(reopened.pgn).moves).toEqual(['e4', 'e5'])
    const updated = await archive.save({ pgn: reopened.pgn })
    expect(updated.duplicate).toBe(true)
    expect(updated.record).toMatchObject({ id, title: legacy.title, importedAt: legacy.importedAt })
    expect(updated.record.pgnDocument.schemaVersion).toBe(1)
    await archive.close()
  })
})
