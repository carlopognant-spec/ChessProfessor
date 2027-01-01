import { test, expect } from '@playwright/test'

const url = 'http://127.0.0.1:4176/ChessProfessor/'
const pgn = (moves, white, black, result, day) => `[Event "Live Chess"]\n[Site "Chess.com"]\n[Date "2026.12.${day}"]\n[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n\n${moves} ${result}`
const games = [
  pgn('1. e4 c6 2. d4 d5 3. e5 a6 4. Nf3 h6', 'Anna', 'Prova_1', '1-0', '20'),
  pgn('1. e4 c6 2. d4 d5 3. e5 a6 4. Bd3 e6', 'Luca', 'Prova_1', '0-1', '21'),
  pgn('1. c4 e5 2. Nc3 h5', 'Prova_1', 'Sara', '1/2-1/2', '22'),
].map((text, i) => ({ rules: 'chess', end_time: i, pgn: text }))
const shots = process.env.STUDY_SHOTS
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: false })
const nav = (page, name) => page.getByRole('navigation', { name: 'Sezioni dell’app' }).getByRole('link', { name, exact: true }).click()
const fits = page => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

async function importGames(page) {
  await page.route('https://api.chess.com/**', route => route.fulfill({ json: route.request().url().endsWith('archives')
    ? { archives: ['https://api.chess.com/pub/player/prova_1/games/2026/12'] } : { games } }))
  await nav(page, 'Le mie partite')
  await page.getByLabel('Nome utente su Chess.com').fill('Prova_1')
  await page.getByRole('button', { name: 'Importa partite' }).click()
  await expect(page.getByText('3 partite nuove. 0 già presenti.')).toBeVisible()
}

for (const [device, viewport] of [['computer', { width: 1366, height: 820 }], ['telefono', { width: 390, height: 844 }]]) test.describe(device, () => {
  test.use({ viewport })
  test('home, import, theory exit, exercise and progress', async ({ page }) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => message.type() === 'error' && !message.location().url.includes('lichess.org') && errors.push(message.text()))
    // Opening statistics need a private token, which tests never use.
    await page.goto(url)
    await expect(page.getByRole('heading', { name: 'Cosa studiamo oggi?' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Difesa Caro-Kann|Caro-Kann/ }).first()).toBeVisible()
    await fits(page)
    await importGames(page)
    await expect(page.getByText('3... a6', { exact: true })).toBeVisible()
    await expect(page.getByText(/in 2 partite/)).toBeVisible()
    await fits(page); await shot(page, `${device}-partite`)
    await page.getByRole('button', { name: 'Importa partite' }).click()
    await expect(page.getByText('0 partite nuove. 3 già presenti.')).toBeVisible()

    await nav(page, 'Progressi')
    await expect(page.getByText(/Giocata in 2 partite/)).toBeVisible()
    await page.locator('.study-progress summary').first().click()
    await fits(page); await shot(page, `${device}-progressi`)
    await nav(page, 'Oggi')
    await expect(page.getByRole('listitem').filter({ hasText: 'Prova_1' })).toHaveCount(3)
    await fits(page); await shot(page, `${device}-oggi`)

    await nav(page, 'Le mie partite')
    await page.getByRole('button', { name: 'Vedi la partita' }).first().click()
    await expect(page.getByRole('heading', { name: 'Analisi partita' })).toBeVisible()
    await expect(page.locator('.notation-table').first()).toContainText('a6')
    await expect(page.getByLabel('Il mio colore')).toHaveValue('b')
    await fits(page); await shot(page, `${device}-analisi`)

    await nav(page, 'Le mie partite')
    await page.getByRole('button', { name: 'Allena questa posizione' }).first().click()
    await expect(page.locator('.opening-board')).toBeVisible()
    // The exercise opens after 3. e5, with Black to move.
    await expect(page.locator('.opening-board [data-square="e5"] [data-piece="wP"]')).toBeVisible()
    await expect(page.locator('.opening-board [data-square="a7"] [data-piece="bP"]')).toBeVisible()
    await fits(page); await shot(page, `${device}-esercizio`)
    expect(errors).toEqual([])
  })

  test('plays a game against the real engine and saves it', async ({ page }) => {
    test.setTimeout(180000)
    await page.goto(url + '#allenamento')
    await expect(page.getByRole('heading', { name: 'Gioca contro Stockfish' })).toBeVisible()
    await fits(page); await shot(page, `${device}-allenamento`)
    await page.getByLabel('Variante').selectOption('caro:advance')
    await page.getByLabel('Gioco con').selectOption('b')
    await page.getByLabel('Si comincia').selectOption('4')
    await page.getByRole('button', { name: 'Comincia la partita' }).click()
    await expect(page.getByText('Tocca a te.')).toBeVisible({ timeout: 90000 })
    const moves = page.getByRole('list', { name: 'Mosse' })
    await expect(moves).toContainText(/3\. \S+/)
    await page.locator('#play-board-square-h7, [data-square="h7"]').last().click()
    await page.locator('[data-square="h6"]').last().click()
    await expect(moves).toContainText(/4\. \S+/, { timeout: 60000 })
    await fits(page); await shot(page, `${device}-gioco`)
    await page.reload()
    await expect(page.getByRole('list', { name: 'Mosse' })).toContainText(/4\. \S+/)
    await page.getByRole('button', { name: 'Abbandona' }).click()
    await expect(page.getByText('Hai abbandonato.')).toBeVisible()
    await page.getByRole('button', { name: 'Salva e analizza' }).click()
    await expect(page.getByRole('heading', { name: 'Analisi partita' })).toBeVisible()
    await expect(page.locator('.notation-table').first()).toContainText('h6')
  })
})

test('explains a Chess.com failure and keeps the page usable', async ({ page }) => {
  await page.route('https://api.chess.com/**', route => route.fulfill({ status: 404, json: {} }))
  await page.goto(url + '#partite')
  await page.getByLabel('Nome utente su Chess.com').fill('nessuno')
  await page.getByRole('button', { name: 'Importa partite' }).click()
  await expect(page.getByRole('alert')).toHaveText('Nome utente non trovato su Chess.com.')
  await nav(page, 'Aperture')
  await expect(page.getByRole('heading', { name: 'Quale apertura vuoi studiare?' })).toBeVisible()
})
