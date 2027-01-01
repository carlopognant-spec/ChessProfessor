import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { courseRevision, createOpeningAttempt } from '../src/lib/openingTrainingSession.js'
import { OPENING_SRS_KEY, OPENING_SRS_GRADES, emptyOpeningSrs, validateOpeningSrs, recordOpeningReview,
  automaticOpeningGrade, openingSrsItemId, localDay, dueOpeningItems } from '../src/lib/openingSrs.js'

const course = { id: 'sicilian:example:line', moves: ['e4', 'c5', 'Nf3', 'd6'] }
const now = new Date(2026, 10, 5, 23, 50)
function attempt(options = {}) {
  return { ...createOpeningAttempt(course, 'w'), status: 'completed', ply: course.moves.length, ...options }
}
const clone = value => JSON.parse(JSON.stringify(value))
function review(state = emptyOpeningSrs(), row = attempt(), options = {}) {
  return recordOpeningReview(state, row, { course, now, ...options })
}
const item = state => Object.values(state.items)[0]

describe('local versioned opening SRS', () => {
  it('starts empty without upgrading or inferring legacy completions', () => {
    expect(OPENING_SRS_KEY).toBe('chessprofessor.opening-srs.v2')
    expect(OPENING_SRS_GRADES).toEqual({ again: 'Da ripetere', hard: 'Difficile', easy: 'Facile' })
    expect(validateOpeningSrs(null)).toEqual(emptyOpeningSrs())
    expect(() => validateOpeningSrs({ version: 1, sessions: { old: { completed: 20 } } })).toThrow()
  })
  it('uses independent course, side and starting-position identities', () => {
    expect(openingSrsItemId(course.id, 'w', 0)).not.toBe(openingSrsItemId(course.id, 'b', 0))
    expect(openingSrsItemId(course.id, 'w', 0)).not.toBe(openingSrsItemId(course.id, 'w', 2))
    expect(JSON.parse(openingSrsItemId(course.id, 'b', 2))).toEqual([course.id, 'b', 2])
  })
  it('advances conservatively and caps easy intervals at 90 days', () => {
    let state = emptyOpeningSrs()
    for (const interval of [1, 3, 7, 14, 30, 60, 90, 90]) {
      state = review(state)
      expect(item(state).intervalDays).toBe(interval)
      expect(validateOpeningSrs(clone(state))).toEqual(state)
    }
    expect(item(state)).toMatchObject({ repetitions: 8, difficulties: 0, assisted: false,
      revision: courseRevision(course), routeKey: JSON.stringify([course.id, course.moves]), lastReviewedAt: now.toISOString() })
  })
  it('halves hard intervals without increasing and resets the easy ladder on again', () => {
    let state = emptyOpeningSrs()
    for (let i = 0; i < 4; i++) state = review(state)
    state = review(state, attempt({ hints: [{ ply: 0, level: 1, courseId: course.id }] }))
    expect(item(state)).toMatchObject({ intervalDays: 7, repetitions: 5, difficulties: 1, assisted: true })
    state = review(state, attempt({ hints: [{ ply: 0, level: 2, courseId: course.id }] }))
    expect(item(state)).toMatchObject({ intervalDays: 1, stage: 0, difficulties: 2 })
    state = review(state)
    expect(item(state)).toMatchObject({ intervalDays: 1, stage: 1, repetitions: 7 })
    expect(item(review(emptyOpeningSrs(), attempt(), { manualGrade: 'hard' })).intervalDays).toBe(1)
  })
  it('grades hints and deviations objectively and never infers errors from unrecorded illegal input', () => {
    expect(automaticOpeningGrade(attempt())).toBe('easy')
    expect(automaticOpeningGrade(attempt({ hints: [{ ply: 0, level: 1, courseId: course.id }] }))).toBe('hard')
    for (const kind of ['recognized', 'outside']) {
      const row = attempt({ deviations: [{ ply: 0, san: 'd4', kind, courseId: course.id }] })
      expect(automaticOpeningGrade(row)).toBe('hard')
      expect(item(review(emptyOpeningSrs(), row)).assisted).toBe(false)
    }
    const row = attempt({ hints: [{ ply: 0, level: 2, courseId: 'earlier:branch' }] })
    const state = review(emptyOpeningSrs(), row, { manualGrade: 'easy' })
    expect(item(state)).toMatchObject({ autoGrade: 'again', manualGrade: 'easy', assisted: true })
    expect(state.reviews[row.id].attempt.verifiedErrors).toBe(0)
  })
  it('deduplicates and recomputes a latest manual correction from its before snapshot', () => {
    const first = review()
    const row = attempt()
    const second = review(first, row)
    expect(review(second, row)).toBe(second)
    const corrected = review(second, row, { manualGrade: 'again', now: new Date(2030, 0, 1) })
    expect(item(corrected)).toMatchObject({ intervalDays: 1, repetitions: 2, difficulties: 1, lastReviewedAt: now.toISOString() })
    const easy = review(corrected, row, { manualGrade: 'easy' })
    expect(item(easy)).toMatchObject({ intervalDays: 3, repetitions: 2, difficulties: 0 })
    expect(item(second).manualGrade).toBeNull()
    expect(validateOpeningSrs(clone(easy))).toEqual(easy)
    const next = review(easy)
    expect(() => review(next, row, { manualGrade: 'hard' })).toThrow('ultimo')
    expect(review(next, row)).toBe(next)
  })
  it('rejects incomplete, inconsistent or invalid attempts and grades', () => {
    for (const changes of [{ status: 'in-progress' }, { verifiedErrors: 1 }, { ply: 2 }, { startPly: 4 },
      { routeKey: 'other' }, { courseId: 'other' }, { side: 'x' }, { hints: [{ level: 3, ply: 0, courseId: course.id }] }]) {
      expect(() => review(emptyOpeningSrs(), attempt(changes))).toThrow()
    }
    expect(() => review(emptyOpeningSrs(), attempt(), { manualGrade: 'good' })).toThrow()
  })
  it('fails closed on corrupt dates, schedule values and review chains', () => {
    const state = review()
    const id = item(state).latestAttemptId
    const corruptions = [raw => { raw.version = 99 }, raw => { raw.schedulerVersion = 2 },
      raw => { item(raw).intervalDays = 90 }, raw => { item(raw).dueDate = '2026-02-30' },
      raw => { item(raw).repetitions = 99 }, raw => { raw.reviews[id].day = '2026-02-30' },
      raw => { raw.reviews[id].at = 'invalid' }, raw => { raw.reviews[id].autoGrade = 'hard' },
      raw => { raw.reviews[id].before = clone(item(raw)) }, raw => { raw.items = {} },
      raw => { raw.reviews[id].attempt.status = 'in-progress' }, raw => { raw.reviews[id].revision = '{}' }]
    for (const corrupt of corruptions) {
      const raw = clone(state)
      corrupt(raw)
      expect(() => validateOpeningSrs(raw)).toThrow()
    }
    expect(validateOpeningSrs(clone(state))).toEqual(state)
  })
  it('filters changed and deleted revisions and sorts due dates and ids', () => {
    let state = review()
    const tomorrow = new Date(2026, 10, 6, 12)
    expect(dueOpeningItems(state, [course], now)).toEqual([])
    expect(dueOpeningItems(state, [course], tomorrow)).toEqual([item(state)])
    expect(dueOpeningItems(state, [], tomorrow)).toEqual([])
    const changed = { ...course, title: 'Revised' }
    expect(dueOpeningItems(state, [changed], tomorrow)).toEqual([item(state)])
    state = review(state, attempt({ side: 'b' }))
    const due = dueOpeningItems(state, [course], tomorrow)
    expect(due.map(row => row.id)).toEqual([...due.map(row => row.id)].sort())
    state = review(state, attempt(), { course: changed })
    expect(state.items[openingSrsItemId(course.id, 'w', 0, courseRevision(course))]).toMatchObject({ repetitions: 2, intervalDays: 3, revision: courseRevision(changed) })
    expect(validateOpeningSrs(clone(state))).toEqual(state)
  })
  it('uses calendar days through local midnight, year rollover and DST', () => {
    expect(localDay(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(item(review(emptyOpeningSrs(), attempt(), { now: new Date(2026, 11, 31, 23, 59) })).dueDate).toBe('2027-01-01')
    const source = `import {recordOpeningReview,emptyOpeningSrs} from './src/lib/openingSrs.js';
      const course=${JSON.stringify(course)};
      const base=${JSON.stringify(attempt())};
      const days=[new Date(2026,2,28,23,30),new Date(2026,9,25,0,30)];
      console.log(JSON.stringify(days.map(now=>Object.values(recordOpeningReview(emptyOpeningSrs(),base,{course,now}).items)[0].dueDate)));`
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', source], {
      cwd: process.cwd(), env: { ...process.env, TZ: 'Europe/Rome' }, encoding: 'utf8' })
    expect(JSON.parse(output)).toEqual(['2026-03-29', '2026-10-26'])
  })
})
