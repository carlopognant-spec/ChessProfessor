import { dueOpeningItems, emptyOpeningSrs, OPENING_SRS_KEY, OPENING_SRS_LEGACY_KEY, validateOpeningSrs } from './openingSrs.js'
import { OPENING_PROGRESS_KEY, validOpeningProgress } from './openingLibrary.js'
import { archiveAnalysisStatus } from './gameArchive.js'
import { gameSide } from './theoryExit.js'
import { deckProgress, importCompletedLines, isRecallCourse, lineProgress, readRecall, recallDeck, updateRecall } from './recall.js'

export const MY_OPENINGS_KEY = 'chessprofessor.my-openings.v1'

export function readMyOpenings(families, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(MY_OPENINGS_KEY))
    if (Array.isArray(saved) && saved.length <= 12
      && saved.every(row => families.includes(row?.family) && ['w', 'b'].includes(row.side))) return saved
  } catch { /* An unreadable choice counts as no choice. */ }
  return []
}
export function saveMyOpenings(openings, storage = globalThis.localStorage) {
  try { storage.setItem(MY_OPENINGS_KEY, JSON.stringify(openings)); return true } catch { return false }
}

// The openings of the latest games, most played first. Games come already sorted from the newest.
export function playedOpenings(games, latest = 50) {
  const found = new Map()
  for (const game of games.slice(0, latest)) {
    if (!game.family) continue
    const key = `${game.family}:${game.side}`
    const row = found.get(key) ?? { family: game.family, side: game.side, games: 0, won: 0, lost: 0 }
    row.games++
    if (['1-0', '0-1'].includes(game.result)) row[(game.result === '1-0') === (game.side === 'w') ? 'won' : 'lost']++
    found.set(key, row)
  }
  return [...found.values()].sort((a, b) => b.games - a.games)
}
// Played openings first, then those added by hand.
export const chosenOpenings = (played, added) => [...played.map(row => ({ ...row, added: added.some(item => item.family === row.family && item.side === row.side) })),
  ...added.filter(item => !played.some(row => row.family === item.family && row.side === item.side)).map(item => ({ ...item, games: 0, won: 0, lost: 0, added: true }))]

// Read-only view: the opening library stays the only writer of these data.
export function readStudyData(storage = globalThis.localStorage) {
  let progress = validOpeningProgress(null), srs = emptyOpeningSrs(), error = false
  try { progress = validOpeningProgress(JSON.parse(storage.getItem(OPENING_PROGRESS_KEY))) } catch { error = true }
  try { srs = validateOpeningSrs(JSON.parse(storage.getItem(OPENING_SRS_KEY) ?? storage.getItem(OPENING_SRS_LEGACY_KEY))) } catch { error = true }
  const unreadable = readRecall(storage).error
  const recall = updateRecall(state => importCompletedLines(state, progress.trainingAttempts ?? []), storage).state
  return { progress, srs, recall, error: error || unreadable }
}
// Openings studied by single positions have their own reviews.
export const dueToday = (srs, courses, now) => dueOpeningItems(srs, courses.filter(course => !isRecallCourse(course)), now)

export function recallProgress(family, side, state) {
  const deck = recallDeck(family, side), { percent, ...moves } = deckProgress(state, deck)
  const rows = deck.courses.map(course => ({ course, ...lineProgress(state, deck, course.id) }))
  return { rows: rows.map(({ course, status }) => ({ course, status })), learned: rows.filter(row => row.status === 'learned').length, total: rows.length, percent, moves }
}

// A variation is learned after one complete run without hints, for that colour and for its current moves.
export function openingProgress(courses, attempts, side) {
  const rows = courses.map(course => {
    const routeKey = JSON.stringify([course.id, course.moves])
    const runs = attempts.filter(a => a.courseId === course.id && a.side === side && a.routeKey === routeKey && a.startPly <= 1)
    return { course, status: runs.some(a => !a.hints.length) ? 'learned' : runs.length ? 'started' : 'new' }
  })
  const learned = rows.filter(row => row.status === 'learned').length
  return { rows, learned, total: rows.length, percent: rows.length ? Math.round(100 * learned / rows.length) : 0 }
}

// Positions where the same help or the same wrong turn came back more than once.
export function repeatedDifficulties(attempts, courses, minimum = 2) {
  const byId = new Map(courses.map(course => [course.id, course])), found = new Map()
  for (const attempt of attempts) {
    const plies = new Set([...attempt.hints, ...attempt.deviations.filter(row => row.kind === 'outside')]
      .filter(row => row.courseId === attempt.courseId).map(row => row.ply))
    for (const ply of plies) {
      const course = byId.get(attempt.courseId)
      if (!course || ply >= course.moves.length || attempt.routeKey !== JSON.stringify([course.id, course.moves])) continue
      const key = JSON.stringify([course.id, attempt.side, ply])
      const row = found.get(key) ?? { key, course, side: attempt.side, ply, count: 0 }
      row.count++; found.set(key, row)
    }
  }
  return [...found.values()].filter(row => row.count >= minimum).sort((a, b) => b.count - a.count || a.ply - b.ply)
}

const PHASES = [{ label: 'Mosse 1-10', until: 20 }, { label: 'Mosse 11-25', until: 50 }, { label: 'Dalla mossa 26', until: Infinity }]
// Uses only analyses already saved with the games.
export function gameErrors(records, playerName) {
  const phases = PHASES.map(({ label }) => ({ label, count: 0 }))
  let games = 0
  for (const record of records) {
    const side = gameSide({ White: record.players?.white, Black: record.players?.black }, playerName)
    if (!side || archiveAnalysisStatus(record) !== 'current') continue
    games++
    for (const entry of record.analysisEntries) {
      if (entry.ply % 2 !== (side === 'w' ? 1 : 0) || !['mistake', 'blunder'].includes(entry.classification)) continue
      phases[PHASES.findIndex(row => entry.ply <= row.until)].count++
    }
  }
  return { games, total: phases.reduce((sum, row) => sum + row.count, 0), phases }
}
