import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { RECALL_LINES } from '../src/data/recallLines.js'
import { ALL_OPENING_JOURNEYS } from '../src/lib/openingJourneys.js'
import { unusedNotes } from '../src/lib/recallNotes.js'
import { RECALL_FAMILIES, RECALL_KEY, addDays, deckProgress, defaultSide, dueItems, emptyRecall, gameMisses, gradeItem, importCompletedLines, isRecallCourse, noteGameMiss, readRecall, recallDeck, recallDue, recallStarted, updateRecall } from '../src/lib/recall.js'
import { answerTask, buildSession, findFork, forkView, missFork, nextTask, showAnswer } from '../src/lib/recallSession.js'
import { theoryIndex } from '../src/lib/studyCatalog.js'
import { theoryReport } from '../src/lib/theoryExit.js'
import { parsePgnDocument } from '../src/lib/pgnDocument.js'

const deck = recallDeck('caro', 'b'), today = '2027-01-10', random = () => .4
const storage = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) } }
const learnAll = (state, courseId, until = Infinity, day = today) => deck.lines.get(courseId).filter(row => row.ply < until).reduce((next, row) => gradeItem(next, row.id, true, day), state)
// Plays the whole sitting; `plays` may choose another move for a task.
function run(session, state, plays = () => null) {
  let steps = 0
  while (session.index < session.tasks.length) {
    if (++steps > 300) throw Error('La sessione non finisce.')
    const task = session.tasks[session.index]
    if (task.kind === 'move') for (const san of [plays(task, session), deck.items.get(task.id).san]) {
      if (!san || session.status === 'right') continue
      const outcome = answerTask(session, deck, san)
      if (outcome.grade) state = gradeItem(state, task.id, outcome.grade === 'right', today)
      session = outcome.session
    }
    session = nextTask(session)
  }
  return { session, state }
}

describe('positions to remember', () => {
  it('shares equal positions between lines', () => {
    expect(deck.courses).toHaveLength(23)
    expect(deck.items.size).toBeLessThan([...deck.lines.values()].flat().length)
  })
  it.each(RECALL_FAMILIES)('explains the first eight moves of each line: %s', family => {
    const side = defaultSide(family), deck = recallDeck(family, side)
    for (const course of deck.courses) for (const { id, ply } of deck.lines.get(course.id)) {
      const item = deck.items.get(id)
      if (ply <= 15 || course.recallOnly) expect(item.note, `${course.id} ${ply} ${item.san}`).toMatch(/^[A-ZÈ].{10,120}\.$/)
      const game = new Chess(); for (const san of course.moves.slice(0, ply)) game.move(san)
      expect(game.turn()).toBe(side); expect(game.moves()).toContain(item.san)
    }
    // A note under a move that is never shown would be lost in silence.
    expect(unusedNotes(deck)).toEqual([])
  })
  it('adds legal lines, different from the published ones', () => {
    expect(new Set(RECALL_LINES.map(row => row.id)).size).toBe(RECALL_LINES.length)
    const published = new Set(ALL_OPENING_JOURNEYS.map(row => row.id))
    for (const row of RECALL_LINES) {
      expect(published.has(row.id), row.id).toBe(false); expect(isRecallCourse(row)).toBe(true)
      const game = new Chess(); for (const san of row.moves) expect(game.move(san).san).toBe(san)
      expect(row.moves.length).toBeGreaterThanOrEqual(20)
      for (const plan of [row.whitePlan, row.blackPlan]) expect(plan).toMatch(/^.{40,200}\.$/)
    }
  })
  it('prepares only the openings already begun', () => {
    const id = recallDeck('english', 'w').lines.get('english')[0].id, state = gradeItem(emptyRecall(), id, true, today)
    expect(recallStarted(state)).toMatchObject([{ family: 'english', side: 'w', count: 1 }])
    expect(recallDue(state, '2027-02-01')).toEqual([{ family: 'english', side: 'w', count: 1 }])
    expect(recallDue(emptyRecall())).toEqual([])
  })
  it('spaces what is known and brings back tomorrow what is missed', () => {
    const id = deck.lines.get('caro')[0].id
    let state = gradeItem(emptyRecall(), id, true, today)
    const gaps = []
    for (let i = 0; i < 7; i++) { const day = state.items[id].due; state = gradeItem(state, id, true, day); gaps.push((Date.parse(state.items[id].due) - Date.parse(day)) / 864e5) }
    expect(gaps).toEqual([3, 7, 14, 30, 60, 90, 90])
    expect(gradeItem(state, id, true, today)).toBe(state)
    state = gradeItem(state, id, false, today)
    expect(state.items[id]).toMatchObject({ stage: 0, due: '2027-01-11', misses: 1 })
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
  })
  it('keeps unreadable data and the work of another tab', () => {
    const broken = storage(); broken.setItem(RECALL_KEY, '{"version":9}')
    expect(readRecall(broken).error).toBe(true)
    expect(updateRecall(state => gradeItem(state, 'x', true, today), broken).saved).toBe(false)
    expect(broken.getItem(RECALL_KEY)).toBe('{"version":9}')
    const shared = storage()
    updateRecall(state => gradeItem(state, 'a', true, today), shared); updateRecall(state => gradeItem(state, 'b', true, today), shared)
    expect(Object.keys(readRecall(shared).state.items)).toEqual(['a', 'b'])
  })
  it('turns lines finished with the old lessons into reviews, only once', () => {
    const course = deck.course('caro:advance')
    const attempts = [{ courseId: course.id, side: 'b', startPly: 1, status: 'completed', routeKey: JSON.stringify([course.id, course.moves]) }]
    const state = importCompletedLines(emptyRecall(), attempts, today)
    expect(dueItems(state, deck, today)).toHaveLength(16)
    expect(importCompletedLines(state, attempts, today)).toBe(state)
    expect(importCompletedLines(emptyRecall(), [{ ...attempts[0], routeKey: 'old' }], today).imported).toEqual([])
  })
  it('takes the exits from theory of the saved games until they are answered', () => {
    const pgn = '[White "Anna"]\n[Black "Io"]\n\n1. e4 c6 2. d4 d5 3. e5 a6 4. Nf3 h6 *'
    const { exits } = theoryReport([{ id: '1', title: '', date: '', result: '*' }], 'Io', theoryIndex({ repertoires: { repertoires: [] } }), () => parsePgnDocument(pgn))
    const [miss] = gameMisses(emptyRecall(), deck, exits)
    expect(miss).toMatchObject({ played: 'a6', games: 1, item: { ply: 5 } })
    expect(buildSession({ state: emptyRecall(), deck, exits, today, random }).tasks.some(task => task.phase === 'mix' && task.miss?.played === 'a6')).toBe(true)
    expect(gameMisses(noteGameMiss(emptyRecall(), miss), deck, exits)).toEqual([])
  })
})

describe('a study session', () => {
  it('starts with five moves and help that fades', () => {
    const session = buildSession({ state: emptyRecall(), deck, today, random })
    const learn = session.tasks.filter(task => task.phase === 'learn')
    expect(learn.map(task => task.help)).toEqual([2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0])
    const { state } = run(session, emptyRecall())
    expect(deckProgress(state, deck).learned).toBe(5)
    expect(Object.values(state.items).every(row => row.due === '2027-01-11')).toBe(true)
  })
  it('joins a line to a similar one and shows what the opponent changed', () => {
    const state = learnAll(emptyRecall(), 'caro', 10)
    const session = buildSession({ state, deck, today, random })
    expect(session.courseId).toBe('caro:advance')
    const fork = session.tasks.find(task => task.kind === 'fork')
    expect([fork.a, fork.b].map(row => row.courseId).sort()).toEqual(['caro', 'caro:advance'])
    const view = forkView(deck, fork)
    expect(view.map(row => [row.move, deck.items.get(row.id).san]).sort((a, b) => b[0].localeCompare(a[0], 'en') * -1)).toEqual([['e5', 'Bf5'], ['Nc3', 'dxe4']])
    expect(view[0].before).toBe(view[1].before)
    const missed = missFork(missFork(session, view[0]), view[0])
    expect(missed.missed).toEqual([view[0].id])
    expect(missed.tasks).toHaveLength(session.tasks.length + 1)
    expect(missed.tasks.at(-1)).toMatchObject({ kind: 'move', phase: 'mix', id: view[0].id })
    expect(run(session, state).session.missed).toEqual([])
  })
  it('never offers a fork whose answers are unknown, nor the learner’s own choice', () => {
    expect(findFork(deck, 'caro', new Set())).toBeNull()
    for (const course of deck.courses) { const fork = findFork(deck, course.id, new Set(deck.items.keys())); if (fork) expect(fork.split % 2).toBe(0) }
  })
  it('repeats a missed move later and tomorrow', () => {
    const state = learnAll(emptyRecall(), 'caro', 32, '2027-01-01')
    const session = buildSession({ state, deck, today, reviewOnly: true, random })
    expect(session.tasks).toHaveLength(12)
    const wrong = session.tasks[0].id
    const done = run(session, state, (task, current) => current.index === 0 ? 'Na6' : null)
    expect(done.session.missed).toEqual([wrong])
    expect(done.session.tasks).toHaveLength(13)
    expect(done.session.tasks[4]).toMatchObject({ id: wrong, retry: true })
    expect(done.state.items[wrong]).toMatchObject({ stage: 0, due: '2027-01-11' })
    expect(done.state.items[session.tasks[1].id].due).toBe('2027-01-13')
  })
  it('accepts another prepared move without counting a mistake, and counts a shown answer', () => {
    const line = deck.lines.get('caro:karpov').find(row => row.ply === 7)
    const session = buildSession({ state: emptyRecall(), deck, today, focus: { courseId: 'caro:karpov', ply: 7 }, random })
    expect(session.tasks[0].id).toBe(line.id)
    const other = answerTask(session, deck, 'Bf5')
    expect([other.result, other.grade]).toEqual(['other', undefined])
    expect(other.other.courseId).toBe('caro')
    expect(answerTask(other.session, deck, 'Nd7').grade).toBe('right')
    expect(showAnswer(session).grade).toBe('wrong')
  })
  it('ends, and covers the whole opening in the end', () => {
    let state = emptyRecall(), sittings = 0, day = today
    while (deckProgress(state, deck).percent < 100 && sittings++ < 100) {
      const session = buildSession({ state, deck, today: day, random: () => (sittings * 7919 % 101) / 101 })
      expect(session.tasks.length).toBeLessThan(55)
      for (const task of session.tasks) if (task.kind === 'move') state = gradeItem(state, task.id, true, day)
      day = addDays(day, 1)
    }
    expect(sittings).toBeLessThan(95)
  })
})
