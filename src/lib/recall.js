import { Chess } from 'chess.js'
import { familyJourneys, openingWrittenContext } from './openingJourneys.js'
import { localDay } from './openingSrs.js'
import { RECALL_LINES } from '../data/recallLines.js'
import { RECALL_FAMILIES, authoredRecallNote, recallSide } from './recallNotes.js'

// Study by single positions: what is missed comes back soon, what is known comes back later and later.
export const RECALL_KEY = 'chessprofessor.recall.v1'
export { RECALL_FAMILIES }
export const isRecallFamily = family => RECALL_FAMILIES.includes(family)
export const isRecallCourse = course => Boolean(course && isRecallFamily(course.family) && !course.personal && !course.practice && !course.targeted)
export const defaultSide = recallSide

const INTERVALS = [1, 3, 7, 14, 30, 60, 90]
const positionKey = fen => fen.split(' ').slice(0, 4).join(' ')
const isMine = (ply, side) => ply % 2 === (side === 'w' ? 0 : 1)
export function addDays(day, days) {
  const [year, month, date] = day.split('-').map(Number)
  return localDay(new Date(year, month - 1, date + days, 12))
}

/** The published lines of an opening, then the ones studied only with this method. */
export const recallCourses = family => [...familyJourneys(family), ...RECALL_LINES.filter(row => row.family === family)]

const cache = new Map()
/** Every move to remember in one opening for one colour. Lines that share a position share the move as well. */
export function recallDeck(family, side) {
  const cached = cache.get(`${family}:${side}`)
  if (cached) return cached
  const courses = recallCourses(family), items = new Map(), lines = new Map(), prepared = new Map()
  for (const course of courses) {
    const game = new Chess(), ids = []
    course.moves.forEach((san, ply) => {
      if (isMine(ply, side)) {
        const key = positionKey(game.fen()), id = `${family}:${side}:${key}|${san}`
        if (!items.has(id)) items.set(id, { id, courseId: course.id, ply, san, key, courses: [] })
        const item = items.get(id)
        if (!item.courses.includes(course.id)) item.courses.push(course.id)
        item.note ??= authoredRecallNote(course, ply, side)
        item.fallback ??= openingWrittenContext(course, ply).debrief ?? null
        ids.push({ id, ply })
        if (!prepared.has(key)) prepared.set(key, new Set())
        prepared.get(key).add(id)
      }
      game.move(san)
    })
    lines.set(course.id, ids)
  }
  for (const item of items.values()) { item.note ??= item.fallback; delete item.fallback }
  const deck = { family, side, courses, items, lines, prepared, course: id => courses.find(row => row.id === id) }
  cache.set(`${family}:${side}`, deck)
  return deck
}

export const emptyRecall = () => ({ version: 1, items: {}, games: {}, imported: [] })
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export function validateRecall(raw) {
  if (raw === null || raw === undefined) return emptyRecall()
  const valid = plain(raw) && raw.version === 1 && plain(raw.items) && plain(raw.games) && Array.isArray(raw.imported)
    && Object.values(raw.items).every(row => plain(row) && Number.isInteger(row.stage) && row.stage >= 0 && row.stage < INTERVALS.length && day(row.due) && day(row.last))
    && Object.values(raw.games).every(Number.isInteger)
  if (!valid) throw Error('Ripassi non leggibili.')
  return raw
}
export function readRecall(storage = globalThis.localStorage) {
  try { return { state: validateRecall(JSON.parse(storage.getItem(RECALL_KEY))), error: false } }
  catch { return { state: emptyRecall(), error: true } }
}
/** Reads again before writing, so two open tabs do not erase each other. Unreadable data is never overwritten. */
export function updateRecall(change, storage = globalThis.localStorage) {
  const { state, error } = readRecall(storage)
  const next = change(state)
  if (error) return { state: next, saved: false }
  if (next === state) return { state, saved: true }
  try { storage.setItem(RECALL_KEY, JSON.stringify(next)); return { state: next, saved: true } } catch { return { state: next, saved: false } }
}

/** right: the answer came without help. A known move only moves forward on the day it was due. */
export function gradeItem(state, id, right, today = localDay()) {
  const old = state.items[id]
  if (right && old && old.due > today) return state
  const stage = right && old ? Math.min(old.stage + 1, INTERVALS.length - 1) : 0
  return { ...state, items: { ...state.items, [id]: { stage, due: addDays(today, INTERVALS[stage]), last: today, misses: (old?.misses ?? 0) + Number(!right) } } }
}

/** Lines completed with the old lessons count as already seen: their moves come up for review instead of starting over. */
export function importCompletedLines(state, attempts, today = localDay()) {
  let items = state.items
  const imported = [...state.imported]
  const studied = new Set(attempts.map(row => row.courseId?.split(':')[0]))
  for (const family of RECALL_FAMILIES) if (studied.has(family)) for (const side of ['w', 'b']) {
    const deck = recallDeck(family, side)
    for (const course of deck.courses) {
      const mark = `${course.id}:${side}`
      if (imported.includes(mark) || !attempts.some(row => row.courseId === course.id && row.side === side && row.startPly <= 1
        && row.status === 'completed' && row.routeKey === JSON.stringify([course.id, course.moves]))) continue
      imported.push(mark)
      for (const { id } of deck.lines.get(course.id)) if (!items[id]) items = { ...items, [id]: { stage: 0, due: today, last: today, misses: 0 } }
    }
  }
  return imported.length === state.imported.length ? state : { ...state, items, imported }
}

/** Mistakes punished without help. They live next to the reviews, so they are saved and copied together. */
export const markPunished = (state, id, today = localDay()) => ({ ...state, punished: { ...state.punished, [id]: today } })
/** The ones still to punish come first, then the ones punished longest ago. */
export const mistakesToPlay = (state, rows, limit = 5) => [...rows].sort((a, b) => (state.punished?.[a.id] ?? '').localeCompare(state.punished?.[b.id] ?? '')).slice(0, limit)

export const dueItems = (state, deck, today = localDay()) => [...deck.items.values()].filter(item => state.items[item.id]?.due <= today)
  .sort((a, b) => state.items[a.id].due.localeCompare(state.items[b.id].due))
// Only the openings already begun: preparing all of them would slow the pages down.
const begunDecks = state => [...new Set(Object.keys(state.items).map(id => id.split(':', 2).join(':')))].map(key => key.split(':'))
  .filter(([family, side]) => isRecallFamily(family) && 'wb'.includes(side)).map(([family, side]) => recallDeck(family, side))

/** What is waiting today, for the pages that only announce it. */
export function recallDue(state, today = localDay()) {
  return begunDecks(state).map(deck => ({ family: deck.family, side: deck.side, count: dueItems(state, deck, today).length })).filter(row => row.count)
    .sort((a, b) => b.count - a.count)
}

/** Openings already begun and not finished, the most studied first. */
export function recallStarted(state) {
  return begunDecks(state).map(deck => { const { learned, total } = deckProgress(state, deck); return { family: deck.family, side: deck.side, count: learned, total } })
    .filter(row => row.count && row.count < row.total).sort((a, b) => b.count - a.count)
}

export function lineProgress(state, deck, courseId) {
  const ids = [...new Set(deck.lines.get(courseId).map(row => row.id))], learned = ids.filter(id => state.items[id]).length
  return { learned, total: ids.length, status: learned === ids.length ? 'learned' : learned ? 'partial' : 'new' }
}
export function deckProgress(state, deck) {
  const learned = [...deck.items.keys()].filter(id => state.items[id]).length
  return { learned, total: deck.items.size, percent: Math.round(100 * learned / deck.items.size) }
}

/** Moves played in the learner's own games instead of the prepared one. Each counts again when another game repeats it. */
export function gameMisses(state, deck, exits) {
  const found = new Map()
  for (const row of exits) {
    if (row.family !== deck.family || row.side !== deck.side || !row.exercise) continue
    const item = deck.items.get(`${deck.family}:${deck.side}:${positionKey(row.fen)}|${row.exercise.san}`)
    const key = item && `${item.id}|${row.played}`
    if (item && row.games.length > (state.games[key] ?? 0)) found.set(item.id, { item, key, played: row.played, games: row.games.length })
  }
  return [...found.values()]
}
export const noteGameMiss = (state, miss) => ({ ...state, games: { ...state.games, [miss.key]: miss.games } })
