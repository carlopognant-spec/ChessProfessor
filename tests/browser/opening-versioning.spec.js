import {test,expect} from '@playwright/test'
import {Chess} from 'chess.js'
import {ALL_OPENING_JOURNEYS} from '../../src/lib/openingJourneys.js'
import {createOpeningAttempt,OPENING_SESSION_KEY} from '../../src/lib/openingTrainingSession.js'
import {OPENING_SRS_LEGACY_KEY as OPENING_SRS_KEY,OPENING_SRS_VERSIONED_KEY} from '../../src/lib/openingSrs.js'
import {OPENING_PROGRESS_KEY} from '../../src/lib/openingLibrary.js'
import {OPENING_VERSIONING_BACKUP_KEY} from '../../src/lib/openingVersioningStorage.js'

const current=ALL_OPENING_JOURNEYS.find(course=>course.id==='italian')
function fixtures(editorial=false){
  const course={...current,moves:editorial?current.moves:current.moves.slice(0,4),whitePlan:'Spiegazione storica'}
  const attempt={...createOpeningAttempt(course,'w'),status:'completed',ply:course.moves.length},revision=JSON.stringify(course)
  const itemId=JSON.stringify([course.id,'w',0]),at='2026-11-01T12:00:00.000Z'
  const item={id:itemId,courseId:course.id,side:'w',startPly:0,revision,routeKey:attempt.routeKey,lastReviewedAt:at,
    dueDate:'2026-11-02',intervalDays:1,stage:1,repetitions:1,difficulties:0,autoGrade:'easy',manualGrade:null,assisted:false,latestAttemptId:attempt.id}
  const srs={version:1,schedulerVersion:1,items:{[itemId]:item},reviews:{[attempt.id]:{attempt,revision,itemId,autoGrade:'easy',manualGrade:null,at,day:'2026-11-01',before:null}}}
  const board=new Chess();course.moves.slice(0,2).forEach(san=>board.move(san))
  const raw={schemaVersion:1,revision,playedMoves:course.moves.slice(0,2),fen:board.fen(),attempt:{...createOpeningAttempt(course,'w'),ply:2},
    view:{mode:'lesson',screen:'lesson',side:'w',journeyId:course.id,selectedId:null,trapId:null,courseFamily:course.family,step:2,hintVisible:false,hintLevel:0,feedback:'',lastMoveCorrect:false,reviewIndex:null,showArrows:true,sanInput:'',from:null},
    curriculum:{completed:[],automatic:false,resumeIndex:0},completedRevisions:{},revisit:null,suggestedRoute:null,pendingReply:null}
  const progress={version:1,favorites:['kept'],sessions:{'legacy:old':{completed:7,clean:4}}}
  return {course,srs,raw,progress}
}
async function init(page,fixture,{failure=null,session=true}={}){
  await page.route('https://explorer.lichess.*/**',route=>route.fulfill({json:{white:0,draws:0,black:0,moves:[]}}))
  await page.addInitScript(({fixture,keys,failure,session})=>{
    window.Worker=class{constructor(){throw Error('Versioning QA cannot start engines')}}
    if(!localStorage.getItem('versioning-seeded')){
      localStorage.setItem(keys.srs,JSON.stringify(fixture.srs))
      localStorage.setItem(keys.progress,JSON.stringify(fixture.progress))
      if(session)localStorage.setItem(keys.session,JSON.stringify(fixture.raw))
      localStorage.setItem('versioning-seeded','1')
    }
    const write=Storage.prototype.setItem
    window.failVersioningWrite=failure
    Storage.prototype.setItem=function(key,value){if(key===window.failVersioningWrite)throw Error('simulated persistence failure');return write.call(this,key,value)}
  },{fixture,keys:{srs:OPENING_SRS_KEY,progress:OPENING_PROGRESS_KEY,session:OPENING_SESSION_KEY},failure,session})
  await page.goto('http://127.0.0.1:4176/ChessProfessor/#aperture')
  await expect(page.getByRole('heading',{name:'Ripassa oggi',exact:true})).toBeVisible()
}
async function play(page,san){
  const notation=page.locator('.opening-notation')
  if(!await notation.evaluate(node=>node.open))await notation.locator('summary').click()
  await page.getByRole('textbox',{name:'Mossa in notazione',exact:true}).fill(san)
  await page.getByRole('button',{name:'Gioca',exact:true}).click()
}
for(const width of [1497,390])test(`extended prefix: explicit session recovery, old SRS and independent new route ${width}`,async({page})=>{
  await page.setViewportSize({width,height:width===390?844:900})
  const errors=[];page.on('pageerror',error=>errors.push(error.message))
  const fixture=fixtures()
  await init(page,fixture)
  await expect(page.getByText(/Sessione non recuperabile:/)).toBeVisible()
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SESSION_KEY)).toEqual(fixture.raw)
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.getByText('Revisioni precedenti e progressi conservati',{exact:true}).click()
  await expect(page.getByText(/Tratto conservato: 4 semimosse/)).toBeVisible()
  await page.getByRole('button',{name:'Recupera sessione precedente',exact:true}).click()
  await expect(page.getByText(/Revisione precedente recuperata esplicitamente/)).toBeVisible()
  await play(page,fixture.course.moves[2])
  await expect(page.getByRole('heading',{name:'Percorso completato',exact:true})).toBeVisible()
  const srs=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_VERSIONED_KEY)
  expect(Object.values(srs.items)[0]).toMatchObject({repetitions:2,intervalDays:3,routeKey:JSON.stringify([current.id,fixture.course.moves])})
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_KEY)).toEqual(fixture.srs)
  const backup=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_VERSIONING_BACKUP_KEY)
  expect(JSON.parse(backup.session)).toEqual(fixture.raw)
  expect(JSON.parse(backup.progress)).toEqual(fixture.progress)
  await page.reload()
  await expect(page.getByText(/Sessione non recuperabile:/)).toBeVisible()
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_VERSIONED_KEY)).toEqual(srs)
  await page.locator('[data-family="italian"]').click()
  const card=page.locator('[data-course="italian"]')
  await expect(card).not.toContainText('GIÀ AFFRONTATA')
  await card.getByRole('button').click()
  await expect(page.getByRole('heading',{name:'Percorso completato',exact:true})).toHaveCount(0)
  await expect(page.getByText(/Stai studiando una revisione precedente/)).toHaveCount(0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  expect(errors).toEqual([])
})
test('editorial legacy revision resumes and keeps scheduled due review after repeated migration',async({page})=>{
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  const fixture=fixtures(true)
  // A compatible saved session restores directly into the lesson.
  await init(page,fixture,{session:false})
  await expect(page.getByRole('button',{name:`Ripassa ${current.title}, Bianco`,exact:true})).toBeVisible()
  await page.evaluate(({raw,key})=>localStorage.setItem(key,JSON.stringify(raw)),{raw:fixture.raw,key:OPENING_SESSION_KEY})
  await page.reload()
  await expect(page.getByText('Sessione di allenamento ripristinata.',{exact:true})).toBeVisible()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen',fixture.raw.fen)
  const migrated=await page.evaluate(key=>localStorage.getItem(key),OPENING_SRS_VERSIONED_KEY)
  await page.reload()
  expect(await page.evaluate(key=>localStorage.getItem(key),OPENING_SRS_VERSIONED_KEY)).toBe(migrated)
})
for(const failure of [OPENING_VERSIONING_BACKUP_KEY,OPENING_SRS_VERSIONED_KEY])test(`migration write failure retains source and retries: ${failure}`,async({page})=>{
  const fixture=fixtures()
  await init(page,fixture,{failure})
  await expect(page.getByText(/Migrazione non verificata:/)).toBeVisible()
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_KEY)).toEqual(fixture.srs)
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SESSION_KEY)).toEqual(fixture.raw)
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_PROGRESS_KEY)).toEqual(fixture.progress)
  await page.locator('[data-family="italian"]').click()
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.locator('[data-course="italian"] button').click()
  await expect(page.locator('.opening-board')).toHaveCount(0)
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SESSION_KEY)).toEqual(fixture.raw)
  await page.evaluate(()=>{window.failVersioningWrite=null})
  await page.getByRole('button',{name:'Riprova salvataggio aperture',exact:true}).click()
  await expect(page.getByText(/Migrazione non verificata:/)).toHaveCount(0)
  const srs=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_VERSIONED_KEY)
  expect(srs.version).toBe(2)
  expect(Object.keys(srs.reviews)).toHaveLength(1)
})
test('historical due review persists a failed completion on retry without losing the prior calendar',async({page})=>{
  const fixture=fixtures()
  await init(page,fixture,{session:false})
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.getByText('Revisioni precedenti e progressi conservati',{exact:true}).click()
  await page.getByRole('button',{name:'Ripassa revisione precedente',exact:true}).click()
  await page.evaluate(key=>{window.failVersioningWrite=key},OPENING_SRS_VERSIONED_KEY)
  await play(page,fixture.course.moves[0])
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen',fixture.raw.fen)
  await play(page,fixture.course.moves[2])
  await expect(page.getByRole('region',{name:'Risultato del ripasso'})).toContainText('Ripetizioni: 2')
  await expect(page.getByText(/Il calendario non può essere salvato/)).toBeVisible()
  expect(Object.keys(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).reviews,OPENING_SRS_VERSIONED_KEY))).toHaveLength(1)
  await page.evaluate(()=>{window.failVersioningWrite=null})
  await page.getByRole('button',{name:'Riprova salvataggio aperture',exact:true}).click()
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_VERSIONED_KEY)
  expect(Object.keys(saved.reviews)).toHaveLength(2)
  expect(Object.values(saved.items)[0]).toMatchObject({repetitions:2,intervalDays:3})
})
test('verified prefix starts only the added moves and creates a separate suffix schedule',async({page})=>{
  const fixture=fixtures()
  await init(page,fixture,{session:false})
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.getByText('Revisioni precedenti e progressi conservati',{exact:true}).click()
  await page.getByRole('button',{name:'Studia le nuove mosse',exact:true}).click()
  const snapshot=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SESSION_KEY)
  expect(snapshot.attempt).toMatchObject({startPly:4,ply:4,status:'in-progress'})
  expect(snapshot.playedMoves).toEqual(fixture.course.moves)
  expect(Object.keys(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).reviews,OPENING_SRS_VERSIONED_KEY))).toHaveLength(1)
  for(let ply=4;ply<current.moves.length;ply+=2){
    await play(page,current.moves[ply])
    await expect.poll(()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).attempt.ply,OPENING_SESSION_KEY)).toBe(Math.min(ply+2,current.moves.length))
  }
  await expect(page.getByRole('heading',{name:'Percorso completato',exact:true})).toBeVisible()
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_VERSIONED_KEY)
  expect(Object.values(saved.items).find(item=>item.startPly===4)).toMatchObject({repetitions:1,intervalDays:1})
  expect(Object.values(saved.items).find(item=>item.startPly===0).routeKey).toBe(JSON.stringify([current.id,fixture.course.moves]))
})
