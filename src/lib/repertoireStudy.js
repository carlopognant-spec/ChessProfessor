import { Chess } from 'chess.js'
import { repertoireCourses, validateRepertoires } from './personalRepertoires.js'
import { courseRevision } from './openingTrainingSession.js'
import { linePositions } from './openingLibrary.js'
import { compareGameToRepertoire } from './repertoireComparison.js'

export const REPERTOIRE_STUDY_KEY = 'chessprofessor.repertoire-study.v1'
export const emptyRepertoireStudy = () => ({ version: 1, exercises: [] })
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
const integer = value => Number.isSafeInteger(value) && value >= 0
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const positionKey = fen => fen.split(' ').slice(0, 4).join(' ')
const fail = () => { throw Error('Allenamenti confermati non validi o versione non supportata. I dati originali sono conservati.') }
const eventKey = entry => JSON.stringify([entry.source.gameId, entry.source.gameMoves, entry.source.gamePly,
  entry.side, entry.source.courseId, entry.source.courseRevision, entry.preparedPly])

export async function studyGameId(document, archiveId) {
  if (archiveId !== null && archiveId !== undefined) {
    if (!text(archiveId, 200)) fail()
    return archiveId
  }
  // Analytical comments and RAV do not change the identity of the played event.
  const played = { baseFen: document.baseFen, headers: Object.entries(document.headers)
    .filter(([name]) => name.toLowerCase() !== 'result').sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
  result: document.result, moves: document.moves }
  const bytes = new TextEncoder().encode(JSON.stringify(played))
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function validateRepertoireStudy(raw) {
  if (raw === null || raw === undefined) return emptyRepertoireStudy()
  if (!object(raw) || raw.version !== 1 || !Array.isArray(raw.exercises) || raw.exercises.length > 5000
    || Object.keys(raw).some(key => !['version', 'exercises'].includes(key))) fail()
  const ids = new Set(), events = new Set()
  for (const entry of raw.exercises) {
    const source = entry?.source
    if (!object(entry) || !uuid(entry.id) || ids.has(entry.id) || !text(entry.title, 250)
      || !['w', 'b'].includes(entry.side) || !integer(entry.preparedPly) || !date(entry.createdAt)
      || !(entry.revokedAt === null || date(entry.revokedAt) && entry.revokedAt >= entry.createdAt)
      || !object(source) || !text(source.gameId, 200) || source.gameBranch !== 'main'
      || !Array.isArray(source.gameMoves) || source.gameMoves.length > 10000 || !source.gameMoves.every(san => text(san, 20))
      || !integer(source.gamePly) || source.gamePly < 1 || source.gamePly > source.gameMoves.length
      || entry.preparedPly !== source.gamePly - 1
      || source.gameBaseFen !== new Chess().fen() || source.playedSan !== source.gameMoves[source.gamePly - 1]
      || !uuid(source.repertoireId) || !uuid(source.documentId) || !uuid(source.lineId)
      || !integer(source.repertoireRevision) || source.repertoireRevision < 1
      || !integer(source.lineRevision) || source.lineRevision < 1 || !text(source.repertoireName, 120)
      || !text(source.courseId, 120) || !text(source.courseRevision, 10000)
      || !Array.isArray(entry.moves) || entry.moves.length > 300 || entry.preparedPly >= entry.moves.length
      || !entry.moves.every(san => text(san, 20))) fail()
    let course
    try { course = JSON.parse(source.courseRevision) } catch { fail() }
    if (course.personal !== true || course.id !== source.courseId || course.family !== `personal:${source.repertoireId}`
      || course.id !== `personal:${source.lineId}:r${source.lineRevision}` || course.lineRevision !== source.lineRevision
      || courseRevision(course) !== source.courseRevision || !same(course.moves, entry.moves)) fail()
    const played = linePositions(source.gameMoves), prepared = linePositions(entry.moves)
    if (source.fenBefore !== played.positions[source.gamePly - 1]
      || new Chess(source.fenBefore).turn() !== entry.side
      || positionKey(source.fenBefore) !== positionKey(prepared.positions[entry.preparedPly])
      || entry.moves[entry.preparedPly] === source.playedSan || events.has(eventKey(entry))) fail()
    ids.add(entry.id); events.add(eventKey(entry))
  }
  return raw
}

export function confirmStudyExercise(state, { document, gameId, row, course, preparedPly, side, repertoire }) {
  validateRepertoireStudy(state)
  validateRepertoires({ version: 1, repertoires: [repertoire] })
  if (repertoire.deletedAt || repertoire.side !== side || !text(gameId, 200)) fail()
  const currentCourses = repertoireCourses({ version: 1, repertoires: [repertoire] })
  const current = currentCourses.find(item => item.id === course.id)
  if (!current || courseRevision(current) !== courseRevision(course)) fail()
  const actual = compareGameToRepertoire(document, currentCourses, side).rows.find(item => item.ply === row.ply)
  if (actual?.status !== 'user-deviation' || !actual.alternatives.some(item => item.courseId === current.id && item.preparedPly === preparedPly)) {
    throw Error('Questa posizione non ha una continuazione preparata confermabile. Esegui nuovamente il confronto.')
  }
  const entry = { id: globalThis.crypto.randomUUID(), title: `Ripasso mirato · ${repertoire.name} · semimossa ${row.ply}`,
    source: { gameId, gameBranch: 'main', gameBaseFen: document.baseFen, gameMoves: [...document.moves],
      gamePly: actual.ply, playedSan: actual.san, fenBefore: actual.fenBefore,
      repertoireId: repertoire.id, repertoireRevision: repertoire.revision, repertoireName: repertoire.name,
      documentId: current.documentId, lineId: current.lineId, lineRevision: current.lineRevision,
      courseId: current.id, courseRevision: courseRevision(current) },
    side, preparedPly, moves: [...current.moves], createdAt: new Date().toISOString(), revokedAt: null }
  const previous = state.exercises.find(item => eventKey(item) === eventKey(entry))
  if (previous) return previous.revokedAt
    ? { ...state, exercises: state.exercises.map(item => item.id === previous.id ? { ...item, revokedAt: null } : item) }
    : state
  const next = { ...state, exercises: [...state.exercises, entry] }
  return validateRepertoireStudy(next)
}

export function revokeStudyExercise(state, id) {
  validateRepertoireStudy(state)
  const entry = state.exercises.find(item => item.id === id)
  if (!entry) throw Error('Allenamento confermato non disponibile.')
  if (entry.revokedAt) return state
  const revokedAt = new Date(Math.max(Date.now(), Date.parse(entry.createdAt))).toISOString()
  return { ...state, exercises: state.exercises.map(item => item.id === id ? { ...item, revokedAt } : item) }
}

export function studyExerciseStatus(entry, repertoires, courses = repertoireCourses(repertoires)) {
  if (entry.revokedAt) return { available: false, reason: 'Rimosso dall’allenamento; lo storico è conservato.' }
  const course = courses.find(item => item.id === entry.source.courseId)
  if (!course || courseRevision(course) !== entry.source.courseRevision) return {
    available: false, reason: 'Linea di origine modificata o eliminata. Lo storico è conservato; occorre un nuovo confronto.' }
  return { available: true, reason: null }
}

export function studyCourses(study, repertoires) {
  const current = repertoireCourses(repertoires)
  return study.exercises.filter(entry => studyExerciseStatus(entry, repertoires, current).available).map(entry => ({
    id: `targeted:${entry.id}`, family: `targeted:${entry.id}`, title: entry.title, moves: entry.moves,
    variant: true, practice: true, targeted: true, exerciseSide: entry.side, startIndex: entry.preparedPly,
    courseId: entry.source.courseId, studyId: entry.id,
    whitePlan: 'Riproduci la continuazione che hai scelto nel tuo repertorio.',
    blackPlan: 'Riproduci la continuazione che hai scelto nel tuo repertorio.',
    contrast: 'Allenamento confermato dalla tua partita; nessuna valutazione di errore scacchistico.',
    explanation: `La continuazione appartiene a ${entry.source.repertoireName}, revisione della linea ${entry.source.lineRevision}.`,
    prevention: 'La mossa della partita era fuori dalle continuazioni preparate. Questo confronto non ne determina la qualità scacchistica.'
  }))
}
