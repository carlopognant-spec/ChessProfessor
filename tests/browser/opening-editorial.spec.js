import { test, expect } from '@playwright/test'
import { ALL_OPENING_JOURNEYS } from '../../src/lib/openingJourneys.js'
import { openingPilotNote } from '../../src/lib/openingPilotNotes.js'
import { linePositions } from '../../src/lib/openingLibrary.js'
import { createOpeningAttempt, courseRevision, OPENING_SESSION_KEY } from '../../src/lib/openingTrainingSession.js'

const url='http://127.0.0.1:4176/ChessProfessor/#aperture'
const board=page=>page.locator('.opening-board:visible')
async function start(page,id,ply,side){
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  const course=ALL_OPENING_JOURNEYS.find(row=>row.id===id),fens=linePositions(course.moves).positions
  const raw={schemaVersion:1,revision:courseRevision(course),playedMoves:course.moves.slice(0,ply),fen:fens[ply],
    view:{mode:'lesson',screen:'lesson',journeyId:id,courseFamily:course.family,selectedId:null,trapId:null,side,step:ply,hintVisible:false,hintLevel:0,feedback:'',lastMoveCorrect:false,reviewIndex:null,showArrows:true,sanInput:'',from:null},
    curriculum:{completed:[],automatic:false,resumeIndex:0},completedRevisions:{},attempt:createOpeningAttempt(course,side,ply),revisit:null,suggestedRoute:null,pendingReply:null}
  await page.addInitScript(({key,raw})=>{
    window.Worker=class{constructor(){throw Error('No engine in editorial QA')}}
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(raw))
  },{key:OPENING_SESSION_KEY,raw})
  await page.goto(url)
  await expect(board(page)).toHaveAttribute('data-fen',fens[ply])
  return {course,fens}
}
async function play(page,san){
  const notation=page.locator('.opening-notation')
  if(!await notation.evaluate(node=>node.open))await notation.locator('summary').click()
  await page.getByRole('textbox',{name:'Mossa in notazione',exact:true}).fill(san)
  await page.getByRole('button',{name:'Gioca',exact:true}).click()
}
const saved=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),OPENING_SESSION_KEY)
test.beforeEach(async({page})=>{
  await page.route('https://explorer.lichess.*/**',route=>route.fulfill({json:{white:0,draws:0,black:0,moves:[]}}))
})
for(const [id,ply,side,width]of [['caro:panov',20,'w',1497],['italian:two-knights',13,'b',390]]){
  test(`exact editorial notes, opponent, navigation and reload ${id}`,async({page})=>{
    await page.setViewportSize({width,height:width===390?844:900})
    const errors=[];page.on('pageerror',error=>errors.push(error.message))
    const {course,fens}=await start(page,id,ply,side),note=openingPilotNote(course,ply),reply=openingPilotNote(course,ply+1)
    await expect(page.locator('.opening-coach-question')).toHaveText(note.prompt)
    await expect(page.locator('.opening-coach-question')).toHaveAttribute('data-commentary-origin','editorial-original')
    await page.getByRole('button',{name:'Chiedi un indizio',exact:true}).click()
    await expect(page.locator('.opening-hint')).not.toContainText(note.prompt)
    const hinted=await saved(page)
    await page.reload()
    await expect(page.locator('.opening-coach-question')).toHaveText(note.prompt)
    expect((await saved(page)).attempt).toEqual(hinted.attempt)
    await play(page,course.moves[ply])
    await expect(board(page)).toHaveAttribute('data-fen',fens[ply+2])
    const sequence=page.locator('.opening-sequence')
    if(!await sequence.evaluate(node=>node.open))await sequence.locator('summary').click()
    for(const [index,text]of [[ply,note],[ply+1,reply]]){
      const section=page.locator(`[data-review-index="${index}"]`)
      await expect(section).toHaveAttribute('data-fen-after',fens[index+1])
      await expect(section).toHaveAttribute('data-commentary-origin','editorial-original')
      await expect(section).toContainText(text.after)
    }
    await expect(page.getByText(reply.after,{exact:true})).toHaveCount(1)
    const snapshot=await saved(page),srs=await page.evaluate(()=>localStorage.getItem('chessprofessor.opening-srs.v2'))
    const nav=page.getByRole('navigation',{name:'Navigazione apertura'})
    await nav.locator('button').first().focus();await page.keyboard.press('ArrowLeft')
    const history=page.locator(`[data-commentary-ply="${ply}"]`)
    await expect(history).toHaveAttribute('data-commentary-fen',fens[ply+1])
    await expect(history).toContainText(note.after)
    expect((await saved(page)).attempt).toEqual(snapshot.attempt)
    expect(await page.evaluate(()=>localStorage.getItem('chessprofessor.opening-srs.v2'))).toBe(srs)
    await page.getByRole('button',{name:'Torna all’esercizio',exact:true}).click()
    await page.reload()
    await expect(board(page)).toHaveAttribute('data-fen',fens[ply+2])
    expect((await saved(page)).attempt).toEqual(snapshot.attempt)
    if(!await sequence.evaluate(node=>node.open))await sequence.locator('summary').click()
    await expect(page.locator(`[data-review-index="${ply+1}"]`)).toContainText(reply.after)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({path:`.cache/opening-editorial-${width}.png`,fullPage:true})
    expect(errors).toEqual([])
  })
}
test('another Italian branch retains its own commentary',async({page})=>{
  await start(page,'italian',6,'w')
  await expect(page.locator('.opening-coach-question')).not.toHaveAttribute('data-commentary-origin','editorial-original')
  await expect(page.getByText('Nota editoriale originale',{exact:true})).toHaveCount(0)
})
test('pilot completion keeps assistance and records SRS only once',async({page})=>{
  const {course,fens}=await start(page,'caro:panov',28,'w')
  await page.getByRole('button',{name:'Chiedi un indizio',exact:true}).click()
  await play(page,course.moves[28])
  await expect(board(page)).toHaveAttribute('data-fen',fens[30])
  await play(page,course.moves[30])
  const card=page.getByRole('region',{name:'Risultato del ripasso'})
  await expect(card).toBeVisible()
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('chessprofessor.opening-srs.v2')))
  const before=await read()
  expect(Object.keys(before.reviews)).toHaveLength(1)
  expect(Object.values(before.items)[0]).toMatchObject({assisted:true,repetitions:1})
  await expect(page.locator('[data-review-index="30"]')).toContainText(openingPilotNote(course,30).after)
  await page.reload()
  await expect(card).toBeVisible()
  expect(await read()).toEqual(before)
})

for(const [id,ply]of [['caro:advance',25],['caro:panov',27]])for(const width of [1497,390]){
  test(`E1 rook question and progressive help survive inspection and reload ${id} ${width}`,async({page})=>{
    await page.setViewportSize({width,height:width===390?844:900})
    const {course,fens}=await start(page,id,ply,'b'),note=openingPilotNote(course,ply)
    const question=page.locator('.opening-coach-question'),hint=page.locator('.opening-hint')
    await expect(question).toHaveText(note.prompt)
    await page.getByRole('button',{name:'Chiedi un indizio',exact:true}).click()
    await expect(page.getByText(note.prompt,{exact:true})).toHaveCount(1)
    await expect(hint.locator('p')).toHaveCount(1)
    await expect(hint).toContainText('torre')
    await expect(hint).toContainText('a8')
    await expect(hint).not.toContainText('Rc8')
    const snapshot=await saved(page),srs=await page.evaluate(()=>localStorage.getItem('chessprofessor.opening-srs.v2'))
    expect(snapshot.attempt.hints).toHaveLength(1)
    await page.reload()
    await expect(hint).toBeVisible()
    await expect(page.getByText(note.prompt,{exact:true})).toHaveCount(1)
    expect((await saved(page)).attempt).toEqual(snapshot.attempt)
    const nav=page.getByRole('navigation',{name:'Navigazione apertura'})
    await nav.locator('button').first().focus();await page.keyboard.press('ArrowLeft')
    await expect(hint).toBeHidden()
    await page.getByRole('button',{name:'Torna all’esercizio',exact:true}).click()
    await expect(hint).toBeVisible()
    expect((await saved(page)).attempt).toEqual(snapshot.attempt)
    expect(await page.evaluate(()=>localStorage.getItem('chessprofessor.opening-srs.v2'))).toBe(srs)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:`.cache/opening-e1-${id.replace(':','-')}-${width}.png`,fullPage:true})
    await page.getByRole('button',{name:'Mostra la soluzione',exact:true}).click()
    await expect(hint).toContainText('Rc8')
    expect((await saved(page)).attempt.hints).toHaveLength(2)
    await play(page,'Rc8')
    await expect(board(page)).toHaveAttribute('data-fen',fens[ply+2])
    const sequence=page.locator('.opening-sequence')
    if(!await sequence.evaluate(node=>node.open))await sequence.locator('summary').click()
    await expect(page.locator(`[data-review-index="${ply}"]`)).toContainText(note.after)
    await expect(page.getByText(note.after,{exact:true})).toHaveCount(1)
  })
}

for(const [id,ply]of [['caro',7],['kings-indian',21],['english',20],['caro:advance',9],['caro:exchange',13],['kings-indian:samisch',17],['kings-indian:fianchetto',25],['english:symmetrical',18],['caro:panov',19],['caro:panov',26],['caro:panov',29],... [4,16,17,19,23,24,25].map(ply=>['italian:two-knights',ply])]){
  test(`E1 contextual question and actual move ${id} ${ply}`,async({page})=>{
    const {course,fens}=await start(page,id,ply,ply%2?'b':'w'),note=openingPilotNote(course,ply)
    await expect(page.locator('.opening-coach-question')).toHaveText(note.prompt)
    await play(page,course.moves[ply])
    await expect(board(page)).toHaveAttribute('data-fen',fens[Math.min(ply+2,course.moves.length)])
    const sequence=page.locator('.opening-sequence')
    if(!await sequence.evaluate(node=>node.open))await sequence.locator('summary').click()
    await expect(page.locator(`[data-review-index="${ply}"]`)).toContainText(note.after)
    await expect(page.getByText(note.after,{exact:true})).toHaveCount(1)
  })
}

test('E1 legacy coaching has one question and additional help only',async({page})=>{
  await start(page,'italian',0,'w')
  const question=await page.locator('.opening-coach-question').innerText()
  await page.getByRole('button',{name:'Chiedi un indizio',exact:true}).click()
  await expect(page.getByText(question,{exact:true})).toHaveCount(1)
  await expect(page.locator('.opening-hint p')).toHaveCount(1)
  await expect(page.locator('.opening-hint')).toContainText('e2')
  const snapshot=await saved(page)
  await page.reload()
  await expect(page.getByText(question,{exact:true})).toHaveCount(1)
  expect((await saved(page)).attempt).toEqual(snapshot.attempt)
})
