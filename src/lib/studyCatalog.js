import { Chess } from 'chess.js'
import { RECALL_LINES } from '../data/recallLines.js'
import { ALL_OPENING_JOURNEYS } from './openingJourneys.js'
import { OPENING_LESSONS } from './openingLessons.js'
import practicalCases from './openingPracticalLibrary.js'
import { repertoireCourses } from './personalRepertoires.js'
import { recallCourses } from './recall.js'
import { createTheoryIndex, loadTheoryIndex } from './theoryExit.js'

export const publishedCourses = [...ALL_OPENING_JOURNEYS, ...practicalCases.entries]
export const allStudyCourses = workspace => [...publishedCourses, ...repertoireCourses(workspace.repertoires), ...workspace.targetedCourses]
export const studyFamilies = OPENING_LESSONS.map(({ id, title }) => ({ id, title }))
export const familyTitle = id => studyFamilies.find(row => row.id === id)?.title ?? 'Altra apertura'
export const coursesOf = recallCourses
export const sideLabel = side => side === 'w' ? 'con il Bianco' : 'con il Nero'
export const moveLabel = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${san}`

export function positionAfter(moves, count) {
  const game = new Chess()
  for (const san of moves.slice(0, count)) game.move(san)
  return game.fen()
}

// A personal line counts as prepared theory as well.
const theoryCourses = workspace => [...ALL_OPENING_JOURNEYS, ...RECALL_LINES, ...repertoireCourses(workspace.repertoires)]
export const theoryIndex = workspace => createTheoryIndex(theoryCourses(workspace))

let published
export function readyTheoryIndex(workspace) {
  if (repertoireCourses(workspace.repertoires).length) return loadTheoryIndex(theoryCourses(workspace))
  return published ??= loadTheoryIndex(theoryCourses(workspace))
}
