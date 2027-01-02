import { test, expect } from '@playwright/test'
import { Chess } from 'chess.js'

const url = 'http://127.0.0.1:4178/ChessProfessor/'
const shots = process.env.STUDY_SHOTS
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` })
const side = page => page.getByRole('region', { name: 'Esercizio' })
const pgn = '[White "Anna"]\n[Black "Prova_1"]\n[Date "2026.12.20"]\n[Result "1-0"]\n\n1. e4 c6 2. d4 d5 3. e5 a6 4. Nf3 h6 1-0'

async function drag(page, from, to) {
  const square = name => page.locator(`#recall-board-square-${name}`)
  await square(from).click(); await square(to).click()
}
// Plays what the page itself shows after asking for the move, or knows it from the arrow.
async function answer(page, san) {
  const board = page.locator('.study-play-board[data-position]')
  const move = new Chess(await board.getAttribute('data-position')).move(san)
  await drag(page, move.from, move.to)
}

for (const [device, viewport] of [['computer', { width: 1366, height: 820 }], ['telefono', { width: 390, height: 844 }]]) test(`${device}: a whole session on the Caro-Kann`, async ({ page }) => {
  await page.setViewportSize(viewport)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.route('https://api.chess.com/**', route => route.fulfill({ json: route.request().url().endsWith('archives')
    ? { archives: ['https://api.chess.com/pub/player/prova_1/games/2026/12'] } : { games: [{ rules: 'chess', end_time: 1, pgn }] } }))
  await page.goto(url + '#partite')
  await page.getByLabel('Nome utente su Chess.com').fill('Prova_1')
  await page.getByRole('button', { name: 'Importa partite' }).click()
  await expect(page.getByText('Una partita nuova.')).toBeVisible()
  await page.goto(url + '#aperture')
  await page.locator('[data-family="caro"]').click()
  await expect(page.getByRole('heading', { name: 'La sessione di oggi' })).toBeVisible()
  await expect(page.getByText('2... a6')).toHaveCount(0)
  await expect(page.getByText('3... a6')).toBeVisible()
  await fits(); await shot(page, `${device}-caro`)

  await page.getByRole('button', { name: 'Comincia', exact: true }).click()
  const line = ['c6', 'd5', 'dxe4', 'Bf5', 'Bg6']
  for (const san of line) {
    await expect(side(page).getByRole('heading')).toHaveText(`Nuova mossa: ${san}`)
    if (san === 'Bf5') { await fits(); await shot(page, `${device}-impara`) }
    await answer(page, san)
    await expect(side(page).getByRole('heading')).toHaveText('Giusto.')
    if (san === 'Bf5') await shot(page, `${device}-spiegazione`)
    await side(page).getByRole('button', { name: 'Avanti' }).click()
  }
  for (const san of line) { await expect(side(page).getByRole('heading')).toHaveText('Dove va il pezzo evidenziato?'); await answer(page, san); await expect(side(page).getByRole('heading')).toHaveText('Giusto.'); await expect(side(page).getByRole('heading')).not.toHaveText('Giusto.') }
  for (const san of line) { await expect(side(page).getByRole('heading')).toHaveText('Adesso senza aiuti'); await answer(page, san); await expect(side(page).getByRole('heading')).toHaveText('Giusto.'); if (san !== 'Bg6') await expect(side(page).getByRole('heading')).not.toHaveText('Giusto.') }
  await expect(page.getByRole('heading', { name: 'Il piano' })).toBeVisible()
  await shot(page, `${device}-piano`)
  await page.getByRole('button', { name: 'Avanti' }).click()
  // The mixed part: the page tells the move when asked, and the same position comes back.
  let shown = 0, fromGame = false
  while (!await page.getByRole('heading', { name: 'Sessione finita' }).isVisible()) {
    const heading = side(page).getByRole('heading')
    if (await heading.textContent().catch(() => 'Giusto.') === 'Giusto.') { await page.waitForTimeout(100); continue }
    if (await heading.textContent() === 'Da una tua partita') { fromGame = true; await expect(side(page)).toContainText('Qui avevi giocato a6'); await fits(); await shot(page, `${device}-mischia`) }
    const show = side(page).getByRole('button', { name: 'Mostra la mossa' })
    await show.click()
    const san = (await heading.textContent()).match(/^Qui si gioca (.+)\.$/)[1]
    await answer(page, san)
    await expect(heading).toHaveText('Giusto.')
    await side(page).getByRole('button', { name: 'Avanti' }).click()
    if (++shown > 40) throw Error('La sessione non finisce.')
  }
  expect(fromGame).toBe(true)
  await fits(); await shot(page, `${device}-fine`)
  await page.getByRole('button', { name: 'Ho finito' }).click()
  await expect(page.locator('[data-course="caro"]')).toContainText('5 mosse su 16')

  // The next sitting brings a similar line and its fork.
  await page.getByRole('button', { name: 'Comincia', exact: true }).click()
  const fork = page.getByRole('region', { name: 'Riconosci la variante' })
  while (!await page.getByRole('heading', { name: 'Che variante è?' }).isVisible()) {
    if (await page.getByRole('heading', { name: 'Il piano' }).isVisible()) { await page.getByRole('button', { name: 'Avanti' }).click(); continue }
    if (await fork.isVisible()) { await page.waitForTimeout(100); continue }
    const heading = side(page).getByRole('heading')
    if (await heading.textContent().catch(() => 'Giusto.') === 'Giusto.') { const next = side(page).getByRole('button', { name: 'Avanti' }); if (await next.isVisible()) await next.click(); else await page.waitForTimeout(100); continue }
    const show = side(page).getByRole('button', { name: 'Mostra la mossa' })
    if (await show.isVisible()) await show.click()
    const text = await heading.textContent()
    await answer(page, text.match(/(?:Qui si gioca |Nuova mossa: )([^ ]+?)\.?$/)[1])
    await expect(heading).toHaveText('Giusto.')
  }
  // The opponent moves, the learner names the variation and answers; then the other move on the same board.
  const reply = { 'caro:advance': ['c8', 'f5', 'Bf5'], caro: ['d5', 'e4', 'dxe4'] }
  const tap = async square => page.locator(`#fork-board-square-${square}`).click()
  const first = await fork.getByText('3. e5').isVisible() ? 'caro:advance' : 'caro', second = first === 'caro' ? 'caro:advance' : 'caro'
  await fits(); await shot(page, `${device}-riconosci`)
  await fork.locator(`[data-name="${first}"]`).click()
  await expect(fork.getByText('Sì: con')).toBeVisible()
  await tap('a7'); await tap('a6')
  await expect(fork.getByRole('heading')).toHaveText(`Qui si gioca ${reply[first][2]}.`)
  await tap(reply[first][0]); await tap(reply[first][1])
  await expect(fork.getByRole('heading')).toHaveText('Giusto.')
  await shot(page, `${device}-risposta`)
  await fork.getByRole('button', { name: 'E se cambia mossa?' }).click()
  await expect(fork.getByRole('heading')).toHaveText('Torniamo indietro di una mossa')
  await expect(fork.getByRole('heading')).toHaveText('E tu che cosa giochi?')
  await fits(); await shot(page, `${device}-cambia`)
  await tap(reply[second][0]); await tap(reply[second][1])
  await expect(fork.getByRole('heading')).toHaveText('Giusto.')
  await fork.getByRole('button', { name: 'Avanti' }).click()
  await expect(side(page).getByText('Posizione a sorpresa')).toBeVisible()
  await side(page).locator('summary').click()
  await expect(side(page).getByLabel('Scrivi la mossa')).toBeVisible()
  await page.getByRole('button', { name: 'Esci' }).click()
  await page.reload()
  await page.locator('[data-family="caro"]').click()
  await expect(page.locator('[data-course="caro"]')).toContainText('5 mosse su 16')
  expect(errors).toEqual([])
})

test('the day after, the home page opens the review', async ({ page }) => {
  await page.goto(url)
  const { recallDeck } = await import('../../src/lib/recall.js')
  const ids = recallDeck('caro', 'b').lines.get('caro').slice(0, 5).map(row => row.id)
  await page.evaluate(ids => localStorage.setItem('chessprofessor.recall.v1', JSON.stringify({ version: 1, games: {}, imported: [],
    items: Object.fromEntries(ids.map(id => [id, { stage: 0, due: '2026-01-02', last: '2026-01-01', misses: 0 }])) })), ids)
  await page.reload()
  await expect(page.getByText('5 posizioni tornano oggi, con il Nero.')).toBeVisible()
  await shot(page, 'computer-oggi')
  await page.goto(url + '#allenamento')
  await expect(page.getByText('Nero, 5 posizioni')).toBeVisible()
  await page.goto(url + '#aperture')
  await expect(page.locator('[data-recall-due="caro"]')).toContainText('5 posizioni da ripassare')
  await expect(page.getByText('Nessun ripasso in scadenza.')).toHaveCount(0)
  await page.locator('[data-recall-due="caro"]').getByRole('button').click()
  await expect(side(page).getByText('Posizione a sorpresa')).toBeVisible()
  await page.getByRole('button', { name: 'Esci' }).click()
  await page.getByRole('button', { name: 'Tutte le aperture' }).click()
  await page.getByRole('searchbox').fill('Van der Wiel')
  await expect(page.locator('[data-family]')).toHaveCount(1)
  await expect(page.locator('[data-family="caro"]')).toContainText('23 varianti')
  await page.goto(url + '#oggi')
  await page.getByRole('button', { name: 'Inizia il ripasso' }).click()
  await expect(side(page).getByText('Posizione a sorpresa')).toBeVisible()
  await page.getByRole('button', { name: 'Esci' }).click()
  await page.getByRole('button', { name: 'Con il Bianco' }).click()
  await page.locator('[data-course="caro:advance"]').click()
  await expect(side(page).getByRole('heading')).toHaveText('Nuova mossa: e4')
  await page.goto(url + '#aperture')
  await expect(side(page)).toBeVisible()
})

for (const [family, moves, side] of [['kings-indian', ['Nf6', 'g6', 'Bg7', 'd6', 'O-O'], 'Nero'], ['english', ['c4', 'Nc3', 'g3', 'cxd5', 'Bg2'], 'Bianco']]) test(`${family}: the first moves and the added lines`, async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(url + '#aperture')
  await page.locator(`[data-family="${family}"]`).click()
  const { recallDeck } = await import('../../src/lib/recall.js')
  const deck = recallDeck(family, side === 'Nero' ? 'b' : 'w')
  await expect(page.locator('[data-course]')).toHaveCount(deck.courses.length)
  await shot(page, family)
  await page.getByRole('button', { name: 'Comincia', exact: true }).click()
  for (const san of moves) {
    await expect(page.getByRole('region', { name: 'Esercizio' }).getByRole('heading')).toHaveText(`Nuova mossa: ${san}`)
    await answer(page, san)
    await expect(page.getByRole('region', { name: 'Esercizio' }).getByRole('heading')).toHaveText('Giusto.')
    await page.getByRole('region', { name: 'Esercizio' }).getByRole('button', { name: 'Avanti' }).click()
  }
  await page.getByRole('button', { name: 'Esci' }).click()
  const added = deck.courses.at(-1)
  await page.locator(`[data-course="${added.id}"]`).click()
  await expect(page.getByText(added.title).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('every opening uses the same method, from its own side', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const { RECALL_FAMILIES, defaultSide, recallDeck } = await import('../../src/lib/recall.js')
  await page.goto(url + '#aperture')
  await expect(page.locator('[data-family]')).toHaveCount(RECALL_FAMILIES.length)
  for (const family of RECALL_FAMILIES) {
    await page.locator(`[data-family="${family}"]`).click()
    const deck = recallDeck(family, defaultSide(family))
    await expect(page.locator('[data-course]')).toHaveCount(deck.courses.length)
    await page.getByRole('button', { name: 'Comincia', exact: true }).click()
    await expect(side(page).getByRole('heading')).toHaveText(`Nuova mossa: ${deck.lines.get(family)[0] && deck.items.get(deck.lines.get(family)[0].id).san}`)
    await page.getByRole('button', { name: 'Esci' }).click()
    await page.getByRole('button', { name: 'Tutte le aperture' }).click()
  }
  expect(errors).toEqual([])
})

for (const [device, width, family] of [['computer', 1366, 'caro'], ['telefono', 390, 'english']]) test(`${device}: punishes the opponent's mistakes in ${family}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const { mistakesOf } = await import('../../src/data/recallMistakes.js')
  const rows = mistakesOf(family), panel = page.getByRole('region', { name: 'Punisci l’errore' }), board = page.locator('.study-play-board[data-position]')
  const turn = (await import('../../src/lib/recall.js')).defaultSide(family)
  const play = async san => {
    await expect.poll(async () => new Chess(await board.getAttribute('data-position')).turn()).toBe(turn)
    const move = new Chess(await board.getAttribute('data-position')).move(san)
    await page.locator(`#punish-board-square-${move.from}`).click(); await page.locator(`#punish-board-square-${move.to}`).click()
  }
  await page.goto(url + '#aperture')
  await page.locator(`[data-family="${family}"]`).click()
  await expect(panel).toContainText(`0 su ${rows.length} puniti`)
  await shot(page, `${device}-punisci-inizio`)
  await panel.getByRole('button', { name: 'Trova gli errori' }).click()
  for (const [index, row] of rows.slice(0, 5).entries()) {
    await expect(panel.getByRole('heading')).toHaveText('È un errore. Come lo punisci?')
    if (index === 0) await shot(page, `${device}-punisci-errore`)
    if (index === 0) await expect(board.getByRole('button', { name: 'Re bianco', exact: true })).toHaveCount(1)
    if (index === 1) { // A wrong try and two hints: this one is not counted.
      await panel.getByText('Altre opzioni').click()
      await panel.getByRole('textbox', { name: 'Scrivi la mossa' }).fill(turn === 'b' ? 'a6' : 'a3')
      await panel.getByRole('button', { name: 'Gioca' }).click()
      await expect(panel).toContainText('non basta')
      await panel.getByRole('button', { name: 'Un indizio' }).click()
      await panel.getByRole('button', { name: 'Mostra la mossa' }).click()
      await shot(page, `${device}-punisci-aiuto`)
    }
    for (let i = 0; i < row.answer.length; i += 2) {
      if (i) await expect(panel.getByRole('heading')).toHaveText('E adesso?')
      await play(row.answer[i])
    }
    await expect(panel).toContainText(row.why)
    if (index === 1) await shot(page, `${device}-punisci-perche`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await panel.getByRole('button', { name: 'Avanti' }).click()
  }
  await expect(page.getByText('Ne hai puniti 4 su 5 senza aiuto.')).toBeVisible()
  await page.getByRole('button', { name: 'Ho finito' }).click()
  await page.reload()
  await page.locator(`[data-family="${family}"]`).click()
  await expect(panel).toContainText(`4 su ${rows.length} puniti`)
  expect(errors).toEqual([])
})
