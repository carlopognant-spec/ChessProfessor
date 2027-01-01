import { test, expect } from '@playwright/test'
import { createRepertoire, emptyRepertoires, saveRepertoireDocument, PERSONAL_REPERTOIRES_KEY } from '../../src/lib/personalRepertoires.js'
import { REPERTOIRE_STUDY_KEY, studyCourses } from '../../src/lib/repertoireStudy.js'
import { OPENING_SESSION_KEY } from '../../src/lib/openingTrainingSession.js'
import { OPENING_SRS_KEY } from '../../src/lib/openingSrs.js'
import { emptyOpeningSrs, recordOpeningReview } from '../../src/lib/openingSrs.js'
import { createOpeningAttempt } from '../../src/lib/openingTrainingSession.js'
import { ALL_OPENING_JOURNEYS } from '../../src/lib/openingJourneys.js'
import { parsePgnDocument } from '../../src/lib/pgnDocument.js'
import { linePositions } from '../../src/lib/openingLibrary.js'

const url = 'http://127.0.0.1:4176/ChessProfessor/'
const played = '[White "Carlo"]\n[Black "Test"]\n\n1. e4 (1. d4 d5) e5 2. Bc4 Nc6 *'
const read = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
const study = page => read(page, REPERTOIRE_STUDY_KEY)
const session = page => read(page, OPENING_SESSION_KEY)
const srs = page => read(page, OPENING_SRS_KEY)
const panel = page => page.getByRole('region', { name: 'Confronto partita e repertori personali', exact: true })
const confirmed = page => page.getByRole('region', { name: 'Allenamenti confermati', exact: true })
function repertoires(pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *', name = 'Preparazione') {
  let state = createRepertoire(emptyRepertoires(), { name, side: 'w' })
  return saveRepertoireDocument(state, state.repertoires[0].id, { pgn })
}
async function seed(page, state) {
  await page.addInitScript(({ key, state }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state)) }, { key: PERSONAL_REPERTOIRES_KEY, state })
}
async function importPgn(page, pgn = played, file = false) {
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  if (file) await page.getByRole('dialog', { name: 'Importa partita', exact: true }).locator('input[type=file]').setInputFiles({ name: 'personale.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from(pgn) })
  else await page.getByRole('textbox', { name: 'PGN da importare', exact: true }).fill(pgn)
  await page.getByRole('dialog', { name: 'Importa partita', exact: true }).getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Importa partita', exact: true })).not.toBeVisible()
}
async function compare(page, name = 'Preparazione', side = 'w') {
  const button = page.getByRole('button', { name: 'Confronta con il repertorio', exact: true })
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
  await panel(page).getByRole('combobox', { name: 'Il tuo colore in questa partita', exact: true }).selectOption(side)
  const choice = panel(page).getByRole('checkbox', { name: new RegExp(`^${name}`) })
  if (!await choice.isChecked()) await choice.check()
}
async function play(page, san) {
  const details = page.locator('.opening-notation')
  if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  await page.getByRole('textbox', { name: 'Mossa in notazione', exact: true }).fill(san)
  await page.getByRole('button', { name: 'Gioca', exact: true }).click()
}
async function layout(page, boardSelector) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const bounds = await page.locator(`${boardSelector} [data-square]`).evaluateAll(nodes => nodes.map(node => {
    const r = node.getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height }
  }))
  expect(bounds).toHaveLength(64)
  for (const r of bounds) { expect(r.w).toBeGreaterThan(10); expect(Math.abs(r.w - r.h)).toBeLessThan(1); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(page.viewportSize().width + 1) }
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-05T12:00:00Z'))
  await page.addInitScript(() => { window.Worker = class { constructor() { throw Error('Comparison must not start Stockfish') } } })
  await page.route('https://explorer.lichess.*/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
})

for (const width of [1497, 390]) test(`confirmed targeted training, resume, optional grade, due launch and revoke ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  const state = repertoires(); await seed(page, state); await page.goto(url + '#partita'); await importPgn(page)
  await compare(page)
  await expect(panel(page)).toContainText('Tua deviazione dal repertorio')
  expect(await study(page)).toBeNull()
  await panel(page).getByRole('button', { name: 'Vai prima della semimossa 3', exact: true }).click()
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', parsePgnDocument(played).fens[2])
  await layout(page, '.board-stage')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: `.cache/repertoire-comparison-${width}.png`, fullPage: true })
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  await expect(confirmed(page).getByRole('button', { name: 'Allena', exact: true })).toBeEnabled()
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  expect((await study(page)).exercises).toHaveLength(1)
  expect(await read(page, PERSONAL_REPERTOIRES_KEY)).toEqual(state)
  const selection = await study(page), course = studyCourses(selection, state)[0]
  expect(await srs(page)).toBeNull()
  await confirmed(page).getByRole('button', { name: 'Allena', exact: true }).click()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', linePositions(course.moves).positions[2])
  const before = await session(page)
  await play(page, 'e5'); expect((await session(page)).attempt).toEqual(before.attempt)
  await page.getByRole('button', { name: 'Chiedi un indizio', exact: true }).click()
  await play(page, 'Nf3')
  const interrupted = await session(page)
  await page.reload()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', interrupted.fen)
  expect((await session(page)).attempt).toEqual(interrupted.attempt)
  await play(page, 'Bb5')
  const result = page.getByRole('region', { name: 'Risultato del ripasso' })
  await expect(result).toContainText('Valutazione automatica: Difficile')
  await result.getByRole('button', { name: 'Facile', exact: true }).click()
  const scheduled = await srs(page)
  expect(Object.keys(scheduled.reviews)).toHaveLength(1)
  expect(Object.values(scheduled.items)[0]).toMatchObject({ courseId: course.id, startPly: 2, repetitions: 1, assisted: true, autoGrade: 'hard', manualGrade: 'easy' })
  await page.reload(); expect(await srs(page)).toEqual(scheduled)
  await page.clock.setFixedTime(new Date('2026-11-06T12:00:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click()
  await page.getByRole('region', { name: 'Ripassa oggi', exact: true }).getByRole('button').click()
  expect((await session(page)).attempt.courseId).toBe(course.id)
  await layout(page, '.opening-board')
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click()
  await confirmed(page).getByRole('button', { name: 'Rimuovi dall’allenamento', exact: true }).click()
  expect((await study(page)).exercises[0].revokedAt).toBeTruthy()
  expect(Object.keys((await srs(page)).reviews)).toHaveLength(1)
  await expect(page.getByRole('region', { name: 'Ripassa oggi', exact: true })).toContainText('Nessun ripasso in scadenza')
  await page.screenshot({ path: `.cache/repertoire-study-${width}.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('multiple prepared lines require a choice and ignoring creates no exercises or calendar', async ({ page }) => {
  await seed(page, repertoires('1. e4 e5 2. Nf3 (2. Nc3 Nf6) Nc6 *'))
  await page.goto(url + '#partita'); await importPgn(page); await compare(page)
  await expect(panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true })).toBeDisabled()
  await panel(page).getByRole('button', { name: 'Ignora proposta', exact: true }).click()
  expect(await study(page)).toBeNull(); expect(await srs(page)).toBeNull()
  await page.getByRole('button', { name: 'Confronta con il repertorio', exact: true }).click()
  await compare(page)
  await panel(page).getByRole('combobox', { name: 'Linea esatta da allenare', exact: true }).selectOption('1')
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  expect((await study(page)).exercises[0].moves).toEqual(['e4', 'e5', 'Nc3', 'Nf6'])
})

test('transpositions, opponent replies, coverage ends and analytic RAV remain distinct', async ({ page }) => {
  let state = repertoires('1. Nf3 d5 2. g3 Nf6 *', 'Trasposizioni')
  state = createRepertoire(state, { name: 'Alternative', side: 'w' })
  state = saveRepertoireDocument(state, state.repertoires[1].id, { pgn: '1. g3 d5 2. Nf3 Nf6 *' })
  await seed(page, state); await page.goto(url + '#partita')
  await importPgn(page, '1. g3 (1. e4 e5 2. Bc4) d5 2. Nf3 Nf6 *')
  await compare(page, 'Trasposizioni')
  await panel(page).getByRole('checkbox', { name: /^Alternative/ }).check()
  await expect(panel(page).getByRole('region', { name: 'Confronto con Trasposizioni', exact: true })).toContainText('Trasposizione nel repertorio')
  await expect(panel(page).getByRole('region', { name: 'Confronto con Alternative', exact: true })).toContainText('4 su 4')
  await expect(panel(page).getByRole('region', { name: 'Confronto con Trasposizioni', exact: true }).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true })).toHaveCount(0)
  await importPgn(page, '1. Nf3 c5 2. g3 *'); await compare(page, 'Trasposizioni')
  await expect(panel(page).getByRole('region', { name: 'Confronto con Trasposizioni', exact: true })).toContainText('Risposta avversaria non coperta')
  await expect(panel(page).getByRole('region', { name: 'Confronto con Trasposizioni', exact: true }).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true })).toHaveCount(0)
  await importPgn(page, '1. Nf3 d5 2. g3 Nf6 3. Bg2 *'); await compare(page, 'Trasposizioni')
  await expect(panel(page).getByRole('region', { name: 'Confronto con Trasposizioni', exact: true })).toContainText('Non c’è una continuazione preparata')
  expect(await study(page)).toBeNull()
})

test('archive provenance, autonomous completion, later consultation and source edits', async ({ page }) => {
  const state = repertoires('1. e4 e5 2. Nf3 Nc6 *')
  await seed(page, state); await page.goto(url + '#partita'); await importPgn(page, played, true); await compare(page)
  const records = await page.evaluate(async () => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js'); const archive = createGameArchive()
    try { return await archive.list() } finally { await archive.close() }
  })
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  expect((await study(page)).exercises[0].source.gameId).toBe(records[0].id)
  await confirmed(page).getByRole('button', { name: 'Allena', exact: true }).click()
  await play(page, 'Nf3')
  await expect(page.getByRole('region', { name: 'Risultato del ripasso' })).toContainText('Valutazione automatica: Facile')
  const before = await srs(page)
  await page.reload(); await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click()
  await expect(confirmed(page).getByRole('button', { name: 'Allena', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
  await page.getByRole('navigation', { name: 'Scegli repertorio' }).getByRole('button').click()
  await page.getByRole('button', { name: 'Apri documento 1', exact: true }).click()
  await page.getByText('Modifica PGN e annotazioni', { exact: true }).click()
  await page.getByRole('textbox', { name: 'PGN del documento', exact: true }).fill('1. d4 d5 2. c4 e6 *')
  await page.getByRole('button', { name: 'Verifica PGN modificato', exact: true }).click()
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  await page.getByRole('button', { name: 'Torna ai corsi', exact: true }).click()
  await expect(confirmed(page)).toContainText('Linea di origine modificata o eliminata')
  await expect(confirmed(page).getByRole('button', { name: 'Allena', exact: true })).toBeDisabled()
  expect(await srs(page)).toEqual(before)
})

test('corrupt confirmed data is preserved and the game comparison stays read-only', async ({ page }) => {
  await seed(page, repertoires())
  await page.addInitScript(key => { if (!localStorage.getItem(key)) localStorage.setItem(key, '{"version":0,"keep":"original"}') }, REPERTOIRE_STUDY_KEY)
  await page.goto(url + '#partita'); await importPgn(page); await compare(page)
  await expect(panel(page)).toContainText('Archivio in sola lettura')
  await expect(panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true })).toBeDisabled()
  expect(await study(page)).toEqual({ version: 0, keep: 'original' })
  await page.reload(); expect(await study(page)).toEqual({ version: 0, keep: 'original' })
})

test('navigation reuses the comparison without replaying it or creating automatic studies', async ({ page }) => {
  await page.route('**/src/lib/repertoireComparison.js', async route => {
    const response = await route.fetch(), body = await response.text()
    const start = 'function compareGameToRepertoire(document, courses, side) {'
    expect(body).toContain(start)
    await route.fulfill({ response, body: body.replace(start, `${start}\nglobalThis.__repertoireComparisons = (globalThis.__repertoireComparisons ?? 0) + 1;`) })
  })
  await seed(page, repertoires()); await page.goto(url + '#partita'); await importPgn(page); await compare(page)
  const count = await page.evaluate(() => window.__repertoireComparisons)
  expect(count).toBeGreaterThan(0)
  await panel(page).getByRole('button', { name: 'Vai prima della semimossa 3', exact: true }).click()
  await panel(page).getByText('Altre mosse della linea principale', { exact: true }).click()
  await panel(page).getByRole('button', { name: 'Vai dopo la semimossa 4: Nc6', exact: true }).click()
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => window.__repertoireComparisons)).toBe(count)
  expect(await study(page)).toBeNull(); expect(await srs(page)).toBeNull()
})

test('failed study storage is visible and does not modify personal content', async ({ page }) => {
  const state = repertoires(); await seed(page, state)
  await page.addInitScript(key => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) { if (name === key) throw Error('quota'); return original.call(this, name, value) }
  }, REPERTOIRE_STUDY_KEY)
  await page.goto(url + '#partita'); await importPgn(page); await compare(page)
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  await expect(panel(page)).toContainText('Il browser non permette di salvare')
  await expect(confirmed(page).getByRole('button', { name: 'Allena', exact: true })).toBeEnabled()
  expect(await study(page)).toBeNull()
  expect(await read(page, PERSONAL_REPERTOIRES_KEY)).toEqual(state)
})

test('a cancelled targeted launch preserves the interrupted attempt', async ({ page }) => {
  await seed(page, repertoires()); await page.goto(url + '#partita'); await importPgn(page); await compare(page)
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  await confirmed(page).getByRole('button', { name: 'Allena', exact: true }).click()
  await expect(page.locator('.opening-board')).toBeVisible()
  const interrupted = await session(page)
  await page.evaluate(() => { location.hash = '#partita' })
  page.once('dialog', dialog => dialog.dismiss())
  await confirmed(page).getByRole('button', { name: 'Allena', exact: true }).click()
  await expect(page.locator('.board-stage')).toBeVisible()
  expect((await session(page)).attempt).toEqual(interrupted.attempt)
  expect((await study(page)).exercises).toHaveLength(1)
})

test('identified black player trains a confirmed checkpoint alongside existing published SRS', async ({ page }) => {
  let state = createRepertoire(emptyRepertoires(), { name: 'Nero preparato', side: 'b' })
  state = saveRepertoireDocument(state, state.repertoires[0].id, { pgn: '1. e4 e5 2. Nf3 Nc6 *' })
  const published = ALL_OPENING_JOURNEYS[0], now = new Date('2026-11-04T12:00:00Z')
  const attempt = { ...createOpeningAttempt(published, 'w'), status: 'completed', ply: published.moves.length, updatedAt: now.toISOString() }
  const legacy = recordOpeningReview(emptyOpeningSrs(), attempt, { course: published, now })
  await seed(page, state)
  await page.addInitScript(({ key, legacy }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(legacy))
    localStorage.setItem('chessprofessor.board-view.v1', JSON.stringify({ mode: 'auto', playerName: 'Carlo' }))
  }, { key: OPENING_SRS_KEY, legacy })
  await page.goto(url + '#partita'); await importPgn(page, '[White "Test"]\n[Black "Carlo"]\n\n1. e4 c5 2. Nf3 *')
  await page.getByRole('button', { name: 'Confronta con il repertorio', exact: true }).click()
  await expect(panel(page).getByRole('combobox', { name: 'Il tuo colore in questa partita', exact: true })).toHaveValue('b')
  await panel(page).getByRole('checkbox', { name: /^Nero preparato/ }).check()
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  expect(await srs(page)).toEqual(legacy)
  await confirmed(page).getByRole('button', { name: 'Allena', exact: true }).click()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', linePositions(['e4']).positions[1])
  expect((await session(page)).view.side).toBe('b')
  expect((await session(page)).attempt.startPly).toBe(1)
  await play(page, 'e5'); await play(page, 'Nc6')
  const current = await srs(page)
  expect(Object.keys(current.reviews)).toHaveLength(2)
  expect(current.reviews[attempt.id]).toEqual(legacy.reviews[attempt.id])
  await expect(page.getByRole('region', { name: 'Risultato del ripasso' })).toContainText('Valutazione automatica: Facile')
})

test('saving only an analytic RAV cannot duplicate a confirmed mainline exercise', async ({ page }) => {
  await seed(page, repertoires()); await page.goto(url + '#partita'); await importPgn(page); await compare(page)
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  const first = await study(page)
  await page.getByRole('button', { name: 'Primo', exact: true }).click()
  await page.locator('.board-stage [data-square="c2"]').click()
  await page.locator('.board-stage [data-square="c4"]').click()
  await page.getByRole('button', { name: 'Salva variante', exact: true }).click()
  await compare(page)
  await panel(page).getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  await expect(panel(page)).toContainText('Questo allenamento è già confermato')
  expect(await study(page)).toEqual(first)
})
