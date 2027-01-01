import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { createHash } from 'node:crypto'
import { OPENING_EDITORIAL_PILOT, openingPilotNote, pilotJourneyCoach } from '../src/lib/openingPilotNotes.js'
import { ALL_OPENING_JOURNEYS, journeyCoach } from '../src/lib/openingJourneys.js'
import practical from '../src/lib/openingPracticalLibrary.js'

describe('original commentary is bound to the reviewed route and real board', () => {
  it('keeps the original pilot and adds only reviewed notes on existing routes', () => {
    expect(Object.keys(OPENING_EDITORIAL_PILOT)).toEqual(['italian:two-knights', 'caro:panov', 'caro:advance', 'caro', 'kings-indian', 'english',
      'caro:exchange', 'kings-indian:samisch', 'kings-indian:fianchetto', 'english:symmetrical'])
    expect(Object.values(OPENING_EDITORIAL_PILOT).reduce((sum,row)=>sum+Object.keys(row.notes).length,0)).toBe(168)
  })
  for (const [id, row] of Object.entries(OPENING_EDITORIAL_PILOT)) {
    const course = ALL_OPENING_JOURNEYS.find(course=>course.id===id)
    it(`${id}: follows the exact route and verifies every declared board fact`, () => {
      expect(course.moves.join(' ')).toBe(row.line)
      const board = new Chess()
      for (const [ply,san] of course.moves.entries()) {
        const before=board.fen(),move=board.move(san),note=openingPilotNote(course,ply)
        if (!note) continue
        expect(note.before).toBe(before);expect(note.fenAfter).toBe(board.fen())
        expect(note.side).toBe(move.color);expect(note.san).toBe(move.san)
        const claims=note.claims
        for(const [square,piece]of Object.entries(claims.pieces??{}))expect(board.get(square),`${ply}:${square}`).toMatchObject({color:piece[0],type:piece[1]})
        for(const square of claims.empty??[])expect(board.get(square),`${ply}:${square}`).toBeUndefined()
        for(const [from,to,color]of claims.controls??[])expect(board.attackers(to,color),`${ply}:${from}-${to}`).toContain(from)
        for(const [from,to,color]of claims.notControls??[])expect(board.attackers(to,color),`${ply}:${from}-${to}`).not.toContain(from)
        if(claims.check!==undefined)expect(board.isCheck()).toBe(claims.check)
        if(claims.immobile)expect(board.moves({square:claims.immobile})).toEqual([])
        if(claims.isolated){
          const [square,color]=claims.isolated,file=square.charCodeAt(0)
          expect(board.get(square)).toMatchObject({color,type:'p'})
          expect(board.board().flat().some(p=>p?.type==='p'&&p.color===color&&Math.abs(p.square.charCodeAt(0)-file)===1)).toBe(false)
        }
      }
    })
    it(`${id}: refuses changed tails, another route ID or an absent move`, () => {
      const ply=Number(Object.keys(row.notes)[0])
      expect(openingPilotNote({...course,moves:course.moves.slice(0,-1)},ply)).toBeNull()
      expect(openingPilotNote({...course,id:'personal:copy'},ply)).toBeNull()
      expect(openingPilotNote(course,course.moves.length)).toBeNull()
    })
    it(`${id}: changes only editorial display for the correct color, retaining recall hints`, () => {
      for (const key of Object.keys(row.notes)) {
        const ply=Number(key),note=openingPilotNote(course,ply),coach=pilotJourneyCoach(course,ply,note.side)
        expect(coach.question).toBe(note.prompt)
        expect(coach.editorial.before).toBe(note.before)
        const old=journeyCoach(course,ply,note.side)
        expect(coach.hint).toBe(old.hint);expect(coach.san).toBe(old.san)
        expect(coach.debrief).toBe(old.debrief)
        expect(pilotJourneyCoach(course,ply,note.side==='w'?'b':'w').editorial).toBeUndefined()
      }
    })
  }
  it('leaves course/exercise objects and all nonpilot coaching unchanged', () => {
    const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
    expect(sha(ALL_OPENING_JOURNEYS)).toBe('0e2b240f945ed002445c129cd4d0a7307b62d6a97aedd24be88e3745076638dc')
    expect(sha(practical)).toBe('f68c841bf075aeb431196a65f0fb3780b8f9b2e5b0172af2b6309ad8b4b25515')
    for(const course of ALL_OPENING_JOURNEYS.filter(row=>!OPENING_EDITORIAL_PILOT[row.id])){
      expect(openingPilotNote(course,6)).toBeNull()
      expect(pilotJourneyCoach(course,6,'w')).toEqual(journeyCoach(course,6,'w'))
    }
  })
})
