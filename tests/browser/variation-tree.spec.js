import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { addPgnLine, parsePgnDocument } from '../../src/lib/pgnDocument.js'
import { indexPgnTree } from '../../src/lib/pgnTreeNavigation.js'
import { documentStructure, nestedPgn } from '../fixtures/pgn-rav.js'

const url = 'http://127.0.0.1:4173/ChessProfessor/'
const evidencePrefix = process.env.PGN_QA_PHASE ?? 'phase2b'
const original = '[Event "User variants"]\n[Result "0-1"]\n\n1. e4 {opening} e5 2. Nf3 Nc6 3. Bb5 a6 0-1 {original result comment}'
const board = page => page.locator('.board-stage')
const main = page => page.locator('.notation-mainline')
const mainButton = (page, ply) => main(page).locator(`:scope > tbody > tr > td > .move-button[data-ply="${ply}"]`)
const importPgn = async (page, pgn) => {
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByRole('textbox', { name: 'PGN da importare', exact: true }).fill(pgn)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Importa partita', exact: true })).not.toBeVisible()
}
const play = async (page, from, to) => {
  await board(page).locator(`[data-square="${from}"]`).click()
  await board(page).locator(`[data-square="${to}"]`).click()
}
const save = page => page.getByRole('button', { name: 'Salva variante', exact: true }).click()
const openTools = async page => {
  for (const selector of ['.tools-menu', '.tools-game', '.game-archive']) {
    const details = page.locator(selector)
    if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  }
}
const records = page => page.evaluate(async () => {
  const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
  const archive = createGameArchive()
  try { return await archive.list() } finally { await archive.close() }
})
const download = async (page, row) => {
  const pending = page.waitForEvent('download')
  await row.getByRole('button', { name: 'Esporta PGN', exact: true }).click()
  const file = await pending, chunks = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}
const selectNode = async (page, entry) => {
  // Open only the ancestors of this branch; nested content is rendered lazily.
  const parts = entry.path
  for (let i = 0; i < parts.length; i++) if (parts[i] > 0) {
    const details = page.locator(`details[data-line-id="branch:${parts.slice(0, i + 1).join('.')}"]`)
    if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  }
  await page.locator(`button[data-node-id="${entry.id}"]`).click()
}

test.beforeEach(async ({ page }) => {
  await page.route('https://explorer.lichess.ovh/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
})

for (const width of [1497, 390]) test(`create nested variants, deduplicate, navigate and persist ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto(url + '#partita'); await importPgn(page, original)
  const originalDocument = parsePgnDocument(original)
  await mainButton(page, 2).click()
  await play(page, 'f1', 'c4'); await play(page, 'g8', 'f6')
  await expect(page.getByRole('region', { name: 'Bozza variante' })).toBeVisible()
  await expect(page.locator('.move-navigation-position')).toHaveText('4 / 4')
  await expect(main(page).locator(':scope > tbody > tr > td > .move-button')).toHaveCount(6)
  await save(page)
  await expect(page.getByRole('region', { name: 'Bozza variante' })).toHaveCount(0)
  await expect(page.locator('.notation-branch')).toHaveCount(1)
  await expect(page.locator('.exploration-notice')).toContainText('Variante salvata')
  const outerBc4 = page.locator('.notation-branch .move-button').filter({ hasText: /^Bc4$/ })
  await outerBc4.click(); await play(page, 'f8', 'c5'); await save(page)
  await expect(page.locator('.notation-branch')).toHaveCount(2)
  const nestedFen = await board(page).getAttribute('data-fen')
  await expect(page.locator('.notation-branch .notation-branch .move-button')).toHaveText('Bc5')
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', originalDocument.baseFen)
  await board(page).focus()
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await expect(board(page)).toHaveAttribute('data-fen', nestedFen)
  await page.getByRole('button', { name: 'Indietro', exact: true }).click()
  await page.getByRole('button', { name: 'Avanti', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', nestedFen)
  // Replaying an existing saved move selects it; it must not create another draft.
  await outerBc4.click(); await play(page, 'g8', 'f6')
  await expect(page.getByRole('region', { name: 'Bozza variante' })).toHaveCount(0)
  await expect(page.locator('.notation-branch')).toHaveCount(2)
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', originalDocument.fens.at(-1))
  await mainButton(page, 1).click(); await play(page, 'c7', 'c5')
  // A temporary draft remains excluded from archive and can be resumed after switching.
  await mainButton(page, 6).click()
  await expect(page.getByRole('button', { name: 'Riprendi bozza', exact: true })).toBeVisible()
  await openTools(page)
  await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  const beforeDraftSaved = (await records(page))[0].pgnDocument
  expect([...indexPgnTree(beforeDraftSaved).nodes.values()].some(entry => entry.san === 'c5' && entry.ply === 2)).toBe(false)
  await page.getByRole('button', { name: 'Riprendi bozza', exact: true }).click(); await save(page)
  await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  const savedRecords = await records(page)
  const saved = savedRecords.find(record => [...indexPgnTree(record.pgnDocument).nodes.values()].some(entry => entry.san === 'c5' && entry.ply === 2))
  expect(saved).toBeTruthy()
  expect(saved.pgnDocument.moves).toEqual(originalDocument.moves)
  expect(saved.pgnDocument.headers).toEqual(originalDocument.headers)
  expect(saved.pgnDocument.result).toBe('0-1')
  expect(saved.pgn).toContain('{opening}')
  expect(saved.pgn).toContain('0-1 {original result comment}')
  await page.reload(); await openTools(page)
  // IDs identify the updated record even when two snapshots share the default title.
  const allRows = page.locator('.archive-list li')
  const latestIndex = (await records(page)).findIndex(record => record.id === saved.id)
  await allRows.nth(latestIndex).getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', originalDocument.fens.at(-1))
  const exported = await download(page, allRows.nth(latestIndex))
  expect(documentStructure(parsePgnDocument(exported))).toEqual(documentStructure(saved.pgnDocument))
  await importPgn(page, exported)
  const index = indexPgnTree(parsePgnDocument(exported))
  const nested = index.byHistory.get(JSON.stringify(['e4', 'e5', 'Bc4', 'Bc5']))
  await selectNode(page, nested)
  await expect(board(page)).toHaveAttribute('data-fen', nestedFen)
  await expect(page.locator('[aria-current="step"]')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: `docs/data/${evidencePrefix}-tree-${width}-20261104.png` })
  expect(errors).toEqual([])
  writeFileSync(`docs/data/${evidencePrefix}-tree-${width}-20261104.json`, JSON.stringify({ width, mainlineUnchanged: true,
    nestedFen, savedPgn: exported, roundtrip: true, draftExcludedUntilSaved: true, errors }, null, 2) + '\n')
})

test('imported nested RAV selection, collapse and branch engine guard', async ({ page }) => {
  await page.addInitScript(() => {
    window.branchCommands = []
    window.Worker = class {
      postMessage(command) {
        window.branchCommands.push(command)
        if (command === 'uci') queueMicrotask(() => this.onmessage?.({ data: 'uciok' }))
        if (command === 'isready') queueMicrotask(() => this.onmessage?.({ data: 'readyok' }))
        if (command === 'stop') queueMicrotask(() => this.onmessage?.({ data: 'bestmove (none)' }))
      }
      terminate() {}
    }
  })
  await page.goto(url + '#partita'); await importPgn(page, nestedPgn)
  await page.locator('.engine-workspace > summary').click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.branchCommands.filter(command => command.startsWith('go ')).length)).toBe(1)
  const index = indexPgnTree(parsePgnDocument(nestedPgn))
  const selected = index.byHistory.get(JSON.stringify(['d4', 'Nf6', 'c4']))
  await selectNode(page, selected)
  await expect(board(page)).toHaveAttribute('data-fen', selected.node.fenAfter)
  await expect.poll(() => page.evaluate(() => window.branchCommands.includes('stop'))).toBe(true)
  await page.waitForTimeout(250)
  expect(await page.evaluate(() => window.branchCommands.filter(command => command.startsWith('go ')).length)).toBe(1)
  await expect(page.locator('.selected-move')).toContainText('Variante salvata')
  await expect(page.locator('.move-classification-overlay')).toHaveCount(0)
  const parent = page.locator('details[data-line-id="branch:1"]')
  await parent.locator(':scope > summary').click()
  await expect(parent).not.toHaveAttribute('open', '')
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', selected.node.fenAfter)
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', index.mainline.fens.at(-1))
})

test('free game mainline, explicit draft discard, and continuation after original endpoint', async ({ page }) => {
  await page.goto(url + '#partita')
  await play(page, 'e2', 'e4'); await play(page, 'e7', 'e5')
  await expect(page.locator('.move-navigation-position')).toHaveText('2 / 2')
  await expect(page.getByRole('region', { name: 'Bozza variante' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await play(page, 'd2', 'd4')
  await page.getByRole('button', { name: 'Scarta bozza', exact: true }).click()
  await expect(page.locator('.move-navigation-position')).toHaveText('0 / 2')
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await play(page, 'g1', 'f3'); await save(page)
  await expect(page.locator('.notation-mainline > tbody > tr > td > .move-button')).toHaveCount(2)
  await openTools(page); await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  const stored = (await records(page))[0].pgnDocument
  expect(stored.moves).toEqual(['e4', 'e5'])
  expect(indexPgnTree(stored).byHistory.get(JSON.stringify(['e4', 'e5', 'Nf3']))).toBeTruthy()
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await play(page, 'e2', 'e4'); await play(page, 'e7', 'e5')
  await expect(page.locator('.move-navigation-position')).toHaveText('2 / 2')
  await expect(page.locator('.exploration-notice')).toHaveCount(0)
  const branch = indexPgnTree(stored).byHistory.get(JSON.stringify(['e4', 'e5', 'Nf3']))
  await selectNode(page, branch)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await play(page, 'e2', 'e4'); await play(page, 'e7', 'e5')
  await expect(page.locator('.move-navigation-position')).toHaveText('2 / 3')
  await expect(page.locator('.exploration-notice')).toContainText('Variante salvata')
})

test('derived 87-ply mainline and nested route retain P0 cached navigation', async ({ page }) => {
  const source = new Chess()
  source.loadPgn(readFileSync('Partite/Confermate/Storiche/game-2-saintamant-staunton-1843/partita.pgn', 'utf8'))
  const game = new Chess()
  for (const san of source.history().slice(0, 87)) game.move(san)
  const document = parsePgnDocument(game.pgn())
  const before = new Chess(document.fens[10])
  const alternate = before.moves().find(san => san !== document.moves[10])
  before.move(alternate)
  const reply = before.moves()[0]
  const withBranch = addPgnLine(document, Array(10).fill(0), [alternate, reply])
  const branchIndex = indexPgnTree(withBranch)
  const branch = branchIndex.byHistory.get(JSON.stringify([...document.moves.slice(0, 10), alternate, reply]))
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto(url + '#partita'); await importPgn(page, withBranch.sourcePgn)
  await selectNode(page, branch)
  const initialNodes = await page.locator('*').count()
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map(entry => entry.name).find(name => name.includes('chess__js.js'))
    if (!url) throw new Error('Modulo Chess non osservato: impossibile misurare i replay.')
    const { Chess } = await import(url)
    const original = Chess.prototype.move
    window.treeNavigationMetrics = { moveCalls: 0, frames: [], longTasks: [], original, Chess }
    Chess.prototype.move = function (...args) { window.treeNavigationMetrics.moveCalls++; return original.apply(this, args) }
    const measure = window.treeNavigationMetrics
    let previous = performance.now()
    const frame = now => { measure.frames.push(now - previous); previous = now; measure.raf = requestAnimationFrame(frame) }
    measure.raf = requestAnimationFrame(frame)
    measure.observer = new PerformanceObserver(list => measure.longTasks.push(...list.getEntries().map(entry => entry.duration)))
    measure.observer.observe({ type: 'longtask' })
  })
  for (let round = 0; round < 2; round++) {
    await board(page).focus()
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      for (let i = 0; i < 40; i++) await page.keyboard.down(key)
      await page.keyboard.up(key)
    }
    await expect(board(page)).toHaveAttribute('data-fen', branch.node.fenAfter)
  }
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await board(page).focus()
  for (const key of ['ArrowLeft', 'ArrowRight']) {
    for (let i = 0; i < 40; i++) await page.keyboard.down(key)
    await page.keyboard.up(key)
  }
  await expect(board(page)).toHaveAttribute('data-fen', document.fens.at(-1))
  const metrics = await page.evaluate(() => {
    const measure = window.treeNavigationMetrics
    cancelAnimationFrame(measure.raf); measure.observer.disconnect()
    measure.Chess.prototype.move = measure.original
    return { moveCalls: measure.moveCalls, frames: measure.frames.length,
      maxFrameGapMs: Math.max(0, ...measure.frames), maxLongTaskMs: Math.max(0, ...measure.longTasks) }
  })
  expect(metrics.moveCalls).toBe(0)
  expect(metrics.maxFrameGapMs).toBeLessThan(1500)
  expect(await page.locator('*').count()).toBeLessThanOrEqual(initialNodes + 20)
  expect(errors).toEqual([])
  writeFileSync(`docs/data/${evidencePrefix}-navigation-87-20261104.json`, JSON.stringify({ fixture: 'Derived 87-ply prefix, not original incident',
    trustedKeydowns: 240, mainlinePlies: 87, branchPlies: 12, metrics, errors }, null, 2) + '\n')
})
