import { test, expect } from '@playwright/test'
import { allowRefinementWorker, refinementWorkerSource } from '../helpers/browser-refinement-worker.js'

import { Chess } from 'chess.js'
import { ENGINE_CONFIG } from '../../src/lib/engineConfig.js'
import { createAnalysisMetadata } from '../../src/lib/analysisMetadata.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { classifyAnalysisEntries, moveEvaluationFields } from '../../src/lib/classification.js'
import { createOpeningBook } from '../../src/lib/openingBook.js'
import { reclassifyReviewedMoves } from '../../src/lib/reviewMoves.js'
import { buildRefinementPlan } from '../../src/lib/analysisRefinement.js'

test.beforeEach(async ({ page }) => { await page.addInitScript(allowRefinementWorker, refinementWorkerSource) })

const appUrl = 'http://127.0.0.1:4173/ChessProfessor/'
const classificationKeys = {"Libro": "book", "Forzata": "forced", "Geniale": "brilliant", "Grande": "great", "Migliore": "best", "Ottima": "excellent", "Buona": "good", "Imprecisione": "inaccuracy", "Errore": "mistake", "Errore grave": "blunder", "Mossa mancata": "missed", "Non valutabile": "unclassified"}

function refinementExample() {
  const cache = JSON.parse(readFileSync(new URL('../fixtures/qa/analysis-cache-large-200k/2026-10-07T09-51-26-999Z/personal-01.json', import.meta.url)))
  const book = createOpeningBook(JSON.parse(readFileSync(new URL('../../src/data/openingPositions.json', import.meta.url))).positions)
  const metadata = createAnalysisMetadata(), history = [], packets = {}
  let active = true
  const raw = cache.entries.map(e => {
    const isBookMove = active && book.hasPosition(e.fenAfter); if (!isBookMove) active = false
    const entry = { ...e, playedMove: e.san, playedUci: e.uci, side: e.fenBefore.split(' ')[1],
      moveNumber: Number(e.fenBefore.split(' ')[5]), moveHistorySan: [...history], isBookMove, analysisMetadata: metadata,
      engine: { ...e.engine, fen: e.fenBefore, analysisMetadata: metadata },
      playedEngine: { ...e.playedEngine, fen: e.fenAfter, analysisMetadata: metadata } }
    history.push(e.san)
    for (const fen of [e.fenBefore, e.fenAfter]) {
      const legal = new Chess(fen).moves({ verbose: true }).slice(0, 5)
      packets[fen] = legal.map((m, i) => `info depth 16 multipv ${i + 1} score cp ${50 - i * 30} nodes 5000 pv ${m.from}${m.to}${m.promotion ?? ''}`)
      packets[fen].push(`bestmove ${legal[0] ? legal[0].from + legal[0].to + (legal[0].promotion ?? '') : '(none)'}`)
    }
    return entry
  })
  // Use existing real higher-budget evidence where present. Other packets are
  // explicitly simulated to test the UI lifecycle, not classification accuracy.
  for (let i = 0; i < 24; i++) {
    const r = JSON.parse(readFileSync(new URL(`../../agent-output/ordinary-depth-check-v1/search-${String(i).padStart(2, '0')}.json`, import.meta.url)))
    if (packets[r.fen]) packets[r.fen] = r.rawLines
  }
  return { entries: reclassifyReviewedMoves(raw), pgn: cache.pgn, packets }
}

async function openRefinementExample(page, delay = 5, example = null) {
  const data = example ?? refinementExample()
  const plan = buildRefinementPlan(data.entries)
  const confirmationFens = [...plan.sacrifices.map(t => t.acceptedFen),...(data.proofConfirmationFens??[])]
  for (const target of plan.sacrifices) {
    // Restricted packets simulate the transport, not classification accuracy.
    const game = new Chess(target.acceptedFen), reply = game.moves({ verbose: true })[0]
    data.packets[`${target.fen}|${target.captureUci}`] ??= [
      `info depth 16 multipv 1 score cp 0 nodes 5000 pv ${target.captureUci}${reply ? ` ${reply.from}${reply.to}${reply.promotion ?? ''}` : ''}`,
      `bestmove ${target.captureUci}`,
    ]
    if (!data.packets[target.acceptedFen]) {
      const legal = game.moves({ verbose: true }).slice(0, 5)
      data.packets[target.acceptedFen] = legal.map((m, i) => `info depth 16 multipv ${i + 1} score cp ${50 - i * 30} nodes 5000 pv ${m.from}${m.to}${m.promotion ?? ''}`)
      data.packets[target.acceptedFen].push(`bestmove ${legal[0].from}${legal[0].to}${legal[0].promotion ?? ''}`)
    }
  }
  await page.addInitScript(({ packets, delay, confirmationFens }) => {
    window.workerCount = 0; window.refinementSearches = 0; window.fastSearches = 0; window.sacrificeSearches = 0
    window.Worker = class {
      constructor() { window.workerCount++ }
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => {
          if (window.failWorkerStartup) { window.failWorkerStartup = false; this.onerror?.({}) }
          else this.onmessage?.({ data: 'uciok' })
        })
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go nodes ')) {
          const deep = command === 'go nodes 1000000'
          const root = command.match(/ searchmoves (\S+)/)?.[1]
          if (deep) window.refinementSearches++
          else if (root || confirmationFens.includes(this.fen)) window.sacrificeSearches++
          else window.fastSearches++
          if (deep && window.failRefinement) {
            window.failRefinement = false
            queueMicrotask(() => this.onerror?.({}))
            return
          }
          const lines = packets[root ? `${this.fen}|${root}` : this.fen] ?? ['info depth 12 score cp 0 nodes 100 pv e7e5', 'bestmove e7e5']
          this.lastBestmove = lines.find(l => l.startsWith('bestmove '))
          this.timer = setTimeout(() => { for (const data of lines) this.onmessage?.({ data }) }, deep ? delay : 5)
        }
        if (command === 'stop') {
          clearTimeout(this.timer)
          queueMicrotask(() => {
            this.onmessage?.({ data: 'info depth 99 score cp 999 nodes 999999 pv a1a8' })
            this.onmessage?.({ data: this.lastBestmove ?? 'bestmove e2e4' })
          })
        }
      }
      terminate() { clearTimeout(this.timer) }
    }
  }, { packets: data.packets, delay, confirmationFens })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ entries, pgn }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const a = createGameArchive(); await a.save({ pgn, analysisEntries: entries, title: 'Approfondimento completo' }); await a.close()
  }, { entries: data.entries, pgn: data.pgn })
  await page.reload()
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(data.entries.length)
  return data
}

async function openDisclosure(page, selector) {
  const panel = page.locator(selector)
  if (!await panel.evaluate(element => element.open)) await panel.locator(':scope > summary').click()
}

async function openTools(page, section) {
  await page.evaluate(async () => {
    if (!window.decodePositionCommand) {
      const { decodePositionCommand } = await import('/ChessProfessor/src/lib/analysisHistory.js')
      window.decodePositionCommand = decodePositionCommand
    }
  })
  const menu = page.locator('.tools-menu')
  if (!await menu.evaluate(element => element.open)) await menu.locator(':scope > summary').click()
  const panel = menu.locator('.tools-section').filter({ has: page.locator('summary').filter({ hasText: new RegExp(`^${section}$`) }) })
  if (!await panel.evaluate(element => element.open)) await panel.locator(':scope > summary').click()
  if (section === 'Partita e analisi') await openDisclosure(page, '.engine-workspace')
}

async function openPgnImport(page) {
  const dialog = page.getByRole('dialog', { name: 'Importa partita', exact: true })
  if (!await dialog.isVisible()) await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  return dialog.getByRole('textbox', { name: 'PGN da importare', exact: true })
}

for (const width of [360, 1280]) {
  test(`minimal home at ${width}px preserves chat and modal PGN drafts without horizontal scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => { window.Worker = class { constructor() { throw new Error('Unexpected engine download') } } })
    await page.goto(appUrl + '#partita')
    const menu = page.locator('.tools-menu')
    const board = page.locator('.board-stage')
    await expect(menu).not.toHaveAttribute('open', '')
    await expect(page.locator('.position-editor')).not.toBeVisible()
    await expect(page.locator('.pgn-import')).not.toBeVisible()
    await expect(page.locator('.chat-panel')).not.toBeVisible()
    await expect(page.locator('.tools-openings > div')).not.toBeVisible()
    await expect(page.getByRole('button', { name: 'Reset partita' })).not.toBeVisible()
    const assertFits = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      const box = await board.boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
    await assertFits()
    const pgnInput = await openPgnImport(page)
    await pgnInput.fill('1. e4 e5 *')
    await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
    const game = new Chess(); game.move('e4'); game.move('e5')
    await expect(board).toHaveAttribute('data-fen', game.fen())
    await openTools(page, 'Chatbot')
    const chatInput = page.getByPlaceholder('Scrivi una domanda', { exact: false })
    await chatInput.fill('Qual è il piano?')
    await page.getByRole('button', { name: 'Invia', exact: true }).click()
    await expect(page.locator('.chat-message.user')).toHaveText('Qual è il piano?')
    await chatInput.fill('Bozza conservata')
    await page.getByText('Contesto di apertura per la chat', { exact: true }).click()
    const draft = '1. d4 d5 *'
    await (await openPgnImport(page)).fill(draft)
    await assertFits()
    await page.getByRole('dialog', { name: 'Importa partita', exact: true }).getByRole('button', { name: 'Annulla', exact: true }).click()
    await expect(board).toHaveAttribute('data-fen', game.fen())
    await expect(await openPgnImport(page)).toHaveValue(draft)
    await page.keyboard.press('Escape')
    await menu.locator(':scope > summary').click()
    await expect(board).toHaveAttribute('data-fen', game.fen())
    // Closing a draft must leave the board available for ordinary play.
    await page.locator('[data-square="g1"]').click()
    await page.locator('[data-square="f3"]').click()
    game.move('Nf3')
    await expect(board).toHaveAttribute('data-fen', game.fen())
    await openTools(page, 'Chatbot')
    await expect(chatInput).toHaveValue('Bozza conservata')
    await expect(page.locator('.chat-message.user')).toHaveText('Qual è il piano?')
    await expect(await openPgnImport(page)).toHaveValue(draft)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('region', { name: 'Editor posizione FEN', exact: true })).not.toBeVisible()
    for (const button of await page.locator('.move-navigation button').all()) {
      const box = await button.boundingBox()
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.width).toBeGreaterThanOrEqual(44)
    }
    for (const summary of await page.locator('.tools-menu summary:visible').all()) {
      const box = await summary.boundingBox()
      if (box) expect(box.height).toBeGreaterThanOrEqual(44)
    }
    await assertFits()
    expect(errors).toEqual([])
  })
}

test('isolated position editor component preserves named groups and keyboard controls while ordinary UI is hidden', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(appUrl + '#partita')
    await expect(page.getByRole('region', { name: 'Editor posizione FEN', exact: true })).not.toBeVisible()
    // Exercise the retained implementation independently; this is not an application entry point.
    await page.evaluate(async () => {
      const { default: React } = await import('/ChessProfessor/node_modules/.vite/deps/react.js')
      const { default: ReactDOM } = await import('/ChessProfessor/node_modules/.vite/deps/react-dom_client.js')
      const { GameProvider, useGame } = await import('/ChessProfessor/src/context/GameContext.jsx')
      const { default: PositionEditor } = await import('/ChessProfessor/src/components/PositionEditor.jsx')
      function Fixture() {
        const { fen } = useGame()
        const [draft, setDraft] = React.useState(fen), [piece, setPiece] = React.useState(null)
        return React.createElement(React.Fragment, null,
          React.createElement(PositionEditor, { draft, onDraftChange: setDraft, selectedPiece: piece, onPieceSelect: setPiece }),
          React.createElement('output', { 'data-testid': 'editor-applied-fen' }, fen))
      }
      document.querySelector('#root').hidden = true
      const host = document.createElement('div')
      host.id = 'editor-component-fixture'
      Object.assign(host.style, { maxWidth: '600px', padding: '8px' })
      document.body.appendChild(host)
      ReactDOM.createRoot(host).render(React.createElement(GameProvider, null, React.createElement(Fixture)))
    })
    const fixture = page.locator('#editor-component-fixture')
    const editor = fixture.getByRole('region', { name: 'Editor posizione FEN', exact: true })
    const castling = editor.getByRole('group', { name: 'Arrocchi', exact: true })
    const palette = editor.getByRole('group', { name: 'Palette pezzi', exact: true })
    await expect(castling).toHaveJSProperty('tagName', 'FIELDSET')
    await expect(palette).toHaveJSProperty('tagName', 'FIELDSET')
    const kingSide = castling.getByRole('checkbox', { name: 'K', exact: true })
    await kingSide.focus()
    await page.keyboard.press('Space')
    await expect(kingSide).not.toBeChecked()
    const queen = palette.getByRole('button', { name: 'Q', exact: true })
    await queen.focus()
    await page.keyboard.press('Enter')
    await expect(queen).toHaveClass('selected-piece')
    await editor.getByRole('button', { name: 'Applica posizione', exact: true }).click()
    const expected = new Chess().fen().replace(' KQkq ', ' Qkq ')
    await expect(fixture.getByTestId('editor-applied-fen')).toHaveText(expected)
    for (const group of [castling, palette]) {
      const box = await group.boundingBox()
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
    }
  }
})

test('local archive preserves the full PGN across navigation and reload, imports, exports, renames and deletes', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => { window.Worker = class { constructor() { throw new Error('Unexpected engine download') } } })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  const pgn = '[White "Carlo"]\n[Black "Amico"]\n[Date "2026.10.07"]\n[Result "*"]\n\n1. e4 {Commento} e5 2. Nf3 Nc6 *'
  await (await openPgnImport(page)).fill(pgn)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await page.locator('.game-archive summary').click()
  const archive = page.locator('.game-archive')
  await archive.getByRole('button', { name: 'Salva partita e analisi' }).click()
  await expect(archive.locator('li')).toHaveCount(1)
  await archive.getByRole('button', { name: 'Salva partita e analisi' }).click()
  await expect(archive.getByRole('status')).toContainText('senza duplicati')
  await expect(archive.locator('li')).toHaveCount(1)
  page.once('dialog', dialog => dialog.accept('Test archivio'))
  await archive.getByRole('button', { name: 'Rinomina', exact: true }).click()
  await expect(archive.locator('li strong')).toHaveText('Test archivio')
  const downloadPromise = page.waitForEvent('download')
  await archive.getByRole('button', { name: 'Esporta PGN' }).click()
  const download = await downloadPromise
  const stream = await download.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const exported = Buffer.concat(chunks).toString('utf8')
  const exportedGame = new Chess(); exportedGame.loadPgn(exported)
  expect(exportedGame.history()).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  expect(exported).toContain('{Commento}')
  expect(exportedGame.getHeaders().White).toBe('Carlo')
  await page.reload()
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await expect(archive.locator('li strong')).toHaveText('Test archivio')
  await archive.getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', exportedGame.fen())
  page.once('dialog', dialog => dialog.dismiss())
  await archive.getByRole('button', { name: 'Elimina', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(1)
  page.once('dialog', dialog => dialog.accept())
  await archive.getByRole('button', { name: 'Elimina', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(0)
  await openPgnImport(page)
  await page.getByRole('dialog', { name: 'Importa partita', exact: true }).locator('input[type=file]').setInputFiles({ name: 'partita.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(pgn) })
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(1)
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', exportedGame.fen())
  const custom = new Chess(exportedGame.fen()); custom.move('Bb5')
  await openPgnImport(page)
  await page.getByRole('dialog', { name: 'Importa partita', exact: true }).locator('input[type=file]').setInputFiles({ name: 'fen.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(custom.pgn()) })
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(2)
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', custom.fen())
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', exportedGame.fen())
  expect(errors).toEqual([])
})

test('saved analysis opens offline without a worker and obsolete analysis is preserved but hidden', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class {
      constructor() { window.workerCount++ }
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go ')) queueMicrotask(() => {
          const move = this.fen.split(' ')[1] === 'b' ? 'b8c6' : 'g1f3'
          this.onmessage?.({ data: `info depth 12 multipv 1 score cp 25 pv ${move}` })
          this.onmessage?.({ data: `bestmove ${move}` })
        })
      }
      terminate() {}
    }
  })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill('1. e4 e5 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(2)
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await openDisclosure(page, '.game-totals')
  const table = page.getByRole('table', { name: 'Conteggi classificazioni', exact: true })
  await expect(table).toHaveJSProperty('tagName', 'TABLE')
  await expect(table.getByRole('columnheader')).toHaveText(['Categoria', 'Bianco', 'Nero'])
  await expect(table.getByRole('rowheader', { name: 'Errore grave', exact: true })).toBeVisible()
  await expect(page.locator('.notation-table')).toBeVisible()
  const tableBox = await table.boundingBox()
  expect(tableBox.x).toBeGreaterThanOrEqual(0)
  expect(tableBox.x + tableBox.width).toBeLessThanOrEqual(360)
  const precision = page.locator('.accuracy-summary')
  await expect(precision).toContainText('Precisione 0–100')
  await expect(precision).toContainText('Bianco:')
  await expect(precision).toContainText('Nero:')
  await expect(precision).not.toContainText('Non disponibile')
  const savedPrecision = await precision.textContent()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.locator('.game-archive summary').click()
  const archive = page.locator('.game-archive')
  await archive.getByRole('button', { name: 'Salva partita e analisi' }).click()
  await expect(archive.locator('li')).toContainText('Analisi salvata: 2 mosse.')
  await page.reload()
  await openTools(page, 'Partita e analisi')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
  await page.locator('.game-archive summary').click()
  await page.context().setOffline(true)
  await archive.getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(2)
  await expect(page.locator('.engine-eval-label')).toContainText('Analisi salvata.')
  await expect(precision).toHaveText(savedPrecision)
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await assertLegalArrows(page)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await assertLegalArrows(page)
  await expect(page.locator('.analysis-row-button')).toHaveCount(2)
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await assertLegalArrows(page)
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
  await page.context().setOffline(false)
  await page.evaluate(async () => {
    const db = await new Promise(resolve => { const request = indexedDB.open('chessprofessor-games', 1); request.onsuccess = () => resolve(request.result) })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('games', 'readwrite')
      tx.oncomplete = resolve; tx.onabort = reject
      const store = tx.objectStore('games'), request = store.getAll()
      request.onsuccess = () => { const record = request.result[0]; record.analysisMetadata.budget.value = 800000; store.put(record) }
    })
    db.close()
  })
  await page.reload()
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await expect(archive.locator('li')).toContainText('Analisi obsoleta')
  await archive.getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(0)
  await expect(archive.getByRole('status')).toContainText('obsoleta conservata')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
  expect(errors).toEqual([])
})

test('unavailable IndexedDB leaves the game playable and shows an archive error', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Denied', 'SecurityError') } }))
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await expect(page.locator('.game-archive [role=status]')).toContainText('Archivio locale non disponibile')
  await page.locator('[data-square="e2"]').click()
  await page.locator('[data-square="e4"]').click()
  const game = new Chess(); game.move('e4')
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', game.fen())
})

test('mobile navigation uses only buttons in imported and freely played games', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('go ')) queueMicrotask(() => this.onmessage?.({ data: 'bestmove (none)' }))
      }
      terminate() {}
    }
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  const navigation = page.getByRole('navigation', { name: 'Navigazione mosse' })
  const button = name => navigation.getByRole('button', { name, exact: true })
  const board = page.locator('.board-stage')
  const game = new Chess()
  await expect(button('Primo')).toBeDisabled()
  await expect(button('Ultimo')).toBeDisabled()
  await (await openPgnImport(page)).fill('1. e4 e5 2. Nf3 Nc6 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  for (const move of ['e4', 'e5', 'Nf3', 'Nc6']) game.move(move)
  await expect(board).toHaveAttribute('data-fen', game.fen())
  await expect(button('Avanti')).toBeDisabled()
  for (const label of ['Primo', 'Indietro', 'Avanti', 'Ultimo']) {
    const box = await button(label).boundingBox()
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(390)
  }
  await button('Indietro').click()
  game.undo()
  await expect(board).toHaveAttribute('data-fen', game.fen())
  await button('Primo').click()
  await expect(board).toHaveAttribute('data-fen', new Chess().fen())
  await expect(button('Indietro')).toBeDisabled()
  await button('Avanti').click()
  const first = new Chess(); first.move('e4')
  await expect(board).toHaveAttribute('data-fen', first.fen())
  await button('Ultimo').click()
  game.move('Nc6')
  await expect(board).toHaveAttribute('data-fen', game.fen())

  // A legal move after going back replaces the old future.
  await button('Indietro').click()
  await page.locator('[data-square="d7"]').click()
  await page.locator('[data-square="d6"]').click()
  game.undo(); game.move('d6')
  await expect(board).toHaveAttribute('data-fen', game.fen())
  await button('Primo').click()
  await button('Ultimo').click()
  await expect(board).toHaveAttribute('data-fen', game.fen())

  await page.getByRole('button', { name: 'Reset partita', exact: true }).click()
  await page.locator('[data-square="d2"]').click()
  await page.locator('[data-square="d4"]').click()
  const free = new Chess(); free.move('d4')
  await expect(board).toHaveAttribute('data-fen', free.fen())
  await button('Primo').click()
  await expect(board).toHaveAttribute('data-fen', new Chess().fen())
  await button('Ultimo').click()
  await expect(board).toHaveAttribute('data-fen', free.fen())
  // A PGN can establish a custom starting FEN without exposing the position editor.
  const custom = new Chess(free.fen()); custom.move('d5')
  await (await openPgnImport(page)).fill(custom.pgn())
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(board).toHaveAttribute('data-fen', custom.fen())
  await button('Primo').click()
  await expect(board).toHaveAttribute('data-fen', free.fen())
  await button('Ultimo').click()
  await expect(board).toHaveAttribute('data-fen', custom.fen())
  expect(errors).toEqual([])
})

test('navigation preserves chat undo snapshots and restores the original continuation', async ({ page }) => {
  // Replace only the chat UI in this browser test; exercise the real GameProvider
  // and UndoButton without credentials or calls to an LLM service.
  await page.route('**/src/components/ChatPanel.jsx*', async route => {
    const response = await route.fetch()
    const source = await response.text()
    const reactUrl = source.match(/from "([^"]+\/react\.js[^\"]*)"/)?.[1]
    const contextUrl = source.match(/from "([^"]+\/GameContext\.jsx[^\"]*)"/)?.[1]
    if (!reactUrl || !contextUrl) throw new Error('Chat test harness import paths absent')
    await route.fulfill({ contentType: 'application/javascript', body: `
      import React from ${JSON.stringify(reactUrl)};
      const { createElement } = React;
      import { useGame } from ${JSON.stringify(contextUrl)};
      export default function ChatHarness() {
        const game = useGame();
        return createElement('div', null,
          createElement('button', { onClick: () => game.applyMoveFromChat('Bc4') }, 'Chat Bc4'),
          createElement('button', { onClick: () => game.applyMoveFromChat('Bc5') }, 'Chat Bc5'));
      }
    ` })
  })
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('go ')) queueMicrotask(() => this.onmessage?.({ data: 'bestmove (none)' }))
      }
      terminate() {}
    }
  })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill('1. e4 e5 2. Nf3 Nc6 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  const nav = page.getByRole('navigation', { name: 'Navigazione mosse' })
  const board = page.locator('.board-stage')
  const undo = page.getByRole('button', { name: 'Annulla mossa chat', exact: true })
  await openTools(page, 'Chatbot')
  await nav.getByRole('button', { name: 'Indietro', exact: true }).click()
  await nav.getByRole('button', { name: 'Indietro', exact: true }).click()
  await page.getByRole('button', { name: 'Chat Bc4', exact: true }).click()
  await page.getByRole('button', { name: 'Chat Bc5', exact: true }).click()
  await nav.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(undo).toBeEnabled()
  await undo.click()
  const chat = new Chess(); for (const san of ['e4', 'e5', 'Bc4']) chat.move(san)
  await expect(board).toHaveAttribute('data-fen', chat.fen())
  await undo.click()
  chat.undo()
  await expect(board).toHaveAttribute('data-fen', chat.fen())
  await expect(undo).toBeDisabled()
  await nav.getByRole('button', { name: 'Ultimo', exact: true }).click()
  const original = new Chess(); for (const san of ['e4', 'e5', 'Nf3', 'Nc6']) original.move(san)
  await expect(board).toHaveAttribute('data-fen', original.fen())
  // Undo has restored actual chess.js history, not just the FEN.
  await nav.getByRole('button', { name: 'Indietro', exact: true }).click()
  await nav.getByRole('button', { name: 'Indietro', exact: true }).click()
  await page.getByRole('button', { name: 'Chat Bc4', exact: true }).click()
  await page.locator('[data-square="g8"]').click()
  await page.locator('[data-square="f6"]').click()
  const manual = new Chess(); for (const san of ['e4', 'e5', 'Bc4', 'Nf6']) manual.move(san)
  await expect(board).toHaveAttribute('data-fen', manual.fen())
  await expect(undo).toBeDisabled()
  await nav.getByRole('button', { name: 'Primo', exact: true }).click()
  await nav.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await expect(board).toHaveAttribute('data-fen', manual.fen())
})

for (const failure of ['worker error', 'unacknowledged stop']) {
  test(`lazy start and explicit engine restart preserve the game after ${failure} under StrictMode`, async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.testWorkers = []
      window.holdEngineSearch = false
      window.unhandledEngineRejections = []
      window.addEventListener('unhandledrejection', event => {
        window.unhandledEngineRejections.push(String(event.reason))
      })
      window.Worker = class {
        constructor() {
          this.messages = []
          this.terminated = false
          window.testWorkers.push(this)
        }
        postMessage(command) {
          this.messages.push(command)
          if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
          if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
          if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
          if (command.startsWith('go nodes') && !window.holdEngineSearch) {
            const move = this.fen.split(' ')[1] === 'b' ? 'b8c6' : 'b1c3'
            queueMicrotask(() => {
              this.onmessage?.({ data: `info depth 12 multipv 1 score cp 20 pv ${move}` })
              this.onmessage?.({ data: `bestmove ${move}` })
            })
          }
          // Deliberately do not acknowledge stop while held.
        }
        terminate() { this.terminated = true }
      }
    })
    await page.goto(appUrl + '#partita')
    await openTools(page, 'Partita e analisi')
    expect(await page.evaluate(() => window.testWorkers.length)).toBe(0)
    await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
    await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
    expect(await page.evaluate(() => window.testWorkers.length)).toBe(1)
    expect(await page.evaluate(() => window.testWorkers[0].terminated)).toBe(false)
    await expect(page.getByRole('button', { name: 'Riavvia motore', exact: true })).toHaveCount(0)

    await page.evaluate(() => { window.holdEngineSearch = true })
    const importPgn = async pgn => {
      await (await openPgnImport(page)).fill(pgn)
      await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
    }
    const priorSearches = await page.evaluate(() => window.testWorkers[0].messages.filter(message => message.startsWith('go ')).length)
    await importPgn('1. e4 e5 *')
    await expect.poll(() => page.evaluate(() => window.testWorkers[0].messages.filter(message => message.startsWith('go ')).length)).toBeGreaterThan(priorSearches)
    // A replacement game queues work behind the active search.
    await importPgn('1. e4 e5 2. d4 d5 *')
    await expect.poll(() => page.evaluate(() => window.testWorkers[0].messages.includes('stop'))).toBe(true)
    if (failure === 'worker error') {
      await page.evaluate(() => window.testWorkers[0].onerror(new Error('synthetic worker failure')))
    }
    const restart = page.getByRole('button', { name: 'Riavvia motore', exact: true })
    await expect(restart).toBeVisible()
    await expect(page.locator('.engine-eval-label')).toContainText('Il motore è fermo')
    await expect(page.locator('.engine-eval-label')).toContainText(failure === 'worker error' ? 'worker' : 'ricerca interrotta')
    const game = new Chess()
    for (const move of ['e4', 'e5', 'd4', 'd5']) game.move(move)
    await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', game.fen())
    await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
    expect(await page.evaluate(() => window.testWorkers.length)).toBe(1)

    // Navigation must not clear the failure or silently reuse the dead engine.
    await page.locator('.board-stage').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(restart).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', game.fen())

    await page.evaluate(() => { window.holdEngineSearch = false })
    await restart.click()
    await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
    await expect(restart).toHaveCount(0)
    await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', game.fen())
    await expect(page.locator('.analysis-row-button')).toHaveCount(4)
    await assertLegalArrows(page)
    expect(await page.evaluate(() => window.testWorkers.length)).toBe(2)
    expect(await page.evaluate(() => window.testWorkers[0].terminated)).toBe(true)
    expect(await page.evaluate(() => window.testWorkers[1].messages.filter(message => message.startsWith('go ')))).toContain('go nodes 200000')
    expect(await page.evaluate(() => window.testWorkers[1].messages.filter(message => message.startsWith('setoption ')))).toContain('setoption name MultiPV value 5')
    expect(await page.evaluate(() => window.unhandledEngineRejections)).toEqual([])
    expect(errors).toEqual([])
  })
}

async function assertLegalArrows(page) {
  // Read position and arrows in one browser task: navigation can render between awaits.
  const { fen, engineFen, evalFen, moves } = await page.locator('.board-stage').evaluate(board => {
    return { fen: board.dataset.fen, engineFen: board.querySelector('.engine-arrow-overlay')?.dataset.fen, evalFen: document.querySelector('.engine-eval-label')?.dataset.fen, moves: [...board.querySelectorAll('.engine-arrow-overlay .engine-arrow')].map(arrow => arrow.dataset.from + arrow.dataset.to) }
  })
  if (moves.length) expect(engineFen).toBe(fen)
  const legal = new Chess(fen).moves({ verbose: true }).map(move => move.from + move.to)
  expect(moves.length).toBeLessThanOrEqual(1)
  for (const move of moves) expect(legal, JSON.stringify({ fen, engineFen, evalFen, moves })).toContain(move)
}

test.beforeEach(async ({ page }) => {
  await page.route('https://explorer.lichess.ovh/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
})

test('partial MultiPV duplicate roots never leave old arrows after a position change', async ({ page }) => {
  const keyWarnings = []
  page.on('console', message => { if (/same key|Encountered two children/.test(message.text())) keyWarnings.push(message.text()) })
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go nodes')) {
          const moves = this.fen.split(' ')[1] === 'b' ? ['g8f6', 'g8f6', 'e7e5', 'd7d5', 'b8c6'] : ['g1f3', 'g1f3', 'e2e4', 'd2d4', 'b1c3']
          queueMicrotask(() => {
            for (const [i, move] of moves.entries()) this.onmessage?.({ data: `info depth ${i === 0 ? 13 : 12} multipv ${i + 1} score cp ${20 - i} pv ${move}` })
            this.onmessage?.({ data: `bestmove ${moves[0]}` })
          })
        }
      }
      terminate() {}
    }
  })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  const initial = new Chess().fen(), game = new Chess()
  game.move('e4')
  await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', initial)
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(1)
  await expect(page.locator('.engine-arrow-overlay')).toBeVisible()
  const arrowPaint = await page.locator('.engine-arrow-overlay .engine-arrow').evaluateAll(lines => lines.map(line => {
    const style = getComputedStyle(line)
    return {
      opacity: parseFloat(style.fillOpacity),
      fill: style.fill,
    }
  }))
  expect(arrowPaint.every(arrow => arrow.opacity > 0 && arrow.fill !== 'none')).toBe(true)
  await assertLegalArrows(page)
  await page.locator('[data-square="e2"]').click()
  await page.locator('[data-square="e4"]').click()
  for (const target of [game.fen(), initial, game.fen(), initial]) {
    await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', target)
    await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', target)
    await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
    await assertLegalArrows(page)
    await page.keyboard.press(target === initial ? 'ArrowRight' : 'ArrowLeft')
  }
  expect(keyWarnings).toEqual([])
})

test('completed analysis navigation stays fast without new engine searches', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const heldExplorerRequests = []
  await page.route('https://explorer.lichess.ovh/**', route => { heldExplorerRequests.push(route) })
  await page.addInitScript(() => {
    window.engineSearchCount = 0
    window.Worker = class {
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go nodes')) {
          window.engineSearchCount++
          const moves = this.fen.split(' ')[1] === 'b'
            ? ['e7e5', 'd7d5', 'b8c6', 'h7h6', 'a7a6']
            : ['e2e4', 'd2d4', 'b1c3', 'h2h3', 'a2a3']
          setTimeout(() => {
            for (const [i, move] of moves.entries()) this.onmessage?.({ data: `info depth 12 multipv ${i + 1} score cp ${20 - i} pv ${move}` })
            this.onmessage?.({ data: `bestmove ${moves[0]}` })
          }, 5)
        }
      }
      terminate() {}
    }
  })
  const game = new Chess()
  const positions = [game.fen()]
  for (let i = 0; i < 168; i++) {
    game.move(['Nf3', 'Nf6', 'Ng1', 'Ng8'][i % 4])
    positions.push(game.fen())
  }
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Chatbot')
  await page.getByText('Contesto di apertura per la chat', { exact: true }).click()
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill(game.pgn())
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.analysis-row-button').first()).toBeVisible()
  expect(await page.locator('.analysis-row-button').count()).toBeLessThan(168)
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
  await expect(page.locator('.move-classification-overlay')).toHaveCount(0)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', positions[0])
  await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', positions[0])
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await expect(page.locator('.analysis-row-button')).toHaveCount(168)
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  const searches = await page.evaluate(() => window.engineSearchCount)
  expect(searches).toBe(169)
  await openDisclosure(page, '.game-totals')
  const summaryBefore = await page.locator('.summary-table').innerText()
  const navigationTimings = []
  for (const [button, ply] of [['Indietro', 167], ['Primo', 0], ['Avanti', 1], ['Ultimo', 168]]) {
    const started = Date.now()
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', positions[ply])
    await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', positions[ply])
    await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(ply <= 1 ? 0 : 1)
    if (ply > 1) await expect(page.locator('.engine-arrow-overlay')).toHaveAttribute('data-fen', positions[ply])
    await expect(page.locator('.move-classification-overlay')).toHaveCount(ply === 0 ? 0 : 1)
    if (ply > 0) {
      const move = new Chess(positions[ply - 1]).move(['Nf3', 'Nf6', 'Ng1', 'Ng8'][(ply - 1) % 4])
      await expect(page.locator('.move-classification-overlay')).toHaveAttribute('data-move-square', move.to)
      if (ply === 1) await expect(page.locator('.move-classification-overlay')).toHaveAttribute('data-classification', 'book')
      if (ply === 1) await expect(page.locator('.move-classification-overlay [data-icon]')).toHaveAttribute('data-icon', 'book')
    }
    const elapsed = Date.now() - started
    navigationTimings.push({ button, elapsedMs: elapsed })
    expect(elapsed).toBeLessThan(1000)
    await expect(page.locator('.analysis-row-button')).toHaveCount(168)
    await assertLegalArrows(page)
  }
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft')
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', positions[168])
  expect(await page.locator('.summary-table').innerText()).toBe(summaryBefore)
  expect(await page.evaluate(() => window.engineSearchCount)).toBe(searches)
  expect(errors).toEqual([])
  // Analysis and navigation finish even while every Explorer response is withheld.
  expect(heldExplorerRequests.length).toBeGreaterThan(0)
  expect(new Set(heldExplorerRequests.map(route => route.request().url())).size).toBe(heldExplorerRequests.length)
  await Promise.all(heldExplorerRequests.map(route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } })))
  console.log('Mocked navigation timings:', JSON.stringify(navigationTimings))
  await page.waitForTimeout(150) // Let the 120 ms piece animation finish for visual review.
  await page.locator('.board-stage').screenshot({ path: 'agent-output/cleanup-review-2026-10-08/move-review-desktop.png' })
  await page.setViewportSize({ width: 360, height: 844 })
  await page.locator('.board-stage').screenshot({ path: 'agent-output/cleanup-review-2026-10-08/move-review-mobile.png' })
  await page.getByRole('button', { name: 'Reset partita', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(0)
  await expect(page.locator('.move-classification-overlay')).toHaveCount(0)
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', positions[0])
  await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', positions[0])
})

test('classification reference colors and symbols render without an engine', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => { window.Worker = class { constructor() { throw new Error('Unexpected engine search') } } })
  await page.setViewportSize({ width: 1050, height: 1300 })
  await page.goto(appUrl + '#partita')
  const game = new Chess(), before = game.fen()
  game.move('e4')
  await page.evaluate(async ({ before, after }) => {
    const { default: React } = await import('/ChessProfessor/node_modules/.vite/deps/react.js')
    const { default: ReactDOM } = await import('/ChessProfessor/node_modules/.vite/deps/react-dom_client.js')
    const { default: Board } = await import('/ChessProfessor/src/components/Board.jsx')
    const { GameProvider, useGame } = await import('/ChessProfessor/src/context/GameContext.jsx')
    const { MOVE_APPEARANCE } = await import('/ChessProfessor/src/lib/moveReviewPresentation.js')
    function Preview({ classification }) {
      const { applyMove } = useGame()
      React.useEffect(() => { applyMove('e4') }, [applyMove])
      const entry = { ply: 1, side: 'w', playedMove: 'e4', moveHistorySan: [], fenBefore: before, fenAfter: after,
        classification, isBookMove: classification === 'book', engine: { lines: [{ multipv: 1, pv: ['d2d4'] }] }, playedEngine: {} }
      return React.createElement(Board, { id: `reference-${classification}`, analysisEntries: [entry] })
    }
    document.querySelector('main').style.display = 'none'
    const host = document.createElement('div')
    host.id = 'classification-reference'
    Object.assign(host.style, { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', padding: '16px' })
    document.body.appendChild(host)
    ReactDOM.createRoot(host).render(React.createElement(React.Fragment, null, ...Object.entries(MOVE_APPEARANCE).map(([classification, style]) =>
      React.createElement('section', { key: classification, 'data-preview-category': classification },
        React.createElement('h3', null, style.label),
        React.createElement(GameProvider, null, React.createElement(Preview, { classification }))))))
  }, { before, after: game.fen() })
  await expect.poll(async () => ({ count: await page.locator('#classification-reference .move-classification-overlay').count(), errors }), { timeout: 5000 }).toEqual({ count: 12, errors: [] })
  const excellent = page.locator('[data-preview-category="excellent"]')
  await expect(excellent.locator('[data-icon]')).toHaveAttribute('data-icon', 'thumb')
  await expect(page.locator('[data-preview-category="good"] [data-icon]')).toHaveAttribute('data-icon', 'check')
  await expect(page.locator('[data-preview-category="book"] .engine-arrow')).toHaveCount(0)
  expect(await page.locator('[data-preview-category="book"] [data-square="e4"] > div').evaluate(square => getComputedStyle(square).backgroundColor)).toBe('rgb(226, 202, 170)')
  await page.waitForTimeout(150)
  await page.locator('#classification-reference').screenshot({ path: 'agent-output/cleanup-review-2026-10-08/classification-reference.png' })
})

test('real Stockfish 19 refreshes a best-move arrow and hides it in book positions', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    const NativeWorker = window.Worker
    window.engineSearchCount = 0
    window.engineInstances = []
    window.activeNavigation = null
    window.engineActivity = []
    window.measureNextAnalysis = false
    const active = new Set()
    const longtasks = []
    new PerformanceObserver(list => longtasks.push(...list.getEntries().map(e => ({ start: e.startTime, duration: e.duration })))).observe({ type: 'longtask', buffered: true })
    const measure = async command => {
      const result = window.activeNavigation = { start: performance.now(), frames: [], actions: [], commands: [command], done: false }
      let last = result.start
      const frame = now => { result.frames.push(now - last); last = now; if (!result.done) requestAnimationFrame(frame) }
      requestAnimationFrame(frame)
      for (let i = 0; i < 8; i++) {
        const name = i % 2 ? 'Avanti' : 'Indietro'
        const button = document.querySelector(`.move-navigation button[title="${name}"]`)
          ?? [...document.querySelectorAll('.move-navigation button')].find(b => b.textContent === name)
        result.actions.push({ name, t: performance.now(), engineActive: active.size > 0, enabled: Boolean(button && !button.disabled) })
        button?.click()
        await new Promise(resolve => setTimeout(resolve, 60))
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      result.end = performance.now()
      result.longtasks = longtasks.filter(e => e.start < result.end && e.start + e.duration >= result.start)
      result.done = true
    }
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args); window.engineInstances.push(this)
        this.addEventListener('message', event => {
          if (String(event.data).startsWith('bestmove')) {
            active.delete(this)
            window.engineActivity.push({ type: 'bestmove', t: performance.now(), line: event.data })
          }
        })
      }
      postMessage(command) {
        if (typeof command === 'string' && command.startsWith('go ')) {
          window.engineSearchCount++
          active.add(this)
          window.engineActivity.push({ type: 'go', t: performance.now(), command })
          if (window.measureNextAnalysis) { window.measureNextAnalysis = false; setTimeout(() => measure(command), 0) }
          if (window.activeNavigation && !window.activeNavigation.done) window.activeNavigation.commands.push(command)
        }
        super.postMessage(command)
      }
    }
  })
  const assetRequests = []
  page.on('request', request => { if ([ENGINE_CONFIG.engine.workerFile, ENGINE_CONFIG.engine.wasmFile].some(name => request.url().endsWith(name))) assetRequests.push(request.url()) })
  const wasm = page.waitForResponse(response => response.url().includes(ENGINE_CONFIG.engine.wasmFile) && response.status() === 200)
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  expect(await page.evaluate(() => window.engineSearchCount)).toBe(0)
  expect(await page.evaluate(() => window.engineInstances.length)).toBe(0)
  expect(assetRequests).toEqual([])
  await expect(page.getByText('La prima analisi scarica circa 100 MB.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await wasm
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(1)
  await assertLegalArrows(page)
  // Cache persistence is tested with the real worker, including an offline restart.
  const cacheName = 'chessprofessor-engine-' + ENGINE_CONFIG.engine.workerFile.replace(/\.js$/, '')
  const assetNames = [ENGINE_CONFIG.engine.workerFile, ENGINE_CONFIG.engine.wasmFile]
  await expect.poll(() => page.evaluate(async ({ cacheName, assetNames }) => {
    if (!await caches.has(cacheName)) return false
    const cache = await caches.open(cacheName)
    return (await Promise.all(assetNames.map(name => cache.match(new URL(name, location.href).href)))).every(Boolean)
  }, { cacheName, assetNames })).toBe(true)
  await page.reload()
  await openTools(page, 'Partita e analisi')
  expect(await page.evaluate(() => window.engineInstances.length)).toBe(0)
  await expect(page.getByText('La prima analisi scarica circa 100 MB.', { exact: false })).toHaveCount(0)
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await page.context().setOffline(true)
  try {
    await page.evaluate(() => window.engineInstances.at(-1).onerror(new Error('test restart from cache')))
    await page.getByRole('button', { name: 'Riavvia motore', exact: true }).click()
    await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
    await assertLegalArrows(page)
  } finally { await page.context().setOffline(false) }
  await page.locator('[data-square="e2"]').click()
  await page.locator('[data-square="e4"]').click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await assertLegalArrows(page)
  await page.evaluate(() => { window.measureNextAnalysis = true })
  await (await openPgnImport(page)).fill('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
  await assertLegalArrows(page)
  await expect(page.locator('.analysis-row-button')).toHaveCount(8)
  await page.waitForFunction(() => window.activeNavigation?.done)
  const navigation = await page.evaluate(() => ({ ...window.activeNavigation, engineActivity: window.engineActivity }))
  expect(navigation.actions).toHaveLength(8)
  expect(navigation.actions.every(action => action.enabled)).toBe(true)
  expect(navigation.actions.filter(action => action.engineActive).length).toBeGreaterThan(0)
  expect(navigation.commands.length).toBeGreaterThan(0)
  expect(navigation.commands.every(command => command === 'go nodes 200000')).toBe(true)
  const measurement = { scenario: '8 navigation actions during real Stockfish 19 initial analysis', runtime: 'Edge headless, Vite development', statisticalBenchmark: false,
    activeActions: navigation.actions.filter(action => action.engineActive).length, maxRafGapMs: Math.max(0, ...navigation.frames),
    longtaskCount: navigation.longtasks.length, maxLongtaskMs: Math.max(0, ...navigation.longtasks.map(task => task.duration)), navigation }
  const output = join(tmpdir(), 'chessprofessor-engine-active-navigation.json')
  writeFileSync(output, JSON.stringify(measurement, null, 2))
  console.log(JSON.stringify({ output, activeActions: measurement.activeActions, maxRafGapMs: measurement.maxRafGapMs,
    longtaskCount: measurement.longtaskCount, maxLongtaskMs: measurement.maxLongtaskMs }))
  const savedSummary = await page.locator('.notation-table').textContent()
  const searchesBeforeClosing = await page.evaluate(() => window.engineSearchCount)
  await page.locator('.tools-menu > summary').click()
  await expect(page.locator('.analysis-summary')).toBeVisible()
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
  await assertLegalArrows(page)
  await openTools(page, 'Partita e analisi')
  expect(await page.locator('.notation-table').textContent()).toBe(savedSummary)
  expect(await page.evaluate(() => window.engineSearchCount)).toBe(searchesBeforeClosing)
  await page.locator('.board-stage').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
  await assertLegalArrows(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await assertLegalArrows(page)
  await page.getByRole('button', { name: 'Reset partita', exact: true }).click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(1)
  await assertLegalArrows(page)
  const beforeRapidImport = await page.evaluate(() => window.engineSearchCount)
  await (await openPgnImport(page)).fill('1. d4 d5 2. c4 e6 3. Nc3 Nf6 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.engineSearchCount)).toBeGreaterThan(beforeRapidImport)
  await (await openPgnImport(page)).fill('1. c4 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0)
  await assertLegalArrows(page)
  expect(errors).toEqual([])
})

test('clears previous arrows while a newly imported position is waiting for analysis', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go nodes')) {
          const black = this.fen.split(' ')[1] === 'b'
          setTimeout(() => {
            this.onmessage?.({ data: `info depth 12 multipv 1 score cp 20 pv ${black ? 'e7e5' : 'e2e4'}` })
            this.onmessage?.({ data: `bestmove ${black ? 'e7e5' : 'e2e4'}` })
          }, 1200)
        }
      }
      terminate() {}
    }
  })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(1)
  await (await openPgnImport(page)).fill('1. e4 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.locator('.engine-arrow-overlay .engine-arrow')).toHaveCount(0, { timeout: 500 })
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await assertLegalArrows(page)
})

test('rapid imports and reset stop the old search before another go command', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    window.engineCommands = []
    window.Worker = class {
      postMessage(command) {
        window.engineCommands.push(command)
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) {
          if (this.active) throw new Error('position changed during a search')
          this.fen = window.decodePositionCommand(command)
        }
        if (command.startsWith('go nodes')) {
          if (this.active) throw new Error('overlapping go commands')
          const move = this.fen.split(' ')[1] === 'b' ? 'g8f6' : 'b1c3'
          this.active = { move, timer: setTimeout(() => this.finish(), 800) }
        }
        if (command === 'stop' && this.active) {
          clearTimeout(this.active.timer)
          // Send one more old score before the stop acknowledgement.
          this.onmessage?.({ data: 'info depth 11 score cp 999 pv a2a4' })
          this.active.timer = setTimeout(() => this.finish(), 150)
        }
      }
      finish() {
        const move = this.active.move
        this.active = null
        this.onmessage?.({ data: `info depth 12 score cp 20 pv ${move}` })
        this.onmessage?.({ data: `bestmove ${move}` })
      }
      terminate() { if (this.active) clearTimeout(this.active.timer) }
    }
  })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  const importPgn = async pgn => {
    await (await openPgnImport(page)).fill(pgn)
    await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  }
  const searchCount = () => page.evaluate(() => window.engineCommands.filter(command => command.startsWith('go ')).length)
  const initialCount = await searchCount()
  await importPgn('1. e4 e5 2. Nf3 Nc6 *')
  await expect.poll(searchCount).toBeGreaterThan(initialCount)
  await importPgn('1. d4 *')
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  expect(await page.locator('.board-stage').getAttribute('data-fen')).toBe(new Chess('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1').fen())
  await assertLegalArrows(page)
  const beforeReset = await searchCount()
  await importPgn('1. e4 e5 *')
  await expect.poll(searchCount).toBeGreaterThan(beforeReset)
  await page.getByRole('button', { name: 'Reset partita', exact: true }).click()
  await expect(page.locator('.engine-bar-score')).not.toHaveText('\u2014')
  await assertLegalArrows(page)
  expect(await page.evaluate(() => window.engineCommands.filter(command => command === 'stop').length)).toBeGreaterThanOrEqual(2)
  expect(errors).toEqual([])
})

async function installControlledAnalysisWorker(page) {
  await page.addInitScript(() => {
    window.analysisWorkers = []
    window.analysisAutoFinish = false
    window.analysisRejections = []
    window.addEventListener('unhandledrejection', event => window.analysisRejections.push(String(event.reason)))
    window.Worker = class {
      constructor() { this.messages = []; window.analysisWorkers.push(this) }
      postMessage(command) {
        this.messages.push(command)
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) {
          if (this.active) throw Error('position changed during a search')
          this.fen = window.decodePositionCommand(command)
        }
        if (command.startsWith('go ')) {
          if (this.active) throw Error('overlapping searches')
          this.active = true
          if (window.analysisAutoFinish) queueMicrotask(() => this.finish())
        }
        // Tests explicitly deliver the stop acknowledgement, including late scores.
      }
      finish(score = 20) {
        if (!this.active) throw Error('no active search')
        this.active = false
        const move = this.fen.split(' ')[1] === 'b' ? 'g8f6' : 'b1c3'
        this.onmessage?.({ data: `info depth 12 multipv 1 score cp ${score} pv ${move}` })
        this.onmessage?.({ data: `bestmove ${move}` })
      }
      terminate() { this.terminated = true }
    }
  })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill('1. e4 e5 2. Nf3 Nc6 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
}

async function completeFirstAnalysisMove(page) {
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.analysisWorkers[0]?.messages.filter(c => c.startsWith('go ')).length)).toBe(1)
  await page.evaluate(() => window.analysisWorkers[0].finish())
  await expect.poll(() => page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(2)
  await page.evaluate(() => window.analysisWorkers[0].finish())
  await expect(page.locator('.analysis-row-button')).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(3)
}

test('initial analysis pause preserves results, UCI history and progress through navigation, then resumes after draining stop', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await installControlledAnalysisWorker(page)
  await completeFirstAnalysisMove(page)
  const firstRow = await page.locator('.analysis-row-button').first().innerText()
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(page.locator('.engine-eval-label')).toHaveText('Analisi partita: 25%')
  await expect(page.getByRole('progressbar', { name: 'Avanzamento analisi partita' })).toHaveAttribute('value', '25')
  await page.getByRole('button', { name: 'Interrompi analisi', exact: true }).click()
  await expect(page.getByText('Analisi interrotta.', { exact: false })).toContainText('1/4')
  await expect(page.locator('.analysis-row-button')).toHaveCount(1)
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(3)
  await page.getByRole('button', { name: 'Riprendi analisi', exact: true }).click()
  // Resumption queues behind stop; no new position may reach the old search.
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(3)
  await page.evaluate(() => { window.analysisAutoFinish = true; window.analysisWorkers[0].finish(999) })
  await expect(page.locator('.analysis-row-button')).toHaveCount(4)
  await expect(page.locator('.engine-eval-label')).not.toContainText('MultiPV')
  await expect(page.locator('.analysis-row-button').first()).toHaveText(firstRow, { useInnerText: true })
  await expect(page.locator('.engine-eval-label')).not.toContainText('9.99')
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c === 'stop').length)).toBe(1)
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(6)
  const initialPosition = `position fen ${new Chess().fen()}`
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('position fen ')))).toEqual([
    initialPosition,
    `${initialPosition} moves e2e4`,
    `${initialPosition} moves e2e4 e7e5`,
    `${initialPosition} moves e2e4 e7e5`,
    `${initialPosition} moves e2e4 e7e5 g1f3`,
    `${initialPosition} moves e2e4 e7e5 g1f3 b8c6`,
  ])
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(6)
  expect(await page.evaluate(() => window.analysisRejections)).toEqual([])
  expect(errors).toEqual([])
})

test('importing after initial analysis pause discards the old job and starts the new game after stop', async ({ page }) => {
  await installControlledAnalysisWorker(page)
  await completeFirstAnalysisMove(page)
  await page.getByRole('button', { name: 'Interrompi analisi', exact: true }).click()
  await (await openPgnImport(page)).fill('1. d4 d5 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(0)
  expect(await page.evaluate(() => window.analysisWorkers[0].messages.filter(c => c.startsWith('go ')).length)).toBe(3)
  await page.evaluate(() => { window.analysisAutoFinish = true; window.analysisWorkers[0].finish(999) })
  await expect(page.locator('.analysis-row-button')).toHaveCount(2)
  await expect(page.locator('.analysis-row-button').first()).toHaveAttribute('aria-label', '1. d4')
  await expect(page.locator('.engine-bar-score')).toHaveText('0.2')
  await expect(page.getByRole('button', { name: 'Riprendi analisi', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => window.analysisRejections)).toEqual([])
})

test('silent initial search failure preserves completed rows and restart ignores the dead worker', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await installControlledAnalysisWorker(page)
  await page.clock.install()
  await completeFirstAnalysisMove(page)
  const firstRow = await page.locator('.analysis-row-button').first().innerText()
  await page.clock.fastForward(30001)
  await expect(page.getByRole('button', { name: 'Riavvia motore', exact: true })).toBeVisible()
  await expect(page.locator('.engine-eval-label')).toContainText('non risponde durante la ricerca')
  await expect(page.locator('.analysis-row-button')).toHaveCount(1)
  expect(await page.evaluate(() => window.analysisWorkers[0].terminated)).toBe(true)
  await page.evaluate(() => { window.analysisAutoFinish = true })
  await page.getByRole('button', { name: 'Riavvia motore', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(4)
  await page.evaluate(() => window.analysisWorkers[0].finish(999))
  await expect(page.locator('.analysis-row-button').first()).toHaveText(firstRow, { useInnerText: true })
  await expect(page.locator('.engine-eval-label')).not.toContainText('9.99')
  expect(await page.evaluate(() => window.analysisWorkers.length)).toBe(2)
  expect(await page.evaluate(() => window.analysisRejections)).toEqual([])
  expect(errors).toEqual([])
})

test('initial analysis can be cancelled during engine loading without starting an abandoned worker', async ({ page }) => {
  await installControlledAnalysisWorker(page)
  await page.route('**/src/lib/stockfish.js*', async route => {
    await expect(page.locator('.engine-eval-label')).toHaveText('Preparazione della cache del motore…')
    await expect(page.locator('.engine-eval-label')).toHaveAttribute('role', 'status')
    await page.getByRole('button', { name: 'Interrompi analisi', exact: true }).click()
    await route.continue()
  }, { times: 1 })
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Riprendi analisi', exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.analysisWorkers.length)).toBe(0)
  await page.evaluate(() => { window.analysisAutoFinish = true })
  await page.getByRole('button', { name: 'Riprendi analisi', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(4)
  expect(await page.evaluate(() => window.analysisWorkers.length)).toBe(1)
})

for (const { winner, pgn, matingMove, barWidth } of [
  { winner: 'Black', pgn: '1. f3 e5 2. g4 Qh4# 0-1', matingMove: 'Qh4#', barWidth: '0%' },
  { winner: 'White', pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0', matingMove: 'Qxf7#', barWidth: '100%' },
]) {
test(`real mating game won by ${winner} shows mate given instead of a missing evaluation`, async ({ page }) => {
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill(pgn)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  const finalMove = page.locator('.analysis-row-button').filter({ hasText: matingMove })
  await expect(finalMove).toHaveAttribute('data-classification', 'best')
  await finalMove.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Matto dato')
  await expect(page.locator('.selected-move')).not.toContainText('Eval n/d')
  await expect(page.locator('.engine-bar-score')).toHaveText(winner === 'Black' ? '-M0' : 'M0')
  await expect(page.locator('.engine-bar-fill')).toHaveAttribute('style', `height: ${barWidth};`)
  if (winner === 'Black') {
    await page.locator('.analysis-row-button').filter({ hasText: 'g4' }).click()
    const explanation = page.locator('.selected-move').getByRole('region', { name: 'Spiegazione scacchistica' })
    await expect(explanation).toContainText('Qh4#')
    await expect(explanation).toContainText('matto')
  }
})
}

test('missed opportunity renders the verified alternative and previous opponent move', async ({ page }) => {
  const game = new Chess()
  for (const san of ['e4', 'e5', 'a3', 'a6', 'f3']) game.move(san)
  const afterF3 = game.fen()
  await page.addInitScript(({ afterF3 }) => {
    window.Worker = class {
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go nodes')) {
          const score = this.fen === afterF3 ? 600 : 0
          const pv = this.fen.split(' ')[1] === 'b' ? 'b8c6 d2d4' : 'b1c3 g8f6'
          queueMicrotask(() => {
            this.onmessage?.({ data: `info depth 12 multipv 1 score cp ${score} pv ${pv}` })
            this.onmessage?.({ data: `bestmove ${pv.split(' ')[0]}` })
          })
        }
      }
      terminate() {}
    }
  }, { afterF3 })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill('1. e4 e5 2. a3 a6 3. f3 d6 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  const missedMove = page.getByRole('button', { name: '3... d6', exact: true })
  await expect(missedMove).toHaveAttribute('data-classification', 'missed')
  await missedMove.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText("Dopo f3, l'occasione era Nc6 d4.")
})

test('missed mate labels refresh in saved analysis offline without another engine search', async ({ page }) => {
  const game = new Chess()
  for (const san of ['f3', 'e5', 'g4']) game.move(san)
  const before = game.fen()
  await page.addInitScript(({ before }) => {
    window.workerCount = 0
    window.Worker = class {
      constructor() { window.workerCount++ }
      postMessage(command) {
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command.startsWith('position fen ')) this.fen = window.decodePositionCommand(command)
        if (command.startsWith('go nodes')) queueMicrotask(() => {
          const score = this.fen === before ? 'mate 1' : 'cp -1200'
          const pv = this.fen === before ? 'd8h4' : 'e2e4'
          this.onmessage?.({ data: `info depth 12 multipv 1 score ${score} pv ${pv}` })
          this.onmessage?.({ data: `bestmove ${pv}` })
        })
      }
      terminate() {}
    }
  }, { before })
  await page.goto(appUrl + '#partita')
  await openTools(page, 'Partita e analisi')
  await (await openPgnImport(page)).fill(`[SetUp "1"]\n[FEN "${before}"]\n\n2... Nc6 *`)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveAttribute('data-classification', 'missed')
  await page.locator('.analysis-row-button').click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Matto in 1 non mantenuto')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Salva partita e analisi' }).click()
  await expect(page.locator('.game-archive li')).toContainText('Analisi salvata: 1 mosse.')
  // Emulate a record saved by the old classifier, preserving all raw evidence.
  await page.evaluate(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open('chessprofessor-games', 1)
      request.onsuccess = () => resolve(request.result)
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('games', 'readwrite'), store = tx.objectStore('games')
      tx.oncomplete = resolve; tx.onabort = reject
      const request = store.getAll()
      request.onsuccess = () => {
        const record = request.result[0], entry = record.analysisEntries[0]
        entry.classification = entry.baseClassification
        entry.missedOpportunity = null
        store.put(record)
      }
    })
    db.close()
  })
  await page.reload()
  await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveAttribute('data-classification', 'missed')
  await page.locator('.analysis-row-button').click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Matto in 1 non mantenuto')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

for (const category of ['Grande', 'Geniale']) {
  test(`experimental ${category} shows evidence offline and toggles without engine searches`, async ({ page }) => {
    const initial = 'rnbq1rk1/ppp2ppp/3bpn2/3p4/3P4/2NBPN2/PPP2PPP/R1BQ1RK1 w - - 0 1'
    const sacrifice = category === 'Geniale', metadata = createAnalysisMetadata()
    const sequence = (fen, sans) => {
      const game = new Chess(fen)
      return sans.map(san => { const move = game.move(san); return `${move.from}${move.to}${move.promotion ?? ''}` })
    }
    const sans = sacrifice
      ? ['Bxh7+', 'Kxh7', 'Ng5+', 'Kg8', 'Qh5', 'Re8', 'Qxf7+', 'Kh8', 'Qxe8+', 'Nxe8', 'Nf7+', 'Kg8', 'Ng5', 'Nf6']
      : ['e4', 'dxe4', 'Nxe4']
    const pv = sequence(initial, sans), game = new Chess(initial), move = game.move(sans[0])
    const line = (multipv, evalCp, pv) => ({ multipv, evalCp, mate: null, depth: 15, pv })
    const best = sacrifice ? 100 : 0
    const roots = [line(1, best, pv), ...new Chess(initial).moves({ verbose: true })
      .filter(other => `${other.from}${other.to}` !== pv[0]).slice(0, 4)
      .map((other, index) => line(index + 2, sacrifice ? 50 : -400, [`${other.from}${other.to}`]))]
    const children = [line(1, -best, pv.slice(1))]
    if (sacrifice) children.push(line(2, -best, sequence(game.fen(), ['Nxh7', 'Kh1', 'Kh8'])))
    const entry = { ply: 1, moveNumber: 1, side: 'w', playedMove: move.san, playedUci: pv[0],
      moveHistorySan: [], fenBefore: initial, fenAfter: game.fen(), classification: 'best',
      bestEval: best, playedEval: best, bestMate: null, playedMate: null, isEngineBest: true,
      bestProbability: 1 / (1 + Math.exp(-best / 400)), playedProbability: 1 / (1 + Math.exp(-best / 400)),
      analysisMetadata: metadata, engine: { ...roots[0], lines: roots, analysisMetadata: metadata },
      playedEngine: { ...children[0], lines: children, analysisMetadata: metadata } }
    const pgn = `[SetUp "1"]\n[FEN "${initial}"]\n\n1. ${move.san} *`
    await page.addInitScript(() => {
      window.workerCount = 0
      window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
    })
    await page.goto(appUrl + '#partita')
    await page.evaluate(async ({ pgn, entry }) => {
      const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
      const archive = createGameArchive()
      await archive.save({ pgn, title: 'Prova categorie', analysisEntries: [entry] })
      await archive.close()
    }, { pgn, entry })
    await page.reload()
    await page.context().setOffline(true)
    await openTools(page, 'Partita e analisi')
    await page.locator('.game-archive summary').click()
    await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
    const row = page.locator('.analysis-row-button')
    await openDisclosure(page, '.analysis-display-options')
    const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
    await expect(toggle).toBeChecked()
    await expect(row).toHaveAttribute('data-classification', classificationKeys[category])
    await row.click()
    await openDisclosure(page, '.traceability')
    await expect(page.locator('.selected-move')).toContainText(sacrifice ? 'Sacrificio compensato' : 'Difesa decisiva')
    await toggle.uncheck()
    await expect(row).toHaveAttribute('data-classification', 'best')
    await toggle.check()
    await expect(row).toHaveAttribute('data-classification', classificationKeys[category])
    expect(await page.evaluate(() => window.workerCount)).toBe(0)
  })
}

for (const { id, ply, san, category } of [
  { id: 'personal-06', ply: 11, san: 'Nxe5', category: 'Geniale' },
  { id: 'personal-06', ply: 13, san: 'd4', category: 'Grande' },
  { id: 'personal-03', ply: 19, san: 'Nxd6+', category: 'Grande' },
  { id: 'personal-02', ply: 21, san: 'Bxf7', category: 'Grande' },
]) {
test(`real archived ${san} is reclassified ${category} by default offline from mixed-depth evidence`, async ({ page }) => {
  const cache = JSON.parse(readFileSync(new URL(`../fixtures/qa/analysis-cache-large-200k/2026-10-07T09-51-26-999Z/${id}.json`, import.meta.url)))
  const metadata = createAnalysisMetadata(), game = new Chess(cache.entries[0].fenBefore)
  const entries = cache.entries.slice(0, ply).map(e => {
    game.move(e.san)
    return classifyAnalysisEntries([{ ...e, playedMove: e.san, side: e.fenBefore.split(' ')[1],
      moveNumber: Math.ceil(e.ply / 2), isBookMove: false, analysisMetadata: metadata,
      ...moveEvaluationFields(e.engine, e.playedEngine, e.uci),
      engine: { ...e.engine, analysisMetadata: metadata },
      playedEngine: { ...e.playedEngine, analysisMetadata: metadata } }])[0]
  })
  expect(entries[ply - 1].classification).toBe('best')
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Sacrificio reale', analysisEntries: entries })
    await archive.close()
  }, { pgn: game.pgn(), entries })
  await page.reload()
  await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const row = page.getByRole('button', { name: `${Math.ceil(ply / 2)}. ${san}`, exact: true })
  await expect(row).toHaveAttribute('data-classification', classificationKeys[category])
  await row.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText(category === 'Geniale' ? 'Sacrificio compensato'
    : san === 'Bxf7' ? 'Recupera una posizione circa equilibrata' : 'Difesa decisiva')
  await openDisclosure(page, '.analysis-display-options')
  const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
  await toggle.uncheck()
  await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check()
  await expect(row).toHaveAttribute('data-classification', classificationKeys[category])
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})
}

test('ordinary nonchecking recapture migrates a v7 Grande archive offline without an engine', async ({ page }) => {
  const stored = JSON.parse(readFileSync(new URL('../../agent-output/new-references-200k-v1/game-185262315732.json', import.meta.url)))
  const pgn = readFileSync(new URL('../../Partite/Confermate/chesscom-185262315732/partita.pgn', import.meta.url), 'utf8')
  const entries = stored.entries.slice(0, 25)
  expect(entries[24].classification).toBe('great')
  entries[24].specialAssessment.version = 'counterfactual-v7'
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Ripresa ordinaria v7', analysisEntries: entries }); await archive.close()
  }, { pgn, entries })
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const row = page.getByRole('button', { name: '13. gxf3', exact: true })
  await expect(row).toHaveAttribute('data-classification', 'best')
  await row.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Ripresa materiale')
  await expect(page.locator('.selected-move')).not.toContainText('Difesa decisiva')
  await openDisclosure(page, '.analysis-display-options')
  const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
  await toggle.uncheck(); await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check(); await expect(row).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('unsupported Bf5 response migrates a v8 Grande archive offline without an engine', async ({ page }) => {
  const stored = JSON.parse(readFileSync(new URL('../../agent-output/new-references-200k-v1/game-184316820266.json', import.meta.url)))
  const pgn = readFileSync(new URL('../../Partite/Confermate/chesscom-184316820266/partita.pgn', import.meta.url), 'utf8')
  const entries = stored.entries.slice(0, 30)
  expect(entries[29].classification).toBe('great')
  entries[29].specialAssessment.version = 'counterfactual-v8'
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Alternativa equivalente v8', analysisEntries: entries }); await archive.close()
  }, { pgn, entries })
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const row = page.getByRole('button', { name: '15... Bf5', exact: true })
  await expect(row).toHaveAttribute('data-classification', 'best')
  // The current policy rejects the missing forcing event before comparing
  // alternatives. The legacy Grande must still migrate to numerical Best.
  await expect(row).not.toHaveAttribute('data-classification', 'great')
  await row.click()
  await expect(page.locator('.selected-move')).not.toContainText('Difesa decisiva')
  await openDisclosure(page, '.analysis-display-options')
  const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
  await toggle.uncheck(); await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check(); await expect(row).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('discovered attack realization migrates a v9 refined archive offline without an engine', async ({ page }) => {
  const stored = JSON.parse(readFileSync(new URL('../../agent-output/new-refinement-measurement-v1/game-185230271130-round-2.json', import.meta.url)))
  const pgn = readFileSync(new URL('../../Partite/Confermate/chesscom-185230271130/partita.pgn', import.meta.url), 'utf8')
  const entries = stored.entries
  expect(stored.view[26].classification).toBe('great')
  entries[26].specialAssessment.version = 'counterfactual-v9'
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Attacco scoperto v9', analysisEntries: entries }); await archive.close()
  }, { pgn, entries })
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true }).check()
  const row = page.getByRole('button', { name: '14. Qxf5', exact: true })
  await expect(row).toHaveAttribute('data-classification', 'best')
  await row.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Incasso di un precedente attacco scoperto')
  await expect(page.getByRole('button', { name: '13. Ne2', exact: true })).toHaveAttribute('data-classification', 'great')
  await openDisclosure(page, '.analysis-display-options')
  const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
  await toggle.uncheck(); await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check(); await expect(row).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('batch review migrates exact CP ties and preserves the deeper comparison offline', async ({ page }) => {
  const stored = JSON.parse(readFileSync(new URL('../../agent-output/new-refinement-measurement-v1/game-185262315732-round-2.json', import.meta.url)))
  const pgn = readFileSync(new URL('../../Partite/Confermate/chesscom-185262315732/partita.pgn', import.meta.url), 'utf8')
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Gruppo di correzioni', analysisEntries: entries }); await archive.close()
  }, { pgn, entries: stored.entries })
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const refined = page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true })
  await refined.check()
  const tie = page.getByRole('button', { name: '7... c6', exact: true })
  await expect(tie).toHaveAttribute('data-classification', 'best')
  await tie.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Valutazione pari alla prima scelta')
  const kept = page.getByRole('button', { name: '10. dxe5', exact: true })
  await expect(kept).toHaveAttribute('data-classification', 'good')
  await kept.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Confronto iniziale più profondo conservato')
  await refined.uncheck(); await expect(kept).toHaveAttribute('data-classification', 'good')
  await refined.check(); await expect(kept).toHaveAttribute('data-classification', 'good')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('batch review migrates a legacy equal-mate alternative offline', async ({ page }) => {
  const cohort = JSON.parse(readFileSync(new URL('../../agent-output/review-batch-v1/cohorts.json', import.meta.url)))
  const fixture = JSON.parse(readFileSync(new URL('../fixtures/qa/personal-02.json', import.meta.url)))
  const metadata = createAnalysisMetadata()
  // Simulate a current-profile archive with the old score layout; scores and
  // PVs are the captured evidence, and the historical fixture stays unchanged.
  const entries = cohort.cases.find(c => c.id === 'personal-02').entries.slice(0, 50).map(e => ({ ...e,
    analysisMetadata: metadata, engine: { ...e.engine, analysisMetadata: metadata, fen: e.fenBefore },
    playedEngine: { ...e.playedEngine, analysisMetadata: metadata, fen: e.fenAfter } }))
  expect(entries[49].classification).toBe('excellent')
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Parità di matto legacy', analysisEntries: entries }); await archive.close()
  }, { pgn: fixture.pgn, entries })
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const row = page.getByRole('button', { name: '25... Qf7', exact: true })
  await expect(row).toHaveAttribute('data-classification', 'best')
  await row.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Valutazione pari alla prima scelta')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('corroborated Bxf4 sacrifice refreshes a v5 archive offline without an engine', async ({ page }) => {
  const source = JSON.parse(readFileSync(new URL('../../agent-output/external-specials-probe-2026-10-09T14-03-37-245Z/results.json', import.meta.url)))
  const fixture = JSON.parse(readFileSync(new URL('../../agent-output/external-specials-v1/fixture.json', import.meta.url)))
  const metadata = createAnalysisMetadata()
  // Present a current-profile archive to exercise migration; raw scores and PVs
  // remain the collected evidence, and the source fixture is never modified.
  const entries = source.entries.map(e => ({ ...e, analysisMetadata: metadata,
    engine: { ...e.engine, analysisMetadata: metadata },
    playedEngine: { ...e.playedEngine, analysisMetadata: metadata } }))
  expect(entries[14].classification).toBe('best')
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Compensazione corroborata', analysisEntries: entries })
    await archive.close()
  }, { pgn: fixture.pgn, entries })
  await page.reload()
  await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const row = page.getByRole('button', { name: '8. Bxf4', exact: true })
  await expect(row).toHaveAttribute('data-classification', 'brilliant')
  await row.click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Compensazione confermata anche')
  await openDisclosure(page, '.analysis-display-options')
  const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
  await toggle.uncheck(); await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check(); await expect(row).toHaveAttribute('data-classification', 'brilliant')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

for (const mode of ['forced', 'book-snapshot', 'conflicting']) {
  test(`review reliability ${mode} migrates an archive offline without searches`, async ({ page }) => {
    const metadata = createAnalysisMetadata()
    const initial = mode === 'forced'
      ? 'r4k2/p4Q1p/R7/1p6/1P2b1P1/P1B4P/2P5/3R2K1 b - - 0 26' : new Chess().fen()
    const game = new Chess(initial), san = mode === 'forced' ? 'Kxf7' : 'e4'
    const move = game.move(san), fenAfter = game.fen()
    const roots = (mode === 'forced' ? ['f8f7'] : ['d2d4', 'c2c4', 'g1f3', 'b1c3', 'e2e4'])
      .map((uci, i) => ({ multipv: i + 1, depth: 10, evalCp: mode === 'forced' ? -925 : 100 - i * 50,
        mate: null, pv: [uci] }))
    const latest = roots.map((line, i) => ({ ...line, depth: i === 0 ? 11 : 10,
      evalCp: mode === 'forced' ? -925 : i === 0 ? 500 : line.evalCp }))
    const reply = game.moves({ verbose: true })[0]
    const child = { multipv: 1, depth: 12, evalCp: mode === 'forced' ? 925 : mode === 'conflicting' ? -900 : 100,
      mate: null, pv: [`${reply.from}${reply.to}${reply.promotion ?? ''}`] }
    const entry = { ply: 1, side: initial.split(' ')[1], moveNumber: Number(initial.split(' ')[5]),
      fenBefore: initial, fenAfter, playedMove: move.san, moveHistorySan: [],
      classification: mode === 'book-snapshot' ? 'book' : 'best', isBookMove: mode === 'book-snapshot',
      analysisMetadata: metadata,
      engine: { ...latest[0], fen: initial, lines: latest, specialLines: mode === 'conflicting' ? [] : roots, analysisMetadata: metadata },
      playedEngine: { ...child, fen: fenAfter, lines: [child], analysisMetadata: metadata } }
    await page.addInitScript(() => {
      window.workerCount = 0
      window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
    })
    await page.goto(appUrl + '#partita')
    await page.evaluate(async ({ pgn, entry }) => {
      const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
      const archive = createGameArchive()
      await archive.save({ pgn, title: 'Affidabilità confronto', analysisEntries: [entry] })
      await archive.close()
    }, { pgn: game.pgn(), entry })
    await page.reload()
    await page.context().setOffline(true)
    await openTools(page, 'Partita e analisi')
    await page.locator('.game-archive summary').click()
    await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
    const row = page.locator('.analysis-row-button')
    if (mode === 'forced') {
      await expect(row).toHaveAttribute('data-classification', 'forced')
      await row.click()
      await openDisclosure(page, '.traceability')
      await expect(page.locator('.selected-move')).toContainText('Unica mossa legale')
      await openDisclosure(page, '.analysis-display-options')
      await page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' }).uncheck()
      await expect(row).toHaveAttribute('data-classification', 'forced')
    } else if (mode === 'book-snapshot') {
      await row.click()
      await openDisclosure(page, '.traceability')
      await expect(page.locator('.selected-move')).toContainText('Libro · Valutazione: Errore')
      await openDisclosure(page, '.traceability')
      await expect(page.locator('.selected-move')).toContainText('Migliore: Eval 1.00')
      await expect(page.locator('.selected-move')).not.toContainText('analisi separate')
    } else {
      await row.click()
      await openDisclosure(page, '.traceability')
      await expect(page.locator('.selected-move')).toContainText('Valutazioni discordanti: classificazione provvisoria.')
    }
    expect(await page.evaluate(() => window.workerCount)).toBe(0)
  })
}

test('optional refinement compares and archives a complete game, reopening both profiles offline without searches', async ({ page }) => {
  const data = await openRefinementExample(page)
  const plan = buildRefinementPlan(data.entries)
  await openDisclosure(page, '.game-totals')
  const initial = await page.locator('.summary-table').innerText()
  await page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ }).click()
  await expect(page.getByText(/Approfondimento completato:/)).toBeVisible()
  expect(await page.evaluate(() => window.fastSearches)).toBe(0)
  expect(await page.evaluate(() => window.refinementSearches)).toBe(plan.positions.length)
  expect(await page.evaluate(() => window.sacrificeSearches)).toBeLessThanOrEqual(plan.extraSearches)
  const toggle = page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true })
  await expect(toggle).toBeChecked()
  await page.locator('.analysis-row-button').nth(plan.selectedPlies[0] - 1).click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Iniziale:')
  const searches = await page.evaluate(() => window.refinementSearches)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await toggle.uncheck()
  await expect(page.locator('.summary-table')).toHaveText(initial, { useInnerText: true })
  await toggle.check()
  expect(await page.evaluate(() => window.refinementSearches)).toBe(searches)
  await page.locator('.game-archive').getByRole('button', { name: 'Salva partita e analisi' }).click()
  const saved = await page.evaluate(async () => {
    const { createGameArchive, archiveAnalysisStatus } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const a = createGameArchive(), r = (await a.list())[0]; await a.close()
    return { status: archiveAnalysisStatus(r), initialNodes: r.analysisEntries.map(e => e.engine.analysisMetadata.budget.value),
      refined: r.analysisEntries.filter(e => e.refinement).length }
  })
  expect(saved.status).toBe('current')
  expect(new Set(saved.initialNodes)).toEqual(new Set([200000]))
  expect(saved.refined).toBeGreaterThan(0)
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(data.entries.length)
  await page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true }).check()
  await page.locator('.analysis-row-button').nth(plan.selectedPlies[0] - 1).click()
  await openDisclosure(page, '.traceability')
  await expect(page.locator('.selected-move')).toContainText('Iniziale:')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('explicit Grande verification skips Bc4 already resolved by the policy and reopens offline', async ({ page }) => {
  const stored = JSON.parse(readFileSync(new URL('../../agent-output/refinement-quality-priority-v2/priority-game-184316820266-round-2.json', import.meta.url)))
  const packet = JSON.parse(readFileSync(new URL('../../agent-output/grande-comparison-probe-v1/search-2.json', import.meta.url)))
  const data = { entries: reclassifyReviewedMoves(stored.entries),
    pgn: readFileSync(new URL('../../Partite/Confermate/chesscom-184316820266/partita.pgn', import.meta.url), 'utf8'),
    packets: { [packet.fen]: packet.rawLines } }
  await openRefinementExample(page, 5, data)
  const toggle = page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true })
  await toggle.check()
  const row = page.getByRole('button', { name: '11. Bc4', exact: true })
  await expect(row).toHaveAttribute('data-classification', 'best')
  const ordinary = page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ })
  const ordinaryBefore = await ordinary.innerText()
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button', { name: 'Verifica le Grandi', exact: true }).click()
  await expect(page.getByText('Nessuna Grande da verificare con i dati attuali.')).toBeVisible()
  await expect(row).toHaveAttribute('data-classification', 'best')
  await expect(page.getByRole('button', { name: '24... a6', exact: true })).toHaveAttribute('data-classification', 'excellent')
  await expect(page.getByRole('button', { name: '21. Qxe5', exact: true })).toHaveAttribute('data-classification', 'brilliant')
  expect(await page.evaluate(() => window.refinementSearches)).toBe(0)
  expect(await page.evaluate(() => window.fastSearches)).toBe(0)
  await expect(ordinary).toHaveText(ordinaryBefore)
  await toggle.uncheck(); await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check(); await expect(row).toHaveAttribute('data-classification', 'best')
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button', { name: 'Verifica le Grandi', exact: true }).click()
  await expect(page.getByText('Nessuna Grande da verificare con i dati attuali.')).toBeVisible()
  expect(await page.evaluate(() => window.refinementSearches)).toBe(0)
  await page.locator('.game-archive').getByRole('button', { name: 'Salva partita e analisi' }).click()
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true }).check()
  await expect(page.getByRole('button', { name: '11. Bc4', exact: true })).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('v20 separate recovery verification confirms Nxe4, preserves Qd3 and reopens offline', async ({ page }) => {
  const corpus = JSON.parse(readFileSync(new URL('../../agent-output/special-completion-v1/cohorts.json', import.meta.url)))
  const stored = corpus.cases.find(c => c.id === '185230271130' && c.cohort === 'refined')
  const collection = JSON.parse(readFileSync(new URL('../../agent-output/special-completion-evidence-v1/collection.json', import.meta.url)))
  const record = collection.records.find(r => r.fen === stored.entries[15].fenAfter)
  const packet = JSON.parse(readFileSync(new URL('../../' + record.path, import.meta.url)))
  const data = { entries: reclassifyReviewedMoves(stored.canonical), packets: { [packet.fen]: packet.rawLines },
    pgn: readFileSync(new URL('../../Partite/Confermate/chesscom-185230271130/partita.pgn', import.meta.url), 'utf8') }
  await openRefinementExample(page, 5, data)
  const toggle = page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true })
  await toggle.check()
  const nxe4 = page.getByRole('button', { name: '8... Nxe4', exact: true })
  const qd3 = page.getByRole('button', { name: '9. Qd3', exact: true })
  await expect(nxe4).toHaveAttribute('data-classification', 'best'); await expect(qd3).toHaveAttribute('data-classification', 'mistake')
  const ordinary = page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ })
  const ordinaryBefore = await ordinary.innerText()
  const fieldsBefore = await page.evaluate(async () => {
    const {createGameArchive} = await import('/ChessProfessor/src/lib/gameArchive.js')
    const {selectRefinementView} = await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const archive = createGameArchive(), record = (await archive.list())[0]; await archive.close()
    return selectRefinementView(record.analysisEntries,true).map(e => [e.bestEval,e.playedEval,e.bestMate,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct])
  })
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button', { name: 'Verifica le Grandi', exact: true }).click()
  await expect(page.getByText(/Approfondimento completato:/)).toBeVisible()
  await expect(nxe4).toHaveAttribute('data-classification', 'great'); await expect(qd3).toHaveAttribute('data-classification', 'mistake')
  await expect(ordinary).toHaveText(ordinaryBefore)
  expect(await page.evaluate(() => window.refinementSearches)).toBe(1)
  expect(await page.evaluate(() => window.fastSearches)).toBe(0)
  await toggle.uncheck(); await expect(nxe4).toHaveAttribute('data-classification', 'best')
  await toggle.check(); await expect(nxe4).toHaveAttribute('data-classification', 'great')
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button', { name: 'Verifica le Grandi', exact: true }).click()
  await expect(page.getByText('Nessuna Grande da verificare con i dati attuali.')).toBeVisible()
  expect(await page.evaluate(() => window.refinementSearches)).toBe(1)
  await page.locator('.game-archive').getByRole('button', { name: 'Salva partita e analisi' }).click()
  const fieldsAfter = await page.evaluate(async () => {
    const {createGameArchive} = await import('/ChessProfessor/src/lib/gameArchive.js')
    const {selectRefinementView} = await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const archive = createGameArchive(), record = (await archive.list())[0]; await archive.close()
    return selectRefinementView(record.analysisEntries,true).map(e => [e.bestEval,e.playedEval,e.bestMate,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct])
  })
  expect(fieldsAfter).toEqual(fieldsBefore)
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true }).check()
  await expect(page.getByRole('button', { name: '8... Nxe4', exact: true })).toHaveAttribute('data-classification', 'great')
  await expect(page.getByRole('button', { name: '9. Qd3', exact: true })).toHaveAttribute('data-classification', 'mistake')
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})

test('v21 sacrifice proofs confirm Rb3, preserve other specials and reopen offline', async ({ page }) => {
  test.setTimeout(240000)
  const corpus=JSON.parse(readFileSync(new URL('../../agent-output/special-completion-v1/cohorts.json',import.meta.url)))
  const stored=corpus.cases.find(c=>c.id==='game-1-chigorin-steinitz-1892')
  const cache=JSON.parse(readFileSync(new URL('../fixtures/qa/analysis-cache-large-200k/2026-10-07T09-51-26-999Z/game-1-chigorin-steinitz-1892.json',import.meta.url)))
  // Restore metadata from recorded conditions only; retain the original scores, PVs and incomplete iterations.
  expect([cache.engineVersion,cache.packageVersion,cache.searchLimit.value,cache.multiPv,cache.threads,cache.hashMb])
    .toEqual(['Stockfish 19 WASM','19.0.0',200000,5,1,16])
  const metadata=createAnalysisMetadata({nodes:cache.searchLimit.value,multiPv:cache.multiPv,actualEngineId:cache.engineVersion})
  const entries=reclassifyReviewedMoves(stored.entries.map(e=>({...e,analysisMetadata:metadata,
    engine:{...e.engine,fen:e.fenBefore,analysisMetadata:metadata},playedEngine:{...e.playedEngine,fen:e.fenAfter,analysisMetadata:metadata}})))
  const collection=JSON.parse(readFileSync(new URL('../../agent-output/all-sacrifice-proofs-v1/collection.json',import.meta.url))),packets={}
  for(const r of collection.records){const p=JSON.parse(readFileSync(new URL('../../'+r.path,import.meta.url)));packets[p.fen+(p.searchMoves?'|'+p.searchMoves[0]:'')]=p.rawLines}
  const plan=buildRefinementPlan(entries,{sacrificeOnly:true})
  expect(plan.queries).toHaveLength(8)
  const data={entries,pgn:cache.pgn,packets,proofConfirmationFens:plan.queries.filter(q=>!q.uci).map(q=>q.fen)}
  await openRefinementExample(page,5,data)
  const row=page.locator('.analysis-row-button').nth(52)
  await expect(row).toHaveAttribute('data-classification', 'excellent')
  const fieldsBefore=await page.evaluate(async()=>{
    const {createGameArchive}=await import('/ChessProfessor/src/lib/gameArchive.js')
    const {selectRefinementView}=await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const {reclassifyReviewedMoves}=await import('/ChessProfessor/src/lib/reviewMoves.js')
    const a=createGameArchive(),r=(await a.list())[0];await a.close()
    return selectRefinementView(reclassifyReviewedMoves(r.analysisEntries),true).map(e=>[e.bestEval,e.playedEval,e.bestMate,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct])
  })
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button',{name:'Verifica i sacrifici',exact:true}).click()
  await expect(page.getByText(/Approfondimento completato:/)).toBeVisible({timeout:120000})
  await expect(row).toHaveAttribute('data-classification', 'brilliant')
  for(const ply of [31,43,45])await expect(page.locator('.analysis-row-button').nth(ply-1)).toHaveAttribute('data-classification', 'great')
  await expect(page.locator('.analysis-row-button').nth(60)).toHaveAttribute('data-classification', 'brilliant')
  expect(await page.evaluate(()=>[window.refinementSearches,window.fastSearches,window.sacrificeSearches])).toEqual([0,0,8])
  const toggle=page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true})
  await toggle.uncheck();await expect(row).toHaveAttribute('data-classification', 'excellent')
  await toggle.check();await expect(row).toHaveAttribute('data-classification', 'brilliant')
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button',{name:'Verifica i sacrifici',exact:true}).click()
  await expect(page.getByText('Nessun sacrificio da verificare con i dati attuali.')).toBeVisible()
  expect(await page.evaluate(()=>window.sacrificeSearches)).toBe(8)
  await page.locator('.game-archive').getByRole('button',{name:'Salva partita e analisi'}).click()
  const fieldsAfter=await page.evaluate(async()=>{
    const {createGameArchive}=await import('/ChessProfessor/src/lib/gameArchive.js')
    const {selectRefinementView}=await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const {reclassifyReviewedMoves}=await import('/ChessProfessor/src/lib/reviewMoves.js')
    const a=createGameArchive(),r=(await a.list())[0];await a.close()
    return selectRefinementView(reclassifyReviewedMoves(r.analysisEntries),true).map(e=>[e.bestEval,e.playedEval,e.bestMate,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct])
  })
  expect(fieldsAfter).toEqual(fieldsBefore)
  await page.reload();await page.context().setOffline(true)
  await openTools(page,'Partita e analisi');await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button',{name:'Apri',exact:true}).click()
  await page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true}).check()
  await expect(page.locator('.analysis-row-button').nth(52)).toHaveAttribute('data-classification', 'brilliant')
  await expect(page.locator('.analysis-row-button').nth(30)).toHaveAttribute('data-classification', 'great')
  expect(await page.evaluate(()=>window.workerCount)).toBe(0)
})

test('v23 tactical certificates migrate three v22 archives offline without engine workers',async({page})=>{
  test.setTimeout(180000)
  const corpus=JSON.parse(readFileSync(new URL('../../agent-output/special-completion-v1/cohorts.json',import.meta.url)))
  const engines=new Map()
  for(const name of ['special-completion-evidence-v1','native-wdl-evidence-v1','native-alternative-evidence-v1']){
    const collection=JSON.parse(readFileSync(new URL(`../../agent-output/${name}/collection.json`,import.meta.url)))
    for(const r of collection.records){const p=JSON.parse(readFileSync(new URL('../../'+r.path,import.meta.url)));if(!engines.has(p.fen))engines.set(p.fen,p.engine)}
  }
  const scenarios=[['personal-05',27],['personal-06',31],['game-2-saintamant-staunton-1843',82]].map(([id,ply])=>{
    const entries=structuredClone(corpus.cases.find(c=>c.id===id&&c.cohort==='old').entries)
    for(const e of entries)if(e.specialAssessment)e.specialAssessment.version='counterfactual-v22'
    const e=entries[ply-1]
    e.refinement={...e.refinement,version:'optional-refinement-v1',nativeProof:{version:'native-winning-proof-v1',root:engines.get(e.fenBefore),child:engines.get(e.fenAfter),alternatives:[],attempts:[]}}
    const cache=JSON.parse(readFileSync(new URL(`../fixtures/qa/analysis-cache-large-200k/2026-10-07T09-51-26-999Z/${id}.json`,import.meta.url)))
    return{id,ply,entries,pgn:cache.pgn}
  })
  await page.addInitScript(()=>{window.workerCount=0;window.Worker=class{constructor(){window.workerCount++;throw Error('Unexpected engine search')}}})
  await page.goto(appUrl + '#partita')
  const ids=await page.evaluate(async scenarios=>{
    const {createGameArchive}=await import('/ChessProfessor/src/lib/gameArchive.js'),archive=createGameArchive(),ids=[]
    for(const s of scenarios){const {record}=await archive.save({pgn:s.pgn,title:s.id,analysisEntries:s.entries});ids.push({id:record.id,ply:s.ply})}
    await archive.close();return ids
  },scenarios)
  await page.reload()
  await page.evaluate(async()=>{
    window.tacticalArchive=await import('/ChessProfessor/src/lib/gameArchive.js')
    window.tacticalReview=await import('/ChessProfessor/src/lib/reviewMoves.js')
    window.tacticalRefinement=await import('/ChessProfessor/src/lib/analysisRefinement.js')
  })
  await page.context().setOffline(true)
  const results=await page.evaluate(async ids=>{
    const archive=window.tacticalArchive.createGameArchive(),results=[]
    const numeric=es=>JSON.stringify(es.map(e=>[e.bestEval,e.bestMate,e.playedEval,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct]))
    for(const s of ids){
      const r=await archive.get(s.id),initial=window.tacticalReview.reclassifyReviewedMoves(r.analysisEntries)
      const before=numeric(initial),engines=JSON.stringify(initial.map(e=>[e.engine,e.playedEngine]))
      await archive.save({pgn:r.pgn,analysisEntries:initial})
      const reopened=await archive.get(s.id),after=window.tacticalRefinement.selectRefinementView(window.tacticalReview.reclassifyReviewedMoves(reopened.analysisEntries),true)
      results.push({classification:after[s.ply-1].classification,version:after[s.ply-1].specialAssessment.version,reason:after[s.ply-1].specialAssessment.grande.reason,
        initial:initial[s.ply-1].classification,numbersUnchanged:numeric(after)===before,enginesUnchanged:JSON.stringify(after.map(e=>[e.engine,e.playedEngine]))===engines})
    }
    await archive.close();return{results,workers:window.workerCount}
  },ids)
  expect(results.workers).toBe(0)
  expect(results.results).toHaveLength(3)
  for(const r of results.results)expect(r).toEqual({classification:'great',version:'counterfactual-v24',reason:'verified-major-piece-tactic',initial:'best',numbersUnchanged:true,enginesUnchanged:true})
})

test('v24 axb4 verifies pair and alternatives, preserves scores, and reopens offline',async({page})=>{
  test.setTimeout(180000)
  const corpus=JSON.parse(readFileSync(new URL('../../agent-output/special-completion-v1/cohorts.json',import.meta.url)))
  const raw=structuredClone(corpus.cases.find(c=>c.id==='game-2-saintamant-staunton-1843').entries.slice(53,56))
  const game=new Chess(raw[0].fenBefore),metadata=createAnalysisMetadata({nodes:200000,multiPv:5,actualEngineId:'Stockfish 19 WASM'}),packets={}
  for(const e of raw)game.move(e.playedMove)
  const entries=reclassifyReviewedMoves(raw.map((e,i)=>({...e,ply:i+1,analysisMetadata:metadata,engine:{...e.engine,fen:e.fenBefore,analysisMetadata:metadata},playedEngine:{...e.playedEngine,fen:e.fenAfter,analysisMetadata:metadata}})))
  for(const area of ['special-completion-evidence-v1','native-wdl-evidence-v1','native-alternative-evidence-v1','native-edge-study-v1']){
    const collection=JSON.parse(readFileSync(new URL(`../../agent-output/${area}/collection.json`,import.meta.url)))
    for(const r of collection.records){const p=JSON.parse(readFileSync(new URL('../../'+r.path,import.meta.url)));packets[p.fen]=p.rawLines}
  }
  await openRefinementExample(page,5,{entries,pgn:game.pgn(),packets})
  const row=page.locator('.analysis-row-button').nth(2)
  const fields=()=>page.evaluate(async()=>{
    const {createGameArchive}=await import('/ChessProfessor/src/lib/gameArchive.js')
    const {reclassifyReviewedMoves}=await import('/ChessProfessor/src/lib/reviewMoves.js')
    const {selectRefinementView}=await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const archive=createGameArchive(),r=(await archive.list())[0];await archive.close()
    return selectRefinementView(reclassifyReviewedMoves(r.analysisEntries),true).map(e=>[e.bestEval,e.bestMate,e.playedEval,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct])
  })
  await expect(row).toHaveAttribute('data-classification', 'best')
  await openDisclosure(page, '.advanced-analysis')
  const before=await fields(),button=page.getByRole('button',{name:'Verifica le scelte decisive',exact:true})
  await button.click();await expect(page.getByText(/Approfondimento completato:/)).toBeVisible()
  await expect(row).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(()=>window.refinementSearches)).toBe(2)
  await button.click();await expect(row).toHaveAttribute('data-classification', 'great',{timeout:90000})
  expect(await page.evaluate(()=>window.refinementSearches)).toBe(6)
  const toggle=page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true})
  await toggle.uncheck();await expect(row).toHaveAttribute('data-classification', 'best')
  await toggle.check();await expect(row).toHaveAttribute('data-classification', 'great')
  await page.locator('.game-archive').getByRole('button',{name:'Salva partita e analisi'}).click()
  expect(await fields()).toEqual(before)
  await page.reload();await page.context().setOffline(true)
  await openTools(page,'Partita e analisi');await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button',{name:'Apri',exact:true}).click()
  const reopened=page.locator('.analysis-row-button').nth(2)
  await expect(reopened).toHaveAttribute('data-classification', 'best')
  await page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true}).check()
  await expect(reopened).toHaveAttribute('data-classification', 'great')
  expect(await page.evaluate(()=>window.workerCount)).toBe(0)
})

function decisiveExample(ready=false){
  const corpus=JSON.parse(readFileSync(new URL('../../agent-output/special-completion-v1/cohorts.json',import.meta.url)))
  const stored=corpus.cases.find(c=>c.id==='personal-01')
  const cache=JSON.parse(readFileSync(new URL('../fixtures/qa/analysis-cache-large-200k/2026-10-07T09-51-26-999Z/personal-01.json',import.meta.url)))
  expect([cache.engineVersion,cache.searchLimit.value,cache.multiPv,cache.threads,cache.hashMb]).toEqual(['Stockfish 19 WASM',200000,5,1,16])
  const metadata=createAnalysisMetadata({nodes:cache.searchLimit.value,multiPv:cache.multiPv,actualEngineId:cache.engineVersion}),engines=new Map(),packets={}
  for(const area of ['native-wdl-evidence-v1','native-alternative-evidence-v1']){
    const c=JSON.parse(readFileSync(new URL(`../../agent-output/${area}/collection.json`,import.meta.url)))
    for(const r of c.records){const p=JSON.parse(readFileSync(new URL('../../'+r.path,import.meta.url)));engines.set(p.fen,p.engine);packets[p.fen]=p.rawLines}
  }
  const raw=structuredClone(stored.entries).map(e=>({...e,analysisMetadata:metadata,engine:{...e.engine,fen:e.fenBefore,analysisMetadata:metadata},playedEngine:{...e.playedEngine,fen:e.fenAfter,analysisMetadata:metadata}}))
  if(ready){
    const e=raw[44],p=JSON.parse(readFileSync(new URL('../../agent-output/native-alternative-evidence-v1/protocol.json',import.meta.url)))
    e.refinement={version:'optional-refinement-v1',nativeProof:{version:'native-winning-proof-v1',root:engines.get(e.fenBefore),child:engines.get(e.fenAfter),alternatives:[],
      attempts:[{fen:e.fenBefore,engine:engines.get(e.fenBefore)},{fen:e.fenAfter,engine:engines.get(e.fenAfter)},...p.selected.filter(t=>t.game==='personal-01'&&t.ply===45).map(t=>({uci:t.uci,fen:t.fen,engine:engines.get(t.fen)}))]}}
  }
  return{entries:reclassifyReviewedMoves(raw),pgn:cache.pgn,packets}
}

test('v22 decisive verification checks every alternative and reopens Qxc7 offline without changing scores',async({page})=>{
  test.setTimeout(240000)
  await openRefinementExample(page,5,decisiveExample())
  const row=page.locator('.analysis-row-button').nth(44),control=page.locator('.analysis-row-button').nth(48)
  await expect(row).toHaveAttribute('data-classification', 'best');await expect(control).toHaveAttribute('data-classification', 'best')
  const fields=()=>page.evaluate(async()=>{
    const {createGameArchive}=await import('/ChessProfessor/src/lib/gameArchive.js')
    const {reclassifyReviewedMoves}=await import('/ChessProfessor/src/lib/reviewMoves.js')
    const {selectRefinementView}=await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const a=createGameArchive(),r=(await a.list())[0];await a.close()
    return selectRefinementView(reclassifyReviewedMoves(r.analysisEntries),true).map(e=>[e.bestEval,e.bestMate,e.playedEval,e.playedMate,e.bestProbability,e.playedProbability,e.dropPct])
  })
  await openDisclosure(page, '.advanced-analysis')
  const before=await fields(),button=page.getByRole('button',{name:'Verifica le scelte decisive',exact:true})
  await button.click();await expect(page.getByText(/Approfondimento completato:/)).toBeVisible()
  await expect(row).toHaveAttribute('data-classification', 'best');expect(await page.evaluate(()=>window.refinementSearches)).toBe(2)
  await button.click();await expect(row).toHaveAttribute('data-classification', 'great',{timeout:120000})
  await expect(control).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(()=>[window.refinementSearches,window.fastSearches,window.sacrificeSearches])).toEqual([6,0,0])
  const toggle=page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true})
  await toggle.uncheck();await expect(row).toHaveAttribute('data-classification', 'best');await toggle.check();await expect(row).toHaveAttribute('data-classification', 'great')
  await button.click();await expect(page.getByText('Nessuna nuova scelta decisiva da verificare con i dati attuali.')).toBeVisible()
  await page.locator('.game-archive').getByRole('button',{name:'Salva partita e analisi'}).click()
  expect(await fields()).toEqual(before)
  await page.reload();await page.context().setOffline(true)
  await openTools(page,'Partita e analisi');await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button',{name:'Apri',exact:true}).click()
  await page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true}).check()
  await expect(page.locator('.analysis-row-button').nth(44)).toHaveAttribute('data-classification', 'great')
  await expect(page.locator('.analysis-row-button').nth(48)).toHaveAttribute('data-classification', 'best')
  expect(await page.evaluate(()=>window.workerCount)).toBe(0)
})

test('v22 decisive verification reuses complete attempts offline with zero workers',async({page})=>{
  test.setTimeout(180000)
  await openRefinementExample(page,5,decisiveExample(true))
  await page.getByRole('checkbox',{name:'Mostra analisi approfondita',exact:true}).check()
  const row=page.locator('.analysis-row-button').nth(44)
  await expect(row).toHaveAttribute('data-classification', 'best')
  await page.context().setOffline(true)
  await openDisclosure(page, '.advanced-analysis')
  await page.getByRole('button',{name:'Verifica le scelte decisive',exact:true}).click()
  await expect(row).toHaveAttribute('data-classification', 'great',{timeout:120000})
  expect(await page.evaluate(()=>[window.workerCount,window.refinementSearches,window.fastSearches,window.sacrificeSearches])).toEqual([0,0,0,0])
})

test('v20 forced mating sacrifice migrates the historical stored evidence offline', async ({ page }) => {
  const corpus = JSON.parse(readFileSync(new URL('../../agent-output/special-completion-v1/cohorts.json', import.meta.url)))
  const entries = corpus.cases.find(c => c.id === 'game-1-chigorin-steinitz-1892').entries
  const pgn = readFileSync(new URL('../../Partite/Confermate/Storiche/game-1-chigorin-steinitz-1892/partita.pgn', import.meta.url), 'utf8')
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  const id = await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    const { record } = await archive.save({ pgn, title: 'Sacrificio storico', analysisEntries: entries })
    await archive.close()
    return record.id
  }, { pgn, entries })
  await page.reload()
  // Load the modules before disconnecting, while the persisted data survives reload.
  await page.evaluate(async () => {
    window.archiveModule = await import('/ChessProfessor/src/lib/gameArchive.js')
    window.reviewModule = await import('/ChessProfessor/src/lib/reviewMoves.js')
  })
  await page.context().setOffline(true)
  const result = await page.evaluate(async id => {
    const archive = window.archiveModule.createGameArchive(), record = await archive.get(id)
    const before = JSON.stringify(record.analysisEntries.map(e => [e.engine, e.playedEngine]))
    const updated = window.reviewModule.reclassifyReviewedMoves(record.analysisEntries)
    const { record: saved } = await archive.save({ pgn: record.pgn, analysisEntries: updated })
    const reopened = await archive.get(saved.id)
    await archive.close()
    return {
      classification: reopened.analysisEntries[60].classification,
      version: reopened.analysisEntries[60].specialAssessment.version,
      proof: reopened.analysisEntries[60].specialAssessment.brilliant.offers[0].forcedMatingAcceptance,
      rb3: reopened.analysisEntries[52].classification,
      qh5: reopened.analysisEntries[44].classification,
      re1: reopened.analysisEntries[42].classification,
      enginesUnchanged: before === JSON.stringify(reopened.analysisEntries.map(e => [e.engine, e.playedEngine])),
      workers: window.workerCount,
    }
  }, id)
  expect(result).toMatchObject({ classification: 'brilliant', version: 'counterfactual-v24', enginesUnchanged: true, workers: 0,
    proof: { legalReplies: 1, proofAgainstEveryDefense: false } })
  expect(result.rb3).toBe('excellent')
  expect(result.qh5).toBe('great')
  expect(result.re1).toBe('great')
})

test('optional refinement cancellation preserves initial scores and an import cannot publish an old game result', async ({ page }) => {
  await openRefinementExample(page, 1000)
  await openDisclosure(page, '.game-totals')
  const initial = await page.locator('.summary-table').innerText()
  await page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ }).click()
  await expect.poll(() => page.evaluate(() => window.refinementSearches)).toBe(1)
  await page.getByRole('button', { name: 'Interrompi approfondimento', exact: true }).click()
  await expect(page.getByText(/Approfondimento interrotto/)).toBeVisible()
  await expect(page.locator('.summary-table')).toHaveText(initial, { useInnerText: true })
  await page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ }).click()
  await expect.poll(() => page.evaluate(() => window.refinementSearches)).toBe(2)
  await (await openPgnImport(page)).fill('1. e4 e5 *')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.locator('.analysis-row-button')).toHaveCount(2)
  await expect(page.getByText(/Approfondimento completato:/)).toHaveCount(0)
  await expect(page.locator('.selected-move')).not.toContainText('Iniziale:')
})

for (const failure of ['failRefinement', 'failWorkerStartup']) {
test(`optional refinement ${failure} preserves the baseline and never retries on restart without a click`, async ({ page }) => {
  await openRefinementExample(page)
  await openDisclosure(page, '.game-totals')
  const initial = await page.locator('.summary-table').innerText()
  await page.evaluate(flag => { window[flag] = true }, failure)
  await page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ }).click()
  await expect(page.getByRole('button', { name: 'Riavvia motore', exact: true })).toBeVisible()
  await expect(page.locator('.summary-table')).toHaveText(initial, { useInnerText: true })
  await page.getByRole('button', { name: 'Riavvia motore', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ })).toBeEnabled()
  expect(await page.evaluate(() => window.refinementSearches)).toBe(failure === 'failRefinement' ? 1 : 0)
  expect(await page.evaluate(() => window.fastSearches)).toBe(0)
  await page.getByRole('button', { name: /^Approfondisci le mosse dubbie/ }).click()
  await expect(page.getByText(/Approfondimento completato:/)).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true })).toBeChecked()
})
}

for (const scenario of [
  { id: '185262315732', title: 'existing offer', index: 52, move: '27. Bxc4', before: 'brilliant', after: 'Migliore', refined: false },
  { id: '184316313800', title: 'coherent winning chance', index: 18, move: '10. Bf4', before: 'blunder', after: 'Mossa mancata', refined: true },
  { id: '185262315732', title: 'stored mating continuation', index: 56, move: '29. Bh6', before: 'mistake', after: 'Mossa mancata', refined: false },
  { id: '184316820266', title: 'verified independent prior', index: 14, move: '8. d5', before: 'blunder', after: 'Mossa mancata', refined: true },
  { id: '185262315732', title: 'aligned Be7 decision', index: 29, move: '15... Be7', before: 'great', after: 'Migliore', refined: false },
  { id: '185230271130', title: 'nonforcing Nd6 response', index: 17, move: '9... Nd6', before: 'great', after: 'Migliore', refined: false },
  { id: '185262315732', title: 'restored winning chance', index: 60, move: '31. Nf6+', before: 'missed', after: 'Errore grave', refined: false },
  { id: '184316820266', title: 'checking attacker capture', index: 33, move: '17... Rxd6', before: 'best', after: 'Grande', refined: false },
  { id: '185230271130', title: 'checking major fork', index: 38, move: '20. Qxf6+', before: 'best', after: 'Grande', refined: false },
  { id: '185262315732', title: 'deferred checking response', index: 36, move: '19. Re1+', before: 'great', after: 'Migliore', refined: false },
  { id: '184316820266', title: 'deferred material threat', index: 20, move: '11. Bc4', before: 'great', after: 'Migliore', refined: false },
  { id: '184316820266', title: 'check evasion does not create a mating attack', index: 61, move: '31... Kb6', before: 'best', after: 'Migliore', refined: false },
]) {
test(`v20 ${scenario.title} migrates a v11 archive offline without new searches`, async ({ page }) => {
  const stored = JSON.parse(readFileSync(new URL(`../../agent-output/refinement-quality-priority-v2/priority-game-${scenario.id}-round-2.json`, import.meta.url)))
  const pgn = readFileSync(new URL(`../../Partite/Confermate/chesscom-${scenario.id}/partita.pgn`, import.meta.url), 'utf8')
  expect(stored.view[scenario.index].classification).toBe(scenario.before)
  await page.addInitScript(() => {
    window.workerCount = 0
    window.Worker = class { constructor() { window.workerCount++; throw Error('Unexpected engine search') } }
  })
  await page.goto(appUrl + '#partita')
  await page.evaluate(async ({ pgn, entries }) => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    await archive.save({ pgn, title: 'Analisi precedente v11', analysisEntries: entries }); await archive.close()
  }, { pgn, entries: stored.entries })
  await page.reload(); await page.context().setOffline(true)
  await openTools(page, 'Partita e analisi')
  await page.locator('.game-archive summary').click()
  await page.locator('.game-archive').getByRole('button', { name: 'Apri', exact: true }).click()
  const row = page.getByRole('button', { name: scenario.move, exact: true })
  if (scenario.refined) {
    await expect(row).toHaveAttribute('data-classification', 'blunder')
    await page.getByRole('checkbox', { name: 'Mostra analisi approfondita', exact: true }).check()
  }
  await expect(row).toHaveAttribute('data-classification', classificationKeys[scenario.after])
  if (scenario.title === 'restored winning chance') {
    await expect(page.getByRole('button', { name: '31... Rxf6', exact: true })).toHaveAttribute('data-classification', 'missed')
  }
  if (!scenario.refined && scenario.after !== 'Grande') {
    await expect(row).not.toHaveAttribute('data-classification', 'brilliant')
    await expect(row).not.toHaveAttribute('data-classification', 'great')
    await openDisclosure(page, '.analysis-display-options')
    const toggle = page.getByRole('checkbox', { name: 'Mostra Grande e Geniale sperimentali' })
    await toggle.uncheck(); await expect(row).toHaveAttribute('data-classification', classificationKeys[scenario.after])
    await toggle.check(); await expect(row).not.toHaveAttribute('data-classification', 'brilliant')
  }
  await page.locator('.game-archive').getByRole('button', { name: 'Salva partita e analisi' }).click()
  const reopened = await page.evaluate(async index => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const { selectRefinementView } = await import('/ChessProfessor/src/lib/analysisRefinement.js')
    const archive = createGameArchive(), record = (await archive.list())[0]; await archive.close()
    const entry = selectRefinementView(record.analysisEntries, true)[index]
    return { classification: entry.classification, version: entry.specialAssessment.version }
  }, scenario.index)
  expect(reopened).toEqual({ classification: scenario.after === 'Mossa mancata' ? 'missed' : scenario.after === 'Errore grave' ? 'blunder' : scenario.after === 'Grande' ? 'great' : 'best', version: 'counterfactual-v24' })
  expect(await page.evaluate(() => window.workerCount)).toBe(0)
})
}
