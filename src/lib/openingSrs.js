import { courseRevision, matchesCourseRevision, previousOpeningCourse, validOpeningAttempt } from './openingTrainingSession.js'

export const OPENING_SRS_LEGACY_KEY = 'chessprofessor.opening-srs.v1'
export const OPENING_SRS_KEY = 'chessprofessor.opening-srs.v2'
export const OPENING_SRS_VERSIONED_KEY = OPENING_SRS_KEY
export const OPENING_SRS_GRADES = { again: 'Da ripetere', hard: 'Difficile', easy: 'Facile' }
const intervals = [1, 3, 7, 14, 30, 60, 90]
const gradeValid = grade => Object.hasOwn(OPENING_SRS_GRADES, grade)
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const fail = () => { throw Error('Dati dei ripassi non validi o incompatibili.') }
const utc = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
const dayValid = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value

export const emptyOpeningSrs = () => ({ version: 2, schedulerVersion: 1, items: {}, reviews: {} })
export const openingSrsItemId = (courseId, side, startPly, revision) => JSON.stringify(
  revision === undefined ? [courseId, side, startPly] : [courseId, side, startPly, revision])
export function localDay(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) fail()
  return `${date.getFullYear().toString().padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function addDays(day, days) {
  const [year, month, date] = day.split('-').map(Number)
  const next = new Date(year, month - 1, date, 12)
  next.setDate(next.getDate() + days)
  return localDay(next)
}
export function automaticOpeningGrade(attempt) {
  if (!validOpeningAttempt(attempt) || attempt.status !== 'completed') fail()
  if (attempt.hints.some(hint => hint.level === 2)) return 'again'
  return attempt.hints.length || attempt.deviations.length ? 'hard' : 'easy'
}
function completedForCourse(attempt, course) {
  return validOpeningAttempt(attempt) && attempt.status === 'completed' && object(course)
    && typeof course.id === 'string' && Array.isArray(course.moves) && course.moves.every(move => typeof move === 'string')
    && attempt.courseId === course.id && attempt.routeKey === JSON.stringify([course.id, course.moves])
    && attempt.ply === course.moves.length && attempt.startPly < attempt.ply
    && (!course.practice || attempt.side === course.exerciseSide)
}
function scheduled(review) {
  const { attempt, revision, itemId, autoGrade, manualGrade, at, day, before } = review
  const previous = before?.revision === revision ? before : null
  const grade = manualGrade ?? autoGrade
  const stage = grade === 'again' ? 0 : grade === 'easy' ? Math.min((previous?.stage ?? 0) + 1, intervals.length) : previous?.stage ?? 0
  const intervalDays = grade === 'easy' ? intervals[stage - 1] : grade === 'hard' ? Math.max(1, Math.floor((previous?.intervalDays ?? 1) / 2)) : 1
  return { id: itemId, courseId: attempt.courseId, side: attempt.side, startPly: attempt.startPly,
    revision, routeKey: attempt.routeKey, lastReviewedAt: at, dueDate: addDays(day, intervalDays), intervalDays, stage,
    repetitions: (previous?.repetitions ?? 0) + 1, difficulties: (previous?.difficulties ?? 0) + Number(grade !== 'easy'),
    autoGrade, manualGrade, assisted: attempt.hints.length > 0, latestAttemptId: attempt.id }
}
export function validateOpeningSrs(raw) {
  if (raw === null || raw === undefined) return emptyOpeningSrs()
  if (!object(raw) || ![1, 2].includes(raw.version) || raw.schedulerVersion !== 1 || !object(raw.items) || !object(raw.reviews)
    || Object.keys(raw).some(key => !['version', 'schedulerVersion', 'items', 'reviews'].includes(key))) fail()
  const computed = new Map()
  for (const [id, review] of Object.entries(raw.reviews)) {
    if (!object(review) || !validOpeningAttempt(review.attempt) || review.attempt.id !== id
      || !utc(review.at) || !dayValid(review.day) || !gradeValid(review.autoGrade)
      || !(review.manualGrade === null || gradeValid(review.manualGrade)) || typeof review.revision !== 'string'
      || !(review.before === null || object(review.before))) fail()
    let course
    try { course = JSON.parse(review.revision) } catch { fail() }
    if (!completedForCourse(review.attempt, course) || !matchesCourseRevision(review.revision, course)
      || review.autoGrade !== automaticOpeningGrade(review.attempt)
      || ![openingSrsItemId(review.attempt.courseId, review.attempt.side, review.attempt.startPly),
        openingSrsItemId(review.attempt.courseId, review.attempt.side, review.attempt.startPly, courseRevision(course))].includes(review.itemId)
      || !Object.hasOwn(raw.items, review.itemId)
      || Object.keys(review).some(key => !['attempt', 'revision', 'itemId', 'autoGrade', 'manualGrade', 'at', 'day', 'before'].includes(key))) fail()
    computed.set(id, scheduled(review))
  }
  const visited = new Set()
  for (const [itemId, item] of Object.entries(raw.items)) {
    if (!object(item) || item.id !== itemId || !same(item, computed.get(item.latestAttemptId))) fail()
    let id = item.latestAttemptId
    const path = new Set()
    while (id !== null) {
      if (path.has(id)) fail()
      path.add(id)
      visited.add(id)
      const review = raw.reviews[id]
      if (!review) fail()
      const before = review.before
      if (before === null) break
      if (!same(before, computed.get(before.latestAttemptId))) fail()
      if (before.id !== review.itemId && (raw.version !== 2 || before.routeKey !== review.attempt.routeKey
        || before.side !== review.attempt.side || before.startPly !== review.attempt.startPly
        || !matchesCourseRevision(before.revision, JSON.parse(review.revision)))) fail()
      id = before.latestAttemptId
    }
  }
  if (visited.size !== computed.size) fail()
  return raw
}
export function recordOpeningReview(state, attempt, { course, now = new Date(), manualGrade = null } = {}) {
  state = validateOpeningSrs(state)
  if (!completedForCourse(attempt, course) || !(manualGrade === null || gradeValid(manualGrade))) fail()
  const existingItem = Object.values(state.items).find(item => item.courseId === course.id && item.side === attempt.side
    && item.startPly === attempt.startPly && matchesCourseRevision(item.revision, course))
  const previousItem = existingItem ?? openingRevisionReviews(state, [course]).find(row => !row.historical
    && row.item.side === attempt.side && row.item.startPly === attempt.startPly)?.item
  const itemId = existingItem?.id ?? openingSrsItemId(attempt.courseId, attempt.side, attempt.startPly, courseRevision(course))
  const existing = Object.hasOwn(state.reviews, attempt.id) ? state.reviews[attempt.id] : null
  if (existing) {
    if (!same(existing.attempt, attempt) || !matchesCourseRevision(existing.revision, course)) fail()
    if (manualGrade === null || manualGrade === existing.manualGrade) return state
    if (state.items[existing.itemId]?.latestAttemptId !== attempt.id) throw Error('Si può correggere soltanto l’ultimo ripasso.')
    const review = { ...existing, manualGrade }
    return { ...state, version: 2, items: { ...state.items, [review.itemId]: scheduled(review) }, reviews: { ...state.reviews, [attempt.id]: review } }
  }
  const day = localDay(now)
  const review = { attempt: JSON.parse(JSON.stringify(attempt)), revision: previousItem?.revision ?? courseRevision(course), itemId,
    autoGrade: automaticOpeningGrade(attempt), manualGrade, at: now.toISOString(), day,
    before: previousItem ?? null }
  return { ...state, version: 2, items: { ...state.items, [review.itemId]: scheduled(review) }, reviews: { ...state.reviews, [attempt.id]: review } }
}
export function dueOpeningItems(state, courses, now = new Date()) {
  const today = localDay(now)
  return openingRevisionReviews(state, courses).filter(row => !row.historical && row.item.dueDate <= today).map(row => row.item)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id))
}

export function openingRevisionReviews(state, courses) {
  validateOpeningSrs(state)
  const latest = new Map()
  // Include snapshots superseded by the legacy scheduler, without changing its event chains.
  for (const item of Object.values(state.items)) {
    const chain = []
    for (let review = state.reviews[item.latestAttemptId]; review; review = review.before && state.reviews[review.before.latestAttemptId]) chain.push(review)
    for (const review of chain.reverse()) {
      const snapshot = scheduled(review), parsed = JSON.parse(review.revision)
      const key = openingSrsItemId(snapshot.courseId, snapshot.side, snapshot.startPly, courseRevision(parsed))
      const previous = latest.get(key)
      if (!previous || previous.lastReviewedAt <= snapshot.lastReviewedAt) latest.set(key, snapshot)
    }
  }
  return [...latest.values()].map(item => {
    const current = courses.find(course => course.id === item.courseId)
    const compatible = current && matchesCourseRevision(item.revision, current)
    const course = compatible ? current : previousOpeningCourse(item.revision, current)
    const prefix = Boolean(course && !compatible && course.moves.length < current.moves.length
      && course.moves.every((san, i) => san === current.moves[i]))
    return { item, course, current, historical: !compatible, prefix,
      reviews: Object.values(state.reviews).filter(review=>review.attempt.courseId===item.courseId
        && review.attempt.side===item.side && review.attempt.startPly===item.startPly
        && matchesCourseRevision(review.revision, JSON.parse(item.revision))),
      label: compatible ? null : prefix
        ? `Tratto conservato: ${course.moves.length - item.startPly} semimosse dalla semimossa ${item.startPly + 1}. Le ${current.moves.length - course.moves.length} nuove semimosse restano da studiare.`
        : 'Revisione precedente: nessun progresso trasferito alla sequenza corrente.' }
  })
}
