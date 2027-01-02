import { Chess } from 'chess.js'
import { detectPlayerOrientation } from './boardOrientation.js'

const startFen = new Chess().fen()
// Move counters do not matter: the same position can be reached by another move order.
const positionKey = fen => fen.split(' ').slice(0, 4).join(' ')

// Every position of the courses, with the moves each course plays from there.
export function createTheoryIndex(courses) {
  const parts = theoryIndexParts(courses)
  for (;;) { const { done, value } = parts.next(); if (done) return value }
}

// Replaying every course takes about a second: a page does it in its free moments, so it never stops answering.
export async function loadTheoryIndex(courses) {
  const parts = theoryIndexParts(courses)
  for (;;) {
    const until = performance.now() + 12
    while (performance.now() < until) { const { done, value } = parts.next(); if (done) return value }
    await new Promise(resolve => (globalThis.requestIdleCallback ?? setTimeout)(resolve)) // Safari has no idle callback.
  }
}

function* theoryIndexParts(courses) {
  const index = new Map(), seen = new Map()
  for (const course of courses) {
    const game = new Chess()
    let prefix = ''
    for (let ply = 0; ply <= course.moves.length; ply++) {
      let key = seen.get(prefix)
      if (key === undefined) { key = positionKey(game.fen()); seen.set(prefix, key) }
      if (!index.has(key)) index.set(key, [])
      if (ply < course.moves.length) {
        index.get(key).push({ course, ply, san: course.moves[ply] })
        game.move(course.moves[ply])
        prefix += ` ${course.moves[ply]}`
      }
    }
    yield
  }
  return index
}

export function theoryExit(document, side, index) {
  if (!document?.moves?.length || document.baseFen !== startFen) return null
  let ply = -1
  for (let i = 0; i < document.fens.length; i++) if (index.has(positionKey(document.fens[i]))) ply = i
  if (ply < 0) return null
  const fen = document.fens[ply], turn = fen.split(' ')[1]
  const options = index.get(positionKey(fen)), played = document.moves[ply] ?? null
  const family = familyOf(document, index, ply)
  const reason = played === null ? 'game-ended' : !options.length ? 'covered' : turn === side ? 'player' : 'opponent'
  return { ply, fen, played, side, reason, family, prepared: [...new Set(options.map(item => item.san))],
    // The exercise starts from this same position inside a published course.
    exercise: reason === 'player' ? pickCourse(options, family) : null }
}

function pickCourse(options, family) {
  const best = options.find(item => item.course.family === family) ?? options[0]
  return best ? { courseId: best.course.id, title: best.course.title, startPly: best.ply, san: best.san } : null
}

// The family shared by the deepest position that still belongs to one opening only.
function familyOf(document, index, ply) {
  for (let i = ply; i >= 0; i--) {
    const families = new Set((index.get(positionKey(document.fens[i])) ?? []).filter(item => !item.course.personal).map(item => item.course.family))
    if (families.size === 1) return [...families][0]
  }
  return null
}

export function gameSide(headers, playerName) {
  // Games played here name the engine, so the other side is always the player.
  const engine = ['White', 'Black'].filter(color => /^Stockfish \((Facile|Medio|Forte)\)$/.test(headers?.[color] ?? ''))
  if (engine.length === 1) return engine[0] === 'White' ? 'b' : 'w'
  const orientation = detectPlayerOrientation(headers, playerName)
  return orientation ? orientation[0] : null
}

export function theoryReport(records, playerName, index, describe) {
  const games = []
  for (const record of records) {
    try {
      const document = describe(record), side = gameSide(document.headers, playerName)
      const exit = side && theoryExit(document, side, index)
      if (exit) games.push({ id: record.id, title: record.title, date: record.date, result: record.result, ...exit })
    } catch { /* One unreadable game must not hide the others. */ }
  }
  const groups = new Map()
  for (const game of games.filter(game => game.reason === 'player')) {
    const key = `${positionKey(game.fen)}|${game.played}`
    const group = groups.get(key)
    if (group) group.games.push(game.id)
    else groups.set(key, { ...game, key, games: [game.id] })
  }
  return { games, exits: [...groups.values()].sort((a, b) => b.games.length - a.games.length || a.ply - b.ply) }
}
