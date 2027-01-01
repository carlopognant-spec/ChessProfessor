import { Chess } from 'chess.js'

export const OPENING_SESSION_KEY = 'chessprofessor.opening-session.v1'
const integer = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000
const text = (value, max = 200) => typeof value === 'string' && value.length <= max
const date = value => text(value, 40) && Number.isFinite(Date.parse(value))
export const courseRevision = course => JSON.stringify(course.personal
  ? { id: course.id, family: course.family, moves: course.moves, personal: true, lineRevision: course.lineRevision }
  : { id: course.id, family: course.family, moves: course.moves,
    ...(course.practice ? { practice: true, exerciseSide: course.exerciseSide, startIndex: course.startIndex } : {}) })

// Legacy revisions contain editorial fields too; identity follows the personal-line model.
export function matchesCourseRevision(revision, course) {
  try { return courseRevision(JSON.parse(revision)) === courseRevision(course) } catch { return false }
}

export function previousOpeningCourse(revision, current) {
  try {
    const old = JSON.parse(revision)
    if (!current || matchesCourseRevision(revision,current) || current.personal || current.targeted || old.personal || old.id !== current.id
      || old.family !== current.family || !Array.isArray(old.moves) || !old.moves.length || old.moves.length > 300
      || Boolean(old.practice) !== Boolean(current.practice)
      || old.practice && (old.exerciseSide !== current.exerciseSide || old.startIndex !== current.startIndex)) return null
    const board = new Chess()
    for (const san of old.moves) if (typeof san !== 'string' || board.move(san).san !== san) return null
    return { ...old, title: `${current.title} · revisione precedente`, variant: true,
      whitePlan: 'Riproduci la sequenza conservata nella revisione precedente.',
      blackPlan: 'Riproduci la sequenza conservata nella revisione precedente.',
      contrast: 'Questa revisione conserva soltanto le mosse già studiate.',
      explanation: 'Sequenza storica: non attribuisce progressi alla revisione corrente.',
      prevention: 'Per studiare la continuazione aggiornata, avvia il percorso corrente dalla biblioteca.' }
  } catch { return null }
}

export function createOpeningAttempt(course, side, startPly = 0) {
  const now = new Date().toISOString()
  return { schemaVersion: 1, id: globalThis.crypto.randomUUID(), courseId: course.id, routeKey: JSON.stringify([course.id, course.moves]),
    side, startPly, ply: startPly, startedAt: now, updatedAt: now, status: 'in-progress',
    hints: [], deviations: [], verifiedErrors: 0 }
}

export function validOpeningAttempt(attempt) {
  return Boolean(attempt?.schemaVersion === 1 && text(attempt.id, 100) && attempt.id && text(attempt.courseId, 120)
    && text(attempt.routeKey, 10000) && ['w', 'b'].includes(attempt.side)
    && integer(attempt.startPly) && integer(attempt.ply) && date(attempt.startedAt) && date(attempt.updatedAt)
    && ['in-progress', 'completed'].includes(attempt.status) && attempt.verifiedErrors === 0
    && Array.isArray(attempt.hints) && attempt.hints.length <= 1000
    && attempt.hints.every(hint => integer(hint.ply) && [1, 2].includes(hint.level) && text(hint.courseId, 120))
    && Array.isArray(attempt.deviations) && attempt.deviations.length <= 1000
    && attempt.deviations.every(row => integer(row.ply) && text(row.san, 20) && text(row.courseId, 120)
      && ['recognized', 'outside'].includes(row.kind) && (row.targetId === undefined || text(row.targetId, 120))))
}

const metricNames = ['autonomous', 'assisted', 'hintsUsed', 'recognizedDeviations', 'outOfPath', 'verifiedErrors']
export function validOpeningMetrics(metrics, completed) {
  return metrics?.schemaVersion === 1 && metricNames.every(key => integer(metrics[key]))
    && metrics.autonomous + metrics.assisted <= completed && date(metrics.lastActivity)
}

export function recordTrainingCompletion(progress, progressId, attempt, legacyClean = false) {
  if (!validOpeningAttempt(attempt)) throw Error('Tentativo di allenamento non valido.')
  const attempts = progress.trainingAttempts ?? []
  if (attempts.some(row => row.id === attempt.id)) return progress
  const current = progress.sessions[progressId] ?? { completed: 0, clean: 0 }
  const previous = current.training ?? Object.fromEntries(metricNames.map(key => [key, 0]))
  const assisted = attempt.hints.length > 0
  const finished = { ...attempt, status: 'completed', outcome: assisted ? 'assisted' : 'autonomous' }
  const training = { schemaVersion: 1,
    autonomous: previous.autonomous + Number(!assisted), assisted: previous.assisted + Number(assisted),
    hintsUsed: previous.hintsUsed + attempt.hints.length,
    recognizedDeviations: previous.recognizedDeviations + attempt.deviations.filter(row => row.kind === 'recognized').length,
    outOfPath: previous.outOfPath + attempt.deviations.filter(row => row.kind === 'outside').length,
    verifiedErrors: previous.verifiedErrors + attempt.verifiedErrors, lastActivity: attempt.updatedAt }
  return { ...progress, sessions: { ...progress.sessions, [progressId]: { ...current,
    completed: current.completed + 1, clean: current.clean + Number(legacyClean), lastPlayed: attempt.updatedAt, training } },
    trainingAttempts: [...attempts, finished] }
}

export function openingOutcome(attempt) {
  return attempt?.hints.length ? 'Completato con aiuto' : 'Completato autonomamente'
}

export function validateOpeningSession(raw, { courses, catalog, traps }) {
  try {
    if (!raw || raw.schemaVersion !== 1) throw Error('Formato della sessione non compatibile.')
    const view = raw.view
    if (!view || !['lesson', 'train'].includes(view.mode) || !['w', 'b'].includes(view.side)) throw Error('Vista della sessione non valida.')
    const guided = view.mode === 'lesson'
    const course = guided ? courses.find(row => row.id === view.journeyId)
      : view.trapId ? traps.find(row => row.id === view.trapId) : catalog.find(row => row.id === view.selectedId)
    if (!course || !matchesCourseRevision(raw.revision, course)) throw Error('Il corso non esiste più o la sua sequenza è cambiata. La revisione precedente è conservata.')
    if (!integer(view.step) || view.step > course.moves.length || !integer(view.hintLevel) || view.hintLevel > 2
      || !['lesson', 'catalog', 'courses'].includes(view.screen) || !text(view.feedback, 12000)
      || !text(view.journeyId, 120) || ![view.selectedId,view.trapId,view.courseFamily].every(value=>value===null||text(value,120))
      || !text(view.sanInput??'',40) || !(view.from===null||view.from===undefined||/^[a-h][1-8]$/.test(view.from))
      || (course.practice&&view.side!==course.exerciseSide)
      || !['hintVisible', 'lastMoveCorrect', 'showArrows'].every(key => typeof view[key] === 'boolean')) throw Error('Posizione della sessione non valida.')
    const game = new Chess()
    for (const san of course.moves.slice(0, view.step)) game.move(san)
    if (raw.fen !== game.fen() || JSON.stringify(raw.playedMoves) !== JSON.stringify(course.moves.slice(0, view.step))) throw Error('Posizione e sequenza salvate non corrispondono.')
    if (view.from && game.get(view.from)?.color !== view.side) throw Error('Selezione del pezzo salvata non valida.')
    if (!validOpeningAttempt(raw.attempt) || raw.attempt.courseId !== course.id || raw.attempt.side !== view.side
      || raw.attempt.routeKey !== JSON.stringify([course.id, course.moves]) || raw.attempt.ply !== view.step
      || (raw.attempt.status === 'completed') !== (view.step === course.moves.length)) throw Error('Tentativo salvato non coerente.')
    if (guided && (view.hintLevel > 0) !== view.hintVisible) throw Error('Stato degli indizi non coerente.')
    if (view.hintVisible && !raw.attempt.hints.some(hint => hint.courseId === course.id && hint.ply === view.step
      && (!guided || hint.level >= view.hintLevel))) throw Error('Aiuto visibile senza registrazione nel tentativo.')
    if (view.reviewIndex !== null && (!integer(view.reviewIndex) || view.reviewIndex >= view.step
      || view.reviewIndex % 2 !== (view.side === 'w' ? 0 : 1))) throw Error('Riepilogo del turno non coerente.')
    const curriculum = raw.curriculum
    if (!curriculum || !Array.isArray(curriculum.completed) || curriculum.completed.length > 1000
      || !integer(curriculum.resumeIndex) || curriculum.resumeIndex > course.moves.length
      || typeof curriculum.automatic !== 'boolean'
      || curriculum.completed.some(id => !courses.some(row => row.id === id && row.family === course.family
        && matchesCourseRevision(raw.completedRevisions?.[id], row)))) throw Error('Curriculum salvato non compatibile.')
    if (raw.revisit && (raw.revisit.index !== view.step || !['fork', 'continuation', 'contained-route'].includes(raw.revisit.reason)
      || !text(raw.revisit.previousTitle, 300))) throw Error('Bivio salvato non valido.')
    if (raw.pendingReply != null && (raw.revisit || raw.pendingReply.courseId !== course.id
      || raw.pendingReply.ply !== view.step || view.step < 1 || view.step >= course.moves.length
      || game.turn() === view.side || raw.attempt.status !== 'in-progress')) throw Error('Risposta avversaria salvata non coerente.')
    if (!raw.revisit && !raw.pendingReply && view.step < course.moves.length && game.turn() !== view.side) throw Error('Turno salvato non coerente.')
    let alternative = null
    if (raw.suggestedRoute) {
      alternative = courses.find(row => row.id === raw.suggestedRoute.courseId)
      if (!alternative || !matchesCourseRevision(raw.suggestedRoute.revision, alternative)
        || alternative.family !== course.family || alternative.moves[view.step] !== raw.suggestedRoute.move
        || !course.moves.slice(0, view.step).every((san, index) => alternative.moves[index] === san)) throw Error('Alternativa salvata non disponibile.')
    }
    return { session: raw, course, alternative, error: null }
  } catch (error) { return { session: null, error: error.message } }
}
