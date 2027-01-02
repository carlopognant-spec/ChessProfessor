import { Chess } from 'chess.js'
import { dueItems, gameMisses } from './recall.js'

export const NEW_MOVES = 5
const MIXED = 12, MIXED_MINIMUM = 6
// First the opening moves of every line, then deeper and deeper.
const DEPTHS = [10, 16, 24, Infinity]

function nextNewMoves(state, deck, courseId) {
  const courses = courseId ? [deck.course(courseId)] : deck.courses
  for (const depth of DEPTHS) for (const course of courses) {
    const fresh = deck.lines.get(course.id).filter(row => row.ply < depth && !state.items[row.id])
    if (fresh.length) return { course, moves: (courseId ? deck.lines.get(course.id).filter(row => !state.items[row.id]) : fresh).slice(0, NEW_MOVES) }
  }
  return null
}
export const nextCourse = (state, deck, courseId) => nextNewMoves(state, deck, courseId)?.course ?? null

/** The latest point where two studied lines are equal until the opponent's move, and both answers are known. */
export function findFork(deck, courseId, known) {
  const course = deck.course(courseId), mine = deck.lines.get(courseId)
  let best = null
  for (const other of deck.courses) {
    if (other.id === courseId) continue
    const split = course.moves.findIndex((san, i) => san !== other.moves[i])
    // The learner's own choice between two systems is not something to notice on the board.
    if (split < 0 || split >= other.moves.length || split % 2 === (deck.side === 'w' ? 0 : 1)) continue
    const a = mine.find(row => row.ply === split + 1), b = deck.lines.get(other.id).find(row => row.ply === split + 1)
    if (!a || !b || !known.has(a.id) || !known.has(b.id)) continue
    if (!best || split > best.split) best = { split, a: { courseId, ply: split + 1 }, b: { courseId: other.id, ply: split + 1 } }
  }
  return best
}

const shuffle = (rows, random) => {
  const next = [...rows]
  for (let i = next.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [next[i], next[j]] = [next[j], next[i]] }
  return next
}

/**
 * One sitting: learn a few moves with help that fades, join them to the lines already known, then mixed positions.
 * @param focus {courseId, ply} starts from one position only, for example one missed in a game
 */
export function buildSession({ state, deck, courseId = null, exits = [], focus = null, reviewOnly = false, today, random = Math.random }) {
  const tasks = [], known = new Set([...deck.items.keys()].filter(id => state.items[id]))
  const move = (phase, course, row, extra = {}) => tasks.push({ kind: 'move', phase, courseId: course, ply: row.ply, id: row.id, help: 0, ...extra })
  const lesson = focus || reviewOnly ? null : nextNewMoves(state, deck, courseId)
  const course = lesson?.course ?? (courseId && !reviewOnly && !focus ? deck.course(courseId) : null)
  if (lesson) {
    // Arrow, then only the piece, then nothing.
    for (const help of [2, 1, 0]) for (const row of lesson.moves) move('learn', course.id, row, { help })
    for (const row of lesson.moves) known.add(row.id)
  }
  if (course) {
    const line = deck.lines.get(course.id), end = line.findIndex(row => !known.has(row.id))
    const studied = end < 0 ? line : line.slice(0, end)
    // When everything is new, the last round without help was already the whole line.
    if (studied.length > (lesson?.moves.length ?? 0)) for (const row of studied) move('link', course.id, row)
    tasks.push({ kind: 'plan', phase: 'link', courseId: course.id })
    const fork = findFork(deck, course.id, known)
    if (fork) {
      tasks.push({ kind: 'fork', phase: 'link', ...fork })
      for (const side of shuffle([fork.a, fork.b], random)) {
        const rows = deck.lines.get(side.courseId).filter(row => row.ply >= side.ply)
        const stop = rows.findIndex(row => !known.has(row.id))
        for (const row of (stop < 0 ? rows : rows.slice(0, stop)).slice(0, side === fork.b ? 3 : 1)) move('link', side.courseId, row)
      }
    }
  }
  const mixed = new Map(), add = (item, extra = {}) => { if (!mixed.has(item.id)) mixed.set(item.id, { item, extra }) }
  if (focus) {
    const row = deck.lines.get(focus.courseId)?.find(line => line.ply === focus.ply)
    if (row) move('mix', focus.courseId, row, missOf(row.id))
  }
  function missOf(id) { const miss = gameMisses(state, deck, exits).find(row => row.item.id === id); return miss ? { miss } : {} }
  const limit = focus ? 5 : MIXED
  for (const miss of gameMisses(state, deck, exits).slice(0, 4)) add(miss.item, { miss })
  for (const item of dueItems(state, deck, today)) if (mixed.size < limit) add(item)
  // Too few reviews: fill with other studied moves, those of today's line last.
  const drilled = new Set(course ? deck.lines.get(course.id).map(row => row.id) : [])
  if (!focus) for (const id of shuffle([...known], random).sort((a, b) => drilled.has(a) - drilled.has(b))) if (mixed.size < MIXED_MINIMUM) add(deck.items.get(id))
  for (const { item, extra } of shuffle([...mixed.values()], random)) {
    if (focus && tasks.some(task => task.id === item.id)) continue
    move('mix', item.courseId, item, extra)
  }
  return { tasks, index: 0, status: 'ask', other: null, retries: {}, missed: [], learned: lesson?.moves.length ?? 0, courseId: course?.id ?? null }
}

/** status: ask, then right; wrong keeps the same position with the answer shown. */
export function answerTask(session, deck, san) {
  const task = session.tasks[session.index], item = deck.items.get(task.id)
  if (session.status === 'right') return { session, result: 'ignored' }
  if (san === item.san) {
    const clean = session.status === 'ask' && task.help === 0
    return { result: 'right', grade: clean ? 'right' : null, session: { ...session, status: 'right', other: null } }
  }
  const other = san && [...deck.prepared.get(item.key)].map(id => deck.items.get(id)).find(row => row.san === san)
  if (other) return { result: 'other', other, session: { ...session, other } }
  return { ...miss(session, task), result: 'wrong' }
}
function miss(session, task) {
  const first = session.status === 'ask'
  let { tasks, retries } = session
  // A missed move comes back a little later, not straight away.
  if (first && task.help === 0 && (retries[task.id] ?? 0) < 3) {
    retries = { ...retries, [task.id]: (retries[task.id] ?? 0) + 1 }
    const again = { ...task, retry: true, miss: undefined }
    const end = phase => { let last = -1; tasks.forEach((row, i) => { if (row.phase === phase) last = i }); return last + 1 }
    const at = task.phase === 'learn' ? end('learn') : task.phase === 'link' ? tasks.length : Math.min(session.index + 4, tasks.length)
    if (task.phase === 'link') again.phase = 'mix'
    tasks = [...tasks.slice(0, at), again, ...tasks.slice(at)]
  }
  return { grade: first && task.help === 0 ? 'wrong' : null, session: { ...session, tasks, retries, status: 'wrong', other: null,
    missed: first && task.help === 0 && !session.missed.includes(task.id) ? [...session.missed, task.id] : session.missed } }
}
/** Asking for the move counts as not remembering it. */
export const showAnswer = session => miss(session, session.tasks[session.index])
export const nextTask = session => ({ ...session, index: session.index + 1, status: 'ask', other: null })

const fenAfter = (moves, count) => { const game = new Chess(); for (const san of moves.slice(0, count)) game.move(san); return game.fen() }
/** The squares where two positions differ: any of them answers "what changed?". */
export function forkView(deck, task) {
  const sides = [task.a, task.b].map(side => {
    const course = deck.course(side.courseId)
    return { ...side, course, fen: fenAfter(course.moves, side.ply), move: course.moves[side.ply - 1], answer: course.moves[side.ply] }
  })
  const boards = sides.map(side => new Chess(side.fen)), squares = []
  for (const file of 'abcdefgh') for (let rank = 1; rank <= 8; rank++) {
    const pieces = boards.map(board => { const piece = board.get(file + rank); return piece ? piece.color + piece.type : '' })
    if (pieces[0] !== pieces[1]) squares.push(file + rank)
  }
  return { sides, squares }
}
