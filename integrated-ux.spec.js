import { test, expect } from '@playwright/test'
import { PERSONAL_REPERTOIRES_KEY, repertoireCourses } from './src/lib/personalRepertoires.js'
import { REPERTOIRE_STUDY_KEY } from './src/lib/repertoireStudy.js'
import { OPENING_SRS_KEY } from './src/lib/openingSrs.js'
import { OPENING_SESSION_KEY } from './src/lib/openingTrainingSession.js'
import { parsePgnDocument } from './src/lib/pgnDocument.js'
import { indexPgnTree } from './src/lib/pgnTreeNavigation.js'

const url = 'http://127.0.0.1:4176/ChessProfessor/'
const nested = '{Note personali} 1. d4 (1. Nf3 d5 2. g3 Nf6) d5 (1... Nf6 2. c4 e6 (2... g6)) 2. c4 e6 *'
const read = (page, key) => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)
const reps = page => read(page, PERSONAL_REPERTOIRES_KEY)
const srs = page => read(page, OPENING_SRS_KEY)
const session = page => read(page, OPENING_SESSION_KEY)
async function openReps(page) {
  await page.getByRole('button', { name: 'I miei repertori', exact: true }).click()
}
async function chooseRep(page) {
  await page.getByRole('navigation', { name: 'Scegli repertorio' }).getByRole('button', { name: 'Percorso integrato · Bianco', exact: true }).click()
}
async function manual(page, san) {
  await page.getByRole('textbox', { name: 'Mossa del repertorio', exact: true }).fill(san)
  await page.getByRole('button', { name: 'Gioca mossa', exact: true }).click()
}
async function play(page, san) {
  const details = page.locator('.opening-notation')
  if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  await page.getByRole('textbox', { name: 'Mossa in notazione', exact: true }).fill(san)
  await page.getByRole('button', { name: 'Gioca', exact: true }).click()
}
async function importGame(page, pgn) {
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByRole('textbox', { name: 'PGN da importare', exact: true }).fill(pgn)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Importa partita', exact: true })).not.toBeVisible()
}
async function compare(page) {
  const button = page.getByRole('button', { name: 'Confronta con il repertorio', exact: true })
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
  const panel = page.getByRole('region', { name: 'Confronto partita e repertori personali', exact: true })
  await panel.getByRole('combobox', { name: 'Il tuo colore in questa partita', exact: true }).selectOption('w')
  const checkbox = panel.getByRole('checkbox', { name: /^Percorso integrato/ })
  if (!await checkbox.isChecked()) await checkbox.check()
  return panel
}
async function measureBoard(page, selector) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const bounds = await page.locator(`${selector} [data-square]`).evaluateAll(nodes => nodes.map(node => {
    const r = node.getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height }
  }))
  expect(bounds).toHaveLength(64)
  for (const r of bounds) { expect(r.w).toBeGreaterThan(10); expect(Math.abs(r.w - r.h)).toBeLessThan(1); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(page.viewportSize().width + 1) }
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-05T12:00:00Z'))
  await page.addInitScript(() => { window.Worker = class { constructor() { throw Error('Integrated QA forbids real engine searches') } } })
  await page.route('https://explorer.lichess.*/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
})

for (const width of [1497, 390]) test(`unseeded complete journey from creation to source deletion ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto(url + '#aperture'); await openReps(page)
  await page.getByRole('textbox', { name: 'Nome del repertorio', exact: true }).fill('Percorso integrato')
  await page.getByRole('button', { name: 'Crea repertorio', exact: true }).click()
  await page.getByRole('button', { name: 'Nuova linea dalla scacchiera', exact: true }).click()
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6']) await manual(page, san)
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  const initial = await reps(page), main = repertoireCourses(initial)[0]
  await page.getByRole('button', { name: 'Posizione iniziale repertorio', exact: true }).click()
  for (const san of ['e4', 'c5', 'Nf3', 'd6']) await manual(page, san)
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  await page.getByRole('button', { name: 'Chiudi editor', exact: true }).click()
  await page.locator('.personal-source > summary').filter({ hasText: /^Importa PGN$/ }).click()
  await page.getByRole('textbox', { name: 'Testo PGN', exact: true }).fill(nested)
  await page.getByRole('button', { name: 'Verifica e mostra anteprima', exact: true }).click()
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  const saved = await reps(page)
  expect(saved.repertoires[0].documents).toHaveLength(2)
  expect(saved.repertoires[0].documents[1].pgn).toBe(nested)
  expect(indexPgnTree(parsePgnDocument(nested)).lines.size).toBe(4)
  expect(repertoireCourses(saved)).toHaveLength(6)
  expect(repertoireCourses(saved).some(course => course.id === main.id)).toBe(true)
  await measureBoard(page, '.personal-board')
  await page.reload(); await openReps(page); await chooseRep(page)
  await page.getByRole('button', { name: 'Apri documento 2', exact: true }).click()
  expect(await reps(page)).toEqual(saved)
  await page.getByRole('button', { name: 'Chiudi editor', exact: true }).click()
  await page.locator(`[data-personal-course="${main.id}"]`).getByRole('button').click()
  await play(page, 'e4'); await play(page, 'Nf3')
  await expect(page.getByRole('region', { name: 'Risultato del ripasso' })).toContainText('Valutazione automatica: Facile')
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click(); await chooseRep(page)
  const alternative = repertoireCourses(saved).find(course => course.moves.join(' ') === 'e4 c5 Nf3 d6')
  await page.locator(`[data-personal-course="${alternative.id}"]`).getByRole('button').click()
  await play(page, 'e4'); await page.getByRole('button', { name: 'Chiedi un indizio', exact: true }).click()
  await expect(page.locator('.opening-hint')).toContainText('g1')
  const interrupted = await session(page)
  await page.reload(); await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', interrupted.fen)
  await expect(page.locator('.opening-hint')).toContainText('g1')
  expect((await session(page)).attempt).toEqual(interrupted.attempt)
  await play(page, 'Nf3')
  await expect(page.getByRole('region', { name: 'Risultato del ripasso' })).toContainText('Valutazione automatica: Difficile')
  expect(Object.keys((await srs(page)).reviews)).toHaveLength(2)
  await page.getByRole('link', { name: 'Partita e analisi', exact: true }).click()
  await importGame(page, '1. e4 d5 2. exd5 *')
  let panel = await compare(page)
  await expect(panel).toContainText('Risposta avversaria non coperta')
  await expect(panel.getByRole('button', { name: 'Aggiungi all’allenamento', exact: true })).toHaveCount(0)
  await importGame(page, '1. g3 d5 2. Nf3 Nf6 *'); panel = await compare(page)
  await expect(panel).toContainText('4 su 4')
  await panel.getByText('Altre mosse della linea principale', { exact: true }).click()
  await expect(panel).toContainText('Trasposizione nel repertorio')
  await importGame(page, '1. e4 (1. d4 d5) e5 2. Bc4 Nc6 *'); panel = await compare(page)
  await expect(panel).toContainText('Tua deviazione dal repertorio')
  await panel.getByRole('button', { name: 'Vai prima della semimossa 3', exact: true }).click()
  await measureBoard(page, '.board-stage')
  expect(await read(page, REPERTOIRE_STUDY_KEY)).toBeNull()
  await panel.getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  const study = await read(page, REPERTOIRE_STUDY_KEY)
  expect(study.exercises).toHaveLength(1)
  const confirmed = page.getByRole('region', { name: 'Allenamenti confermati', exact: true })
  await confirmed.getByRole('button', { name: 'Allena', exact: true }).click()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', parsePgnDocument('1. e4 e5 *').fens[2])
  await play(page, 'Nf3')
  await expect(page.getByRole('region', { name: 'Risultato del ripasso' })).toContainText('Valutazione automatica: Facile')
  const history = await srs(page)
  expect(Object.keys(history.reviews)).toHaveLength(3)
  await page.reload(); expect(await srs(page)).toEqual(history)
  await page.clock.setFixedTime(new Date('2026-11-06T12:00:00Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click()
  await page.getByRole('region', { name: 'Ripassa oggi', exact: true }).getByRole('button', { name: /^Ripassa Ripasso mirato/ }).click()
  expect((await session(page)).attempt.courseId).toBe(`targeted:${study.exercises[0].id}`)
  await page.getByRole('button', { name: '← Percorso e varianti', exact: true }).click(); await openReps(page); await chooseRep(page)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Elimina documento 1', exact: true }).click()
  await expect.poll(async () => (await reps(page)).repertoires[0].documents[0].deletedAt).toBeTruthy()
  await page.getByRole('button', { name: 'Torna ai corsi', exact: true }).click()
  await expect(confirmed).toContainText('Linea di origine modificata o eliminata')
  await expect(confirmed.getByRole('button', { name: 'Allena', exact: true })).toBeDisabled()
  expect(await srs(page)).toEqual(history)
  expect((await reps(page)).repertoires[0].documents[1].pgn).toBe(nested)
  await page.screenshot({ path: `.cache/integrated-ux-${width}.png`, fullPage: true })
  expect(errors).toEqual([])
})

test('failed repertoire persistence keeps reload protection and permits retry', async ({ page }) => {
  await page.goto(url + '#aperture'); await openReps(page)
  await page.getByRole('textbox', { name: 'Nome del repertorio', exact: true }).fill('Percorso integrato')
  await page.getByRole('button', { name: 'Crea repertorio', exact: true }).click()
  await page.getByRole('button', { name: 'Nuova linea dalla scacchiera', exact: true }).click()
  await manual(page, 'e4'); await manual(page, 'e5')
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  const persisted = await reps(page)
  await page.evaluate(key => {
    const original = Storage.prototype.setItem
    window.restoreStorage = () => { Storage.prototype.setItem = original }
    Storage.prototype.setItem = function (name, value) { if (name === key) throw Error('quota'); return original.call(this, name, value) }
  }, PERSONAL_REPERTOIRES_KEY)
  await manual(page, 'Nf3')
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Il browser non permette di salvare' })).toBeVisible()
  expect(await reps(page)).toEqual(persisted)
  const guard = await page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented
  })
  expect(guard).toBe(true)
  await expect(page.getByRole('button', { name: 'Salva modifiche', exact: true })).toBeEnabled()
  await expect(page.getByRole('status').filter({ hasText: 'Modifiche non salvate.' })).toBeVisible()
  const reloadDialog = page.waitForEvent('dialog')
  const reloading = page.reload({ timeout: 3000 }).catch(() => {})
  const dialog = await reloadDialog
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss(); await reloading
  await page.evaluate(() => window.restoreStorage())
  await page.getByRole('button', { name: 'Riprova salvataggio dei repertori', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Salva modifiche', exact: true })).toBeDisabled()
  const recovered = await reps(page)
  expect(recovered.repertoires[0].documents).toHaveLength(1)
  expect(recovered.repertoires[0].documents[0].revision).toBe(2)
  expect(recovered.repertoires[0].documents[0].history).toHaveLength(1)
  await page.reload()
  expect(await reps(page)).toEqual(recovered)
  await openReps(page); await chooseRep(page); await page.getByRole('button', { name: 'Apri documento 1', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Editor del repertorio' })).toContainText('Nf3')
})

test('failed study confirmation and revocation survive navigation and can be retried', async ({ page }) => {
  await page.goto(url + '#aperture'); await openReps(page)
  await page.getByRole('textbox', { name: 'Nome del repertorio', exact: true }).fill('Percorso integrato')
  await page.getByRole('button', { name: 'Crea repertorio', exact: true }).click()
  await page.getByRole('button', { name: 'Nuova linea dalla scacchiera', exact: true }).click()
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6']) await manual(page, san)
  await page.getByRole('button', { name: 'Salva modifiche', exact: true }).click()
  await page.getByRole('link', { name: 'Partita e analisi', exact: true }).click()
  await importGame(page, '1. e4 e5 2. Bc4 Nc6 *')
  const panel = await compare(page)
  await page.evaluate(key => {
    const original = Storage.prototype.setItem
    window.restoreStorage = () => { Storage.prototype.setItem = original }
    window.blockStudyStorage = () => { Storage.prototype.setItem = function (name, value) {
      if (name === key) throw Error('quota'); return original.call(this, name, value)
    } }
    window.blockStudyStorage()
  }, REPERTOIRE_STUDY_KEY)
  await panel.getByRole('button', { name: 'Aggiungi all’allenamento', exact: true }).click()
  expect(await read(page, REPERTOIRE_STUDY_KEY)).toBeNull()
  const guarded = () => page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented
  })
  expect(await guarded()).toBe(true)
  await page.getByRole('link', { name: 'Biblioteca aperture', exact: true }).click()
  await page.getByRole('button', { name: 'Torna ai corsi', exact: true }).click()
  const confirmed = page.getByRole('region', { name: 'Allenamenti confermati', exact: true })
  await expect(confirmed.getByRole('button', { name: 'Allena', exact: true })).toBeEnabled()
  const reloadDialog = page.waitForEvent('dialog')
  const reloading = page.reload({ timeout: 3000 }).catch(() => {})
  const dialog = await reloadDialog
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss(); await reloading
  await page.evaluate(() => window.restoreStorage())
  await page.getByRole('button', { name: 'Riprova salvataggio degli allenamenti', exact: true }).click()
  expect(await guarded()).toBe(false)
  const saved = await read(page, REPERTOIRE_STUDY_KEY)
  expect(saved.exercises).toHaveLength(1)
  expect((await srs(page))?.reviews ?? {}).toEqual({})
  expect((await srs(page))?.items ?? {}).toEqual({})
  await page.evaluate(() => window.blockStudyStorage())
  await confirmed.getByRole('button', { name: 'Rimuovi dall’allenamento', exact: true }).click()
  expect(await read(page, REPERTOIRE_STUDY_KEY)).toEqual(saved)
  expect(await guarded()).toBe(true)
  await page.evaluate(() => window.restoreStorage())
  await page.getByRole('button', { name: 'Riprova salvataggio degli allenamenti', exact: true }).click()
  expect(await guarded()).toBe(false)
  const revoked = await read(page, REPERTOIRE_STUDY_KEY)
  expect(revoked.exercises).toHaveLength(1)
  expect(revoked.exercises[0].id).toBe(saved.exercises[0].id)
  expect(revoked.exercises[0].revokedAt).toBeTruthy()
  await page.reload()
  expect(await read(page, REPERTOIRE_STUDY_KEY)).toEqual(revoked)
  await expect(page.getByRole('region', { name: 'Allenamenti confermati', exact: true })).toContainText('Nessun allenamento confermato')
  expect((await srs(page))?.reviews ?? {}).toEqual({})
  expect((await srs(page))?.items ?? {}).toEqual({})
})

test('known local-model limit: second tab stays stale, without attempting a stale overwrite', async ({ page }) => {
  test.info().annotations.push({ type: 'known-limit', description: 'No cross-tab synchronization or merge; second tab is read-only in this probe.' })
  await page.goto(url + '#aperture'); await openReps(page)
  await page.getByRole('textbox', { name: 'Nome del repertorio', exact: true }).fill('Percorso integrato')
  await page.getByRole('button', { name: 'Crea repertorio', exact: true }).click()
  const other = await page.context().newPage()
  await other.goto(url + '#aperture'); await openReps(other); await chooseRep(other)
  await page.getByRole('textbox', { name: 'Rinomina repertorio', exact: true }).fill('Aggiornato nel primo tab')
  await page.getByRole('button', { name: 'Salva nome e colore', exact: true }).click()
  await expect.poll(async () => (await reps(other)).repertoires[0].name).toBe('Aggiornato nel primo tab')
  await expect(other.getByRole('heading', { name: 'Percorso integrato', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Aggiornato nel primo tab', exact: true })).toBeVisible()
  await other.close()
})
