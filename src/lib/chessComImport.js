import { Chess } from 'chess.js'

const API = 'https://api.chess.com/pub/player/'
export const CHESS_COM_LIMITS = [10, 20, 50]

export function chessComUsername(value) {
  const name = String(value ?? '').trim().replace(/^@/, '')
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(name)) throw Error('Scrivi il nome utente di Chess.com, senza spazi.')
  return name
}

async function load(url, { fetcher, signal }) {
  let response
  try { response = await fetcher(url, { signal }) } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw Error('Chess.com non è raggiungibile. Controlla la connessione e riprova.')
  }
  if (response.status === 404) throw Error('Nome utente non trovato su Chess.com.')
  if (response.status === 429) throw Error('Chess.com chiede di aspettare. Riprova tra qualche minuto.')
  if (response.status === 403) throw Error('Chess.com ha bloccato la richiesta. Apri chess.com in un’altra scheda, poi torna qui e riprova.')
  if (!response.ok) throw Error(`Chess.com non ha risposto correttamente (codice ${response.status}). Riprova più tardi.`)
  try { return await response.json() } catch { throw Error('Chess.com ha inviato dati non leggibili.') }
}

// Requests are sequential, as Chess.com asks of its public API.
export async function latestChessComGames(username, { limit = 20, signal, fetcher = globalThis.fetch.bind(globalThis) } = {}) {
  const name = chessComUsername(username)
  const prefix = `${API}${encodeURIComponent(name.toLowerCase())}/games/`
  const { archives } = await load(`${prefix}archives`, { fetcher, signal })
  const months = (Array.isArray(archives) ? archives : [])
    .map(url => String(url).match(/\/games\/(\d{4}\/\d{2})$/)?.[1]).filter(Boolean).reverse()
  const games = []
  for (const month of months) {
    if (games.length >= limit) break
    const data = await load(prefix + month, { fetcher, signal })
    games.push(...(Array.isArray(data.games) ? data.games : [])
      .filter(game => game?.rules === 'chess' && typeof game.pgn === 'string' && game.pgn.trim())
      .filter(game => !game.initial_setup || game.initial_setup === new Chess().fen())
      .sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0)).map(game => game.pgn))
  }
  return { username: name, pgns: games.slice(0, limit) }
}

export async function importChessComGames(username, { archive, onProgress, ...options }) {
  const { username: name, pgns } = await latestChessComGames(username, options)
  const result = { username: name, added: 0, duplicates: 0, failed: 0, total: pgns.length }
  // Oldest first, so the newest game ends at the top of the saved list.
  for (const pgn of [...pgns].reverse()) {
    if (options.signal?.aborted) break
    try { (await archive.save({ pgn })).duplicate ? result.duplicates++ : result.added++ } catch (error) {
      if (/Archivio|Spazio|HTTPS/.test(error.message)) throw error
      result.failed++
    }
    onProgress?.({ done: result.added + result.duplicates + result.failed, total: pgns.length })
  }
  return result
}
