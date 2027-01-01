import { useEffect, useRef, useState } from 'react'
import '../opening-board.css'

export const MANUAL_ANNOTATION_COLOR = '#529cdb'
const square = value => /^[a-h][1-8]$/.test(value)

export function useBoardAnnotations(key, active = true) {
  const [saved, setSaved] = useState({ key, squares: [], arrows: [] })
  const gesture = useRef(null)
  const current = active && saved.key === key ? saved : { key, squares: [], arrows: [] }
  function clear() { setSaved({ key, squares: [], arrows: [] }); gesture.current = null }
  useEffect(() => { clear() }, [key, active])
  function mark(from, to = from) {
    if (!square(from) || !square(to)) return
    if (from === to) setSaved({ ...current, squares: current.squares.includes(from)
      ? current.squares.filter(item => item !== from) : [...current.squares, from] })
    else {
      const exists = current.arrows.some(item => item.startSquare === from && item.endSquare === to)
      setSaved({ ...current, arrows: exists ? current.arrows.filter(item => item.startSquare !== from || item.endSquare !== to)
        : [...current.arrows, { startSquare: from, endSquare: to, color: MANUAL_ANNOTATION_COLOR }] })
    }
  }
  return { ...current, clear, mark, squareStyles: Object.fromEntries(current.squares.map(item => [item,
    { boxShadow: `inset 0 0 0 2px ${MANUAL_ANNOTATION_COLOR}` }])),
  options: {
    allowDrawingArrows: false,
    onSquareMouseDown: ({ square }, event) => {
      if (event.button === 0) clear()
      if (event.button === 2) gesture.current = { from: square, moved: false }
    },
    onSquareMouseUp: ({ square }, event) => {
      if (event.button === 2 && gesture.current && gesture.current.from !== square) {
        mark(gesture.current.from, square); gesture.current.moved = true
      }
    },
    onSquareRightClick: ({ square }) => {
      if (!gesture.current?.moved) mark(square)
      gesture.current = null
    },
  } }
}

export default function BoardAnnotations({ annotations }) {
  const [start, setStart] = useState(''), [end, setEnd] = useState('')
  return <details className="opening-annotations"><summary>Annotazioni sulla scacchiera</summary>
    <p>Destro: contorno o freccia azzurra. Ripeti per rimuovere; clic sinistro per cancellare senza bloccare la mossa.</p>
    <form onSubmit={event => { event.preventDefault(); annotations.mark(start, end || start) }}>
      <label>Casa iniziale<input value={start} onChange={event => setStart(event.target.value.toLowerCase())} required pattern="[a-h][1-8]" maxLength={2} placeholder="e2" /></label>
      <label>Casa finale (facoltativa)<input value={end} onChange={event => setEnd(event.target.value.toLowerCase())} pattern="[a-h][1-8]" maxLength={2} placeholder="e4" /></label>
      <button type="submit">Segna o rimuovi</button>
      <button type="button" disabled={!annotations.squares.length && !annotations.arrows.length} onClick={annotations.clear}>Cancella annotazioni</button>
    </form>
  </details>
}
