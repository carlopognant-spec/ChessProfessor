import { useMemo } from 'react'
import { gameAccuracy } from '../lib/accuracy.js'

export default function AccuracySummary({ entries, totalPlies, players }) {
  const accuracy = useMemo(() => gameAccuracy(entries, { totalPlies }), [entries, totalPlies])
  const value = side => accuracy[side].value == null ? '–' : accuracy[side].value.toFixed(1)
  return <section className="accuracy-summary" aria-label="Precisione della partita">
    <h3>{accuracy.partial ? 'Precisione provvisoria' : 'Precisione'}</h3>
    <dl>{[['white', 'Bianco'], ['black', 'Nero']].map(([side, label]) => <div key={side} data-side={side}>
      <dt>{players?.[side] ?? label}<small>{players?.[side] ? label : ''}</small></dt>
      <dd>{value(side)}</dd>
    </div>)}</dl>
  </section>
}
