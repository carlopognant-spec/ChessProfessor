import caro from '../data/recallNotes/caro.js'
import english from '../data/recallNotes/english.js'
import kingsIndian from '../data/recallNotes/kings-indian.js'

// One short reason for each move, shown after it has been played. Notes are listed by move number, for the colour
// that studies the opening. A move already explained by an earlier line of the same opening is not repeated.
const NOTES = { caro: ['b', caro], 'kings-indian': ['b', kingsIndian], english: ['w', english] }

export const recallSide = family => NOTES[family]?.[0] ?? 'w'
// The openings that use this method instead of the lessons with questions.
export const RECALL_FAMILIES = Object.keys(NOTES)
export function authoredRecallNote({ id, family }, ply, side) {
  const [colour, notes] = NOTES[family] ?? []
  return colour === side ? notes[id]?.[Math.floor(ply / 2) + 1] ?? null : null
}
/** Notes written for a move that another line already explains, or that does not exist. */
export function unusedNotes({ family, courses, items, lines }) {
  const shown = new Set([...items.values()].map(item => item.note))
  return courses.flatMap(course => Object.entries(NOTES[family][1][course.id] ?? {})
    .filter(([number, text]) => !shown.has(text) || !lines.get(course.id).some(row => Math.floor(row.ply / 2) + 1 === Number(number))).map(([number]) => `${course.id} ${number}`))
}
