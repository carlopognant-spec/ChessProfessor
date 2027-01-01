import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { Chess } from 'chess.js'
import { ALL_OPENING_JOURNEYS, journeyCoach } from '../src/lib/openingJourneys.js'
import practical from '../src/lib/openingPracticalLibrary.js'
import {beforeExtension} from './support/openingHistory.js'
import { initialPracticeIndex, practiceMove, validOpeningProgress } from '../src/lib/openingLibrary.js'
import baseline from '../docs/data/opening-recovery-20261104-baseline.json'

const ADAPTED_TO_EXTENSIONS = new Set(['tests/opening-sicilian-roadmap.test.js', 'tests/opening-zaitsev-roadmap.test.js',
  'tests/opening-chekhover-roadmap.test.js', 'tests/opening-full-notes.test.js',
  'docs/OPENING-COMMENTARY-COVERAGE.md', 'docs/data/opening-commentary-coverage.json'])
const sha = value => createHash('sha256').update(value).digest('hex')
const previousIds = new Set(baseline.courseIds)
const recovered = ALL_OPENING_JOURNEYS.filter(course => !previousIds.has(course.id))

describe('selective recovery from the frozen opening checkpoint', () => {
  it('preserves all properties of the previous 286 courses and exercises', () => {
    const oldCourses = ALL_OPENING_JOURNEYS.filter(row => previousIds.has(row.id)).map(beforeExtension)
    const oldExercises = practical.entries.filter(row => previousIds.has(row.courseId))
    expect(oldCourses).toHaveLength(286); expect(oldExercises).toHaveLength(286)
    expect(sha(JSON.stringify(oldCourses))).toBe(baseline.courseDigest)
    expect(sha(JSON.stringify(oldExercises))).toBe(baseline.exerciseDigest)
  })
  it('uses the exact historical modules and preserves the protected book signature', () => {
    for (const [file, expected] of Object.entries(baseline.recoveredFiles)) {
      // Tests and reports that describe course lengths follow the extensions of 12 November 2026.
      if (ADAPTED_TO_EXTENSIONS.has(file)) continue
      expect(sha(readFileSync(file)), file).toBe(expected)
    }
    expect(sha(readFileSync('src/lib/openingBook.js'))).toBe('7a0187a755c4c566e8aeb541b81477a2fa98708621256135624bd06b2655513c')
  })
  it('adds precisely the 23 historical identities with one unique exercise each', () => {
    expect(ALL_OPENING_JOURNEYS).toHaveLength(309); expect(practical.entries).toHaveLength(309)
    expect(ALL_OPENING_JOURNEYS.filter(row => row.family === 'sicilian')).toHaveLength(48)
    expect(recovered).toHaveLength(23)
    expect(recovered.map(row => row.id)).toEqual(baseline.recoveredIds)
    expect(practical.entries.filter(row => !previousIds.has(row.courseId)).map(({ id, courseId }) => ({ id, courseId }))).toEqual(baseline.recoveredExercises)
    expect(new Set(ALL_OPENING_JOURNEYS.map(row => row.id)).size).toBe(309)
    expect(new Set(practical.entries.map(row => row.id)).size).toBe(309)
    expect(practical.uncovered).toEqual([])
    for (const row of ALL_OPENING_JOURNEYS) expect(practical.entries.filter(e => e.courseId === row.id)).toHaveLength(1)
  })
  it('retains old favorite and per-color progress identities without migration', () => {
    const progress = { version: 1, favorites: ['337da71237d2792f'], sessions: {} }
    for (const id of baseline.courseIds) for (const side of ['w', 'b']) {
      progress.sessions[`journey:v1:${id}:${side}`] = { completed: 2, clean: 1, lastPlayed: '2026-10-19' }
    }
    expect(validOpeningProgress(progress)).toEqual(progress)
    expect(ALL_OPENING_JOURNEYS.filter(row => previousIds.has(row.id)).map(row => row.id)).toEqual(baseline.courseIds)
  })
  it.each(recovered)('plays $id legally for both colors, binds its coach and completes its exercise', course => {
    const game = new Chess()
    for (const san of course.moves) expect(game.move(san)).toBeTruthy()
    for (const side of ['w', 'b']) {
      let index = initialPracticeIndex(course.moves, side), turns = 0
      while (index < course.moves.length) {
        const coach = journeyCoach(course, index, side)
        expect(coach.before).toBe(new Chess(practicePosition(course.moves, index)).fen())
        const result = practiceMove(course.moves, index, side, course.moves[index])
        expect(['correct', 'complete']).toContain(result.status)
        expect(result.index).toBeGreaterThan(index)
        index = result.index; turns++
      }
      expect(index).toBe(course.moves.length); expect(turns).toBeGreaterThan(0)
    }
    const exercise = practical.entries.find(row => row.courseId === course.id), board = new Chess()
    for (const san of exercise.moves) expect(board.move(san)).toBeTruthy()
    expect(new Chess(practicePosition(exercise.moves, exercise.startIndex)).turn()).toBe(exercise.exerciseSide)
    expect(practiceMove(exercise.moves, exercise.startIndex, exercise.exerciseSide, exercise.moves[exercise.startIndex]).status).toBe('complete')
  })
})

function practicePosition(moves, ply) {
  const game = new Chess()
  for (const san of moves.slice(0, ply)) game.move(san)
  return game.fen()
}
