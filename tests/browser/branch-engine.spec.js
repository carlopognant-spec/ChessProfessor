import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { parsePgnDocument, addPgnLine } from '../../src/lib/pgnDocument.js'
import { indexPgnTree } from '../../src/lib/pgnTreeNavigation.js'
import { decodePositionCommand } from '../../src/lib/analysisHistory.js'
import { documentStructure, nestedPgn } from '../fixtures/pgn-rav.js'

const url = 'http://127.0.0.1:4173/ChessProfessor/'
const board = page => page.locator('.board-stage')
const importPgn = async (page, pgn) => {
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByRole('textbox', { name: 'PGN da importare', exact: true }).fill(pgn)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Importa partita', exact: true })).not.toBeVisible()
}
const select = async (page, entry) => {
  for (let i = 0; i < entry.path.length; i++) if (entry.path[i] > 0) {
    const details = page.locator(`details[data-line-id="branch:${entry.path.slice(0, i + 1).join('.')}"]`)
    if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  }
  await page.locator(`button[data-node-id="${entry.id}"]`).click()
  await expect(board(page)).toHaveAttribute('data-fen', entry.node.fenAfter)
}
const goCount = page => page.evaluate(() => window.branchEngine.commands.filter(row => row.command.startsWith('go ')).length)
const request = page => page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
const waitEvaluation = async (page, fen, branch = true) => {
  await expect(page.locator('.engine-eval-label')).toHaveAttribute('data-fen', fen, { timeout: 60000 })
  await expect(page.locator('.engine-bar')).toHaveAttribute('data-fen', fen)
  await expect(page.locator('.engine-lines')).toHaveAttribute('data-fen', fen)
  await expect(page.locator('.engine-lines li')).toHaveCount(5)
  if (branch) expect(await page.locator('.engine-lines').getAttribute('data-position-key')).toBe(await board(page).getAttribute('data-position-key'))
  await expect(page.getByRole('button', { name: 'Interrompi analisi', exact: true })).toHaveCount(0)
}
const tools = async page => {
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
const play = async (page, from, to) => {
  await board(page).locator(`[data-square="${from}"]`).click()
  await board(page).locator(`[data-square="${to}"]`).click()
}

test.beforeEach(async ({ page }) => {
  await page.route('https://explorer.lichess.ovh/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
  await page.addInitScript(() => {
    const NativeWorker = window.Worker
    const metrics = window.branchEngine = { workers: [], commands: [], mismatches: [] }
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options)
        this.isStockfish = String(url).includes('stockfish-19.0.0-single.js')
        if (this.isStockfish) metrics.workers.push(String(url))
      }
      postMessage(command, ...rest) {
        if (this.isStockfish && typeof command === 'string') metrics.commands.push({ command, at: performance.now() })
        return super.postMessage(command, ...rest)
      }
    }
    const sample = () => {
      const board = document.querySelector('.board-stage'), fen = board?.dataset.fen, key = board?.dataset.positionKey
      for (const selector of ['.engine-eval-label', '.engine-bar', '.engine-lines']) {
        const element = document.querySelector(selector)
        if (element?.dataset.fen && element.dataset.fen !== fen) metrics.mismatches.push({ selector, fen, shown: element.dataset.fen })
        if (element?.dataset.positionKey && element.dataset.positionKey !== key) metrics.mismatches.push({ selector, key, shown: element.dataset.positionKey })
      }
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
})

test('real engine mainline, imported variant, nested variant, cache and PGN integrity', async ({ page }) => {
  await page.goto(url + '#partita'); await importPgn(page, nestedPgn)
  const document = parsePgnDocument(nestedPgn), index = indexPgnTree(document)
  await page.locator('.engine-workspace > summary').click(); await request(page)
  await expect(page.locator('.notation-mainline > tbody > tr > td > .move-button[data-classification]')).toHaveCount(6, { timeout: 60000 })
  await waitEvaluation(page, document.fens.at(-1), false)
  await tools(page); await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  await expect(page.locator('.archive-list li')).toHaveCount(1)
  const originalRecord = (await records(page))[0]
  const imported = index.byHistory.get(JSON.stringify(['d4', 'd5', 'c4']))
  const nested = index.byHistory.get(JSON.stringify(['d4', 'Nf6', 'c4']))
  const beforeBranch = await goCount(page)
  await select(page, imported)
  await expect(page.locator('.engine-eval-label')).not.toHaveAttribute('data-fen')
  await expect(page.getByRole('button', { name: 'Ripassa i miei errori', exact: true })).toBeDisabled()
  expect(await goCount(page)).toBe(beforeBranch)
  await request(page); await waitEvaluation(page, imported.node.fenAfter)
  expect(await goCount(page)).toBe(beforeBranch + 1)
  const importedCount = await goCount(page)
  await select(page, nested); await request(page); await waitEvaluation(page, nested.node.fenAfter)
  expect(await goCount(page)).toBe(importedCount + 1)
  await expect(page.locator('.selected-move')).toContainText('nessuna classificazione')
  await expect(page.locator('.move-classification-overlay')).toHaveCount(0)
  await select(page, imported); await request(page); await waitEvaluation(page, imported.node.fenAfter)
  expect(await goCount(page)).toBe(importedCount + 1)
  await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  const afterRecord = (await records(page))[0]
  expect(afterRecord.pgn).toBe(originalRecord.pgn)
  // Existing archive saves can add classificationOrigin audit provenance on resave.
  const withoutOrigin = entries => entries.map(({ classificationOrigin: _origin, ...entry }) => entry)
  expect(withoutOrigin(afterRecord.analysisEntries)).toEqual(withoutOrigin(originalRecord.analysisEntries))
  expect(documentStructure(afterRecord.pgnDocument)).toEqual(documentStructure(originalRecord.pgnDocument))
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await waitEvaluation(page, document.fens.at(-1), false)
  await expect(page.getByRole('button', { name: 'Ripassa i miei errori', exact: true })).toBeEnabled()
  const evidence = await page.evaluate(() => window.branchEngine)
  expect(evidence.workers).toHaveLength(1); expect(evidence.mismatches).toEqual([])
  const searched = evidence.commands.filter(row => row.command.startsWith('position ')).map(row => decodePositionCommand(row.command))
  expect(searched).toContain(imported.node.fenAfter); expect(searched).toContain(nested.node.fenAfter)
  // A compatible archived mainline packet can evaluate a shared branch prefix
  // without downloading/initializing another engine after reopening the page.
  await page.reload(); await tools(page)
  await page.locator('.archive-list li').getByRole('button', { name: 'Apri', exact: true }).click()
  await select(page, imported)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await page.locator('.engine-workspace > summary').click()
  await request(page); await waitEvaluation(page, document.baseFen)
  expect(await page.evaluate(() => window.branchEngine.workers.length)).toBe(0)
  writeFileSync('docs/data/phase2c-real-imported-20261104.json', JSON.stringify({ mainlinePlies: 6, cacheReused: true,
    archivedPrefixReusedWithoutEngine: true, pgnUnchanged: true, importedFen: imported.node.fenAfter, nestedFen: nested.node.fenAfter, searched, ...evidence }, null, 2) + '\n')
})

for (const width of [1497, 390]) test(`real engine user-created variant and clean navigation ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  await page.goto(url + '#partita'); await importPgn(page, '1. e4 e5 2. Nf3 Nc6 *')
  await page.locator('.notation-mainline > tbody > tr > td > .move-button[data-ply="2"]').click()
  await play(page, 'f1', 'c4'); await play(page, 'g8', 'f6')
  await page.locator('.engine-workspace > summary').click()
  await expect(page.getByRole('button', { name: 'Avvia analisi', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Salva variante', exact: true }).click()
  const fen = await board(page).getAttribute('data-fen')
  await request(page); await waitEvaluation(page, fen)
  await expect(page.locator('.notation-mainline .move-button[data-classification]')).toHaveCount(0)
  await expect(page.locator('.engine-arrow-overlay')).toHaveAttribute('data-fen', fen)
  const score = await page.locator('.engine-lines strong').first().textContent()
  if (score.startsWith('Eval ')) expect(Number(score.slice(5)).toFixed(1)).toBe(await page.locator('.engine-bar-score').textContent())
  const count = await goCount(page)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(page.locator('.engine-eval-label')).not.toHaveAttribute('data-fen')
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await request(page); await waitEvaluation(page, fen)
  expect(await goCount(page)).toBe(count)
  await tools(page); await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  await expect(page.locator('.archive-list li')).toHaveCount(1)
  const saved = (await records(page))[0]
  expect(saved.pgnDocument.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6'])
  expect(saved.analysisEntries ?? []).toEqual([])
  expect(indexPgnTree(saved.pgnDocument).byHistory.get(JSON.stringify(['e4', 'e5', 'Bc4', 'Nf6']))).toBeTruthy()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.locator('.engine-controls').screenshot({ path: `docs/data/phase2c-created-${width}-20261104.png` })
  const evidence = await page.evaluate(() => window.branchEngine)
  expect(evidence.workers).toHaveLength(1); expect(evidence.mismatches).toEqual([])
  writeFileSync(`docs/data/phase2c-created-${width}-20261104.json`, JSON.stringify({ fen, cacheReused: true, ...evidence }, null, 2) + '\n')
})

test('real engine pause, resume and rapid switch between same-FEN branches with different histories', async ({ page }) => {
  const pgn = '1. Nf3 (1. Nc3 Nc6 2. Nf3 Nf6) (1. Nf3 Nc6 2. Nc3 Nf6) Nf6 2. Nc3 Nc6 *'
  const document = parsePgnDocument(pgn), index = indexPgnTree(document)
  const a = index.byHistory.get(JSON.stringify(['Nc3', 'Nc6', 'Nf3', 'Nf6']))
  const b = index.byHistory.get(JSON.stringify(['Nf3', 'Nc6', 'Nc3', 'Nf6']))
  expect(a.node.fenAfter).toBe(b.node.fenAfter)
  await page.goto(url + '#partita'); await importPgn(page, pgn)
  await page.locator('.engine-workspace > summary').click()
  await select(page, a); await request(page)
  await page.waitForFunction(() => window.branchEngine.commands.some(row => row.command.startsWith('go ')), null, { polling: 10 })
  await page.getByRole('button', { name: 'Interrompi analisi', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Riprendi analisi', exact: true })).toBeVisible()
  const pausedCount = await goCount(page)
  expect((await page.evaluate(() => window.branchEngine.commands)).some(row => row.command === 'stop')).toBe(true)
  await page.waitForTimeout(150)
  expect(await goCount(page)).toBe(pausedCount)
  await page.getByRole('button', { name: 'Riprendi analisi', exact: true }).click()
  await waitEvaluation(page, a.node.fenAfter)
  expect(await goCount(page)).toBe(pausedCount + 1)
  await select(page, b)
  await expect(page.locator('.engine-eval-label')).not.toHaveAttribute('data-fen')
  const before = await goCount(page)
  await request(page)
  await page.waitForFunction(count => window.branchEngine.commands.filter(row => row.command.startsWith('go ')).length > count, before, { polling: 10 })
  // A has the same FEN but another history and another selected node identity.
  await select(page, a)
  await expect(page.locator('.engine-eval-label')).not.toHaveAttribute('data-fen')
  await page.waitForTimeout(250)
  expect(await goCount(page)).toBe(before + 1)
  await request(page); await waitEvaluation(page, a.node.fenAfter)
  expect(await goCount(page)).toBe(before + 1)
  await select(page, b); await request(page); await waitEvaluation(page, b.node.fenAfter)
  expect(await goCount(page)).toBe(before + 2)
  await expect(page.locator('.move-button[data-classification]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', document.fens.at(-1))
  await expect(page.locator('.engine-lines')).toHaveCount(0)
  const evidence = await page.evaluate(() => window.branchEngine)
  expect(evidence.workers).toHaveLength(1); expect(evidence.mismatches).toEqual([])
  const commands = evidence.commands.filter(row => row.command.startsWith('position ')).map(row => row.command)
  expect(commands.some(command => command.endsWith('moves b1c3 b8c6 g1f3 g8f6'))).toBe(true)
  expect(commands.some(command => command.endsWith('moves g1f3 b8c6 b1c3 g8f6'))).toBe(true)
  writeFileSync('docs/data/phase2c-real-cancellation-20261104.json', JSON.stringify({ sameFen: a.node.fenAfter,
    differentHistories: true, pausedCount, stalePacketsIgnored: true, ...evidence }, null, 2) + '\n')
})

test('real engine cancellation during fast navigation of a derived 87-ply game', async ({ page }) => {
  const source = new Chess()
  source.loadPgn(readFileSync('Partite/Confermate/Storiche/game-2-saintamant-staunton-1843/partita.pgn', 'utf8'))
  const game = new Chess()
  for (const san of source.history().slice(0, 87)) game.move(san)
  const original = parsePgnDocument(game.pgn())
  const before = new Chess(original.fens[80])
  const alternate = before.moves().find(san => san !== original.moves[80]); before.move(alternate)
  const reply = before.moves()[0]
  const document = addPgnLine(original, Array(80).fill(0), [alternate, reply])
  const entry = indexPgnTree(document).byHistory.get(JSON.stringify([...original.moves.slice(0, 80), alternate, reply]))
  await page.goto(url + '#partita'); await importPgn(page, document.sourcePgn)
  await page.locator('.engine-workspace > summary').click()
  await select(page, entry); await request(page)
  await page.waitForFunction(() => window.branchEngine.commands.some(row => row.command.startsWith('go ')), null, { polling: 10 })
  await board(page).focus()
  await page.evaluate(() => {
    const data = window.navMetrics = { gaps: [], longTasks: [] }
    let previous = performance.now()
    const frame = now => { data.gaps.push(now - previous); previous = now; data.raf = requestAnimationFrame(frame) }
    data.raf = requestAnimationFrame(frame)
    data.observer = new PerformanceObserver(list => data.longTasks.push(...list.getEntries().map(entry => entry.duration)))
    data.observer.observe({ type: 'longtask' })
  })
  const count = await goCount(page)
  for (let round = 0; round < 2; round++) for (const key of ['ArrowLeft', 'ArrowRight']) {
    for (let i = 0; i < 40; i++) await page.keyboard.down(key)
    await page.keyboard.up(key)
  }
  await expect(board(page)).toHaveAttribute('data-fen', entry.node.fenAfter)
  await expect(page.locator('.engine-lines')).toHaveCount(0)
  expect(await goCount(page)).toBe(count)
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await expect(board(page)).toHaveAttribute('data-fen', original.fens.at(-1))
  const metrics = await page.evaluate(() => {
    const data = window.navMetrics
    cancelAnimationFrame(data.raf); data.observer.disconnect()
    return { maxFrameGapMs: Math.max(0, ...data.gaps), maxLongTaskMs: Math.max(0, ...data.longTasks), frames: data.gaps.length }
  })
  expect(metrics.maxFrameGapMs).toBeLessThan(1500)
  const evidence = await page.evaluate(() => window.branchEngine)
  expect(evidence.workers).toHaveLength(1); expect(evidence.mismatches).toEqual([])
  expect(evidence.commands.some(row => row.command === 'stop')).toBe(true)
  writeFileSync('docs/data/phase2c-real-navigation-87-20261104.json', JSON.stringify({ fixture: 'Derived 87-ply prefix, not original incident',
    trustedKeydowns: 160, metrics, noAutomaticSearchesDuringNavigation: true, ...evidence }, null, 2) + '\n')
})
