import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { parsePgnDocument } from '../../src/lib/pgnDocument.js'
import { documentStructure } from '../fixtures/pgn-rav.js'

test('preserves imported RAV while temporary exploration leaves the original document intact', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const original = '[Event "Nested RAV audit"]\n[White "Main"]\n[Black "Line"]\n[Result "*"]\n\n1. e4 {main e4} (1. d4 d5 (1... Nf6 2. c4) 2. c4) e5 2. Nf3 (2. Bc4 Bc5 (2... Nf6)) Nc6 3. Bb5 a6 *'
  const mainline = new Chess(); mainline.loadPgn(original)
  await page.goto('http://127.0.0.1:4173/ChessProfessor/#partita')
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Importa partita', exact: true })
  await modal.getByRole('textbox').fill(original)
  await modal.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  const board = page.locator('.board-stage')
  await expect(board).toHaveAttribute('data-fen', mainline.fen())
  await expect(page.locator('.move-button')).toHaveCount(6)
  await page.locator('.move-button[data-ply="2"]').click()
  const play = async (from, to) => {
    await board.locator(`[data-square="${from}"]`).click()
    await board.locator(`[data-square="${to}"]`).click()
  }
  await play('f1', 'e2'); await play('g8', 'f6')
  await expect(page.locator('.move-navigation-position')).toHaveText('4 / 4')
  const firstBranch = await board.getAttribute('data-fen')
  await page.getByRole('button', { name: 'Bozza 2. Be2', exact: true }).click()
  await play('f8', 'c5')
  const secondBranch = await board.getAttribute('data-fen')
  expect(firstBranch).not.toBe(secondBranch)
  await expect(page.locator('.notation-draft .draft-moves button')).toHaveCount(2)
  await expect(page.locator('.notation-draft')).toContainText('Bc5')
  await expect(page.locator('.notation-draft')).not.toContainText('Nf6')
  for (const selector of ['.tools-menu', '.tools-game', '.game-archive']) await page.locator(`${selector} > summary`).click()
  const archive = page.locator('.game-archive')
  await archive.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  await expect(archive.locator('li')).toHaveCount(1)
  const downloadPromise = page.waitForEvent('download')
  await archive.getByRole('button', { name: 'Esporta PGN', exact: true }).click()
  const download = await downloadPromise, chunks = []
  for await (const chunk of await download.createReadStream()) chunks.push(chunk)
  const exported = Buffer.concat(chunks).toString('utf8')
  expect(documentStructure(parsePgnDocument(exported))).toEqual(documentStructure(parsePgnDocument(original)))
  expect(exported).toContain('{main e4}')
  await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
  await expect(board).toHaveAttribute('data-fen', mainline.fen())
  await expect(page.locator('.move-button')).toHaveCount(6)
  await page.reload()
  for (const selector of ['.tools-menu', '.tools-game', '.game-archive']) await page.locator(`${selector} > summary`).click()
  await archive.getByRole('button', { name: 'Apri', exact: true }).click()
  await expect(board).toHaveAttribute('data-fen', mainline.fen())
  await expect(page.locator('.move-button')).toHaveCount(6)
  expect(errors).toEqual([])
  writeFileSync('docs/data/phase2b-rav-exploration-20261104.json', JSON.stringify({
    baseHead: '808c0aa2a924af52322b1feb48788b0f8fa125e6', original, exported,
    firstBranch, secondBranch, restoredFen: mainline.fen(),
    observed: { activeLineNavigation: true, temporaryNestedDeviation: true, siblingBranchRetained: false,
      originalMainlinePreserved: true, exploredBranchSaved: false, importedRavRetained: true,
      mainlineCommentRetained: true, reopenedMainlinePlies: 6 }, errors,
    note: 'Phase 2B: an unsaved draft replaces only its own temporary continuation. Existing RAV and mainline remain intact until explicitly adding the draft.'
  }, null, 2) + '\n')
})

test('derived 87-ply game restores the original mainline after repeated exploration', async ({ page }) => {
  const source = new Chess()
  source.loadPgn(readFileSync('Partite/Confermate/Storiche/game-2-saintamant-staunton-1843/partita.pgn', 'utf8'))
  const game = new Chess()
  for (const san of source.history().slice(0, 87)) game.move(san)
  game.setHeader('Result', '*')
  await page.goto('http://127.0.0.1:4173/ChessProfessor/#partita')
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByRole('textbox', { name: 'PGN da importare', exact: true }).fill(game.pgn())
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  const board = page.locator('.board-stage'), rounds = []
  for (let i = 0; i < 2; i++) {
    const move = game.moves({ verbose: true })[i], branch = new Chess(game.fen())
    branch.move(move)
    await board.locator(`[data-square="${move.from}"]`).click()
    await board.locator(`[data-square="${move.to}"]`).click()
    await expect(board).toHaveAttribute('data-fen', branch.fen())
    await board.focus()
    for (let j = 0; j < 6; j++) await page.keyboard.press('ArrowLeft')
    for (let j = 0; j < 6; j++) await page.keyboard.press('ArrowRight')
    await expect(board).toHaveAttribute('data-fen', branch.fen())
    await page.getByRole('button', { name: 'Torna alla partita', exact: true }).click()
    await expect(board).toHaveAttribute('data-fen', game.fen())
    await expect(page.locator('.move-button')).toHaveCount(87)
    await expect(page.locator('.exploration-notice')).toHaveCount(0)
    rounds.push({ branchFen: branch.fen(), restoredFen: await board.getAttribute('data-fen'), plies: 87 })
  }
  writeFileSync('docs/data/phase2b-long-mainline-return-20261104.json', JSON.stringify({ fixtureKind: 'Derived 87-ply prefix, not original incident', rounds }, null, 2) + '\n')
})
