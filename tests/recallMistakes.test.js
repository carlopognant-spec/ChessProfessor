import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { RECALL_MISTAKES, mistakesOf } from '../src/data/recallMistakes.js'
import { defaultSide, emptyRecall, markPunished, mistakesToPlay, recallCourses, validateRecall } from '../src/lib/recall.js'

describe('mistakes to punish', () => {
  it.each(RECALL_MISTAKES.map(row => [row.id, row]))('%s', (_, row) => {
    const course = recallCourses(row.family).find(item => item.id === row.courseId)
    expect(course).toBeTruthy()
    const game = new Chess()
    row.setup.forEach(san => game.move(san))
    // The mistake leaves the course, and it is always the opponent who makes it.
    expect(game.turn()).not.toBe(defaultSide(row.family))
    expect(new Chess(game.fen()).move(row.usual).san).toBe(row.usual)
    expect(row.usual).not.toBe(row.error)
    for (const san of [row.error, ...row.answer]) expect(game.move(san).san).toBe(san)
    expect(row.answer.length % 2).toBe(1)
    expect(row.why).toMatch(/^[A-ZÈ].{30,170}\.$/)
    expect(row.why).not.toContain("'")
  })
  it('has no duplicates', () => expect(new Set(RECALL_MISTAKES.map(row => row.id)).size).toBe(RECALL_MISTAKES.length))
  it('proposes first what has not been punished yet', () => {
    const rows = mistakesOf('caro'), state = markPunished(emptyRecall(), rows[0].id, '2027-01-02')
    expect(validateRecall(JSON.parse(JSON.stringify(state)))).toEqual(state)
    expect(mistakesToPlay(state, rows)).toHaveLength(5)
    expect(mistakesToPlay(state, rows, rows.length).at(-1).id).toBe(rows[0].id)
  })
})
