import { test, expect } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { ALL_OPENING_JOURNEYS, familyJourneys } from '../../src/lib/openingJourneys.js'
import { linePositions } from '../../src/lib/openingLibrary.js'
import { OPENING_SESSION_KEY } from '../../src/lib/openingTrainingSession.js'

const url = 'http://127.0.0.1:4176/ChessProfessor/'
const progressKey = 'chessprofessor.openings.v1'
const legacy = { version: 1, favorites: ['337da71237d2792f'], sessions: { old: { completed: 3, clean: 2, lastPlayed: '2026-10-19' } } }
const short = ALL_OPENING_JOURNEYS.find(row => row.id === 'sicilian:chekhover-zaitsev')
const session = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), OPENING_SESSION_KEY)
const progress = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), progressKey)
const currentFen = page => page.locator('.opening-board').getAttribute('data-fen')
const notation = async page => {
  const details = page.locator('.opening-notation')
  if (!await details.evaluate(node => node.open)) await details.locator(':scope > summary').click()
  return page.getByRole('textbox', { name: 'Mossa in notazione', exact: true })
}
const play = async (page, san) => {
  const field = await notation(page)
  await field.fill(san); await page.getByRole('button', { name: 'Gioca', exact: true }).click()
}
async function begin(page, course = short, side = 'w') {
  await page.goto(url + '#aperture')
  await page.locator(`[data-family="${course.family}"]`).click()
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.locator(`[data-course="${course.id}"] button`).click()
  if (side === 'b') {
    await page.locator('.opening-lesson-toolbar details > summary').click()
    await page.getByRole('button', { name: 'Nero', exact: true }).click()
  }
  await expect.poll(async () => (await session(page))?.attempt?.courseId).toBe(course.id)
}
async function finish(page, course, start, side) {
  const positions = linePositions(course.moves).positions
  for (let index = start; index < course.moves.length; index += 2) {
    await play(page, course.moves[index])
    await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', positions[Math.min(index + 2, course.moves.length)])
  }
  await expect(page.getByRole('heading', { name: 'Percorso completato', exact: true })).toBeVisible()
  await expect.poll(async () => (await progress(page)).sessions[`journey:v1:${course.id}:${side}`]?.completed).toBe(1)
}

test.beforeEach(async ({ page }) => {
  await page.route('https://explorer.lichess.*/**', route => route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } }))
  await page.addInitScript(({ key, legacy }) => {
    window.Worker = class { constructor() { throw Error('Opening training must not start an engine') } }
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(legacy))
  }, { key: progressKey, legacy })
})

for (const width of [1497, 390]) test(`reload preserves color, exact position, help and completion ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 871 })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await begin(page, short, 'b')
  await page.getByRole('button', { name: 'Chiedi un indizio', exact: true }).click()
  await play(page, short.moves[1])
  await page.getByRole('button', { name: 'Chiedi un indizio', exact: true }).click()
  await page.getByRole('button', { name: 'Mostra la soluzione', exact: true }).click()
  const before = await session(page), fen = await currentFen(page)
  expect(before.attempt.hints).toHaveLength(3)
  await page.reload()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', fen)
  await expect(page.getByRole('button', { name: 'Soluzione mostrata', exact: true })).toBeDisabled()
  const resumed = await session(page)
  expect(resumed.view.side).toBe('b'); expect(resumed.view.step).toBe(3)
  expect(resumed.attempt).toEqual(before.attempt)
  await play(page, short.moves[3]); const secondFen = await currentFen(page)
  await page.reload(); await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', secondFen)
  await finish(page, short, 5, 'b')
  await expect(page.locator('.opening-feedback')).toContainText('Completato con aiuto')
  const saved = await progress(page), row = saved.sessions[`journey:v1:${short.id}:b`]
  expect(row.training).toMatchObject({ autonomous: 0, assisted: 1, hintsUsed: 3, verifiedErrors: 0 })
  expect(saved.trainingAttempts[0].hints).toEqual(before.attempt.hints)
  expect(saved.sessions.old).toEqual(legacy.sessions.old); expect(saved.favorites).toEqual(legacy.favorites)
  await page.reload(); await expect(page.getByRole('heading', { name: 'Percorso completato', exact: true })).toBeVisible()
  expect(await progress(page)).toEqual(saved)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
  writeFileSync(`docs/data/opening-session-3b-${width}-20261104.json`, JSON.stringify({ width, restoredFen: fen,
    assistancePreserved: true, completionIdempotent: true, legacyPreserved: true, errors }, null, 2) + '\n')
})

test('illegal moves leave all statistics unchanged; a legal off-path move is a deviation, not a chess error', async ({ page }) => {
  await begin(page)
  const before = await session(page), old = await progress(page), fen = await currentFen(page)
  await play(page, 'e5')
  await expect(page.locator('.opening-feedback')).toContainText('non è legale')
  expect(await currentFen(page)).toBe(fen)
  expect((await session(page)).attempt).toEqual(before.attempt)
  expect(await progress(page)).toEqual(old)
  await play(page, 'a3')
  await expect(page.locator('.opening-feedback')).toContainText('non viene valutata come un errore scacchistico')
  expect(await currentFen(page)).toBe(fen)
  expect((await session(page)).attempt.deviations[0].kind).toBe('outside')
  await finish(page, short, 0, 'w')
  await expect(page.locator('.opening-feedback')).toContainText('Completato autonomamente')
  const saved = await progress(page)
  expect(saved.sessions[`journey:v1:${short.id}:w`].training).toMatchObject({ autonomous: 1, assisted: 0, outOfPath: 1, recognizedDeviations: 0, verifiedErrors: 0 })
  expect(saved.trainingAttempts).toHaveLength(1)
})

test('a recognized branch proposal survives reload and following it preserves earlier help', async ({ page }) => {
  const source = familyJourneys('sicilian')[0], siblings = familyJourneys('sicilian')
  let index = 0, target
  for (; index < source.moves.length; index += 2) {
    target = siblings.find(row => row.id !== source.id && source.moves.slice(0, index).every((san, i) => row.moves[i] === san)
      && row.moves[index] && row.moves[index] !== source.moves[index] && row.moves.length > index + 2)
    if (target) break
  }
  expect(target).toBeTruthy()
  const chosen = siblings.find(row => row.id !== source.id && source.moves.slice(0, index).every((san, i) => row.moves[i] === san) && row.moves[index] === target.moves[index])
  await begin(page, source)
  for (let i = 0; i < index; i += 2) await play(page, source.moves[i])
  await page.getByRole('button', { name: 'Chiedi un indizio', exact: true }).click()
  await play(page, target.moves[index])
  await expect(page.getByRole('button', { name: `Segui ${chosen.title}`, exact: true })).toBeVisible()
  const attemptId = (await session(page)).attempt.id
  await page.reload()
  await page.getByRole('button', { name: `Segui ${chosen.title}`, exact: true }).click()
  await expect.poll(async () => (await session(page)).view.journeyId).toBe(chosen.id)
  expect((await session(page)).attempt.id).toBe(attemptId)
  expect((await session(page)).attempt.hints).toHaveLength(1)
  await page.reload()
  await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', linePositions(chosen.moves).positions[index + 2])
  await finish(page, chosen, index + 2, 'w')
  const row = (await progress(page)).sessions[`journey:v1:${chosen.id}:w`]
  expect(row.training).toMatchObject({ assisted: 1, autonomous: 0, recognizedDeviations: 1, outOfPath: 0, verifiedErrors: 0 })
})

test('changed or incompatible saved sessions preserve the raw snapshot and old progress', async ({ page }) => {
  await begin(page); await play(page, short.moves[0])
  const raw = await session(page); raw.revision += ' changed'
  const serialized = JSON.stringify(raw), old = await progress(page)
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: OPENING_SESSION_KEY, raw: serialized })
  await page.reload()
  await expect(page.getByText(/Sessione non recuperabile:/)).toBeVisible()
  expect(await page.evaluate(key => localStorage.getItem(key), OPENING_SESSION_KEY)).toBe(serialized)
  expect(await progress(page)).toEqual(old)
  await page.locator('[data-family="sicilian"]').click()
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.locator(`[data-course="${short.id}"] button`).click()
  await expect.poll(async () => (await session(page)).revision).toBe(JSON.stringify(short))
  expect((await session(page)).view.step).toBe(0)
})

test('unreadable progress is not overwritten by initialization or a restored session', async ({ page }) => {
  await begin(page)
  await page.evaluate(key => localStorage.setItem(key, 'broken-progress-json'), progressKey)
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('senza sovrascriverli')
  expect(await page.evaluate(key => localStorage.getItem(key), progressKey)).toBe('broken-progress-json')
})

test('frequency retry is explicit and limited; an empty valid response never blocks training', async ({ page }) => {
  let requests = 0
  await page.unroute('https://explorer.lichess.*/**')
  await page.route('https://explorer.lichess.org/**', route => {
    requests++
    return requests === 1 ? route.fulfill({ status: 503, body: 'unavailable' })
      : route.fulfill({ json: { white: 0, draws: 0, black: 0, moves: [] } })
  })
  const source = familyJourneys('sicilian')[0]
  await begin(page, source); await play(page, source.moves[0])
  const details = page.locator('.opening-branches')
  await details.locator(':scope > summary').click()
  await expect(page.getByRole('button', { name: 'Riprova frequenze', exact: true })).toBeVisible()
  expect(requests).toBe(1)
  await page.getByRole('button', { name: 'Riprova frequenze', exact: true }).click()
  expect(requests).toBe(1)
  await page.waitForTimeout(1100)
  await page.getByRole('button', { name: 'Riprova frequenze', exact: true }).click()
  await expect(details).toContainText('Nessuna partita nel campione')
  expect(requests).toBe(2)
  await play(page, source.moves[2])
  await expect.poll(async () => (await session(page)).view.step).toBe(4)
})

test('a pending curriculum checkpoint is restored before the opponent choice is played', async ({ page }) => {
  await begin(page); await finish(page, short, 0, 'w')
  await page.getByRole('button', { name: /^Continua con / }).click()
  const pending = await session(page)
  expect(pending.revisit).toBeTruthy()
  const fen = await currentFen(page)
  await page.reload(); await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', fen)
  expect((await session(page)).curriculum).toEqual(pending.curriculum)
  expect((await session(page)).revisit).toEqual(pending.revisit)
  await page.getByRole('button', { name: /Inizia questa variante|Prosegui da questa posizione|Ripassa questo percorso/ }).click()
  await expect.poll(async () => (await session(page)).revisit).toBeNull()
  expect((await session(page)).attempt.id).toBe(pending.attempt.id)
})

test('catalog training restores its own identity independently from the previous guided curriculum', async ({ page }) => {
  await begin(page); await finish(page, short, 0, 'w')
  await page.locator('.opening-lesson-toolbar details > summary').click()
  await page.getByRole('button', { name: 'Catalogo completo', exact: true }).click()
  await page.getByRole('button', { name: 'Allenati', exact: true }).click()
  await page.getByRole('button', { name: 'Mostra un indizio', exact: true }).click()
  const before = await session(page), fen = await currentFen(page)
  expect(before.view.mode).toBe('train'); expect(before.curriculum.completed).toEqual([])
  await page.reload(); await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', fen)
  expect((await session(page)).attempt).toEqual(before.attempt)
  await expect(page.locator('.opening-hint')).toBeVisible()
})

test('switching family through the fundamentals catalog starts a valid independent curriculum', async ({ page }) => {
  await begin(page); await finish(page, short, 0, 'w')
  await page.locator('.opening-lesson-toolbar details > summary').click()
  await page.getByRole('button', { name: 'Catalogo completo', exact: true }).click()
  await page.getByRole('button', { name: 'Fondamentali', exact: true }).click()
  await page.locator('.opening-family-filter select').selectOption('french')
  await page.locator('.opening-result').first().click()
  await expect.poll(async () => (await session(page)).view.journeyId).toBe('french')
  expect((await session(page)).curriculum.completed).toEqual([])
  const fen = await currentFen(page)
  await page.reload(); await expect(page.locator('.opening-board')).toHaveAttribute('data-fen', fen)
  expect((await session(page)).view.journeyId).toBe('french')
  expect((await progress(page)).sessions[`journey:v1:${short.id}:w`].completed).toBe(1)
})

test('opening session persistence does not replace the PGN, RAV or archived game', async ({ page }) => {
  await page.goto(url + '#partita')
  const pgn = '1. e4 (1. d4 d5 (1... Nf6)) e5 *'
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByRole('textbox', { name: 'PGN da importare', exact: true }).fill(pgn)
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  const fen = await page.locator('.board-stage').getAttribute('data-fen')
  await page.getByRole('link', { name: 'Aperture', exact: true }).click()
  await page.locator('[data-family="sicilian"]').click()
  test.skip(true,'Le lezioni a domande sono state sostituite dallo studio per posizioni: vedi recall.spec.js')
  await page.locator(`[data-course="${short.id}"] button`).click()
  await play(page, short.moves[0])
  await page.evaluate(() => { location.hash = '#partita' })
  await expect(page.locator('.board-stage')).toHaveAttribute('data-fen', fen)
  for (const selector of ['.tools-menu', '.tools-game', '.game-archive']) await page.locator(`${selector} > summary`).click()
  await page.getByRole('button', { name: 'Salva partita e analisi', exact: true }).click()
  await expect(page.locator('.archive-list li')).toHaveCount(1)
  const saved = await page.evaluate(async () => {
    const { createGameArchive } = await import('/ChessProfessor/src/lib/gameArchive.js')
    const archive = createGameArchive()
    try { return (await archive.list())[0] } finally { await archive.close() }
  })
  expect(saved.pgn).toBe(pgn)
  expect(saved.pgnDocument.root.variations).toHaveLength(2)
  await page.getByRole('link', { name: 'Aperture', exact: true }).click()
  expect((await session(page)).view.step).toBe(2)
})
