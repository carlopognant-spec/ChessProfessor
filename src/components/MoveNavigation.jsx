import { useGame } from '../context/GameContext.jsx'
import { getButtonNavigationTarget } from '../lib/analysisPresentation.js'

const BUTTONS = [
  ['first', 'Primo', 'M7 5v14M18 5l-8 7 8 7'],
  ['previous', 'Indietro', 'M15 5l-8 7 8 7'],
  ['next', 'Avanti', 'M9 5l8 7-8 7'],
  ['last', 'Ultimo', 'M17 5v14M6 5l8 7-8 7'],
]

export default function MoveNavigation() {
  const { moveHistorySan, navigationHistorySan, loadMoveSequence } = useGame()
  const current = moveHistorySan.length
  const total = navigationHistorySan.length
  return (
    <nav className="move-navigation" aria-label="Navigazione mosse">
      {BUTTONS.map(([action, label, icon], index) => (
        <button
          type="button"
          aria-label={label}
          title={label}
          key={action}
          disabled={index < 2 ? current === 0 : current === total}
          onClick={() => loadMoveSequence(getButtonNavigationTarget(action, current, navigationHistorySan))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
        </button>
      ))}
      <span className="move-navigation-position" aria-live="polite">{current} / {total}</span>
    </nav>
  )
}
