import { describe, it, expect } from 'vitest'
import { Chess } from 'chess.js'
import { courseRevision, matchesCourseRevision, previousOpeningCourse, createOpeningAttempt, validateOpeningSession } from '../src/lib/openingTrainingSession.js'
import { emptyOpeningSrs, recordOpeningReview, openingRevisionReviews, validateOpeningSrs, dueOpeningItems,
  OPENING_SRS_LEGACY_KEY as OPENING_SRS_KEY, OPENING_SRS_VERSIONED_KEY } from '../src/lib/openingSrs.js'
import { loadVersionedOpeningSrs, OPENING_VERSIONING_BACKUP_KEY } from '../src/lib/openingVersioningStorage.js'
import { OPENING_SESSION_KEY } from '../src/lib/openingTrainingSession.js'
import { OPENING_PROGRESS_KEY } from '../src/lib/openingLibrary.js'

const course={id:'italian:versioning',family:'italian',title:'Test',moves:['e4','e5','Nf3','Nc6'],whitePlan:'Testo originale'}
const now=new Date('2026-11-01T12:00:00Z')
const completed=(c=course,side='w',startPly=0)=>({...createOpeningAttempt(c,side,startPly),status:'completed',ply:c.moves.length})
const copy=value=>JSON.parse(JSON.stringify(value))
function legacy(c=course){
  const attempt=completed(c),id=JSON.stringify([c.id,'w',0]),revision=JSON.stringify(c)
  const item={id,courseId:c.id,side:'w',startPly:0,revision,routeKey:attempt.routeKey,lastReviewedAt:now.toISOString(),
    dueDate:'2026-11-02',intervalDays:1,stage:1,repetitions:1,difficulties:0,autoGrade:'easy',manualGrade:null,assisted:false,latestAttemptId:attempt.id}
  return {version:1,schedulerVersion:1,items:{[id]:item},reviews:{[attempt.id]:{attempt,revision,itemId:id,autoGrade:'easy',manualGrade:null,at:now.toISOString(),day:'2026-11-01',before:null}}}
}
function storage(values={}){
  const data=new Map(Object.entries(values))
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),data}
}
function session(c=course){
  const board=new Chess();c.moves.slice(0,2).forEach(san=>board.move(san))
  return {schemaVersion:1,revision:JSON.stringify(c),playedMoves:c.moves.slice(0,2),fen:board.fen(),attempt:{...createOpeningAttempt(c,'w'),ply:2},
    view:{mode:'lesson',screen:'lesson',side:'w',journeyId:c.id,selectedId:null,trapId:null,courseFamily:c.family,step:2,hintLevel:0,hintVisible:false,feedback:'',lastMoveCorrect:false,showArrows:true,reviewIndex:null,from:null,sanInput:''},
    curriculum:{completed:[],automatic:false,resumeIndex:0},completedRevisions:{},revisit:null,suggestedRoute:null}
}

describe('opening revision continuity and verified migration',()=>{
  it('keeps legacy editorial sessions and schedules, including manual corrections and intervals',()=>{
    const old=legacy(),edited={...course,title:'Nuovo titolo',whitePlan:'Testo nuovo'},before=copy(old)
    expect(matchesCourseRevision(JSON.stringify(course),edited)).toBe(true)
    expect(courseRevision(course)).toBe(courseRevision(edited))
    expect(validateOpeningSession(session(),{courses:[edited],catalog:[],traps:[]}).error).toBeNull()
    expect(dueOpeningItems(old,[edited],new Date('2026-11-06T12:00:00Z'))).toHaveLength(1)
    const attempt=completed(edited),next=recordOpeningReview(old,attempt,{course:edited,now})
    expect(Object.values(next.items)[0]).toMatchObject({repetitions:2,intervalDays:3,dueDate:'2026-11-04'})
    const corrected=recordOpeningReview(next,attempt,{course:edited,now,manualGrade:'hard'})
    expect(Object.values(corrected.items)[0]).toMatchObject({repetitions:2,intervalDays:1})
    expect(validateOpeningSrs(copy(corrected))).toEqual(corrected)
    expect(old).toEqual(before)
  })
  it('preserves an extended prefix only at its old endpoint and leaves the new moves unlearned',()=>{
    const old=legacy(),extended={...course,moves:[...course.moves,'Bc4','Bc5']}
    const [row]=openingRevisionReviews(old,[extended])
    expect(row).toMatchObject({historical:true,prefix:true,item:{repetitions:1,dueDate:'2026-11-02'}})
    expect(row.course.moves).toEqual(course.moves)
    expect(dueOpeningItems(old,[extended],new Date('2026-11-06T12:00:00Z'))).toEqual([])
    const next=recordOpeningReview(old,completed(extended),{course:extended,now})
    expect(openingRevisionReviews(next,[extended]).find(r=>!r.historical).item.repetitions).toBe(1)
    expect(Object.keys(next.items)).toHaveLength(2)
    expect(validateOpeningSrs(copy(next))).toEqual(next)
  })
  it('does not transfer changed middle moves, other branches, or a transposed route',()=>{
    const old=legacy(),middle={...course,moves:['e4','c5','Nf3','Nc6']}
    expect(openingRevisionReviews(old,[middle])[0]).toMatchObject({historical:true,prefix:false})
    expect(openingRevisionReviews(old,[{...course,id:'other'}])[0].course).toBeNull()
    const transposed={...course,moves:['Nf3','Nc6','e4','e5']}
    const first=new Chess(),second=new Chess()
    course.moves.forEach(san=>first.move(san));transposed.moves.forEach(san=>second.move(san))
    expect(first.fen().split(' ').slice(0,4)).toEqual(second.fen().split(' ').slice(0,4))
    expect(openingRevisionReviews(old,[transposed])[0]).toMatchObject({historical:true,prefix:false})
    expect(matchesCourseRevision(JSON.stringify(course),transposed)).toBe(false)
  })
  it('requires explicit recovery of a saved old revision and rejects corrupted positions',()=>{
    const raw=session(),before=copy(raw),extended={...course,moves:[...course.moves,'Bc4','Bc5']}
    expect(validateOpeningSession(raw,{courses:[extended],catalog:[],traps:[]}).session).toBeNull()
    const previous=previousOpeningCourse(raw.revision,extended)
    expect(validateOpeningSession(raw,{courses:[previous],catalog:[],traps:[]}).error).toBeNull()
    expect(validateOpeningSession({...raw,fen:'wrong'},{courses:[previous],catalog:[],traps:[]}).session).toBeNull()
    expect(raw).toEqual(before)
    expect(previousOpeningCourse(JSON.stringify({...course,moves:['invalid']}),extended)).toBeNull()
  })
  it('keeps both colors and starting checkpoints independent',()=>{
    let state=emptyOpeningSrs()
    for(const [side,start] of [['w',0],['b',0],['w',2]])state=recordOpeningReview(state,completed(course,side,start),{course,now})
    expect(openingRevisionReviews(state,[course])).toHaveLength(3)
  })
  it('recovers a revision already overwritten by the v1 item while preserving both event chains',()=>{
    const first=legacy(),changed={...course,moves:['e4','c5','Nf3','Nc6']},second=legacy(changed)
    const review=Object.values(second.reviews)[0]
    review.before=Object.values(first.items)[0]
    second.reviews={...first.reviews,...second.reviews}
    expect(validateOpeningSrs(copy(second))).toEqual(second)
    expect(openingRevisionReviews(second,[course])).toHaveLength(2)
    const next=recordOpeningReview(second,completed(),{course,now:new Date('2026-11-06T12:00:00Z')})
    expect(validateOpeningSrs(copy(next))).toEqual(next)
    expect(openingRevisionReviews(next,[course]).find(row=>!row.historical).item).toMatchObject({repetitions:2,intervalDays:3})
    expect(next.items[review.itemId]).toEqual(second.items[review.itemId])
    expect(Object.keys(next.reviews)).toHaveLength(3)
    expect(dueOpeningItems(next,[course],new Date('2026-11-10T12:00:00Z'))).toHaveLength(1)
    const corrupt=copy(next),recovered=Object.values(corrupt.items).find(item=>item.id!==review.itemId)
    corrupt.reviews[recovered.latestAttemptId].before=copy(corrupt.items[review.itemId])
    expect(()=>validateOpeningSrs(corrupt)).toThrow()
  })
  it('migrates twice without rewriting originals, dates or events and backs up legacy progress/session verbatim',()=>{
    const original=JSON.stringify(legacy()),rawSession=JSON.stringify(session()),progress='{"version":1,"sessions":{"old":{"completed":7,"clean":4}},"favorites":[]}'
    const store=storage({[OPENING_SRS_KEY]:original,[OPENING_SESSION_KEY]:rawSession,[OPENING_PROGRESS_KEY]:progress})
    const first=loadVersionedOpeningSrs(store),saved=store.getItem(OPENING_SRS_VERSIONED_KEY),backup=store.getItem(OPENING_VERSIONING_BACKUP_KEY)
    expect(loadVersionedOpeningSrs(store)).toEqual(first)
    expect(store.getItem(OPENING_SRS_VERSIONED_KEY)).toBe(saved)
    expect(JSON.parse(backup)).toEqual({version:1,srs:original,session:rawSession,progress})
    expect(store.getItem(OPENING_SRS_KEY)).toBe(original)
    expect(store.getItem(OPENING_SESSION_KEY)).toBe(rawSession)
    expect(store.getItem(OPENING_PROGRESS_KEY)).toBe(progress)
  })
  for(const failedKey of [OPENING_VERSIONING_BACKUP_KEY,OPENING_SRS_VERSIONED_KEY])it(`retains originals and retries after failed persistence: ${failedKey}`,()=>{
    const original=JSON.stringify(legacy()),store=storage({[OPENING_SRS_KEY]:original}),write=store.setItem
    store.setItem=(key,value)=>{if(key===failedKey)throw Error('Quota');write(key,value)}
    expect(()=>loadVersionedOpeningSrs(store)).toThrow('Quota')
    expect(store.getItem(OPENING_SRS_KEY)).toBe(original)
    store.setItem=write
    expect(validateOpeningSrs(loadVersionedOpeningSrs(store)).version).toBe(2)
    expect(Object.keys(loadVersionedOpeningSrs(store).reviews)).toHaveLength(1)
  })
  it('detects a silently failed write or corrupt data instead of acknowledging migration',()=>{
    const original=JSON.stringify(legacy()),store=storage({[OPENING_SRS_KEY]:original})
    store.setItem=()=>{}
    expect(()=>loadVersionedOpeningSrs(store)).toThrow()
    expect(store.getItem(OPENING_SRS_KEY)).toBe(original)
    const silent=storage({[OPENING_SRS_KEY]:original}),write=silent.setItem
    silent.setItem=(key,value)=>{if(key!==OPENING_SRS_VERSIONED_KEY)write(key,value)}
    expect(()=>loadVersionedOpeningSrs(silent)).toThrow('Verifica')
    expect(silent.getItem(OPENING_SRS_KEY)).toBe(original)
    const corrupt=storage({[OPENING_SRS_KEY]:'{"broken":true}'})
    expect(()=>loadVersionedOpeningSrs(corrupt)).toThrow()
    expect(corrupt.getItem(OPENING_VERSIONING_BACKUP_KEY)).toBeNull()
    expect(corrupt.getItem(OPENING_SRS_KEY)).toBe('{"broken":true}')
  })
})
