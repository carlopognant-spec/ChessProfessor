import { test, expect } from '@playwright/test'

const site = 'http://127.0.0.1:4179/'
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
const user = { id: '00000000-0000-0000-0000-00000000000a', aud: 'authenticated', role: 'authenticated', email: 'prova@example.com', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' }
const token = ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: user.id, role: 'authenticated', exp: 4102444800 }), 'x'].map(part => Buffer.from(part).toString('base64url')).join('.')

// The few answers of Supabase that the site uses, shared by all the simulated devices.
function pretendSupabase() {
  const tables = { study_documents: [], games: [] }, calls = []
  let clock = 0
  const stamp = () => `2027-01-02T00:00:00.${String(++clock).padStart(6, '0')}+00:00`
  const answer = async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const reply = (body, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) })
    calls.push(`${method} ${url.pathname}`)
    const body = request.postData() ? request.postDataJSON() : null
    if (url.pathname === '/auth/v1/token') return body.password === 'password-di-prova'
      ? reply({ access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user })
      : reply({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors })
    if (url.pathname === '/auth/v1/user') return reply(user)
    if (url.pathname === '/rest/v1/rpc/delete_my_account') { tables.games = []; tables.study_documents = []; return route.fulfill({ status: 204, headers: cors }) }
    const name = url.pathname.replace('/rest/v1/', ''), identity = name === 'games' ? 'id' : 'key'
    if (!tables[name] || request.headers().authorization !== `Bearer ${token}`) return reply({ message: 'denied' }, 401)
    const filter = row => [...url.searchParams].every(([field, value]) => value.startsWith('eq.') ? String(row[field] ?? user.id) === value.slice(3)
      : value.startsWith('in.') ? value.includes(row[field]) : true)
    if (method === 'GET') return reply(tables[name].filter(filter).slice(Number(url.searchParams.get('offset') ?? 0)))
    if (method === 'PATCH') return reply(tables[name].filter(filter).map(row => Object.assign(row, body, { updated_at: stamp() })))
    return reply([body].flat().map(row => {
      const saved = { ...row, updated_at: stamp() }
      tables[name] = [...tables[name].filter(old => old[identity] !== row[identity]), saved]
      return saved
    }), 201)
  }
  return { tables, calls, connect: context => context.route('https://prova.supabase.co/**', answer) }
}
async function signIn(page) {
  await page.goto(site + '#account')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill('password-di-prova')
  await page.getByRole('button', { name: 'Accedi', exact: true }).click()
}
const saved = page => expect(page.getByText(/^Partite e progressi salvati nell’account/)).toBeVisible()

test('the engine split in parts analyses a game', async ({ page }) => {
  const parts = []
  page.on('response', response => { if (/\.part\d$/.test(response.url())) parts.push(response.status()) })
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.goto(site + '#partita')
  await page.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await page.getByLabel('PGN da importare').fill('1. f3 e5 2. g4 Qh4# 0-1')
  await page.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await page.getByRole('button', { name: 'Avvia analisi', exact: true }).click()
  await expect(page.getByText('Partita salvata in Le mie partite.')).toBeVisible({ timeout: 100000 })
  await expect(page.locator('.move-button[data-ply="3"]')).toHaveAttribute('data-classification', 'blunder')
  const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(row => new URL(row.url).pathname)))).flat())
  expect(kept.filter(name => name.includes('.part'))).toHaveLength(4)
  expect(errors).toEqual([])
})

test('two devices share games and progress through the account', async ({ browser }) => {
  const supabase = pretendSupabase(), first = await browser.newContext(), second = await browser.newContext({ viewport: { width: 390, height: 844 } })
  for (const context of [first, second]) await supabase.connect(context)
  const a = await first.newPage(), b = await second.newPage()
  const errors = []; for (const page of [a, b]) page.on('pageerror', error => errors.push(error.message))

  await a.goto(site + '#partita')
  await a.getByRole('button', { name: 'Importa partita', exact: true }).click()
  await a.getByLabel('PGN da importare').fill('[White "Anna"]\n[Black "Luca"]\n[Result "1-0"]\n\n1. e4 c6 2. d4 d5 1-0')
  await a.getByRole('button', { name: 'Importa PGN', exact: true }).click()
  await a.getByRole('button', { name: 'Salva', exact: true }).click()
  await expect(a.getByText('Partita salvata in Le mie partite.')).toBeVisible()
  await a.goto(site + '#progressi')
  await a.getByRole('button', { name: 'Aggiungi alle mie aperture' }).click()
  expect(supabase.calls).toEqual([]) // nothing leaves the browser before signing in
  await signIn(a); await saved(a)
  expect(supabase.tables.games).toHaveLength(1)

  await b.goto(site + '#account')
  await b.getByLabel('Email').fill(user.email); await b.getByLabel('Password').fill('sbagliata')
  await b.getByRole('button', { name: 'Accedi', exact: true }).click()
  await expect(b.getByRole('alert')).toHaveText('Email o password non corretta.')
  if (process.env.STUDY_SHOTS) await b.screenshot({ path: `${process.env.STUDY_SHOTS}/telefono-account.png` })
  await signIn(b)
  await b.getByRole('button', { name: 'Aggiorna questa pagina' }).click()
  await saved(b)
  await b.goto(site + '#partite')
  await expect(b.getByText('Anna – Luca')).toBeVisible()
  await b.goto(site + '#progressi')
  await expect(b.getByText('Partita Italiana').first()).toBeVisible()

  // Both change the same progress: the person chooses.
  const add = async (page, family) => { await page.goto(site + '#progressi'); await page.getByRole('combobox', { name: 'Apertura', exact: true }).selectOption({ label: family })
    await page.getByRole('button', { name: 'Aggiungi alle mie aperture' }).click() }
  await add(a, 'Partita Spagnola'); await a.goto(site + '#account'); await a.getByRole('button', { name: 'Sincronizza ora' }).click(); await saved(a)
  await add(b, 'Difesa Petrov'); await b.goto(site + '#account'); await b.getByRole('button', { name: 'Sincronizza ora' }).click()
  await expect(b.getByText('sono cambiati entrambi')).toBeVisible()
  await b.getByRole('button', { name: 'Tieni quelli dell’account' }).click()
  await expect(b.getByText('sono cambiati entrambi')).toHaveCount(0)
  await saved(b)
  await b.goto(site + '#progressi')
  await expect(b.locator('.study-progress')).toHaveCount(2)
  await expect(b.locator('.study-progress').filter({ hasText: 'Partita Spagnola' })).toHaveCount(1)

  // A game deleted on one device disappears from the other.
  a.on('dialog', dialog => dialog.accept())
  await a.goto(site + '#partite'); await a.getByRole('button', { name: 'Elimina la partita' }).click()
  await expect(a.getByText('Non c’è ancora nessuna partita.')).toBeVisible()
  await a.goto(site + '#account'); await a.getByRole('button', { name: 'Sincronizza ora' }).click(); await saved(a)
  await b.goto(site + '#account'); await b.getByRole('button', { name: 'Sincronizza ora' }).click(); await saved(b)
  await b.goto(site + '#partite'); await expect(b.getByText('Non c’è ancora nessuna partita.')).toBeVisible()
  if (process.env.STUDY_SHOTS) { await a.goto(site + '#account'); await a.screenshot({ path: `${process.env.STUDY_SHOTS}/computer-account.png` }) }

  await a.goto(site + '#account'); await a.getByRole('button', { name: 'Elimina l’account' }).click()
  await expect(a.getByRole('heading', { name: 'Accedi' })).toBeVisible()
  expect(supabase.tables.study_documents).toEqual([])
  await b.goto(site + '#account'); await b.getByRole('button', { name: 'Esci', exact: true }).click()
  await expect(b.getByRole('heading', { name: 'Accedi' })).toBeVisible()
  expect(errors).toEqual([])
  await first.close(); await second.close()
})
