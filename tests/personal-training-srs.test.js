import { describe, it, expect } from 'vitest'
import { emptyRepertoires, createRepertoire, saveRepertoireDocument, updateRepertoire, deleteRepertoireDocument, repertoireCourses } from '../src/lib/personalRepertoires.js'
import { createOpeningAttempt, courseRevision, validateOpeningSession, recordTrainingCompletion } from '../src/lib/openingTrainingSession.js'
import { emptyOpeningSrs, recordOpeningReview, dueOpeningItems, validateOpeningSrs } from '../src/lib/openingSrs.js'
import { linePositions, practiceMove, validOpeningProgress } from '../src/lib/openingLibrary.js'
import { ALL_OPENING_JOURNEYS, journeyCoach } from '../src/lib/openingJourneys.js'

const now = new Date('2026-11-05T11:00:00Z')
function fixture() {
  let state = createRepertoire(emptyRepertoires(), { name: 'Personale', side: 'w' })
  const repId = state.repertoires[0].id
  state = saveRepertoireDocument(state, repId, { pgn: '1. e4 (1. d4 d5 2. c4) e5 2. Nf3 *' })
  return { state, repId, course: repertoireCourses(state)[0] }
}
const completed = course => ({ ...createOpeningAttempt(course, 'w'), status: 'completed', ply: course.moves.length, updatedAt: now.toISOString(), srsVersion: 1 })
function snapshot(course, step = 0) {
  return { schemaVersion: 1, revision: courseRevision(course), playedMoves: course.moves.slice(0, step),
    fen: linePositions(course.moves).positions[step],
    view: { mode: 'lesson', screen: 'lesson', side: 'w', step, hintLevel: 0, hintVisible: false,
      lastMoveCorrect: false, showArrows: true, feedback: '', journeyId: course.id, selectedId: null,
      trapId: null, courseFamily: course.family, from: null, reviewIndex: null },
    curriculum: { completed: [], automatic: true, resumeIndex: 0 }, completedRevisions: {}, revisit: null,
    suggestedRoute: null, attempt: { ...createOpeningAttempt(course, 'w'), ply: step } }
}

describe('personal routes reuse published training and SRS', () => {
  it('uses the existing rules, coach and both colors without changing a published course', () => {
    const before = JSON.stringify(ALL_OPENING_JOURNEYS)
    const { state } = fixture()
    for (const course of repertoireCourses(state)) for (const side of ['w', 'b']) {
      const start = side === 'w' ? 0 : 1
      expect(practiceMove(course.moves, start, side, 'Qh8').status).toBe('illegal')
      expect(practiceMove(course.moves, start, side, course.moves[start]).index).toBeGreaterThan(start)
      expect(journeyCoach(course, start, side).san).toBe(course.moves[start])
    }
    expect(JSON.stringify(ALL_OPENING_JOURNEYS)).toBe(before)
  })
  it('keeps progress, review identity and interrupted session after rename or branch reorder', () => {
    let { state, repId, course } = fixture()
    const attempt = completed(course)
    const progress = recordTrainingCompletion(validOpeningProgress(null), `journey:v1:${course.id}:w`, attempt)
    expect(validOpeningProgress(progress)).toEqual(progress)
    const srs = recordOpeningReview(emptyOpeningSrs(), attempt, { course, now })
    const saved = snapshot(course)
    state = updateRepertoire(state, repId, { name: 'Nome nuovo' })
    const docId = state.repertoires[0].documents[0].id
    state = saveRepertoireDocument(state, repId, { id: docId, pgn: '1. d4 (1. e4 e5 2. Nf3) d5 2. c4 *' })
    const current = repertoireCourses(state).find(row => row.id === course.id)
    expect(courseRevision(current)).toBe(courseRevision(course))
    expect(validateOpeningSession(saved, { courses: repertoireCourses(state), catalog: [], traps: [] }).session).toEqual(saved)
    expect(dueOpeningItems(srs, repertoireCourses(state), new Date('2026-11-07T12:00:00Z'))).toHaveLength(1)
    expect(recordOpeningReview(srs, attempt, { course: current, now })).toBe(srs)
    expect(progress.trainingAttempts).toHaveLength(1)
  })
  it('archives changed/deleted routes, invalidates their sessions and keeps reviews and published calendar', () => {
    let { state, repId, course } = fixture()
    const saved = snapshot(course)
    let srs = recordOpeningReview(emptyOpeningSrs(), completed(course), { course, now })
    const published = ALL_OPENING_JOURNEYS[0]
    srs = recordOpeningReview(srs, completed(published), { course: published, now })
    const docId = state.repertoires[0].documents[0].id
    state = saveRepertoireDocument(state, repId, { id: docId, pgn: '1. c4 e5 2. Nc3 *' })
    expect(repertoireCourses(state).some(row => row.id === course.id)).toBe(false)
    expect(validateOpeningSession(saved, { courses: repertoireCourses(state), catalog: [], traps: [] }).session).toBeNull()
    expect(state.repertoires[0].documents[0].history[0].lines.some(row => row.id === course.lineId)).toBe(true)
    expect(dueOpeningItems(srs, [...repertoireCourses(state), published], new Date('2026-11-07T12:00:00Z'))).toHaveLength(1)
    state = deleteRepertoireDocument(state, repId, docId)
    expect(repertoireCourses(state)).toEqual([])
    expect(Object.keys(validateOpeningSrs(JSON.parse(JSON.stringify(srs))).reviews)).toHaveLength(2)
  })
  it('uses automatic and manual v1 scheduling once, preserving objective assistance', () => {
    const { course } = fixture()
    const attempt = { ...completed(course), hints: [{ courseId: course.id, ply: 0, level: 1 }] }
    let srs = recordOpeningReview(emptyOpeningSrs(), attempt, { course, now })
    const original = JSON.stringify(srs.reviews[attempt.id].attempt)
    srs = recordOpeningReview(srs, attempt, { course, now, manualGrade: 'easy' })
    const item = Object.values(srs.items)[0]
    expect(item).toMatchObject({ repetitions: 1, autoGrade: 'hard', manualGrade: 'easy', assisted: true, intervalDays: 1 })
    expect(JSON.stringify(srs.reviews[attempt.id].attempt)).toBe(original)
    expect(recordOpeningReview(srs, attempt, { course, now })).toBe(srs)
  })
})
