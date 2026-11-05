import { describe, it, expect } from 'vitest'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'
import practical from '../src/lib/openingPracticalLibrary.js'
import { linePositions, validOpeningProgress, recordOpeningCompletion } from '../src/lib/openingLibrary.js'
import { courseRevision, createOpeningAttempt, recordTrainingCompletion, validateOpeningSession } from '../src/lib/openingTrainingSession.js'

const courses = [...ALL_OPENING_JOURNEYS, ...practical.entries]
const course = ALL_OPENING_JOURNEYS.find(row => row.id === 'sicilian:chekhover-zaitsev')
const context = { courses, catalog: [], traps: [] }
function snapshot(row = course, side = 'w', ply = 0) {
  const attempt = createOpeningAttempt(row, side, ply)
  return { schemaVersion: 1, revision: courseRevision(row), playedMoves: row.moves.slice(0, ply),
    fen: linePositions(row.moves).positions[ply], attempt,
    view: { mode: 'lesson', screen: 'lesson', journeyId: row.id, courseFamily: row.family, selectedId: null, trapId: null,
      side, step: ply, hintLevel: 0, hintVisible: false, feedback: '', lastMoveCorrect: false,
      showArrows: true, reviewIndex: null, sanInput: '', from: null },
    curriculum: { completed: [], automatic: true, resumeIndex: 0 }, completedRevisions: {}, revisit: null, suggestedRoute: null }
}
describe('versioned opening sessions and explicit attempt statistics', () => {
  it('keeps legacy completions and clean counters without inventing historical outcomes', () => {
    const old = { version: 1, favorites: ['old'], sessions: { [`journey:v1:${course.id}:w`]: { completed: 3, clean: 2, lastPlayed: '2026-10-19' } } }
    expect(validOpeningProgress(old)).toEqual(old)
    const current = createOpeningAttempt(course, 'w')
    current.ply = course.moves.length
    current.deviations.push({ courseId: course.id, ply: 0, san: 'a3', kind: 'outside' })
    const saved = recordTrainingCompletion(old, `journey:v1:${course.id}:w`, current)
    expect(saved.sessions[`journey:v1:${course.id}:w`]).toMatchObject({ completed: 4, clean: 2,
      training: { autonomous: 1, assisted: 0, outOfPath: 1, verifiedErrors: 0 } })
    expect(saved.trainingAttempts[0].outcome).toBe('autonomous')
    expect(validOpeningProgress(JSON.parse(JSON.stringify(saved)))).toEqual(saved)
    expect(recordTrainingCompletion(saved, `journey:v1:${course.id}:w`, current)).toBe(saved)
    expect(recordOpeningCompletion(saved,`journey:v1:${course.id}:w`,false).sessions[`journey:v1:${course.id}:w`].training)
      .toEqual(saved.sessions[`journey:v1:${course.id}:w`].training)
  })
  it('associates help with its attempt, including help from an earlier branch, without recording an error', () => {
    const current = createOpeningAttempt(course, 'w')
    current.hints = [{ courseId: 'sicilian', ply: 0, level: 1 }, { courseId: course.id, ply: 2, level: 2 }]
    current.deviations = [{ courseId: 'sicilian', ply: 0, san: 'e4', kind: 'recognized', targetId: course.id }]
    const saved = recordTrainingCompletion(validOpeningProgress(null), 'new', current)
    expect(saved.sessions.new.training).toMatchObject({ autonomous: 0, assisted: 1, hintsUsed: 2, recognizedDeviations: 1, outOfPath: 0, verifiedErrors: 0 })
    expect(saved.trainingAttempts[0].hints).toEqual(current.hints)
  })
  it('restores color, move prefix, help and the current curriculum checkpoint', () => {
    const raw = snapshot(course, 'b', 3)
    raw.attempt.hints = [{ courseId: course.id, ply: 3, level: 1 }]
    raw.view.hintLevel = 1; raw.view.hintVisible = true
    raw.curriculum.automatic = false
    const result = validateOpeningSession(JSON.parse(JSON.stringify(raw)), context)
    expect(result.error).toBeNull(); expect(result.session).toEqual(raw)
    raw.revisit = { index: 3, reason: 'fork', previousTitle: 'Previous route' }
    expect(validateOpeningSession(raw, context).error).toBeNull()
  })
  it('does not count a completed session twice after JSON restoration', () => {
    const raw = snapshot()
    raw.attempt.ply = course.moves.length; raw.attempt.status = 'completed'
    raw.view.step = course.moves.length; raw.playedMoves = [...course.moves]
    raw.fen = linePositions(course.moves).positions.at(-1)
    const saved = recordTrainingCompletion(validOpeningProgress(null), 'course:w', raw.attempt, true)
    expect(validateOpeningSession(raw, context).error).toBeNull()
    const reopened = validOpeningProgress(JSON.parse(JSON.stringify(saved)))
    expect(recordTrainingCompletion(reopened, 'course:w', raw.attempt)).toBe(reopened)
    expect(reopened.sessions['course:w'].completed).toBe(1)
  })
  it.each([
    raw => { raw.schemaVersion = 99 }, raw => { raw.revision += 'changed' },
    raw => { raw.view.journeyId = 'missing' }, raw => { raw.fen = 'wrong' },
    raw => { raw.playedMoves = ['d4'] }, raw => { raw.view.step = -1 },
    raw => { raw.attempt.side = 'b' }, raw => { raw.attempt.ply = 4 },
    raw => { raw.view.side = 'b'; raw.attempt.side = 'b' },
    raw => { raw.view.hintLevel = 4 }, raw => { raw.view.reviewIndex = 10 },
    raw => { raw.view.hintVisible = true; raw.view.hintLevel = 2 },
    raw => { raw.attempt.verifiedErrors = 1 },
    raw => { raw.curriculum.completed = ['deleted-course'] },
    raw => { raw.suggestedRoute = { courseId: 'missing', move: 'd4' } },
  ])('rejects incompatible or corrupt state without changing the supplied snapshot', alter => {
    const raw = snapshot(); alter(raw); const before = JSON.stringify(raw)
    expect(validateOpeningSession(raw, context).session).toBeNull()
    expect(JSON.stringify(raw)).toBe(before)
  })
  it('validates current identities for all 309 courses and all 309 exercises', () => {
    expect(ALL_OPENING_JOURNEYS).toHaveLength(309); expect(practical.entries).toHaveLength(309)
    for (const row of courses) {
      const side = row.practice ? row.exerciseSide : 'w', ply = row.practice ? row.startIndex : 0
      expect(validateOpeningSession(snapshot(row, side, ply), context).error, row.id).toBeNull()
    }
  })
})
