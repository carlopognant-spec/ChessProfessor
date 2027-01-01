import { evaluationBarState } from '../lib/evaluationBar.js'

export default function EvaluationBar({ data, fen, orientation, positionKey }) {
  const current = data?.fen === fen ? data : null
  const bar = evaluationBarState(current, fen, orientation)
  return <div className="engine-bar" role="img" data-orientation={orientation} data-fen={current?.fen} data-position-key={positionKey}
    aria-label={`Valutazione della posizione: ${current ? bar.score : 'non disponibile'}; positivo per il Bianco, negativo per il Nero`}>
    <div className="engine-bar-fill" style={{ height: `${bar.bottomPercent}%` }} />
    <span className="engine-bar-score">{bar.score}</span>
  </div>
}
