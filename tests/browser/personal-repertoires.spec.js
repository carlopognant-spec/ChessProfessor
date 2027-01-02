import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createRepertoire, emptyRepertoires, saveRepertoireDocument, repertoireCourses, PERSONAL_REPERTOIRES_KEY } from '../../src/lib/personalRepertoires.js'
import { OPENING_SESSION_KEY } from '../../src/lib/openingTrainingSession.js'
import { OPENING_SRS_KEY } from '../../src/lib/openingSrs.js'
import { linePositions } from '../../src/lib/openingLibrary.js'

const url = 'http://127.0.0.1:4176/ChessProfessor/#aperture'
const pgn = '[Event "Personale"]\n\n1. e4 {Centro} (1. d4 d5 2. c4 e6 (2... c6)) e5 2. Nf3 Nc6 *'
const read = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
const saved = page => read(page, PERSONAL_REPERTOIRES_KEY)
const session = page => read(page, OPENING_SESSION_KEY)
const srs = page => read(page, OPENING_SRS_KEY)
function seedState(side = 'w') {
  let state = createRepertoire(emptyRepertoires(), { name: 'Prova personale', side })
  return saveRepertoireDocument(state, state.repertoires[0].id, { pgn, provenance: { kind: 'pgn' } })
}
async function seed(page, state) {
  await page.addInitScript(({ key, state }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state))
  }, { key: PERSONAL_REPERTOIRES_KEY, state })
}
async function openReps(page) {
  await page.goto(url)
  await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
}
async function selectRep(page, name = 'Prova personale · Bianco') {
  await page.getByRole('navigation', { name: 'Scegli repertorio' }).getByRole('button', { name, exact: true }).click()
}
async function play(page, san) {
  const details = page.locator('.opening-notation')
  if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  await page.getByRole('textbox', { name: 'Mossa in notazione', exact: true }).fill(san)
  await page.getByRole('button', { name: 'Gioca', exact: true }).click()
}
async function checkLayout(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const squares = await page.locator('.opening-board [data-square]').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }
  }))
  expect(squares).toHaveLength(64)
  const width = page.viewportSize().width
  for (const square of squares) {
    expect(square.width).toBeGreaterThan(10); expect(Math.abs(square.width - square.height)).toBeLessThan(1)
    expect(square.x).toBeGreaterThanOrEqual(0); expect(square.x + square.width).toBeLessThanOrEqual(width + 1)
  }
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-05T11:00:00Z'))
  await page.addInitScript(() => { window.Worker = class { constructor() { throw Error('No engine in repertoire tests') } } })
  await page.route('https://explorer.lichess.*/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
})

for (const width of [1497, 390]) test(`create, preview RAV, edit board, export and reload ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await openReps(page)
  await page.getByRole('textbox', { name: 'Nome del repertorio', exact: true }).fill('Il mio repertorio')
  await page.getByRole('button', { name: 'Crea repertorio', exact: true }).click()
  await page.locator('.personal-source > summary').filter({ hasText: /^Importa PGN$/ }).click()
  await page.getByRole('textbox', { name: 'Testo PGN', exact: true }).fill('1. e4 (1. e5) *')
  await page.getByRole('button', { name: 'Verifica e mostra anteprima', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('non valida')
  expect((await saved(page)).repertoires[0].documents).toHaveLength(0)
  await page.getByRole('textbox', { name: 'Testo PGN', exact: true }).fill(pgn)
  await page.getByRole('button', { name: 'Verifica e mostra anteprima', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Editor del repertorio' })).toContainText('Modifiche non salvate')
  await checkLayout(page)
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  const original = await saved(page)
  expect(repertoireCourses(original)).toHaveLength(3)
  expect(original.repertoires[0].documents[0].pgn).toBe(pgn)
  await page.getByRole('textbox', { name: 'Mossa del repertorio', exact: true }).fill('c4')
  await page.getByRole('button', { name: 'Gioca mossa', exact: true }).click()
  await page.getByRole('textbox', { name: 'Mossa del repertorio', exact: true }).fill('e5')
  await page.getByRole('button', { name: 'Gioca mossa', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Editor del repertorio' })).toContainText('Modifiche non salvate')
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  const edited = await saved(page)
  expect(repertoireCourses(edited)).toHaveLength(4)
  for (const route of repertoireCourses(original)) expect(repertoireCourses(edited).some(row => row.id === route.id)).toBe(true)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Esporta PGN 1', exact: true }).click()
  expect(await readFile(await (await download).path(), 'utf8')).toBe(edited.repertoires[0].documents[0].pgn)
  await page.reload()
  await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
  await selectRep(page, 'Il mio repertorio · Bianco')
  await page.getByRole('button', { name: 'Apri documento 1', exact: true }).click()
  await checkLayout(page)
  await page.getByRole('region', { name: 'Editor del repertorio' }).screenshot({ path: `.cache/personal-repertoire-editor-${width}.png` })
  expect(await saved(page)).toEqual(edited)
  expect(errors).toEqual([])
})

for (const width of [1497, 390]) test(`personal branch, illegal move, assistance, resume and calendar ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const state = seedState(), courses = repertoireCourses(state)
  const main = courses.find(row => row.moves[0] === 'e4'), alternative = courses.find(row => row.moves[0] === 'd4')
  await seed(page, state); await openReps(page); await selectRep(page)
  await page.locator(`[data-personal-course="${main.id}"]`).getByRole('button').click()
  const before = await session(page)
  await play(page, 'e5')
  expect((await session(page)).attempt).toEqual(before.attempt)
  await play(page, 'd4')
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', linePositions(alternative.moves).positions[2])
  expect((await session(page)).attempt.courseId).toBe(alternative.id)
  expect((await session(page)).attempt.deviations).toEqual([])
  await play(page, 'Nf3')
  expect((await session(page)).attempt.deviations[0].kind).toBe('outside')
  await page.getByRole('button', { name: 'Riprova la posizione', exact: true }).click()
  await page.getByRole('button', { name: 'Chiedi un indizio', exact: true }).click()
  const snapshot = await session(page)
  await page.reload()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', snapshot.fen)
  expect((await session(page)).attempt).toEqual(snapshot.attempt)
  await play(page, 'c4')
  const result = page.getByRole('region', { name: 'Risultato del ripasso' })
  await expect(result).toContainText('Valutazione automatica: Difficile')
  await result.getByRole('button', { name: 'Facile', exact: true }).click()
  const reviews = await srs(page)
  expect(Object.keys(reviews.reviews)).toHaveLength(1)
  expect(Object.values(reviews.items)[0]).toMatchObject({ courseId: alternative.id, assisted: true, repetitions: 1, manualGrade: 'easy' })
  await page.reload()
  expect(await srs(page)).toEqual(reviews)
  await page.clock.setFixedTime(new Date('2026-11-06T11:00:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click()
  await page.getByRole('button', { name: 'Torna ai corsi', exact: true }).click()
  await page.getByRole('region', { name: 'Ripassa oggi', exact: true }).getByRole('button').click()
  expect((await session(page)).attempt.courseId).toBe(alternative.id)
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', linePositions(alternative.moves).positions[0])
  await checkLayout(page)
})

test('black all-line training covers every selected branch autonomously', async ({ page }) => {
  const state = seedState('b'), courses = repertoireCourses(state)
  await seed(page, state); await openReps(page); await selectRep(page, 'Prova personale · Nero')
  await page.getByRole('button', { name: 'Allena tutte le linee', exact: true }).click()
  const seen = new Set()
  for (let route = 0; route < courses.length; route++) {
    const current = await session(page), course = courses.find(row => row.id === current.attempt.courseId)
    expect(current.view.side).toBe('b'); seen.add(course.id)
    for (let step = current.view.step; step < course.moves.length; step += 2) await play(page, course.moves[step])
    await expect(page.getByRole('region', { name: 'Risultato del ripasso' })).toContainText('Valutazione automatica: Facile')
    if (route < courses.length - 1) {
      await page.getByRole('button', { name: /^Continua con / }).click()
      await page.getByRole('button', { name: 'Ripassa questo percorso dall’inizio', exact: true }).click()
    }
  }
  expect(seen.size).toBe(courses.length)
  expect(Object.keys((await srs(page)).reviews)).toHaveLength(courses.length)
  expect(Object.values((await srs(page)).items).every(item => item.startPly === 1)).toBe(true)
})

test('deletion requires confirmation, keeps history and invalidates an interrupted version', async ({ page }) => {
  const state = seedState(), course = repertoireCourses(state)[0]
  await seed(page, state); await openReps(page); await selectRep(page)
  await page.locator(`[data-personal-course="${course.id}"]`).getByRole('button').click()
  const snapshot = await session(page)
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click(); await selectRep(page)
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: 'Elimina documento 1', exact: true }).click()
  expect((await saved(page)).repertoires[0].documents[0].deletedAt).toBeNull()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Elimina documento 1', exact: true }).click()
  await expect.poll(async () => (await saved(page)).repertoires[0].documents[0].deletedAt).toBeTruthy()
  expect(await session(page)).toEqual(snapshot)
  await page.reload()
  await expect(page.getByRole('status').filter({ hasText: 'Sessione non recuperabile' })).toBeVisible()
  expect(await session(page)).toEqual(snapshot)
})

test('corrupted and older-version data remain untouched; write failure is visible', async ({ page }) => {
  await page.addInitScript(key => { if (!localStorage.getItem(key)) localStorage.setItem(key, '{"version":0,"keep":"original"}') }, PERSONAL_REPERTOIRES_KEY)
  await openReps(page)
  await expect(page.getByRole('button', { name: 'Crea repertorio', exact: true })).toBeDisabled()
  expect(await saved(page)).toEqual({ version: 0, keep: 'original' })
  await page.reload(); expect(await saved(page)).toEqual({ version: 0, keep: 'original' })
  await page.evaluate(key => localStorage.removeItem(key), PERSONAL_REPERTOIRES_KEY)
  // The next isolated page avoids the invalid-data initializer from this page.
  const other = await page.context().newPage()
  await other.addInitScript(key => {
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) { if (name === key) throw Error('quota'); return set.call(this, name, value) }
  }, PERSONAL_REPERTOIRES_KEY)
  await openReps(other)
  await other.getByRole('textbox', { name: 'Nome del repertorio', exact: true }).fill('In memoria')
  await other.getByRole('button', { name: 'Crea repertorio', exact: true }).click()
  await expect(other.getByRole('alert').filter({ hasText: 'non permette di salvare' })).toBeVisible()
  await other.close()
})

test('options cannot create a personal session without moves for its color', async ({ page }) => {
  let state = createRepertoire(emptyRepertoires(), { name: 'Prova personale', side: 'w' })
  state = saveRepertoireDocument(state, state.repertoires[0].id, { pgn: '1. e4 *' })
  const course = repertoireCourses(state)[0]
  await seed(page, state); await openReps(page); await selectRep(page)
  await page.locator(`[data-personal-course="${course.id}"]`).getByRole('button').click()
  const before = await session(page)
  await page.locator('.opening-lesson-toolbar details > summary').click()
  await page.getByRole('button', { name: 'Nero', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'non contengono mosse' })).toBeVisible()
  expect((await session(page)).attempt).toEqual(before.attempt)
  await page.reload()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', before.fen)
  expect((await session(page)).attempt).toEqual(before.attempt)
})

test('multiple library selection deduplicates and PGN file import previews before saving', async ({ page }) => {
  await seed(page, seedState()); await openReps(page); await selectRep(page)
  await page.locator('.personal-source > summary').filter({ hasText: /^Aggiungi dalla biblioteca$/ }).click()
  const choices = page.getByRole('group', { name: 'Varianti della biblioteca (309)', exact: true }).getByRole('checkbox')
  await choices.nth(0).check(); await choices.nth(1).check()
  await page.getByRole('button', { name: 'Aggiungi varianti selezionate (2)', exact: true }).click()
  expect((await saved(page)).repertoires[0].documents).toHaveLength(3)
  await choices.nth(0).check(); await choices.nth(1).check()
  await page.getByRole('button', { name: 'Aggiungi varianti selezionate (2)', exact: true }).click()
  expect((await saved(page)).repertoires[0].documents).toHaveLength(3)
  await page.locator('.personal-source > summary').filter({ hasText: /^Importa PGN$/ }).click()
  await page.getByLabel('File PGN', { exact: true }).setInputFiles({ name: 'linea.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from('1. g3 d5 2. Bg2 *') })
  await page.getByRole('button', { name: 'Verifica e mostra anteprima', exact: true }).click()
  expect((await saved(page)).repertoires[0].documents).toHaveLength(3)
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  expect((await saved(page)).repertoires[0].documents).toHaveLength(4)
  await page.getByRole('textbox', { name: 'Rinomina repertorio', exact: true }).fill('Nome aggiornato')
  await page.getByRole('button', { name: 'Salva nome e colore', exact: true }).click()
  const ids = repertoireCourses(await saved(page)).map(row => row.id)
  await page.reload(); await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
  await selectRep(page, 'Nome aggiornato · Bianco')
  expect(repertoireCourses(await saved(page)).map(row => row.id)).toEqual(ids)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Elimina repertorio', exact: true }).click()
  await expect.poll(async () => (await saved(page)).repertoires[0].deletedAt).toBeTruthy()
  expect((await saved(page)).repertoires[0].documents).toHaveLength(4)
})

test('unsaved board changes require explicit save and internal navigation confirmation', async ({ page }) => {
  await seed(page, seedState()); await openReps(page); await selectRep(page)
  await page.getByRole('button', { name: 'Nuova linea dalla scacchiera', exact: true }).click()
  await page.getByRole('textbox', { name: 'Mossa del repertorio', exact: true }).fill('g3')
  await page.getByRole('button', { name: 'Gioca mossa', exact: true }).click()
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: 'Chiudi editor', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Editor del repertorio' })).toBeVisible()
  expect((await saved(page)).repertoires[0].documents).toHaveLength(1)
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  await page.getByRole('button', { name: 'Chiudi editor', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Editor del repertorio' })).toHaveCount(0)
  expect((await saved(page)).repertoires[0].documents).toHaveLength(2)
})
