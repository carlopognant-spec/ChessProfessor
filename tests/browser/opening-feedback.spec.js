import { test, expect } from '@playwright/test'
import { createRepertoire, emptyRepertoires, saveRepertoireDocument, repertoireCourses, PERSONAL_REPERTOIRES_KEY } from '../../src/lib/personalRepertoires.js'
import { linePositions } from '../../src/lib/openingLibrary.js'
import { Chess } from 'chess.js'
import { createAnalysisMetadata } from '../../src/lib/analysisMetadata.js'
import { historyFromSan, appendHistory, uciOf } from '../../src/lib/analysisHistory.js'

test.use({ hasTouch: true })
const url = 'http://127.0.0.1:4176/ChessProfessor/#aperture'
const sessionKey = 'chessprofessor.opening-session.v1', srsKey = 'chessprofessor.opening-srs.v2'
const read = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
const board = page => page.locator('.opening-board:visible')
const nav = page => page.getByRole('navigation', { name: 'Navigazione apertura' })
const badge = page => page.locator('.opening-board:visible .move-classification-overlay')
function fixture(side = 'w', pgn = '1. e4 e5 2. Nf3 (2. Bc4 Nc6) Nc6 *') {
  const created = createRepertoire(emptyRepertoires(), { name: 'Feedback', side })
  return saveRepertoireDocument(created, created.repertoires[0].id, { pgn })
}
async function start(page, state = fixture()) {
  await page.addInitScript(({ key, state }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state)) }, { key: PERSONAL_REPERTOIRES_KEY, state })
  await page.goto(url + '#partita')
  await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
  await page.getByRole('navigation', { name: 'Scegli repertorio' }).getByRole('button').click()
  const course = repertoireCourses(state)[0]
  await page.locator(`[data-personal-course="${course.id}"]`).getByRole('button').click()
  return course
}
async function play(page, san) {
  const notation = page.locator('.opening-notation')
  if (!await notation.evaluate(node => node.open)) await notation.locator(':scope > summary').click()
  await page.getByRole('textbox', { name: 'Mossa in notazione', exact: true }).fill(san)
  await page.getByRole('button', { name: 'Gioca', exact: true }).click()
}
async function arrow(page, scope, from, to) {
  await scope.scrollIntoViewIfNeeded()
  const a = await scope.locator(`[data-square="${from}"]`).boundingBox(), b = await scope.locator(`[data-square="${to}"]`).boundingBox()
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2); await page.mouse.down({button:'right'})
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8}); await page.mouse.up({button:'right'})
}
async function boxes(page) {
  return nav(page).locator('button').evaluateAll(nodes=>nodes.slice(0,4).map(node=>{
    const b=node.getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,w:b.width,h:b.height}
  }))
}
test.beforeEach(async ({ page }) => {
  await page.route('https://explorer.lichess.*/**', route => route.fulfill({json:{white:0,draws:0,black:0,moves:[]}}))
})

for (const width of [1497,390]) test(`keyboard, stable controls, feedback and manual annotations ${width}`, async ({page})=>{
  await page.setViewportSize({width,height:width===390?844:871})
  const errors=[];page.on('pageerror',error=>errors.push(error.message))
  const course=await start(page), fens=linePositions(course.moves).positions
  const original=await read(page,sessionKey)
  await play(page,'e5')
  expect((await read(page,sessionKey)).attempt).toEqual(original.attempt)
  await expect(badge(page)).toHaveCount(0)
  await play(page,'g3')
  await expect(badge(page)).toHaveAttribute('data-classification','rejected')
  await expect(badge(page)).toHaveAttribute('data-move-square','g3')
  await expect(page.getByRole('button',{name:'Riprova la posizione',exact:true})).toBeVisible()
  await board(page).locator('[data-square="d4"]').click()
  await expect(board(page)).toHaveAttribute('data-fen',fens[0])
  await expect(badge(page)).toHaveCount(0)
  await page.evaluate(()=>{window.__fenEvents=[];new MutationObserver(()=>window.__fenEvents.push({fen:document.querySelector('.opening-board').dataset.fen,at:performance.now()})).observe(document.querySelector('.opening-board'),{attributes:true,attributeFilter:['data-fen']})})
  await play(page,'e4')
  await expect(board(page)).toHaveAttribute('data-fen',fens[1])
  await expect(badge(page)).toHaveAttribute('data-classification','accepted')
  await expect(badge(page)).toHaveAttribute('data-move-square','e4')
  const acceptedColor=await board(page).locator('[data-square="e4"] > div').evaluate(node=>node.style.backgroundColor)
  await board(page).locator('[data-square="e4"]').click({button:'right'})
  await expect(board(page)).toHaveAttribute('data-manual-squares','e4')
  expect(await board(page).locator('[data-square="e4"] > div').evaluate(node=>node.style.backgroundColor)).toBe(acceptedColor)
  await expect(page.getByRole('textbox',{name:'Mossa in notazione',exact:true})).toBeDisabled()
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  const events=await page.evaluate(()=>window.__fenEvents)
  expect(events.find(row=>row.fen===fens[2]).at-events.find(row=>row.fen===fens[1]).at).toBeGreaterThanOrEqual(780)
  const snapshot=await read(page,sessionKey), history=await read(page,srsKey)
  await nav(page).scrollIntoViewIfNeeded()
  const initial=await boxes(page)
  const initialScroll=await page.evaluate(()=>scrollY)
  await nav(page).locator('button').first().hover()
  expect(await boxes(page)).toEqual(initial)
  for(const key of ['ArrowLeft','Home','ArrowRight','End','ArrowLeft','ArrowRight']){
    await nav(page).locator('button').first().focus()
    await page.keyboard.press(key)
    const current=await boxes(page)
    for(let i=0;i<initial.length;i++)for(const axis of ['x','y','w','h'])expect(Math.abs(current[i][axis]-initial[i][axis])).toBeLessThan(.6)
    expect(Math.abs((await page.evaluate(()=>scrollY))-initialScroll)).toBeLessThan(.6)
  }
  expect((await read(page,sessionKey)).attempt).toEqual(snapshot.attempt)
  expect(await read(page,srsKey)).toEqual(history)
  await page.getByRole('button',{name:'Torna all’esercizio',exact:true}).click()
  const input=page.getByRole('textbox',{name:'Mossa in notazione',exact:true})
  await input.fill('Nf3');await input.press('Home');await input.press('ArrowLeft');await input.press('End')
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  await page.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='keyboard-probe';dialog.innerHTML='<button>Chiudi prova</button>';document.body.append(dialog);dialog.showModal()})
  await page.keyboard.press('ArrowLeft')
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  await page.evaluate(()=>{const dialog=document.getElementById('keyboard-probe');dialog.close();dialog.remove();const field=document.createElement('textarea');field.id='textarea-probe';document.body.append(field);field.focus()})
  await page.keyboard.press('Home');await page.keyboard.press('ArrowLeft')
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  await page.evaluate(()=>document.getElementById('textarea-probe').remove())
  await arrow(page,board(page),'g1','f3')
  await expect(board(page)).toHaveAttribute('data-manual-arrows','g1-f3')
  await arrow(page,board(page),'g1','f3')
  await expect(board(page)).toHaveAttribute('data-manual-arrows','')
  await board(page).locator('[data-square="e4"]').click({button:'right'})
  await expect(board(page)).toHaveAttribute('data-manual-squares','e4')
  const style=await board(page).locator('[data-square="e4"] > div').evaluate(node=>({shadow:node.style.boxShadow,background:node.style.backgroundColor}))
  expect(style.shadow).toContain('2px');expect(style.shadow).toContain('82, 156, 219')
  await board(page).locator('[data-square="g1"]').click()
  await expect(board(page)).toHaveAttribute('data-manual-squares','')
  await board(page).locator('[data-square="f3"]').click()
  await expect(board(page)).toHaveAttribute('data-fen',fens[3])
  await expect(board(page)).toHaveAttribute('data-fen',fens[4])
  await page.screenshot({path:`.cache/opening-feedback-${width}.png`,fullPage:true})
  expect(errors).toEqual([])
})

test('pending replies survive reload, pause in history and cancel on reset',async({page})=>{
  const course=await start(page),fens=linePositions(course.moves).positions
  await play(page,'e4')
  const waiting=await read(page,sessionKey)
  expect(waiting.pendingReply).toEqual({courseId:course.id,ply:1})
  await page.reload()
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  expect((await read(page,sessionKey)).attempt.id).toBe(waiting.attempt.id)
  await play(page,'Nf3')
  await nav(page).getByRole('button',{name:'Mossa precedente apertura',exact:true}).click()
  await page.waitForTimeout(1000)
  expect((await read(page,sessionKey)).pendingReply.ply).toBe(3)
  expect((await read(page,sessionKey)).attempt.status).toBe('in-progress')
  await page.getByRole('button',{name:'Torna all’esercizio',exact:true}).click()
  await page.locator('.opening-lesson-toolbar details > summary').click()
  await page.getByRole('button',{name:'Ricomincia',exact:true}).click()
  await page.waitForTimeout(1000)
  await expect(board(page)).toHaveAttribute('data-fen',fens[0])
  expect(Object.keys((await read(page,srsKey)).reviews)).toHaveLength(0)
  expect((await read(page,sessionKey)).pendingReply).toBeNull()
})

for(const side of ['w','b']) test(`accepted alternative or black move has a green badge anchored to its square ${side}`,async({page})=>{
  await start(page,fixture(side))
  if(side==='w'){
    await play(page,'e4');await expect(board(page)).toHaveAttribute('data-fen',linePositions(['e4','e5']).positions[2])
    await play(page,'Bc4')
  }else await play(page,'e5')
  const square=side==='w'?'c4':'e5'
  await expect(badge(page)).toHaveAttribute('data-classification','accepted')
  await expect(badge(page)).toHaveAttribute('data-move-square',square)
  const box=await board(page).locator(`[data-square="${square}"]`).boundingBox(), circle=await badge(page).locator('circle').boundingBox()
  expect(Math.abs(circle.x+circle.width/2-(box.x+box.width*.78))).toBeLessThan(3)
  expect(Math.abs(circle.y+circle.height/2-(box.y+box.height*.22))).toBeLessThan(3)
  await expect(badge(page)).not.toHaveAttribute('data-classification','rejected')
})

test('a certified mating reply is shown on the attempted position and never physically executed',async({page})=>{
  const game=new Chess(),history=historyFromSan(game.fen(),['f3','e5'])
  game.move('f3');game.move('e5');const beforeFen=game.fen()
  const move=game.move('g4'),afterFen=game.fen()
  const packet=(fen,history,pv,evalCp=0,mate=null)=>{
    const primary={multipv:1,depth:15,evalCp,mate,pv}
    const alternatives=new Chess(fen).moves({verbose:true}).map(uciOf).filter(uci=>uci!==pv[0]).slice(0,4).map((uci,index)=>({multipv:index+2,depth:15,evalCp:0,mate:null,pv:[uci]}))
    return {...primary,fen,history,bestmove:pv[0],lines:[primary],specialLines:[primary,...alternatives],actualNodes:200000,analysisMetadata:createAnalysisMetadata()}
  }
  const packets={[beforeFen]:packet(beforeFen,history,['e2e4','b8c6']),[afterFen]:packet(afterFen,appendHistory(history,uciOf(move)),['d8h4'],null,1)}
  await page.route('**/src/lib/engineAssets.js',route=>route.fulfill({contentType:'text/javascript',body:'export const engineAssetsCached=async()=>true;export const prepareEngineCache=async()=>({persistent:true,note:""});'}))
  await page.route('**/src/lib/stockfish.js',route=>route.fulfill({contentType:'text/javascript',body:`const packets=${JSON.stringify(packets)};export class StockfishEngine{waitUntilReady(){return Promise.resolve()}cancel(){}destroy(){}analyze(fen){return Promise.resolve(packets[fen])}}`}))
  await start(page,fixture('w','1. f3 e5 2. Nc3 Nc6 *'))
  await play(page,'f3');await expect(board(page)).toHaveAttribute('data-fen',beforeFen)
  await page.getByRole('button',{name:'Avvia valutazione',exact:true}).click()
  await expect(page.locator('.opening-board-panel .engine-bar')).toHaveAttribute('data-fen',beforeFen)
  await play(page,'g4')
  await expect(page.locator('[data-tactical-refutation]')).toContainText('Qh4#')
  await expect(board(page)).toHaveAttribute('data-fen',afterFen)
  await expect(board(page).locator('svg path[stroke="#d94d45"]')).toHaveCount(1)
  await page.waitForTimeout(1600)
  await expect(board(page)).toHaveAttribute('data-fen',afterFen)
  expect((await read(page,sessionKey)).view.step).toBe(2)
  await expect(badge(page)).toHaveCount(0)
  await page.getByRole('button',{name:'Riprova la posizione',exact:true}).click()
  await expect(board(page)).toHaveAttribute('data-fen',beforeFen)
  await expect(page.locator('[data-tactical-refutation]')).toHaveCount(0)
})

async function traceAudio(page){
  await page.addInitScript(()=>{
    window.__audioKinds=[];window.__audioStarts=[]
    const Original=window.AudioContext
    window.AudioContext=class extends Original{
      createBufferSource(){const source=super.createBufferSource(),start=source.start.bind(source);source.start=(...args)=>{window.__audioStarts.push(source.buffer.duration);return start(...args)};return source}
    }
  })
  await page.route('**/src/lib/moveAudio.js',async route=>{
    const response=await route.fetch(),text=await response.text()
    const marker=/const kind = moveSoundKind\(move\);?/
    expect(text).toMatch(marker)
    await route.fulfill({response,body:text.replace(marker,'$&\nwindow.__audioKinds.push(kind);')})
  })
}

test('natural audio decodes four samples and only actual UI moves produce events',async({page})=>{
  await traceAudio(page)
  const moves=['e4','d5','exd5','Qxd5','Nc3','Qe5+','Be2','Nf6','Nf3','Nc6','O-O']
  linePositions(moves)
  const state=fixture('w','1. e4 d5 2. exd5 Qxd5 3. Nc3 Qe5+ 4. Be2 Nf6 5. Nf3 Nc6 6. O-O *')
  await page.addInitScript(({key,state})=>localStorage.setItem(key,JSON.stringify(state)),{key:PERSONAL_REPERTOIRES_KEY,state})
  await page.goto(url + '#partita');await page.getByRole('button',{name:'I miei repertori',exact:true}).click()
  await page.getByRole('navigation',{name:'Scegli repertorio'}).getByRole('button').click()
  await page.getByRole('button',{name:'Apri documento 1',exact:true}).click()
  await page.getByRole('button',{name:'Suoni: disattivati',exact:true}).click()
  await expect(page.getByRole('button',{name:'Suoni: attivi',exact:true})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('button',{name:'Prova audio',exact:true})).toHaveCount(0)
  for(const san of moves){await page.getByRole('textbox',{name:'Mossa del repertorio',exact:true}).fill(san);await page.getByRole('button',{name:'Gioca mossa',exact:true}).click()}
  await expect.poll(()=>page.evaluate(()=>window.__audioKinds.length)).toBe(moves.length)
  expect(await page.evaluate(()=>window.__audioKinds)).toEqual(['move','move','capture','capture','move','check','move','move','move','move','castle'])
  expect(await page.evaluate(()=>window.__audioStarts.length)).toBe(moves.length)
  expect(await page.evaluate(()=>window.__audioStarts.every(duration=>duration>.2&&duration<.4))).toBe(true)
  const count=await page.evaluate(()=>window.__audioStarts.length)
  await page.getByRole('button',{name:'Mossa precedente repertorio',exact:true}).click()
  await page.keyboard.press('Home');await page.keyboard.press('End')
  expect(await page.evaluate(()=>window.__audioStarts.length)).toBe(count)
  await page.reload()
  expect(await page.evaluate(()=>window.__audioStarts.length)).toBe(0)
  await page.getByRole('button',{name:'I miei repertori',exact:true}).click()
  await page.getByRole('navigation',{name:'Scegli repertorio'}).getByRole('button').click()
  await page.getByRole('button',{name:'Apri documento 1',exact:true}).click()
  await expect(page.getByRole('button',{name:'Suoni: attivi',exact:true})).toHaveAttribute('aria-pressed','true')
  expect(await page.evaluate(()=>window.__audioStarts.length)).toBe(0)
})

test('resume exits inspection and continues the one pending opponent reply',async({page})=>{
  const course=await start(page),fens=linePositions(course.moves).positions
  await play(page,'e4')
  const pending=await read(page,sessionKey)
  await nav(page).getByRole('button',{name:'Mossa precedente apertura',exact:true}).click()
  await page.getByRole('button',{name:'← Percorso e varianti',exact:true}).click()
  await page.getByRole('button',{name:'Torna ai corsi',exact:true}).click()
  await page.getByRole('button',{name:'Riprendi allenamento',exact:true}).click()
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  await expect(page.getByRole('button',{name:'Torna all’esercizio',exact:true})).toHaveCount(0)
  const resumed=await read(page,sessionKey)
  expect(resumed.attempt.id).toBe(pending.attempt.id)
  expect(resumed.attempt.ply).toBe(2)
  expect(resumed.pendingReply).toBeNull()
})

test('cancelling an opponent reply produces no delayed sound or duplicate reply',async({page})=>{
  await traceAudio(page)
  const course=await start(page),fens=linePositions(course.moves).positions
  await page.getByRole('button',{name:'Suoni: disattivati',exact:true}).click()
  await expect(page.getByRole('button',{name:'Suoni: attivi',exact:true})).toBeVisible()
  await play(page,'e4')
  await expect.poll(()=>page.evaluate(()=>window.__audioKinds.length)).toBe(1)
  await nav(page).getByRole('button',{name:'Mossa precedente apertura',exact:true}).click()
  await page.waitForTimeout(1000)
  expect(await page.evaluate(()=>window.__audioKinds)).toEqual(['move'])
  await page.locator('.opening-lesson-toolbar details > summary').click()
  await page.getByRole('button',{name:'Ricomincia',exact:true}).click()
  await page.waitForTimeout(1000)
  expect(await page.evaluate(()=>window.__audioKinds)).toEqual(['move'])
  await play(page,'e4')
  await expect(board(page)).toHaveAttribute('data-fen',fens[2])
  expect(await page.evaluate(()=>window.__audioKinds)).toEqual(['move','move','move'])
  expect(await page.evaluate(()=>window.__audioStarts.length)).toBe(3)
  await page.keyboard.press('Home');await page.keyboard.press('End')
  expect(await page.evaluate(()=>window.__audioStarts.length)).toBe(3)
})

test('analysis uses the same blue contours and left click clears without swallowing piece selection',async({page})=>{
  await page.goto('http://127.0.0.1:4176/ChessProfessor/#partita')
  const analysis=page.locator('.board-stage')
  await arrow(page,analysis,'g1','f3')
  await expect(analysis).toHaveAttribute('data-manual-arrows','g1-f3')
  await arrow(page,analysis,'g1','f3')
  await expect(analysis).toHaveAttribute('data-manual-arrows','')
  await analysis.locator('[data-square="e4"]').click({button:'right'})
  await expect(analysis).toHaveAttribute('data-manual-squares','e4')
  const shadow=await analysis.locator('[data-square="e4"] > div').evaluate(node=>node.style.boxShadow)
  expect(shadow).toContain('82, 156, 219');expect(shadow).toContain('2px')
  await analysis.locator('[data-square="e2"]').click()
  await expect(analysis).toHaveAttribute('data-manual-squares','')
  await analysis.locator('[data-square="e4"]').click()
  await expect(analysis).toHaveAttribute('data-fen',linePositions(['e4']).positions[1])
  await page.keyboard.press('ArrowLeft')
  await expect(analysis).toHaveAttribute('data-fen',linePositions([]).positions[0])
})
