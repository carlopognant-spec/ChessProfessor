import { Chess } from 'chess.js'
import { ALL_OPENING_JOURNEYS, familyJourneys } from './openingJourneys.js'
import { OPENING_LESSONS } from './openingLessons.js'
import practicalCases from './openingPracticalLibrary.js'
import { repertoireCourses } from './personalRepertoires.js'
import { createTheoryIndex } from './theoryExit.js'

export const publishedCourses = [...ALL_OPENING_JOURNEYS, ...practicalCases.entries]
export const allStudyCourses = workspace => [...publishedCourses, ...repertoireCourses(workspace.repertoires), ...workspace.targetedCourses]
export const studyFamilies = OPENING_LESSONS.map(({ id, title }) => ({ id, title }))
export const familyTitle = id => studyFamilies.find(row => row.id === id)?.title ?? 'Altra apertura'
export const coursesOf = familyJourneys
export const sideLabel = side => side === 'w' ? 'con il Bianco' : 'con il Nero'
export const moveLabel = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${san}`

export function positionAfter(moves, count) {
  const game = new Chess()
  for (const san of moves.slice(0, count)) game.move(san)
  return game.fen()
}

let publishedIndex
// A personal line counts as prepared theory as well.
export function theoryIndex(workspace) {
  const personal = repertoireCourses(workspace.repertoires)
  if (personal.length) return createTheoryIndex([...ALL_OPENING_JOURNEYS, ...personal])
  return publishedIndex ??= createTheoryIndex(ALL_OPENING_JOURNEYS)
}
