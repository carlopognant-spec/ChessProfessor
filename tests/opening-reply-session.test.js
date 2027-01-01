import { describe, it, expect } from 'vitest'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'
import { createOpeningAttempt, courseRevision, validateOpeningSession } from '../src/lib/openingTrainingSession.js'
import { linePositions } from '../src/lib/openingLibrary.js'

const course = ALL_OPENING_JOURNEYS[0]
function waiting(ply = 1) {
  const attempt = { ...createOpeningAttempt(course, 'w'), ply }
  return { schemaVersion: 1, revision: courseRevision(course), playedMoves: course.moves.slice(0, ply),
    fen: linePositions(course.moves).positions[ply], attempt, pendingReply: { courseId: course.id, ply },
    view: { mode: 'lesson', screen: 'lesson', journeyId: course.id, courseFamily: course.family, selectedId: null, trapId: null,
      side: 'w', step: ply, hintLevel: 0, hintVisible: false, feedback: '', lastMoveCorrect: true,
      showArrows: true, reviewIndex: null, sanInput: '', from: null },
    curriculum: { completed: [], automatic: false, resumeIndex: 0 }, completedRevisions: {}, revisit: null, suggestedRoute: null }
}
const validate = raw => validateOpeningSession(raw, { courses: [course], catalog: [], traps: [] })
describe('an explicitly pending opponent reply is resumable without inventing a completed attempt', () => {
  it('accepts the exact played user move and retains the same attempt UUID', () => {
    const raw = waiting(), result = validate(raw)
    expect(result.error).toBeNull()
    expect(result.session).toBe(raw)
    expect(result.session.attempt.status).toBe('in-progress')
    expect(result.session.attempt.id).toBe(raw.attempt.id)
  })
  it('still rejects an unexplained opponent turn in old or malformed data', () => {
    const raw = waiting(); delete raw.pendingReply
    expect(validate(raw).session).toBeNull()
    for (const pendingReply of [{ courseId: 'other', ply: 1 }, { courseId: course.id, ply: 3 }, true]) {
      expect(validate({ ...waiting(), pendingReply }).session).toBeNull()
    }
  })
  it('rejects pending replies on the user turn or after completion', () => {
    expect(validate(waiting(2)).session).toBeNull()
    const done = waiting(course.moves.length); done.attempt.status = 'completed'
    expect(validate(done).session).toBeNull()
  })
  it('cannot disguise a checkpoint as a pending answer', () => {
    const raw = waiting(); raw.revisit = { index: 1, reason: 'fork', previousTitle: 'old' }
    expect(validate(raw).session).toBeNull()
  })
})
