import { cloneElement } from 'react'
import { defaultPieces } from 'react-chessboard'

export const BOARD_LIGHT = '#C9D6E6'
export const BOARD_DARK = '#5B7595'
// Signs of the study boards: the arrow, the picked piece, its moves, the right answer.
export const ARROW = '#2f7fd6', PICKED = { backgroundColor: 'rgba(255,214,102,.6)' }, RIGHT = { backgroundColor: 'rgba(129,182,76,.55)' }
export const TARGET = { backgroundImage: 'radial-gradient(circle, rgba(8,32,58,.45) 22%, transparent 24%)' }
// The board draws its pieces as buttons without a name: a screen reader needs one.
const NAMES = { K: ['Re', 'bianco', 'nero'], Q: ['Donna', 'bianca', 'nera'], R: ['Torre', 'bianca', 'nera'],
  B: ['Alfiere', 'bianco', 'nero'], N: ['Cavallo', 'bianco', 'nero'], P: ['Pedone', 'bianco', 'nero'] }
const pieces = Object.fromEntries(Object.entries(defaultPieces).map(([id, draw]) => {
  const [name, white, black] = NAMES[id[1]], label = `${name} ${id[0] === 'w' ? white : black}`
  return [id, props => cloneElement(draw(props), { role: 'img', 'aria-label': label })]
}))
export const boardSquares = { pieces, lightSquareStyle: { backgroundColor: BOARD_LIGHT }, darkSquareStyle: { backgroundColor: BOARD_DARK },
  lightSquareNotationStyle: { color: '#41597A' }, darkSquareNotationStyle: { color: '#E4ECF6' } }
