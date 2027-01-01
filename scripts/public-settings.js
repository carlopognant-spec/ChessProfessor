const ALLOWED = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']

function jwtRole(key) {
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role } catch { return null }
}
// Stops the build before a secret can reach the published code.
export function checkPublicSettings(env) {
  const extra = Object.keys(env).filter(name => name.startsWith('VITE_') && env[name] && !ALLOWED.includes(name))
  if (extra.length) throw new Error(`Queste impostazioni diventerebbero pubbliche: ${extra.join(', ')}. Toglile prima di pubblicare.`)
  const [url, key] = ALLOWED.map(name => env[name]?.trim() ?? '')
  if (!url && !key) return
  if (!url || !key) throw new Error(`Servono entrambe: ${ALLOWED.join(' e ')}.`)
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/.test(url) && !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw new Error('VITE_SUPABASE_URL deve essere l’indirizzo https del progetto Supabase.')
  if (!key.startsWith('sb_publishable_') && jwtRole(key) !== 'anon') {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY deve essere la chiave pubblica di Supabase (sb_publishable_…), mai quella segreta.')
  }
}
