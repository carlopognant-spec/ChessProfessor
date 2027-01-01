import { describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { createGameArchive } from '../src/lib/gameArchive.js'
import { clearLocalData, fingerprint, hasContent, noteDeletedGame, packGame, readSyncState, SYNCED_KEYS, syncAccount, unpackGame } from '../src/lib/cloudSync.js'
import { createRemote } from '../src/lib/cloud.js'
import { checkPublicSettings } from '../scripts/public-settings.js'

const [PROGRESS, , OPENINGS] = SYNCED_KEYS
const openings = family => JSON.stringify([{ family, side: 'w' }])
const pgn = (moves, white = 'Anna') => `[White "${white}"]\n[Black "Luca"]\n[Result "1-0"]\n\n${moves} 1-0`

function account() {
  let clock = 0
  const docs = new Map(), games = new Map(), now = () => `2027-01-02T00:00:00.${String(++clock).padStart(6, '0')}+00:00`
  return { docs, games, remote: {
    documents: async () => [...docs.values()].map(row => ({ ...row })),
    async saveDocument(key, value, at) {
      if ((docs.get(key)?.updated_at ?? null) !== at) return null
      docs.set(key, { key, value, updated_at: now() }); return docs.get(key).updated_at
    },
    gameIndex: async () => [...games.values()].map(({ data, ...row }) => row),
    games: async ids => ids.map(id => ({ ...games.get(id) })),
    saveGames: async rows => rows.map(row => { games.set(row.id, { ...row, updated_at: now() }); return { id: row.id, updated_at: games.get(row.id).updated_at } }),
  } }
}
function device(cloud, userId = 'anna') {
  const values = new Map()
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
  const archive = createGameArchive({ indexedDB: new IDBFactory() })
  return { storage, archive, sync: options => syncAccount({ userId, remote: cloud.remote, storage, archive, ...options }) }
}

describe('account synchronisation', () => {
  it('brings games and progress to a second device without asking', async () => {
    const cloud = account(), a = device(cloud), b = device(cloud)
    a.storage.setItem(OPENINGS, openings('caro-kann'))
    const { record } = await a.archive.save({ pgn: pgn('1. e4 c6') })
    expect(await a.sync()).toMatchObject({ uploaded: 2, conflicts: [] })
    b.storage.setItem(PROGRESS, JSON.stringify({ version: 1, favorites: [], sessions: {} })) // just opened
    b.storage.setItem(OPENINGS, '[]')
    expect(await b.sync()).toMatchObject({ pending: 1, gamesChanged: 1, conflicts: [] }) // waits while pages are open
    expect(b.storage.getItem(OPENINGS)).toBe('[]')
    await b.sync({ apply: true })
    expect(b.storage.getItem(OPENINGS)).toBe(openings('caro-kann'))
    expect(await b.archive.get(record.id)).toEqual(record)
    expect(await b.sync()).toMatchObject({ uploaded: 0, downloaded: 0, pending: 0 })
    expect(await a.sync()).toMatchObject({ uploaded: 0, downloaded: 0, pending: 0 })
  })
  it('asks when both sides changed, and keeps what was chosen', async () => {
    for (const choice of ['device', 'account']) {
      const cloud = account(), a = device(cloud), b = device(cloud)
      a.storage.setItem(OPENINGS, openings('italian')); await a.sync(); await b.sync({ apply: true })
      a.storage.setItem(OPENINGS, openings('english')); await a.sync()
      b.storage.setItem(OPENINGS, openings('caro-kann'))
      expect((await b.sync({ apply: true })).conflicts).toEqual([OPENINGS])
      expect(cloud.docs.get(OPENINGS).value).toBe(openings('english'))
      expect(b.storage.getItem(OPENINGS)).toBe(openings('caro-kann'))
      await b.sync({ apply: true, choice })
      const kept = openings(choice === 'device' ? 'caro-kann' : 'english')
      expect([cloud.docs.get(OPENINGS).value, b.storage.getItem(OPENINGS)]).toEqual([kept, kept])
    }
  })
  it('does not overwrite a change made by another device in the same moment', async () => {
    const cloud = account(), a = device(cloud)
    a.storage.setItem(OPENINGS, openings('italian')); await a.sync()
    a.storage.setItem(OPENINGS, openings('english'))
    const read = cloud.remote.documents
    cloud.remote.documents = async () => { const rows = await read(); await cloud.remote.saveDocument(OPENINGS, openings('sicilian'), rows[0].updated_at); return rows }
    expect((await a.sync()).conflicts).toEqual([OPENINGS])
    expect(cloud.docs.get(OPENINGS).value).toBe(openings('sicilian'))
  })
  it('removes a deleted game everywhere, but a wiped browser or account never deletes games', async () => {
    const cloud = account(), a = device(cloud), b = device(cloud)
    const one = (await a.archive.save({ pgn: pgn('1. e4 e5') })).record, two = (await a.archive.save({ pgn: pgn('1. d4 d5') })).record
    await a.sync(); await b.sync()
    await a.archive.remove(one.id); noteDeletedGame(one.id, a.storage)
    await a.sync(); await b.sync()
    expect((await b.archive.list()).map(row => row.id)).toEqual([two.id])
    expect(cloud.games.get(one.id)).toMatchObject({ deleted: true, data: null })
    await b.archive.remove(two.id) // storage cleared by the browser, no deletion asked
    await b.sync()
    expect(await b.archive.get(two.id)).toEqual(two)
    cloud.games.clear(); await b.sync()
    expect(await b.archive.get(two.id)).toEqual(two)
    expect(cloud.games.has(two.id)).toBe(true)
    await a.archive.save({ pgn: pgn('1. e4 e5') }) // imported again on purpose
    await a.sync(); await b.sync()
    expect(await b.archive.get(one.id)).not.toBeNull()
  })
  it('stops when the browser holds the data of another account', async () => {
    const cloud = account(), other = account(), a = device(cloud)
    await a.archive.save({ pgn: pgn('1. c4 e5') }); await a.sync()
    const luca = options => syncAccount({ userId: 'luca', remote: other.remote, storage: a.storage, archive: a.archive, ...options })
    expect(await luca({ choice: 'device' })).toEqual({ status: 'other-owner' })
    expect(other.games.size).toBe(0)
    await clearLocalData(a)
    expect(await luca()).toMatchObject({ status: 'done', uploaded: 0 })
    expect(readSyncState(a.storage).owner).toBe('luca')
  })
  it('refuses a damaged or mismatched game and leaves it in the account', async () => {
    const cloud = account(), a = device(cloud), b = device(cloud)
    const { record } = await a.archive.save({ pgn: pgn('1. e4 g6') }); await a.sync()
    cloud.games.get(record.id).data = await packGame({ ...record, pgn: pgn('1. e4 d6') })
    expect(await b.sync()).toMatchObject({ skipped: 1, gamesChanged: 0 })
    expect(await b.archive.list()).toEqual([])
    expect(cloud.games.size).toBe(1)
  })
  it('packs without losses and recognises empty containers', async () => {
    const value = { id: 'x', text: 'è ♞ “ok”', rows: Array.from({ length: 5000 }, (_, i) => i) }
    expect(await unpackGame(await packGame(value))).toEqual(value)
    expect(fingerprint('ab')).not.toBe(fingerprint('ba'))
    expect(['null', '[]', '{"version":2,"items":{},"reviews":{}}'].map(hasContent)).toEqual([false, false, false])
    expect(['{"version":1,"positions":{"a":{"ok":1}}}', 'not json'].map(hasContent)).toEqual([true, true])
  })
  it('reads the list of games one page at a time', async () => {
    const ranges = []
    const query = { select: () => query, eq: () => query, order: () => query,
      range: async (from, to) => { ranges.push([from, to]); return { data: Array.from({ length: from ? 3 : 500 }, (_, i) => ({ id: from + i })), error: null } } }
    expect(await createRemote({ from: () => query }, 'anna').gameIndex()).toHaveLength(503)
    expect(ranges).toEqual([[0, 499], [500, 999]])
  })
})

describe('settings that end up in the published site', () => {
  const url = 'https://prova.supabase.co', jwt = role => `x.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.y`
  const check = values => () => checkPublicSettings({ PATH: 'x', ...values })
  it('accepts only the public Supabase settings', () => {
    expect(check({})).not.toThrow()
    expect(check({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' })).not.toThrow()
    expect(check({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: jwt('anon') })).not.toThrow()
  })
  it('stops the build for secrets', () => {
    for (const key of ['sb_secret_abc', jwt('service_role')]) expect(check({ VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key })).toThrow(/segreta/)
    expect(check({ VITE_GROQ_API_KEY: 'x' })).toThrow('VITE_GROQ_API_KEY')
    expect(check({ VITE_SUPABASE_URL: url })).toThrow(/entrambe/)
  })
})
