import { dueOpeningItems, emptyOpeningSrs, OPENING_SRS_KEY, OPENING_SRS_LEGACY_KEY, validateOpeningSrs } from './openingSrs.js'
import { OPENING_PROGRESS_KEY, validOpeningProgress } from './openingLibrary.js'
import { archiveAnalysisStatus } from './gameArchive.js'
import { gameSide } from './theoryExit.js'

export const MY_OPENINGS_KEY = 'chessprofessor.my-openings.v1'
export const DEFAULT_OPENINGS = [{ family: 'caro', side: 'b' }, { family: 'kings-indian', side: 'b' }, { family: 'english', side: 'w' }]

export function readMyOpenings(families, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(MY_OPENINGS_KEY))
    if (Array.isArray(saved) && saved.length && saved.length <= 12
      && saved.every(row => families.includes(row?.family) && ['w', 'b'].includes(row.side))) return saved
  } catch { /* Fall back to the defaults. */ }
  return DEFAULT_OPENINGS
}
export function saveMyOpenings(openings, storage = globalThis.localStorage) {
  try { storage.setItem(MY_OPENINGS_KEY, JSON.stringify(openings)); return true } catch { return false }
}

// Read-only view: the opening library stays the only writer of these data.
export function readStudyData(storage = globalThis.localStorage) {
  let progress = validOpeningProgress(null), srs = emptyOpeningSrs(), error = false
  try { progress = validOpeningProgress(JSON.parse(storage.getItem(OPENING_PROGRESS_KEY))) } catch { error = true }
  try { srs = validateOpeningSrs(JSON.parse(storage.getItem(OPENING_SRS_KEY) ?? storage.getItem(OPENING_SRS_LEGACY_KEY))) } catch { error = true }
  return { progress, srs, error }
}
export const dueToday = (srs, courses, now) => dueOpeningItems(srs, courses, now)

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
