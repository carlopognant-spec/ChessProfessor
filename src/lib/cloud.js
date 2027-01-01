// Accounts exist only where the site was built with its two public Supabase settings.
const url = import.meta.env?.VITE_SUPABASE_URL, key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY
export const CLOUD_ENABLED = Boolean(url && key)

let client
// The library is downloaded only when it is needed.
export const cloudClient = () => client ??= import('@supabase/supabase-js').then(({ createClient }) =>
  createClient(url, key, { auth: { flowType: 'pkce', storageKey: 'chessprofessor.account' } }))
  .catch(error => { client = undefined; throw error })

export class CloudError extends Error {}
const MESSAGES = {
  invalid_credentials: 'Email o password non corretta.',
  email_not_confirmed: 'Conferma prima l’indirizzo dal messaggio che hai ricevuto per email.',
  user_already_exists: 'C’è già un account con questa email. Prova ad accedere.',
  weak_password: 'Password troppo semplice: scegline una più lunga.',
  email_address_invalid: 'Questo indirizzo email non è valido.',
  email_address_not_authorized: 'Il sito non può ancora inviare email a questo indirizzo.',
  over_email_send_rate_limit: 'Troppe email inviate. Riprova fra un’ora.',
  over_request_rate_limit: 'Troppi tentativi. Aspetta qualche minuto.',
  same_password: 'La password nuova è uguale a quella di prima.',
  signup_disabled: 'Le iscrizioni sono chiuse.',
}
export function cloudMessage(error) {
  if (error instanceof CloudError) return error.message
  if (MESSAGES[error?.code]) return MESSAGES[error.code]
  if (/too_many_games/.test(error?.message)) return 'Hai raggiunto il limite di 2.000 partite per account.'
  if (error?.name === 'AuthRetryableFetchError' || /fetch|network/i.test(error?.message ?? '')) return 'Il servizio degli account non risponde. Controlla la connessione e riprova.'
  return 'Operazione non riuscita. Riprova fra poco.'
}
const need = ({ data, error }) => { if (error) throw error; return data }

export function createRemote(supabase, userId) {
  const documents = () => supabase.from('study_documents'), games = () => supabase.from('games')
  return {
    documents: async () => need(await documents().select('key,value,updated_at').eq('user_id', userId)),
    // Returns null when the row is no longer the one this browser knows.
    async saveDocument(key, value, at) {
      if (at) return need(await documents().update({ value }).eq('user_id', userId).eq('key', key).eq('updated_at', at).select('updated_at'))[0]?.updated_at ?? null
      const { data, error } = await documents().insert({ key, value }).select('updated_at')
      if (error?.code === '23505') return null
      return need({ data, error })[0].updated_at
    },
    async gameIndex() {
      const rows = []
      for (;;) {
        const page = need(await games().select('id,saved_at,analyzed,deleted,updated_at').eq('user_id', userId).order('id').range(rows.length, rows.length + 499))
        rows.push(...page)
        if (page.length < 500) return rows
      }
    },
    games: async ids => need(await games().select('id,data,updated_at').eq('user_id', userId).in('id', ids)),
    saveGames: async rows => need(await games().upsert(rows.map(row => ({ ...row, user_id: userId })), { onConflict: 'user_id,id' }).select('id,updated_at')),
  }
}
