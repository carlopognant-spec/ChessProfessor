import {test,expect} from '@playwright/test'
import {Chess} from 'chess.js'
import {ALL_OPENING_JOURNEYS} from '../../src/lib/openingJourneys.js'
import {courseRevision,createOpeningAttempt,OPENING_SESSION_KEY} from '../../src/lib/openingTrainingSession.js'
import {emptyOpeningSrs,recordOpeningReview,OPENING_SRS_KEY} from '../../src/lib/openingSrs.js'
const ids=['sicilian:richter-rauzer','scotch:steinitz','kings-gambit:falkbeer','owen:english-e4','open-games:elephant']
function snapshot(course,ply=30){
  const board=new Chess();course.moves.slice(0,ply).forEach(san=>board.move(san))
  return {schemaVersion:1,revision:courseRevision(course),playedMoves:course.moves.slice(0,ply),fen:board.fen(),
    view:{mode:'lesson',screen:'lesson',journeyId:course.id,courseFamily:course.family,selectedId:null,trapId:null,side:'w',step:ply,hintVisible:false,hintLevel:0,feedback:'',lastMoveCorrect:false,reviewIndex:null,showArrows:true,sanInput:'',from:null},
    curriculum:{completed:[],automatic:false,resumeIndex:0},completedRevisions:{},attempt:{...createOpeningAttempt(course,'w'),ply},revisit:null,suggestedRoute:null,pendingReply:null}
}
async function init(page,raw,srs){
  await page.route('https://explorer.lichess.*/**',route=>route.fulfill({json:{white:0,draws:0,black:0,moves:[]}}))
  await page.addInitScript(({raw,srs,sessionKey,srsKey})=>{
    window.Worker=class{constructor(){throw Error('E1b blocked-case QA cannot start an engine')}}
    if(!localStorage.getItem(sessionKey))localStorage.setItem(sessionKey,JSON.stringify(raw))
    if(srs&&!localStorage.getItem(srsKey))localStorage.setItem(srsKey,JSON.stringify(srs))
  },{raw,srs,sessionKey:OPENING_SESSION_KEY,srsKey:OPENING_SRS_KEY})
  await page.goto('http://127.0.0.1:4176/ChessProfessor/#aperture')
}
for(const width of [1497,390])for(const id of ids)test(`extended endpoint and review ${id} ${width}`,async({page})=>{
  await page.setViewportSize({width,height:width===390?844:900})
  const course=ALL_OPENING_JOURNEYS.find(c=>c.id===id),raw=snapshot(course),board=new Chess()
  course.moves.forEach(san=>board.move(san))
  await init(page,raw)
  const notation=page.locator('.opening-notation')
  if(!await notation.evaluate(node=>node.open))await notation.locator('summary').click()
  for(let i=30;i<course.moves.length;i+=2){
    await page.getByRole('textbox',{name:'Mossa in notazione',exact:true}).fill(course.moves[i])
    await page.getByRole('button',{name:'Gioca',exact:true}).click()
  }
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen',board.fen())
  await expect(page.getByRole('heading',{name:'Percorso completato',exact:true})).toBeVisible()
  const srs=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_KEY)
  expect(Object.keys(srs.reviews)).toHaveLength(1)
  await page.reload()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen',board.fen())
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_KEY)).toEqual(srs)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  if(id==='scotch:steinitz'){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`.cache/opening-e1b-historical-${width}.png`,fullPage:true})}
})
for(const width of [1497,390])test(`incompatible revision is retained but unavailable ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900})
  const course=ALL_OPENING_JOURNEYS.find(c=>c.id===ids[0])
  // Deliberately incompatible fixture; no published course is modified.
  const otherRevision={...course,moves:course.moves.slice(0,30)},raw=snapshot(otherRevision,28)
  const attempt={...createOpeningAttempt(otherRevision,'w'),status:'completed',ply:otherRevision.moves.length}
  const srs=recordOpeningReview(emptyOpeningSrs(),attempt,{course:otherRevision,now:new Date('2026-11-01T12:00:00Z')})
  await init(page,raw,srs)
  await expect(page.getByText(/Sessione non recuperabile:/)).toBeVisible()
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SESSION_KEY)).toEqual(raw)
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SRS_KEY)).toEqual(srs)
  await expect(page.getByRole('button',{name:`Ripassa ${course.title}, Bianco`,exact:true})).toHaveCount(0)
})
