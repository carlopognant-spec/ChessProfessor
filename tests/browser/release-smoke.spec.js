import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'

const appUrl = process.env.CHESSPROFESSOR_RELEASE_URL || 'http://127.0.0.1:4175/ChessProfessor/'

test('the published site has no chat and never contacts AI providers', async ({ page }) => {
  let calls = 0
  await page.route(/api\.groq\.com|generativelanguage\.googleapis\.com/, route => { calls++; return route.abort() })
  await page.goto(appUrl + '#partita')
  await expect(page.getByRole('heading', { name: 'Analisi partita' })).toBeVisible()
  await expect(page.locator('.tools-menu, .chat-panel, .traceability')).toHaveCount(0)
  expect(calls).toBe(0)
})

test('the published site analyzes, explains, keeps and practices a real Stockfish mistake', async ({ page, context }) => {
  const board = new Chess('7k/8/5KQ1/8/8/8/8/8 w - - 0 1')
  board.move('Qh7+')
  const originalFen = board.fen()
  await page.goto(appUrl + '#partita')
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByLabel('PGN da importare').fill(board.pgn())
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.getByText('Partita salvata in Le mie partite.')).toBeVisible()
  await expect(page.locator('.analysis-row-button')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Spiegazione scacchistica' })).toContainText('Kxh7')
  await page.getByRole('button', { name: 'Riprova questa posizione', exact: true }).click()
  const practice = page.locator('.review-practice')
  await expect(practice).toHaveAttribute('data-practice-status', 'ready')
  await practice.locator('#practice-san').fill('Qg7#')
  await practice.getByRole('button', { name: 'Verifica mossa', exact: true }).click()
  await expect(practice).toHaveAttribute('data-practice-status', 'correct')
  await practice.getByRole('button', { name: 'Chiudi pratica', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', originalFen)
  await page.goto(appUrl + '#partite')
  await expect(page.getByRole('button', { name: 'Rivedi', exact: true })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Rivedi', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', originalFen)
  await expect(page.locator('.analysis-row-button')).toHaveCount(1)
  await context.setOffline(false)
})
