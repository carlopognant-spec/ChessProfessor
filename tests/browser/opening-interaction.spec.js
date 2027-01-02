import { test, expect } from '@playwright/test'
import { createRepertoire, emptyRepertoires, saveRepertoireDocument, repertoireCourses, PERSONAL_REPERTOIRES_KEY } from '../../src/lib/personalRepertoires.js'
import { linePositions } from '../../src/lib/openingLibrary.js'

test.use({ hasTouch: true })
const url = 'http://127.0.0.1:4176/ChessProfessor/#aperture'
function fixture(side = 'w') {
  const created = createRepertoire(emptyRepertoires(), { name: 'Interazione', side })
  return saveRepertoireDocument(created, created.repertoires[0].id, { pgn: '1. e4 e5 2. Nf3 (2. Bc4 Nc6) Nc6 3. Bb5 a6 *' })
}
async function open(page, state) {
  await page.addInitScript(({ state, key }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state))
  }, { state, key: PERSONAL_REPERTOIRES_KEY })
  await page.goto(url)
  await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
  await page.getByRole('navigation', { name: 'Scegli repertorio' }).getByRole('button').click()
}
async function train(page, state) {
  await open(page, state)
  const course = repertoireCourses(state).find(course => course.moves.length === 6)
  await page.locator(`[data-personal-course="${course.id}"]`).getByRole('button').click()
  return course
}
const board = page => page.locator('.opening-board:visible')
const stored = page => page.evaluate(() => Object.fromEntries(['chessprofessor.opening-session.v1', 'chessprofessor.opening-srs.v2', 'chessprofessor.openings.v1', 'chessprofessor.personal-repertoires.v1'].map(key => [key, localStorage.getItem(key)])))
async function center(page, square) {
  const box = await board(page).locator(`[data-square="${square}"]`).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
async function rightArrow(page, from, to) {
  await board(page).scrollIntoViewIfNeeded()
  const a = await center(page, from), b = await center(page, to)
  await page.mouse.move(a.x, a.y); await page.mouse.down({ button: 'right' })
  await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up({ button: 'right' })
}
async function play(page, san) {
  const notation = page.locator('.opening-notation')
  if (!await notation.evaluate(node => node.open)) await notation.locator('summary').click()
  await page.getByRole('textbox', { name: 'Mossa in notazione', exact: true }).fill(san)
  await page.getByRole('button', { name: 'Gioca', exact: true }).click()
}
async function layout(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const boxes = await board(page).locator('[data-square]').evaluateAll(nodes => nodes.map(node => {
    const b = node.getBoundingClientRect(); return { x: b.x, w: b.width, h: b.height }
  }))
  expect(boxes).toHaveLength(64)
  for (const box of boxes) {
    expect(box.w).toBeGreaterThan(10); expect(Math.abs(box.w - box.h)).toBeLessThan(1)
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.w).toBeLessThanOrEqual(page.viewportSize().width + 1)
  }
  const bar = page.locator('.opening-board-panel:visible .engine-bar')
  const barBox = await bar.boundingBox(), boardBox = await board(page).boundingBox()
  expect(barBox.x + barBox.width).toBeLessThan(boardBox.x)
  expect(Math.abs(barBox.height - boardBox.height)).toBeLessThan(1)
}
test.beforeEach(async ({ page }) => {
  await page.route('https://explorer.lichess.*/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
})

for (const width of [1497, 390]) test(`manual annotations, played history and progress preserve the active attempt ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  const state = fixture(), course = await train(page, state)
  await layout(page)
  await expect(page.locator('.opening-board-panel .engine-bar')).toHaveAttribute('aria-label', /non disponibile/)
  await board(page).locator('[data-square="e4"]').click({ button: 'right' })
  await expect(board(page)).toHaveAttribute('data-manual-squares', 'e4')
  const didactic = await board(page).getAttribute('data-opponent-arrows')
  await rightArrow(page, 'g1', 'f3')
  await expect(board(page)).toHaveAttribute('data-manual-arrows', 'g1-f3')
  await expect(board(page)).toHaveAttribute('data-manual-squares', 'e4')
  await expect(board(page)).toHaveAttribute('data-opponent-arrows', didactic)
  await rightArrow(page, 'g1', 'f3')
  await expect(board(page)).toHaveAttribute('data-manual-arrows', '')
  await board(page).locator('[data-square="e4"]').click({ button: 'right' })
  await expect(board(page)).toHaveAttribute('data-manual-squares', '')
  await page.getByText('Annotazioni sulla scacchiera', { exact: true }).filter({ visible: true }).click()
  await page.getByRole('textbox', { name: 'Casa iniziale', exact: true }).fill('a1')
  await page.getByRole('textbox', { name: 'Casa finale (facoltativa)', exact: true }).fill('a8')
  await page.getByRole('button', { name: 'Segna o rimuovi', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-manual-arrows', 'a1-a8')
  await page.getByRole('button', { name: 'Cancella annotazioni', exact: true }).click()
  // The annotation form sits below the board: bring the board back before touching it.
  await board(page).scrollIntoViewIfNeeded()
  await page.waitForTimeout(300)
  if (width === 390) {
    for (const square of ['e2', 'e4']) { const p = await center(page, square); await page.touchscreen.tap(p.x, p.y) }
  } else {
    const from = await center(page, 'e2'), to = await center(page, 'e4')
    await page.mouse.move(from.x, from.y); await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.up()
  }
  const fens = linePositions(course.moves).positions
  await expect(board(page)).toHaveAttribute('data-fen', fens[2])
  await expect(board(page)).toHaveAttribute('data-manual-arrows', '')
  const snapshot = await stored(page)
  await page.getByRole('button', { name: 'Mossa precedente apertura', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', fens[1])
  expect(await stored(page)).toEqual(snapshot)
  await expect(page.getByRole('progressbar', { name: 'Avanzamento esercizio' })).toHaveAttribute('value', '2')
  await board(page).locator('[data-square="d4"]').click({ button: 'right' })
  await page.getByRole('button', { name: 'Posizione iniziale apertura', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', fens[0])
  await expect(board(page)).toHaveAttribute('data-manual-squares', '')
  await page.getByRole('button', { name: 'Mossa successiva apertura', exact: true }).click()
  await page.getByRole('button', { name: 'Ultima posizione giocata', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', fens[2])
  await expect(page.getByRole('button', { name: 'Torna all’esercizio', exact: true })).toBeVisible()
  expect(await stored(page)).toEqual(snapshot)
  await page.getByRole('button', { name: 'Torna all’esercizio', exact: true }).click()
  await play(page, 'Bc4')
  await expect(page.getByRole('progressbar', { name: 'Avanzamento esercizio' })).toHaveAttribute('max', '4')
  await expect(page.getByRole('progressbar', { name: 'Avanzamento esercizio' })).toHaveAttribute('value', '4')
  const completed = await stored(page)
  await page.getByRole('button', { name: 'Mossa precedente apertura', exact: true }).click()
  expect(await stored(page)).toEqual(completed)
  await page.reload()
  await expect(board(page)).toHaveAttribute('data-fen', linePositions(['e4', 'e5', 'Bc4', 'Nc6']).positions[4])
  expect(await stored(page)).toEqual(completed)
  await layout(page)
  await page.screenshot({ path: `.cache/opening-interaction-${width}.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('black orientation and personal editor annotations stay separate from PGN and touch play', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const state = fixture('b')
  await open(page, state)
  await page.getByRole('button', { name: 'Apri documento 1', exact: true }).click()
  const first = await center(page, 'a1'), last = await center(page, 'h8')
  expect(first.x).toBeGreaterThan(last.x); expect(first.y).toBeLessThan(last.y)
  await rightArrow(page, 'a1', 'h8')
  await expect(board(page)).toHaveAttribute('data-manual-arrows', 'a1-h8')
  const snapshot = await stored(page)
  await page.getByRole('button', { name: 'Mossa successiva repertorio', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-manual-arrows', '')
  await page.getByRole('button', { name: 'Posizione iniziale repertorio', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-manual-arrows', '')
  expect(await stored(page)).toEqual(snapshot)
  await layout(page)
  await page.getByRole('button', { name: 'Chiudi editor', exact: true }).click()
  const course = repertoireCourses(state).find(row => row.moves.length === 6)
  await page.locator(`[data-personal-course="${course.id}"]`).getByRole('button').click()
  await expect(board(page)).toHaveAttribute('data-fen', linePositions(course.moves).positions[1])
  await expect(page.getByRole('progressbar', { name: 'Avanzamento esercizio' })).toHaveAttribute('max', '5')
  await page.getByRole('button', { name: 'Posizione iniziale apertura', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Torna all’esercizio', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Torna all’esercizio', exact: true }).click()
  await layout(page)
})

test('published lesson arrows and catalogue rotation keep manual annotations separate', async ({ page }) => {
  await page.goto(url)
  await page.locator('[data-family="italian"]').click()
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.locator('[data-course="italian"] button').click()
  await play(page, 'e4')
  const arrows = await board(page).getAttribute('data-opponent-arrows')
  expect(arrows).not.toBe('')
  await rightArrow(page, 'a1', 'a2')
  await expect(board(page)).toHaveAttribute('data-manual-arrows', 'a1-a2')
  await expect(board(page)).toHaveAttribute('data-opponent-arrows', arrows)
  await page.getByRole('button', { name: 'Mossa precedente apertura', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-manual-arrows', '')
  await expect(board(page)).toHaveAttribute('data-opponent-arrows', '')
  await page.getByRole('button', { name: 'Torna all’esercizio', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-opponent-arrows', arrows)
  await page.locator('.opening-lesson-toolbar details > summary').click()
  await page.getByRole('button', { name: 'Catalogo completo', exact: true }).click()
  await page.getByRole('button', { name: 'Ruota scacchiera apertura', exact: true }).click()
  const a = await center(page, 'a1'), h = await center(page, 'h8')
  expect(a.x).toBeGreaterThan(h.x); expect(a.y).toBeLessThan(h.y)
  await page.getByText('Annotazioni sulla scacchiera', { exact: true }).filter({ visible: true }).click()
  const first = page.getByRole('textbox', { name: 'Casa iniziale', exact: true })
  await first.fill('e4'); await first.press('Enter')
  await expect(board(page)).toHaveAttribute('data-manual-squares', 'e4')
  await first.press('Enter')
  await expect(board(page)).toHaveAttribute('data-manual-squares', '')
  await layout(page)
})

test('delayed evaluation cannot overwrite a newer history and reuses the existing cache', async ({ page }) => {
  await page.route('**/src/lib/engineAssets.js', route => route.fulfill({ contentType: 'text/javascript', body:
    'export const engineAssetsCached=async()=>true; export const prepareEngineCache=async()=>({persistent:true,note:""});' }))
  await page.route('**/src/lib/stockfish.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    import { createAnalysisMetadata } from '/ChessProfessor/src/lib/analysisMetadata.js';
    globalThis.__openingEngine={created:0,requests:[],cancelled:0};
    export class StockfishEngine {
      constructor(){globalThis.__openingEngine.created++}
      waitUntilReady(){return Promise.resolve()}
      cancel(){globalThis.__openingEngine.cancelled++}
      destroy(){}
      analyze(fen,nodes,multiPv,{history}){
        globalThis.__openingEngine.requests.push({fen,nodes,multiPv,history});
        const evalCp=history.moves.length*100;
        return new Promise(resolve=>setTimeout(()=>resolve({fen,history,evalCp,mate:null,
          lines:[{multipv:1,evalCp,mate:null,pv:[]}],analysisMetadata:createAnalysisMetadata({nodes,multiPv})}),2500));
      }
    }` }))
  const state = fixture(), course = await train(page, state), fens = linePositions(course.moves).positions
  const bar = page.locator('.opening-board-panel .engine-bar')
  await page.getByRole('button', { name: 'Avvia valutazione', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[0])
  await play(page, 'e4')
  await expect(bar).not.toHaveAttribute('data-fen', fens[0])
  await expect.poll(() => page.evaluate(() => window.__openingEngine.requests.length)).toBe(2)
  await page.getByRole('button', { name: 'Mossa precedente apertura', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[1])
  await expect(bar.locator('.engine-bar-score')).toHaveText('-1.0')
  await page.waitForTimeout(2700)
  await expect(bar).toHaveAttribute('data-fen', fens[1])
  const count = await page.evaluate(() => window.__openingEngine.requests.length)
  await page.getByRole('button', { name: 'Posizione iniziale apertura', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[0])
  await page.getByRole('button', { name: 'Mossa successiva apertura', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[1])
  expect(await page.evaluate(() => window.__openingEngine.requests.length)).toBe(count)
  expect(await page.evaluate(() => window.__openingEngine.created)).toBe(1)
  expect(await page.evaluate(() => window.__openingEngine.cancelled)).toBeGreaterThan(0)
  const snapshot = await stored(page)
  await page.evaluate(() => { location.hash = '#partita' })
  await page.getByRole('link', { name: 'Aperture', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[1])
  expect(await stored(page)).toEqual(snapshot)
  expect(await page.evaluate(() => window.__openingEngine.created)).toBe(1)
})

test('real bounded Stockfish starts explicitly and the same worker serves library history', async ({ page }) => {
  test.setTimeout(180000)
  await page.addInitScript(() => {
    const OriginalWorker = window.Worker
    window.__openingWorkers = []; window.__openingCommands = []
    window.Worker = class extends OriginalWorker {
      constructor(url, options) { super(url, options); this.isOpeningStockfish = String(url).includes('stockfish-19'); if (this.isOpeningStockfish) window.__openingWorkers.push(String(url)) }
      postMessage(message, ...rest) { if (this.isOpeningStockfish && typeof message === 'string') window.__openingCommands.push(message); return super.postMessage(message, ...rest) }
    }
  })
  const state = fixture(), course = await train(page, state), fens = linePositions(course.moves).positions
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  expect(await page.evaluate(() => window.__openingWorkers.length)).toBe(0)
  const bar = page.locator('.opening-board-panel .engine-bar')
  await expect(bar).toHaveAttribute('aria-label', /non disponibile/)
  await page.getByRole('button', { name: 'Avvia valutazione', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[0], { timeout: 120000 })
  await play(page, 'e4')
  await expect(bar).toHaveAttribute('data-fen', fens[2], { timeout: 30000 })
  const searched = await page.evaluate(() => window.__openingCommands.filter(command => command.startsWith('go ')))
  expect(searched).toHaveLength(2)
  expect(searched.every(command => command === 'go nodes 200000')).toBe(true)
  await page.getByRole('button', { name: 'Posizione iniziale apertura', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[0])
  await page.getByRole('button', { name: 'Ultima posizione giocata', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[2])
  expect(await page.evaluate(() => window.__openingCommands.filter(command => command.startsWith('go ')).length)).toBe(2)
  expect(await page.evaluate(() => window.__openingWorkers.length)).toBe(1)
  const snapshot = await stored(page)
  await page.evaluate(() => { location.hash = '#partita' })
  await page.getByRole('link', { name: 'Aperture', exact: true }).click()
  await expect(bar).toHaveAttribute('data-fen', fens[2])
  expect(await stored(page)).toEqual(snapshot)
  expect(await page.evaluate(() => window.__openingWorkers.length)).toBe(1)
  expect(errors).toEqual([])
  await page.screenshot({ path: '.cache/opening-interaction-real-engine.png', fullPage: true })
})
