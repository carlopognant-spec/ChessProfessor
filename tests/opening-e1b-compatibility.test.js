import { describe, it, expect } from 'vitest'
import { Chess } from 'chess.js'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'
import { courseRevision, createOpeningAttempt, validateOpeningSession, previousOpeningCourse } from '../src/lib/openingTrainingSession.js'
import { emptyOpeningSrs, recordOpeningReview, dueOpeningItems, validateOpeningSrs, openingRevisionReviews } from '../src/lib/openingSrs.js'

const expectedExtensions = {
  'sicilian:richter-rauzer': { added: ['Qxg5', 'g6'], totalPlies: 34 },
  'scotch:steinitz': { added: ['Kxe2', 'Qh5+', 'f3'], totalPlies: 35 },
  'kings-gambit:falkbeer': { added: ['Kc2'], totalPlies: 33 },
  'owen:english-e4': { added: ['Kf1', 'Nd8'], totalPlies: 34 },
  'open-games:elephant': { added: ['Rxd1', 'Rhg8', 'Rg1'], totalPlies: 35 },
}

const ids = Object.keys(expectedExtensions)
const now = new Date('2026-11-12T12:00:00Z')

function oldCourse(course) {
  return { ...course, moves: course.moves.slice(0, 32) }
}

function snapshot(course, side, ply = (side === 'w' ? 30 : 31)) {
  const board = new Chess()
  course.moves.slice(0, ply).forEach(san => board.move(san))
  return {
    schemaVersion: 1,
    revision: courseRevision(course),
    playedMoves: course.moves.slice(0, ply),
    fen: board.fen(),
    view: {
      mode: 'lesson', screen: 'lesson', journeyId: course.id, courseFamily: course.family,
      selectedId: null, trapId: null, side, step: ply, hintVisible: false, hintLevel: 0,
      feedback: '', lastMoveCorrect: false, reviewIndex: null, showArrows: true, sanInput: '', from: null,
    },
    curriculum: { completed: [], automatic: false, resumeIndex: 0 },
    completedRevisions: {},
    attempt: { ...createOpeningAttempt(course, side), ply },
    revisit: null,
    suggestedRoute: null,
    pendingReply: null,
  }
}

function completed(course, side, startPly = 0) {
  return {
    ...createOpeningAttempt(course, side, startPly),
    status: 'completed',
    ply: course.moves.length,
  }
}

describe('E1b verified teaching continuations and SRS v2 continuity', () => {
  for (const id of ids) {
    const course = ALL_OPENING_JOURNEYS.find(c => c.id === id)
    const expected = expectedExtensions[id]
    const legacy = oldCourse(course)

    it(`${id}: published course includes authorized extension and resolves terminal check`, () => {
      expect(course).toBeDefined()
      expect(course.moves.length).toBe(expected.totalPlies)
      expect(course.moves.slice(32)).toEqual(expected.added)

      // Verify that move 32 (ply 32) was in check, but the final position is NOT in check
      const baseBoard = new Chess()
      course.moves.slice(0, 32).forEach(san => baseBoard.move(san))
      expect(baseBoard.isCheck()).toBe(true)
      expect(baseBoard.isCheckmate()).toBe(false)

      const finalBoard = new Chess()
      course.moves.forEach(san => finalBoard.move(san))
      expect(finalBoard.isCheck()).toBe(false)
      expect(finalBoard.isGameOver()).toBe(false)
    })

    it(`${id}: old 32-ply saved session is protected and recoverable as historical revision`, () => {
      for (const side of ['w', 'b']) {
        const oldSnap = snapshot(legacy, side)
        // With current course, old revision must not be accepted silently as current
        const resCurrent = validateOpeningSession(oldSnap, { courses: [course], catalog: [], traps: [] })
        expect(resCurrent.error).toContain('sequenza è cambiata')

        // Recovery through previousOpeningCourse reconstructs the valid historical course
        const recovered = previousOpeningCourse(oldSnap.revision, course)
        expect(recovered).toBeDefined()
        expect(recovered.moves).toEqual(legacy.moves)
        const resRecovered = validateOpeningSession(oldSnap, { courses: [recovered], catalog: [], traps: [] })
        expect(resRecovered.error).toBeNull()
      }
    })

    it(`${id}: historical SRS prefix progress is preserved and new moves start independently`, () => {
      for (const side of ['w', 'b']) {
        let state = emptyOpeningSrs()
        // Record 2 reviews on old 32-ply sequence
        for (const day of [1, 2]) {
          state = recordOpeningReview(state, completed(legacy, side), {
            course: legacy,
            now: new Date(`2026-11-0${day}T12:00:00Z`),
          })
        }

        expect(dueOpeningItems(state, [legacy], now)).toHaveLength(1)
        expect(Object.values(state.items)[0].repetitions).toBe(2)

        // When queried with the new extended course, old card is recognized as historical prefix
        expect(dueOpeningItems(state, [course], now)).toEqual([])
        const rows = openingRevisionReviews(state, [course])
        const historicalRow = rows.find(r => r.historical)
        expect(historicalRow).toBeDefined()
        expect(historicalRow.prefix).toBe(true)
        expect(historicalRow.item.repetitions).toBe(2)
        expect(historicalRow.course.moves).toEqual(legacy.moves)
        expect(historicalRow.label).toContain('Tratto conservato: 32 semimosse')

        // Studying new moves from continuation checkpoint (startPly = 32)
        const continuationAttempt = completed(course, side, 32)
        const nextState = recordOpeningReview(state, continuationAttempt, { course, now })
        expect(validateOpeningSrs(nextState)).toEqual(nextState)

        // The continuation receives its independent card with repetitions = 1
        const newItem = Object.values(nextState.items).find(item => item.revision === courseRevision(course))
        expect(newItem).toBeDefined()
        expect(newItem.repetitions).toBe(1)
        expect(newItem.startPly).toBe(32)

        // Historical card remains intact
        const updatedRows = openingRevisionReviews(nextState, [course])
        const preservedHistorical = updatedRows.find(r => r.historical)
        expect(preservedHistorical.item.repetitions).toBe(2)
        expect(preservedHistorical.course.moves).toEqual(legacy.moves)
      }
    })
  }
})
