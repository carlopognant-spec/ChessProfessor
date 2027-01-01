import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import { writeFileSync } from 'node:fs'
import { parsePgnDocument } from '../../src/lib/pgnDocument.js'
import { documentStructure, nestedPgn } from '../fixtures/pgn-rav.js'

const url = 'http://127.0.0.1:4173/ChessProfessor/'
const evidencePrefix = process.env.PGN_QA_PHASE ?? 'phase2a'
const dialog = page => page.getByRole('dialog', { name: 'Importa partita', exact: true })
const launch = page => page.getByRole('button', { name: 'Importa partita', exact: true })
const confirm = page => dialog(page).getByRole('button', { name: 'Importa PGN', exact: true }).click()
const openTools = async page => {
  for (const selector of ['.tools-menu', '.tools-game', '.game-archive']) {
    const details = page.locator(selector)
    if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  }
}
const downloadPgn = async (page, row) => {
  const promise = page.waitForEvent('download')
  await row.getByRole('button', { name: 'Esporta PGN', exact: true }).click()
  const download = await promise, chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

for (const width of [1497, 390]) test(`RAV modal text/file archive export reimport and invalid branch ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto(url + '#partita')
  const board = page.locator('.board-stage'), initial = await board.getAttribute('data-fen')
  await launch(page).click()
  await dialog(page).getByRole('textbox').fill(nestedPgn)
  await page.keyboard.press('Escape')
  await expect(board).toHaveAttribute('data-fen', initial)
  await launch(page).click(); await expect(dialog(page).getByRole('textbox')).toHaveValue(nestedPgn)
  await confirm(page)
  await expect(dialog(page)).not.toBeVisible()
  const document = parsePgnDocument(nestedPgn)
  await expect(board).toHaveAttribute('data-fen', document.fens.at(-1))
  await expect(page.locator('.move-button')).toHaveCount(6)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await expect(board).toHaveAttribute('data-fen', document.baseFen)
  await board.focus(); await page.keyboard.press('ArrowRight')
  await expect(board).toHaveAttribute('data-fen', document.fens[1])
  await page.getByRole('button', { name: 'Ultimo', exact: true }).click()
  await openTools(page)
  const archive = page.locator('.game-archive')
  await archive.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(1)
  const saved = await page.evaluate(async () => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const store = createGameArchive()
    try { return await store.list() } finally { await store.close() }
  })
  expect(documentStructure(saved[0].pgnDocument)).toEqual(documentStructure(document))
  await page.reload(); await openTools(page)
  const row = archive.locator('li')
  await row.getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(board).toHaveAttribute('data-fen', document.fens.at(-1))
  const exported = await downloadPgn(page, row)
  expect(documentStructure(parsePgnDocument(exported))).toEqual(documentStructure(document))
  await launch(page).click()
  await dialog(page).getByLabel('Carica file PGN').setInputFiles({ name: 'rav.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(exported) })
  await confirm(page)
  await expect(dialog(page)).not.toBeVisible()
  await expect(archive.locator('li')).toHaveCount(1)
  await expect(board).toHaveAttribute('data-fen', document.fens.at(-1))
  await launch(page).click()
  await dialog(page).getByRole('textbox').fill('1. e4 (1. e5) e5 *')
  await confirm(page)
  await expect(dialog(page).getByRole('alert')).toContainText('Mossa PGN non valida')
  await expect(board).toHaveAttribute('data-fen', document.fens.at(-1))
  await expect(archive.locator('li')).toHaveCount(1)
  await dialog(page).getByLabel('Carica file PGN').setInputFiles({ name: 'invalid.pgn', mimeType: 'text/plain', buffer: Buffer.from('1. e4 (1. e5) e5 *') })
  await confirm(page)
  await expect(dialog(page).getByRole('alert')).toContainText('Mossa PGN non valida')
  await expect(board).toHaveAttribute('data-fen', document.fens.at(-1))
  await dialog(page).getByRole('button', { name: 'Annulla', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
  writeFileSync(`docs/data/${evidencePrefix}-rav-${width}-20261104.json`, JSON.stringify({ width, mainlinePlies: document.moves.length,
    structuredRoundtrip: true, sourcePreserved: exported === nestedPgn, invalidBranchesRejected: true,
    savedTree: saved[0].pgnDocument, errors }, null, 2) + '\n')
})

test('old format archive opens in the UI and exports without requiring a migration', async ({ page }) => {
  await page.goto(url + '#partita')
  const game = new Chess(); game.loadPgn('1. d4 d5 2. c4 *')
  const pgn = game.pgn()
  await page.evaluate(async pgn => {
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('chessprofessor-games', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('games', { keyPath: 'id' })
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('games', 'readwrite')
        tx.objectStore('games').put({ id: 'legacy-record', schemaVersion: 1, pgn, title: 'Legacy game', players: { white: '?', black: '?' },
          date: '?', result: '*', importedAt: '2026-01-01', updatedAt: '2026-01-01' })
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => reject(tx.error)
      }
    })
  }, pgn)
  await page.reload(); await openTools(page)
  const row = page.locator('.archive-list li')
  await row.getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', game.fen())
  expect(documentStructure(parsePgnDocument(await downloadPgn(page, row)))).toEqual(documentStructure(parsePgnDocument(pgn)))
})

test('RAV import keeps real Stockfish analysis on the original mainline', async ({ page }) => {
  await page.route('https://explorer.lichess.ovh/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
  await page.addInitScript(() => {
    window.ravPositions = []
    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      postMessage(command, ...rest) {
        if (typeof command === 'string' && command.startsWith('position ')) window.ravPositions.push(command)
        return super.postMessage(command, ...rest)
      }
    }
  })
  await page.goto(url + '#partita'); await launch(page).click()
  await dialog(page).getByRole('textbox').fill(nestedPgn); await confirm(page)
  await page.locator('.engine-workspace > summary').click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.locator('.move-button[data-classification]')).toHaveCount(6, { timeout: 60000 })
  const commands = await page.evaluate(() => window.ravPositions), document = parsePgnDocument(nestedPgn)
  expect(commands.length).toBeGreaterThan(0)
  const analyzedFens = commands.map(command => {
    const [position, moves] = command.slice('position fen '.length).split(' moves ')
    const game = new Chess(position)
    for (const uci of moves?.split(' ') ?? []) game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    expect(document.fens).toContain(game.fen())
    return game.fen()
  })
  await openTools(page)
  const archive = page.locator('.game-archive')
  await archive.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(1)
  await expect(archive.locator('li')).toContainText('6 mosse')
  expect(documentStructure(parsePgnDocument(await downloadPgn(page, archive.locator('li'))))).toEqual(documentStructure(document))
  writeFileSync(`docs/data/${evidencePrefix}-rav-real-mainline-20261104.json`, JSON.stringify({ realEngine: true,
    mainlinePliesAnalyzed: 6, commands, analyzedFens, allPositionsOnMainline: true, ravPreserved: true }, null, 2) + '\n')
})
