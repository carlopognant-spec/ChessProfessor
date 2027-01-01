import { Chess } from 'chess.js'
import { parsePgnDocument, pgnArchiveIdentity } from './pgnDocument.js'
import { isAnalysisCurrent } from './analysisMetadata.js'
import { refinementFor } from './analysisRefinement.js'
import {mergeGrandeProof} from './grandeProofs.js'
import {mergeNativeProof} from './nativeEvidence.js'
import { sacrificeSearchFor, preferredSacrificeConfirmation, mergeRecoveryProofs,mergeSacrificeAttempts } from './sacrificeSearches.js'
import { appendHistory, historyKey, refinementHistoryMatches, uciOf } from './analysisHistory.js'

export const ARCHIVE_SCHEMA_VERSION = 1
export const ANALYSIS_SCHEMA_VERSION = 1

export function describePgn(pgn) {
  const document = parsePgnDocument(pgn)
  return { pgn: document.sourcePgn, moves: document.moves, headers: { ...document.headers, Result: document.result },
    baseFen: document.baseFen, document }
}

export function validatedAnalysis(pgn, entries = []) {
  const { baseFen, moves } = describePgn(pgn)
  const game = new Chess(baseFen)
  let history = { initialFen: game.fen(), moves: [] }
  if (!Array.isArray(entries) || entries.length > moves.length) return []
  for (const [index, entry] of entries.entries()) {
    const before = game.fen()
    const rootHistory = history
    const playedUci = uciOf(game.move(moves[index]))
    history = appendHistory(history, playedUci)
    if (entry?.ply !== index + 1 || entry.playedMove !== moves[index]
      || entry.fenBefore !== before || entry.fenAfter !== game.fen()) return []
    if (Object.hasOwn(entry, 'playedUci') && entry.playedUci !== playedUci
      || Object.hasOwn(entry, 'uci') && entry.uci !== playedUci) return []
    if (entry.engine?.history || entry.playedEngine?.history) {
      if (historyKey(entry.engine?.history) !== historyKey(rootHistory)
        || historyKey(entry.playedEngine?.history) !== historyKey(history)) return []
    }
    if (!refinementHistoryMatches(entry)) return []
  }
  return entries
}

export function archiveAnalysisStatus(record) {
  if (!record.analysisEntries?.length) return 'none'
  try {
    if (record.analysisSchemaVersion !== ANALYSIS_SCHEMA_VERSION || !isAnalysisCurrent(record)
      || validatedAnalysis(record.pgn, record.analysisEntries).length !== record.analysisEntries.length
      || !record.analysisEntries.every(entry => isAnalysisCurrent(entry)
        && isAnalysisCurrent({ analysisMetadata: entry.engine?.analysisMetadata })
        && isAnalysisCurrent({ analysisMetadata: entry.playedEngine?.analysisMetadata }))) return 'stale'
    return 'current'
  } catch { return 'stale' }
}

async function archiveId(document, crypto) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pgnArchiveIdentity(document.document)))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function storageError(error) {
  if (error?.name === 'QuotaExceededError') return new Error('Spazio del browser esaurito. Esporta o elimina alcune partite e riprova.')
  return new Error(`Archivio locale non disponibile: ${error?.message ?? 'IndexedDB non accessibile'}. Nessuna partita è stata salvata.`)
}

export function createGameArchive(options = {}) {
  let indexedDB
  try { indexedDB = Object.hasOwn(options, 'indexedDB') ? options.indexedDB : globalThis.indexedDB }
  catch { indexedDB = null }
  const { crypto = globalThis.crypto, databaseName = 'chessprofessor-games' } = options
  let databasePromise
  const open = () => {
    if (!indexedDB) return Promise.reject(storageError())
    if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
      let blocked = false
      const request = indexedDB.open(databaseName, ARCHIVE_SCHEMA_VERSION)
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('games')) request.result.createObjectStore('games', { keyPath: 'id' })
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () => { blocked = true; reject(new Error('Archivio occupato: chiudi le altre schede di ChessProfessor e riprova.')) }
      request.onsuccess = () => {
        const db = request.result
        if (blocked) { db.close(); return }
        db.onversionchange = () => { db.close(); databasePromise = undefined }
        resolve(db)
      }
    }).catch(error => { databasePromise = undefined; throw storageError(error) })
    return databasePromise
  }
  const transaction = async (mode, work) => {
    const db = await open()
    return new Promise((resolve, reject) => {
      let result
      let tx
      try {
        tx = db.transaction('games', mode)
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject(storageError(tx.error))
        tx.onerror = () => {} // Abort is the final outcome; never report a save on request success.
        work(tx.objectStore('games'), value => { result = value }, error => { tx.abort(); reject(storageError(error)) })
      } catch (error) { tx?.abort(); reject(storageError(error)) }
    })
  }
  return {
    list: () => transaction('readonly', (store, done) => {
      const request = store.getAll()
      request.onsuccess = () => done(request.result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    }),
    get: id => transaction('readonly', (store, done) => {
      const request = store.get(id)
      request.onsuccess = () => done(request.result ?? null)
    }),
    async save({ pgn, title, analysisEntries = [] }) {
      const document = describePgn(pgn)
      if (!crypto?.subtle) throw new Error('Per salvare le partite apri l’app tramite HTTPS o localhost.')
      const id = await archiveId(document, crypto)
      const entries = validatedAnalysis(document.pgn, analysisEntries)
      if (entries.length !== analysisEntries.length) throw new Error('L’analisi non corrisponde alla partita: salvataggio annullato.')
      return transaction('readwrite', (store, done, fail) => {
        const request = store.get(id)
        request.onsuccess = () => {
          try {
            const previous = request.result
            const now = new Date().toISOString()
            const record = {
              ...previous, id, schemaVersion: ARCHIVE_SCHEMA_VERSION, pgn: document.pgn, pgnDocument: document.document,
              title: title?.trim() || previous?.title || `${document.headers.White || 'Bianco'} – ${document.headers.Black || 'Nero'}`,
              players: { white: document.headers.White ?? '?', black: document.headers.Black ?? '?' },
              date: document.headers.Date ?? '?', result: document.headers.Result ?? '*',
              importedAt: previous?.importedAt ?? now, updatedAt: now,
            }
            // Saving without analysis never deletes a previously stored analysis.
            if (entries.length && !(archiveAnalysisStatus(previous ?? {}) === 'current'
              && entries.length < previous.analysisEntries.length && entries.every(isAnalysisCurrent))) {
              record.analysisEntries = structuredClone(entries.map((entry, index) => {
                const old = previous?.analysisEntries?.[index]
                if (!entry.classificationOrigin && (entry.classificationDecision || old?.classificationDecision || old?.classificationOrigin)
                  && old?.fenBefore === entry.fenBefore && old.fenAfter === entry.fenAfter) {
                  entry = { ...entry, classificationOrigin: old.classificationOrigin ?? old.classificationDecision
                    ?? { schemaVersion: 0, classification: old.classification ?? null, policy: null } }
                }
                const prior = old?.fenBefore === entry.fenBefore && old.fenAfter === entry.fenAfter
                  && historyKey(old.engine?.history) === historyKey(entry.engine?.history)
                  && historyKey(old.playedEngine?.history) === historyKey(entry.playedEngine?.history) ? refinementFor(old) : null
                if (!prior) return entry
                const current = refinementFor(entry)
                const grandeProof = mergeGrandeProof(entry,old.refinement?.grandeProof,entry.refinement?.grandeProof)
                const nativeProof=mergeNativeProof(entry,old.refinement?.nativeProof,entry.refinement?.nativeProof)
                const sacrifices = new Map()
                for (const source of [old, entry]) for (const row of source.refinement?.sacrifices ?? []) {
                  const valid = sacrificeSearchFor(source, row.captureUci)
                  if (!valid?.acceptance && !valid?.confirmation) continue
                  const previousRow = sacrifices.get(row.captureUci)
                  sacrifices.set(row.captureUci, { ...valid, acceptance: valid.acceptance ?? previousRow?.acceptance ?? null,
                    recoveries: mergeRecoveryProofs(valid.acceptedFen,previousRow?.recoveries,valid.recoveries),
                    confirmation: preferredSacrificeConfirmation(valid.acceptedFen, previousRow?.confirmation, valid.confirmation) })
                }
                return { ...entry, refinement: current ? { ...prior, ...current,
                  engine: current.engine ?? prior.engine, playedEngine: current.playedEngine ?? prior.playedEngine,
                  ...(grandeProof ? {grandeProof} : {}),
                  ...(nativeProof?{nativeProof}:{}),
                  sacrificeAttempts:mergeSacrificeAttempts(prior.sacrificeAttempts,current.sacrificeAttempts),
                  sacrifices: [...sacrifices.values()] } : old.refinement }
              }))
              record.analysisMetadata = structuredClone(entries[0].analysisMetadata)
              record.analysisSchemaVersion = ANALYSIS_SCHEMA_VERSION
            }
            store.put(record)
            done({ record, duplicate: Boolean(previous) })
          } catch (error) { fail(error) }
        }
      })
    },
    // Writes back a whole record that came from the account, after the same checks as a new game.
    async restore(record, id) {
      const document = describePgn(record?.pgn)
      if (record.id !== id || record.schemaVersion !== ARCHIVE_SCHEMA_VERSION || await archiveId(document, crypto) !== id
        || [record.updatedAt, record.importedAt].some(value => typeof value !== 'string' || !Number.isFinite(Date.parse(value)))
        || [record.title, record.date, record.result, record.players?.white, record.players?.black].some(value => typeof value !== 'string')
        || validatedAnalysis(document.pgn, record.analysisEntries ?? []).length !== (record.analysisEntries?.length ?? 0)) throw new Error('Partita dell’account non leggibile.')
      const clean = { ...record, pgn: document.pgn, pgnDocument: document.document }
      return transaction('readwrite', (store, done) => { store.put(clean); done(clean) })
    },
    rename: (id, title) => transaction('readwrite', (store, done, fail) => {
      const request = store.get(id)
      request.onsuccess = () => {
        try {
          const record = request.result
          if (record && title.trim()) store.put({ ...record, title: title.trim(), updatedAt: new Date().toISOString() })
          done(Boolean(record))
        } catch (error) { fail(error) }
      }
    }),
    remove: id => transaction('readwrite', (store, done) => { store.delete(id); done(true) }),
    async close() {
      const pending = databasePromise
      databasePromise = undefined
      try { if (pending) (await pending).close() }
      catch { /* Unavailable storage has already been reported. */ }
    },
  }
}
