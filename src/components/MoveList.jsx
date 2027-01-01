import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react'
import { MoveIcon } from './MoveClassificationBadge.jsx'
import { useGame } from '../context/GameContext.jsx'

const turnsFor = nodes => {
  const turns = []
  for (const move of nodes) {
    let turn = turns.at(-1)
    if (!turn || turn.number !== move.moveNumber) { turn = { number: move.moveNumber }; turns.push(turn) }
    turn[move.side] = move
  }
  return turns
}

const Branch = memo(function Branch({ line, activeLineId, activeNodeId, entries, onSelect }) {
  const selected = activeLineId === line.id || activeLineId.startsWith(`${line.id}.`)
  const [open, setOpen] = useState(selected)
  useEffect(() => { if (selected) setOpen(true) }, [activeLineId, selected])
  const first = line.nodes[0]
  return <details className={`notation-branch${selected ? ' branch-active' : ''}`} open={open}
    data-line-id={line.id} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open) }}>
    <summary title={line.comment}>Variante {first?.moveNumber}{first?.side === 'b' ? '...' : '.'} {line.nodes.slice(0, 3).map(move => move.san).join(' ')}{line.nodes.length > 3 ? ' …' : ''}</summary>
    {open && <NotationLine line={line} activeLineId={activeLineId} activeNodeId={activeNodeId} entries={entries} onSelect={onSelect} />}
  </details>
})

export const NotationLine = memo(function NotationLine({ line, activeLineId, activeNodeId, entries, onSelect }) {
  const turns = useMemo(() => turnsFor(line.nodes), [line])
  return <table className={`notation-table${line.id === 'main' ? ' notation-mainline' : ''}`} data-line={line.id}>
    {line.id === 'main' && <thead><tr><th scope="col"><span className="visually-hidden">Turno</span></th><th scope="col">Bianco</th><th scope="col">Nero</th></tr></thead>}
    <tbody>{turns.map(turn => <Fragment key={turn.number}>
      <tr data-turn={turn.number}>
        <th scope="row">{turn.number}.</th>
        {['w', 'b'].map(side => {
          const move = turn[side], entry = line.id === 'main' && move ? entries.get(move.ply) : null
          const selected = move && move.id === activeNodeId
          return <td key={side}>{move && <button type="button"
            className={`move-button${entry ? ' analysis-row-button' : ''}`}
            data-node-id={move.id} data-ply={move.ply} data-classification={entry?.classification}
            aria-label={`${move.moveNumber}${side === 'w' ? '.' : '...'} ${move.san}`}
            aria-current={selected ? 'step' : undefined} aria-pressed={Boolean(selected)}
            onClick={() => onSelect(move.id)} title={move.node.comment || `Vai alla posizione dopo ${move.san}`}>
            {entry?.classification && <MoveIcon classification={entry.classification} />}{move.san}{move.node.suffix?.join('')}
          </button>}</td>
        })}
      </tr>
      {line.branches.filter(branch => {
        const first = branch.nodes[0]
        return first?.moveNumber === turn.number
      }).map(branch => <tr className="notation-branch-row" key={branch.id}><td colSpan={3}>
        <Branch line={branch} activeLineId={activeLineId} activeNodeId={activeNodeId} entries={entries} onSelect={onSelect} />
      </td></tr>)}
    </Fragment>)}</tbody>
  </table>
})

export default function MoveList({ entries = [] }) {
  const { treeIndex, activeLineId, activeNodeId, selectTreeNode, moveHistorySan, draft, selectDraft,
    saveDraft, discardDraft, variantError, baseFen, loadMoveSequence } = useGame()
  const byPly = useMemo(() => new Map(entries.map(entry => [entry.ply, entry])), [entries])
  const list = useRef(null)
  useEffect(() => {
    const button = list.current?.querySelector('[aria-current="step"]')
    if (button) {
      const container = list.current, bounds = button.getBoundingClientRect()
      container.scrollTop += bounds.top - container.getBoundingClientRect().top - container.clientHeight / 2 + bounds.height / 2
    }
  }, [moveHistorySan.length, activeNodeId])
  const draftMoves = useMemo(() => {
    if (!draft) return []
    const offset = baseFen.split(' ')[1] === 'b' ? 1 : 0
    const first = Number(baseFen.split(' ')[5])
    return draft.route.moves.slice(draft.anchorPly).map((san, i) => {
      const ply = draft.anchorPly + i + 1, black = (ply - 1 + offset) % 2 === 1
      return { san, ply, label: `${first + Math.floor((ply - 1 + offset) / 2)}${black ? '...' : '.'} ${san}` }
    })
  }, [draft, baseFen])

  return <>
    <div className="move-list" ref={list} aria-label="Notazione completa">
      {treeIndex.mainline.nodes.length ? <NotationLine line={treeIndex.mainline} activeLineId={activeLineId}
        activeNodeId={activeNodeId} entries={byPly} onSelect={selectTreeNode} /> : <p>Nessuna mossa ancora giocata.</p>}
      {draft && <section className="notation-draft" aria-label="Bozza variante">
        <strong>Bozza temporanea</strong>
        <p>Per conservarla scegli Salva variante.</p>
        <div className="draft-moves">{draftMoves.map(move => <button type="button" key={move.ply}
          aria-label={`Bozza ${move.label}`} aria-current={activeLineId === 'draft' && move.ply === moveHistorySan.length ? 'step' : undefined}
          onClick={() => { selectDraft(); loadMoveSequence(draft.route.moves.slice(0, move.ply)) }}>{move.label}</button>)}</div>
        <div className="variant-actions">
          {activeLineId !== 'draft' && <button type="button" onClick={selectDraft}>Riprendi bozza</button>}
          <button type="button" onClick={saveDraft}>Salva variante</button>
          <button type="button" onClick={discardDraft}>Scarta bozza</button>
        </div>
      </section>}
    </div>
    {variantError && <p role="alert">{variantError}</p>}
  </>
}
