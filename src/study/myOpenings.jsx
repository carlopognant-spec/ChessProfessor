import { useMemo } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { describePgn } from '../lib/gameArchive.js'
import { chosenOpenings, openingProgress, playedOpenings, readMyOpenings, readStudyData, recallProgress } from '../lib/studyProgress.js'
import { isRecallFamily } from '../lib/recall.js'
import { coursesOf, familyTitle, positionAfter, sideLabel, studyFamilies, theoryIndex } from '../lib/studyCatalog.js'
import { theoryReport } from '../lib/theoryExit.js'
import { MiniBoard, ProgressBar, useSavedGames } from './shared.jsx'

// The openings come from the saved games of whoever uses the site, plus the ones added by hand.
export function useMyOpenings(workspace, added) {
  const { boardView } = useGame()
  const games = useSavedGames(), { records } = games
  const index = useMemo(() => theoryIndex(workspace), [workspace])
  const report = useMemo(() => theoryReport(records ?? [], boardView.playerName, index, record => describePgn(record.pgn).document),
    [records, boardView.playerName, index])
  const data = useMemo(() => readStudyData(), [])
  const openings = useMemo(() => chosenOpenings(playedOpenings(report.games), added ?? readMyOpenings(studyFamilies.map(row => row.id)))
    .map(row => ({ ...row, ...(isRecallFamily(row.family) ? recallProgress(row.family, row.side, data.recall)
      : openingProgress(coursesOf(row.family), data.progress.trainingAttempts ?? [], row.side)) })), [report, added, data])
  return { ...games, report, openings, data, loading: records === null }
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`
export const playedLabel = row => !row.games ? 'Aggiunta da te' : [plural(row.games, 'partita', 'partite'),
  row.won && plural(row.won, 'vinta', 'vinte'), row.lost && plural(row.lost, 'persa', 'perse')].filter(Boolean).join(', ')

export function OpeningCards({ openings, onOpen }) {
  return <div className="study-openings">{openings.map(row => <button type="button" className="study-card study-opening" key={`${row.family}-${row.side}`}
    data-my-opening={row.family} onClick={() => onOpen({ family: row.family, side: row.side })}>
    <MiniBoard fen={positionAfter(row.rows[0].course.moves, 6)} side={row.side} label={familyTitle(row.family)} />
    <span className="study-opening-text"><strong>{familyTitle(row.family)}</strong><small>{sideLabel(row.side)} · {playedLabel(row)}</small>
      <ProgressBar percent={row.percent} label={`${familyTitle(row.family)}: ${row.moves ? 'mosse studiate' : 'varianti imparate'}`} />
      <small>{row.moves ? `${row.moves.learned} mosse studiate su ${row.moves.total}` : `${row.learned} varianti imparate su ${row.total}`}</small></span>
  </button>)}</div>
}

export default function MyOpenings({ workspace, onOpen, limit = 6 }) {
  const { openings, loading } = useMyOpenings(workspace)
  return <section className="my-openings" aria-labelledby="my-openings-title">
    <h2 id="my-openings-title">Le aperture che giochi</h2>
    {openings.length ? <OpeningCards openings={openings.slice(0, limit)} onOpen={onOpen} />
      : !loading && <p className="study-card study-empty"><span>Importa le tue partite da Chess.com: qui compariranno le aperture che giochi di più.</span>
        <a className="button-link" href="#partite">Importa le partite</a></p>}
  </section>
}
