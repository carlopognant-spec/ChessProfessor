import alekhine from '../data/recallNotes/alekhine.js'
import benoni from '../data/recallNotes/benoni.js'
import bird from '../data/recallNotes/bird.js'
import bogo from '../data/recallNotes/bogo.js'
import budapest from '../data/recallNotes/budapest.js'
import caro from '../data/recallNotes/caro.js'
import catalan from '../data/recallNotes/catalan.js'
import colle from '../data/recallNotes/colle.js'
import dutch from '../data/recallNotes/dutch.js'
import english from '../data/recallNotes/english.js'
import fourKnights from '../data/recallNotes/four-knights.js'
import french from '../data/recallNotes/french.js'
import grunfeld from '../data/recallNotes/grunfeld.js'
import italian from '../data/recallNotes/italian.js'
import kingsGambit from '../data/recallNotes/kings-gambit.js'
import kingsIndian from '../data/recallNotes/kings-indian.js'
import larsen from '../data/recallNotes/larsen.js'
import london from '../data/recallNotes/london.js'
import nimzo from '../data/recallNotes/nimzo.js'
import nimzowitsch from '../data/recallNotes/nimzowitsch.js'
import oldIndian from '../data/recallNotes/old-indian.js'
import openGames from '../data/recallNotes/open-games.js'
import other from '../data/recallNotes/other.js'
import owen from '../data/recallNotes/owen.js'
import petrov from '../data/recallNotes/petrov.js'
import philidor from '../data/recallNotes/philidor.js'
import pirc from '../data/recallNotes/pirc.js'
import queensGambit from '../data/recallNotes/queens-gambit.js'
import queensIndian from '../data/recallNotes/queens-indian.js'
import queensPawn from '../data/recallNotes/queens-pawn.js'
import reti from '../data/recallNotes/reti.js'
import scandinavian from '../data/recallNotes/scandinavian.js'
import scotch from '../data/recallNotes/scotch.js'
import sicilian from '../data/recallNotes/sicilian.js'
import spanish from '../data/recallNotes/spanish.js'
import trompowsky from '../data/recallNotes/trompowsky.js'
import vienna from '../data/recallNotes/vienna.js'

// One short reason for each move, shown after it has been played. Notes are listed by move number, for the colour
// that studies the opening. A move already explained by an earlier line of the same opening is not repeated.
const BLACK = { alekhine, benoni, bogo, budapest, caro, dutch, french, grunfeld, 'kings-indian': kingsIndian, nimzo, nimzowitsch, 'old-indian': oldIndian, owen, petrov, philidor, pirc, 'queens-indian': queensIndian, scandinavian, sicilian }
const WHITE = { bird, catalan, colle, english, 'four-knights': fourKnights, italian, 'kings-gambit': kingsGambit, larsen, london, 'open-games': openGames, other, 'queens-gambit': queensGambit, 'queens-pawn': queensPawn, reti, scotch, spanish, trompowsky, vienna }
const NOTES = Object.fromEntries([['b', BLACK], ['w', WHITE]].flatMap(([side, families]) => Object.entries(families).map(([family, notes]) => [family, [side, notes]])))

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
