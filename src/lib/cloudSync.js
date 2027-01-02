import { OPENING_PROGRESS_KEY } from './openingLibrary.js'
import { OPENING_SRS_KEY } from './openingSrs.js'
import { MY_OPENINGS_KEY } from './studyProgress.js'
import { PERSONAL_REPERTOIRES_KEY } from './personalRepertoires.js'
import { REPERTOIRE_STUDY_KEY } from './repertoireStudy.js'
import { REVIEW_PRACTICE_PROGRESS_KEY } from './reviewPracticeProgress.js'
import { RECALL_KEY } from './recall.js'
import { BOARD_VIEW_KEY } from './boardOrientation.js'
import { archiveAnalysisStatus } from './gameArchive.js'

// The browser stays the working copy. This keeps it equal to the account and never drops anything silently:
// when both sides changed, the person chooses.
export const SYNC_STATE_KEY = 'chessprofessor.cloud-sync.v1'
export const SYNCED_KEYS = [OPENING_PROGRESS_KEY, OPENING_SRS_KEY, RECALL_KEY, MY_OPENINGS_KEY, PERSONAL_REPERTOIRES_KEY,
  REPERTOIRE_STUDY_KEY, REVIEW_PRACTICE_PROGRESS_KEY, BOARD_VIEW_KEY]
// Belongs to this browser only, but it must not pass from one account to another.
const DEVICE_KEYS = ['chessprofessor.opening-session.v1', 'chessprofessor.play.v1', 'chessprofessor.opening-srs.v1',
  'chessprofessor.opening-versioning-backup.v1']
export const GAMES_EVENT = 'chessprofessor:games'

const emptyState = owner => ({ owner, docs: {}, games: {}, deleted: [] })
export function readSyncState(storage) {
  try {
    const raw = JSON.parse(storage.getItem(SYNC_STATE_KEY))
    if (raw && typeof raw.owner === 'string' && raw.docs && raw.games && Array.isArray(raw.deleted)) return raw
  } catch { /* Without a readable state everything is compared again. */ }
  return null
}
const writeState = (storage, state) => storage.setItem(SYNC_STATE_KEY, JSON.stringify(state))

// A game removed here must also leave the account, but only if it had been there.
export function noteDeletedGame(id, storage = globalThis.localStorage) {
  const state = readSyncState(storage)
  if (!state?.games[id]) return
  try { writeState(storage, { ...state, deleted: [...new Set([...state.deleted, id])] }) } catch { /* It will come back at the next sync. */ }
}

export function fingerprint(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761); b = Math.imul(b ^ code, 1597334677)
  }
  return `${text.length}:${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`
}

// A page just opened writes empty containers: they are not progress to protect.
export function hasContent(raw) {
  const filled = value => typeof value === 'string' ? value !== ''
    : value !== null && typeof value === 'object' && Object.keys(value).length > 0
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value.length > 0 : value !== null && typeof value === 'object' && Object.values(value).some(filled)
  } catch { return Boolean(raw) }
}

async function throughStream(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
}
export async function packGame(record) {
  const bytes = await throughStream(new TextEncoder().encode(JSON.stringify(record)), new CompressionStream('gzip'))
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}
export async function unpackGame(data) {
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(await throughStream(bytes, new DecompressionStream('gzip'))))
}

export async function localDataExists({ storage, archive }) {
  return SYNCED_KEYS.some(key => key !== BOARD_VIEW_KEY && hasContent(storage.getItem(key))) || (await archive.list()).length > 0
}
export async function clearLocalData({ storage, archive }) {
  for (const record of await archive.list()) await archive.remove(record.id)
  for (const key of [...SYNCED_KEYS, ...DEVICE_KEYS, SYNC_STATE_KEY]) storage.removeItem(key)
}

const analyzed = record => archiveAnalysisStatus(record) === 'current'
const same = (a, b) => Date.parse(a) === Date.parse(b)
// An analysed game is worth more than a newer copy without analysis.
const localWins = (record, row) => analyzed(record) !== row.analyzed ? analyzed(record) : Date.parse(record.updatedAt) >= Date.parse(row.saved_at)

/**
 * @param choice 'device' or 'account': what to keep where both sides changed. Without it, nothing is overwritten.
 * @param apply  false while the pages are open: they hold progress in memory, so new progress only waits.
 */
export async function syncAccount({ userId, remote, storage, archive, choice = null, apply = false }) {
  let state = readSyncState(storage)
  if (state && state.owner !== userId) {
    if (await localDataExists({ storage, archive })) return { status: 'other-owner' }
    state = null
  }
  state ??= emptyState(userId)
  const result = { status: 'done', uploaded: 0, downloaded: 0, pending: 0, conflicts: [], gamesChanged: 0, skipped: 0 }
  const save = () => writeState(storage, { ...state, deleted: [...new Set([...state.deleted, ...(readSyncState(storage)?.deleted ?? [])])].filter(id => !forgotten.has(id)) })
  const forgotten = new Set()

  const rows = new Map((await remote.documents()).map(row => [row.key, row]))
  for (const key of SYNCED_KEYS) {
    const row = rows.get(key), known = state.docs[key]
    let local = storage.getItem(key)
    if (!known && local !== null && !hasContent(local)) local = null
    const upload = async at => {
      const updatedAt = await remote.saveDocument(key, local, at)
      if (!updatedAt) { result.conflicts.push(key); return } // Another device wrote in the meantime.
      state.docs[key] = { hash: fingerprint(local), at: updatedAt }; result.uploaded++
    }
    const download = () => {
      if (!apply) { result.pending++; return }
      storage.setItem(key, row.value); state.docs[key] = { hash: fingerprint(row.value), at: row.updated_at }; result.downloaded++
    }
    if (!row) { if (local !== null) await upload(null); continue }
    if (local === row.value) { state.docs[key] = { hash: fingerprint(local), at: row.updated_at }; continue }
    if (local === null) { download(); continue }
    const localChanged = fingerprint(local) !== known?.hash, remoteChanged = row.updated_at !== known?.at
    if (!localChanged && remoteChanged) download()
    else if (localChanged && !remoteChanged) await upload(row.updated_at)
    else if (key === BOARD_VIEW_KEY || choice === 'account') download()
    else if (choice === 'device') await upload(row.updated_at)
    else result.conflicts.push(key)
  }
  save()

  const removedNow = () => readSyncState(storage)?.deleted ?? []
  const records = new Map((await archive.list()).map(record => [record.id, record]))
  const index = new Map((await remote.gameIndex()).map(row => [row.id, row]))
  const uploads = [], downloads = []
  state.deleted = [...new Set([...state.deleted, ...removedNow()])]
  for (const id of state.deleted) {
    if (records.has(id)) { forgotten.add(id); continue } // Imported again after the removal.
    const row = index.get(id)
    if (row && !row.deleted) uploads.push({ id, deleted: true })
    else forgotten.add(id)
  }
  for (const record of records.values()) {
    const row = index.get(record.id), known = state.games[record.id]
    const localChanged = known?.saved !== record.updatedAt, remoteChanged = known?.at !== row?.updated_at
    if (!row) uploads.push({ id: record.id, record })
    else if (row.deleted) {
      if (known && !localChanged) { await archive.remove(record.id); delete state.games[record.id]; result.gamesChanged++ }
      else uploads.push({ id: record.id, record })
    } else if (!localChanged && !remoteChanged) continue
    else if (same(row.saved_at, record.updatedAt) && analyzed(record) === row.analyzed) state.games[record.id] = { saved: record.updatedAt, at: row.updated_at }
    else if (localChanged && (!remoteChanged || localWins(record, row))) uploads.push({ id: record.id, record })
    else downloads.push(record.id)
  }
  for (const row of index.values()) if (!row.deleted && !records.has(row.id) && !state.deleted.includes(row.id)) downloads.push(row.id)

  for (let i = 0; i < uploads.length; i += 5) {
    const batch = uploads.slice(i, i + 5)
    const saved = await remote.saveGames(await Promise.all(batch.map(async ({ id, record }) => record
      ? { id, data: await packGame(record), saved_at: record.updatedAt, analyzed: analyzed(record), deleted: false }
      : { id, data: null, saved_at: new Date().toISOString(), analyzed: false, deleted: true })))
    const times = new Map(saved.map(row => [row.id, row.updated_at]))
    for (const { id, record } of batch) {
      if (record) state.games[id] = { saved: record.updatedAt, at: times.get(id) }
      else { delete state.games[id]; forgotten.add(id) }
      result.uploaded++
    }
    save()
  }
  for (let i = 0; i < downloads.length; i += 5) {
    for (const row of await remote.games(downloads.slice(i, i + 5))) {
      try {
        // The person may have deleted it after this sync began.
        if (!row.data || removedNow().includes(row.id)) continue
        const record = await archive.restore(await unpackGame(row.data), row.id)
        state.games[row.id] = { saved: record.updatedAt, at: row.updated_at }; result.downloaded++; result.gamesChanged++
      } catch { result.skipped++ } // Unreadable or newer format: it stays in the account.
    }
    save()
  }
  save()
  return result
}
