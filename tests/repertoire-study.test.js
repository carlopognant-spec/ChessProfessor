import { describe, expect, it } from 'vitest'
import { parsePgnDocument } from '../src/lib/pgnDocument.js'
import { emptyRepertoires, createRepertoire, saveRepertoireDocument, updateRepertoire, deleteRepertoire, repertoireCourses } from '../src/lib/personalRepertoires.js'
import { compareGameToRepertoire } from '../src/lib/repertoireComparison.js'
import { emptyRepertoireStudy, validateRepertoireStudy, studyGameId, confirmStudyExercise, revokeStudyExercise, studyCourses, studyExerciseStatus } from '../src/lib/repertoireStudy.js'
import { emptyOpeningSrs, recordOpeningReview, validateOpeningSrs, dueOpeningItems } from '../src/lib/openingSrs.js'
import { courseRevision, createOpeningAttempt, recordTrainingCompletion, validateOpeningSession } from '../src/lib/openingTrainingSession.js'
import { validOpeningProgress, linePositions } from '../src/lib/openingLibrary.js'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'

const copy = value => JSON.parse(JSON.stringify(value))
function fixture() {
  let repertoires = createRepertoire(emptyRepertoires(), { name: 'Personale', side: 'w' })
  const repId = repertoires.repertoires[0].id
  repertoires = saveRepertoireDocument(repertoires, repId, { pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *' })
  const course = repertoireCourses(repertoires)[0], repertoire = repertoires.repertoires[0]
  const document = parsePgnDocument('1. e4 (1. d4 d5) e5 2. Bc4 Nc6 *')
  const row = compareGameToRepertoire(document, [course], 'w').firstDivergence
  return { repertoires, input: { document, gameId: 'saved-game-id', row, course, repertoire, side: 'w', preparedPly: 2 } }
}
const finished = (course, hints = []) => ({ ...createOpeningAttempt(course, course.exerciseSide ?? 'w', course.startIndex ?? 0),
  status: 'completed', ply: course.moves.length, hints, updatedAt: '2026-11-05T12:00:00.000Z', srsVersion: 1 })

describe('explicit repertoire-study selections use existing training and SRS', () => {
  it('does not add anything during comparison or ignore; confirmation preserves exact provenance and leaves content untouched', () => {
    const { repertoires, input } = fixture(), before = JSON.stringify(repertoires)
    const empty = emptyRepertoireStudy()
    compareGameToRepertoire(input.document, [input.course], 'w')
    expect(empty).toEqual({ version: 1, exercises: [] })
    const state = confirmStudyExercise(empty, input)
    expect(JSON.stringify(repertoires)).toBe(before)
    expect(state.exercises[0]).toMatchObject({ side: 'w', preparedPly: 2, source: { gameId: 'saved-game-id', gameBranch: 'main',
      gamePly: 3, playedSan: 'Bc4', repertoireId: input.repertoire.id, repertoireRevision: input.repertoire.revision,
      documentId: input.course.documentId, lineId: input.course.lineId, lineRevision: input.course.lineRevision } })
    expect(state.exercises[0].source.gameMoves).toEqual(['e4', 'e5', 'Bc4', 'Nc6'])
    expect(studyCourses(state, repertoires)[0]).toMatchObject({ practice: true, targeted: true, startIndex: 2, exerciseSide: 'w', moves: input.course.moves })
    expect(validateRepertoireStudy(copy(state))).toEqual(state)
    expect(empty.exercises).toEqual([])
  })

  it('deduplicates repeated confirmation/reload, and reverses a revocation without inventing a new study identity', () => {
    const { input, repertoires } = fixture()
    const state = confirmStudyExercise(emptyRepertoireStudy(), input), id = state.exercises[0].id
    expect(confirmStudyExercise(state, input)).toBe(state)
    expect(confirmStudyExercise(validateRepertoireStudy(copy(state)), input)).toEqual(state)
    const revoked = revokeStudyExercise(state, id)
    expect(studyCourses(revoked, repertoires)).toEqual([])
    expect(revoked.exercises[0].source).toEqual(state.exercises[0].source)
    expect(studyExerciseStatus(revoked.exercises[0], repertoires).available).toBe(false)
    const restored = confirmStudyExercise(revoked, input)
    expect(restored.exercises).toHaveLength(1); expect(restored.exercises[0].id).toBe(id)
    expect(studyCourses(restored, repertoires)[0].id).toBe(`targeted:${id}`)
  })

  it('keeps actual and prepared histories separate when confirming after a compatible transposition', () => {
    let repertoires = createRepertoire(emptyRepertoires(), { name: 'Trasposizioni', side: 'w' })
    repertoires = saveRepertoireDocument(repertoires, repertoires.repertoires[0].id, { pgn: '1. Nf3 d5 2. g3 Nf6 3. Bg2 *' })
    const course = repertoireCourses(repertoires)[0], document = parsePgnDocument('1. g3 d5 2. Nf3 Nf6 3. d4 *')
    const row = compareGameToRepertoire(document, [course], 'w').firstDivergence
    const study = confirmStudyExercise(emptyRepertoireStudy(), { document, gameId: 'transposed-game', row,
      course, preparedPly: 4, side: 'w', repertoire: repertoires.repertoires[0] })
    expect(study.exercises[0].source.gameMoves).toEqual(document.moves)
    expect(studyCourses(study, repertoires)[0].moves).toEqual(course.moves)
    expect(study.exercises[0].source.fenBefore).toBe(document.fens[4])
    expect(validateRepertoireStudy(copy(study))).toEqual(study)
  })

  it('refuses opponent gaps, missing continuations, wrong branches and fabricated proposals', () => {
    const { input } = fixture()
    for (const replacement of [
      { document: parsePgnDocument('1. e4 c5 2. Nf3 *'), row: { ply: 2 }, preparedPly: 1 },
      { row: { ply: 4 }, preparedPly: 3 }, { preparedPly: 0 }, { side: 'b' },
      { course: { ...input.course, moves: ['d4', 'd5'] } },
      { document: parsePgnDocument('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 *'), row: { ply: 7 }, preparedPly: 6 },
    ]) expect(() => confirmStudyExercise(emptyRepertoireStudy(), { ...input, ...replacement })).toThrow()
  })

  it('retains compatible progress after rename/comments but invalidates changed or deleted source lines', () => {
    let { input, repertoires } = fixture()
    const state = confirmStudyExercise(emptyRepertoireStudy(), input), original = studyCourses(state, repertoires)[0]
    repertoires = updateRepertoire(repertoires, input.repertoire.id, { name: 'Rinominato' })
    repertoires = saveRepertoireDocument(repertoires, input.repertoire.id, { id: input.course.documentId,
      pgn: '1. e4 {Mio commento} e5 2. Nf3 Nc6 3. Bb5 a6 *' })
    expect(courseRevision(studyCourses(state, repertoires)[0])).toBe(courseRevision(original))
    const changed = saveRepertoireDocument(repertoires, input.repertoire.id, { id: input.course.documentId, pgn: '1. e4 e5 2. Nc3 Nc6 *' })
    expect(studyCourses(state, changed)).toEqual([])
    expect(studyExerciseStatus(state.exercises[0], changed).reason).toContain('modificata o eliminata')
    expect(studyCourses(state, deleteRepertoire(repertoires, input.repertoire.id))).toEqual([])
    expect(validateRepertoireStudy(copy(state))).toEqual(state)
  })

  it('uses one v1 calendar, automatic/manual grades and UUID deduplication while preserving published history', () => {
    const { input, repertoires } = fixture(), study = confirmStudyExercise(emptyRepertoireStudy(), input)
    const course = studyCourses(study, repertoires)[0], published = ALL_OPENING_JOURNEYS[0], now = new Date('2026-11-05T12:00:00Z')
    let srs = recordOpeningReview(emptyOpeningSrs(), finished(published), { course: published, now })
    const previous = copy(srs), attempt = finished(course)
    let progress = recordTrainingCompletion(validOpeningProgress(null), `journey:v1:${course.id}:w`, attempt)
    expect(recordTrainingCompletion(progress, `journey:v1:${course.id}:w`, attempt)).toBe(progress)
    srs = recordOpeningReview(srs, attempt, { course, now })
    expect(Object.keys(srs.reviews)).toHaveLength(2)
    expect(recordOpeningReview(srs, attempt, { course, now })).toBe(srs)
    expect(srs.reviews[Object.keys(previous.reviews)[0]]).toEqual(Object.values(previous.reviews)[0])
    expect(dueOpeningItems(srs, [published, course], new Date('2026-11-06T12:00:00Z'))).toHaveLength(2)
    srs = recordOpeningReview(srs, attempt, { course, now, manualGrade: 'again' })
    expect(srs.reviews[attempt.id]).toMatchObject({ autoGrade: 'easy', manualGrade: 'again' })
    expect(Object.values(srs.items).find(item => item.courseId === course.id)).toMatchObject({ repetitions: 1, intervalDays: 1 })
    expect(validateOpeningSrs(copy(srs))).toEqual(srs)
    const hinted = finished(course, [{ courseId: course.id, ply: course.startIndex, level: 1 }])
    expect(Object.values(recordOpeningReview(emptyOpeningSrs(), hinted, { course, now }).items)[0]).toMatchObject({ assisted: true, autoGrade: 'hard' })
    const revoked = revokeStudyExercise(study, study.exercises[0].id)
    expect(dueOpeningItems(srs, [...studyCourses(revoked, repertoires), published], new Date('2026-11-06T12:00:00Z'))).toHaveLength(1)
    expect(Object.keys(srs.reviews)).toHaveLength(2)
  })

  it('validates a resumed targeted session against its source revision without changing saved history', () => {
    const { input, repertoires } = fixture(), study = confirmStudyExercise(emptyRepertoireStudy(), input)
    const course = studyCourses(study, repertoires)[0], step = 4
    const snapshot = { schemaVersion: 1, revision: courseRevision(course), fen: linePositions(course.moves).positions[step], playedMoves: course.moves.slice(0, step),
      view: { mode: 'lesson', screen: 'lesson', side: 'w', step, hintLevel: 0, hintVisible: false, lastMoveCorrect: false, showArrows: true,
        feedback: '', journeyId: course.id, selectedId: null, trapId: null, courseFamily: course.family, from: null, reviewIndex: null },
      attempt: { ...createOpeningAttempt(course, 'w', course.startIndex), ply: step }, curriculum: { completed: [], automatic: false, resumeIndex: 0 },
      completedRevisions: {}, revisit: null, suggestedRoute: null }
    expect(validateOpeningSession(snapshot, { courses: [course], catalog: [], traps: [] }).session).toEqual(snapshot)
    expect(validateOpeningSession(snapshot, { courses: [], catalog: [], traps: [] }).session).toBeNull()
    expect(snapshot.playedMoves).toEqual(course.moves.slice(0, step))
  })

  it('rejects corrupt or unsupported selection data without modifying the input', () => {
    const { input } = fixture(), valid = confirmStudyExercise(emptyRepertoireStudy(), input)
    for (const mutate of [raw => { raw.version = 0 }, raw => { raw.exercises[0].source.playedSan = 'e5' },
      raw => { raw.exercises[0].preparedPly = 4 }, raw => { raw.exercises.push(copy(raw.exercises[0])) },
      raw => { raw.exercises[0].source.gameMoves[0] = 'e5' }, raw => { raw.exercises[0].source.lineRevision++ }]) {
      const raw = copy(valid); mutate(raw); const before = JSON.stringify(raw)
      expect(() => validateRepertoireStudy(raw)).toThrow(); expect(JSON.stringify(raw)).toBe(before)
    }
  })

  it('reuses archive identities and distinguishes imported sources without writing an archive', async () => {
    const { input } = fixture()
    expect(await studyGameId(input.document, 'legacy-id')).toBe('legacy-id')
    const id = await studyGameId(input.document)
    expect(id).toMatch(/^[a-f0-9]{64}$/)
    expect(await studyGameId(parsePgnDocument(input.document.sourcePgn))).toBe(id)
    expect(await studyGameId(parsePgnDocument('1. d4 d5 *'))).not.toBe(id)
  })

  it('does not duplicate the same played event after adding only an analytical RAV or comment', async () => {
    const { input } = fixture()
    const original = parsePgnDocument('1. e4 e5 2. Bc4 Nc6 *')
    const annotated = parsePgnDocument('1. e4 {Nota} (1. d4 d5) e5 2. Bc4 Nc6 *')
    const state = confirmStudyExercise(emptyRepertoireStudy(), { ...input, document: original, gameId: await studyGameId(original) })
    expect(await studyGameId(annotated)).toBe(await studyGameId(original))
    expect(confirmStudyExercise(state, { ...input, document: annotated, gameId: await studyGameId(annotated) })).toBe(state)
  })
})
