import { useState } from 'react'
import './study.css'

const MIN = 8

function Form({ title, fields, action, onSubmit, children }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState('')
  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true); setProblem('')
    try { await onSubmit({ email: data.get('email')?.trim(), password: data.get('password') }) }
    catch (error) { setProblem(error.message) }
    setBusy(false)
  }
  return <form className="study-card account-form" onSubmit={submit}>
    <h2>{title}</h2>
    {fields.includes('email') && <label>Email<input name="email" type="email" autoComplete="email" required /></label>}
    {fields.includes('password') && <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>}
    {fields.includes('new') && <label>Password, almeno {MIN} caratteri<input name="password" type="password" autoComplete="new-password" minLength={MIN} required /></label>}
    <button className="primary" disabled={busy}>{busy ? 'Un momento…' : action}</button>
    {problem && <p role="alert">{problem}</p>}
    {children}
  </form>
}

function SignedOut({ account }) {
  const [mode, setMode] = useState('in'), [message, setMessage] = useState('')
  const change = next => { setMode(next); setMessage('') }
  const link = (next, text) => <button type="button" onClick={() => change(next)}>{text}</button>
  return <>
    <p className="study-lead">Con un account ritrovi partite e progressi su ogni dispositivo. Il sito funziona anche senza.</p>
    {message ? <div className="study-card"><p role="status">{message}</p>{link('in', 'Torna all’accesso')}</div>
      : mode === 'up' ? <Form key="up" title="Crea un account" fields={['email', 'new']} action="Crea l’account" onSubmit={async ({ email, password }) => {
        if (!await account.signUp(email, password)) setMessage('Ti abbiamo mandato un’email: apri il collegamento per confermare l’indirizzo, poi accedi.')
      }}><p>Salviamo la tua email, le partite e i progressi. Puoi eliminare tutto da questa pagina quando vuoi.</p>{link('in', 'Ho già un account')}</Form>
      : mode === 'reset' ? <Form key="reset" title="Password dimenticata" fields={['email']} action="Invia il collegamento" onSubmit={async ({ email }) => {
        await account.resetPassword(email); setMessage('Se l’indirizzo ha un account, riceverai un’email. Apri il collegamento in questo stesso browser.')
      }}>{link('in', 'Torna all’accesso')}</Form>
      : <Form key="in" title="Accedi" fields={['email', 'password']} action="Accedi" onSubmit={({ email, password }) => account.signIn(email, password)}>
        <div className="study-actions">{link('up', 'Crea un account')}{link('reset', 'Password dimenticata')}</div></Form>}
  </>
}

function SignedIn({ account }) {
  const { user, sync } = account
  const [problem, setProblem] = useState('')
  const attempt = work => { setProblem(''); work().catch(error => setProblem(error.message)) }
  return <>
    <section className="study-card"><h2>{user.email}</h2>
      <p role="status">{sync.busy ? 'Sincronizzo…' : sync.at ? `Partite e progressi salvati nell’account alle ${sync.at.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.` : 'Non ancora sincronizzato.'}</p>
      {sync.error && <p role="alert">{sync.error}</p>}
      <div className="study-actions">
        <button type="button" className="primary" disabled={sync.busy || Boolean(sync.question)} onClick={() => account.run({ apply: true })}>Sincronizza ora</button>
        <button type="button" disabled={sync.busy} onClick={() => attempt(account.signOut)}>Esci</button></div></section>
    <section><h2>Elimina l’account</h2>
      <p>Cancella per sempre l’account, con le partite e i progressi salvati online. Quelli in questo browser restano.</p>
      <button type="button" onClick={() => {
        if (window.confirm('Eliminare per sempre l’account e i dati salvati online? Non si può annullare.')) attempt(account.deleteAccount)
      }}>Elimina l’account</button>
      {problem && <p role="alert">{problem}</p>}</section>
  </>
}

// Shown on every page: a choice here decides which progress is kept.
export function AccountNotice({ account }) {
  const { sync, user } = account
  if (!user || (!sync.question && !sync.waiting)) return null
  if (sync.question === 'owner') return <div className="notice account-notice" role="alert">
    <p>In questo browser ci sono partite e progressi di un altro account. Per non mescolarli, la sincronizzazione è ferma.</p>
    <div className="study-actions"><button type="button" onClick={() => {
      if (window.confirm('Togliere da questo browser le partite e i progressi dell’altro account? Quelli non ancora sincronizzati andranno persi.')) void account.replaceLocal()
    }}>Sostituisci con i miei dati</button></div></div>
  if (sync.question === 'conflict') return <div className="notice account-notice" role="alert">
    <p>I progressi di questo browser e quelli dell’account sono cambiati entrambi. Quali vuoi tenere? Le partite restano tutte.</p>
    <div className="study-actions">
      <button type="button" disabled={sync.busy} onClick={() => account.run({ choice: 'device', apply: true })}>Tieni quelli di questo browser</button>
      <button type="button" disabled={sync.busy} onClick={() => account.run({ choice: 'account', apply: true })}>Tieni quelli dell’account</button></div></div>
  return <div className="notice account-notice" role="status">
    <p>Nell’account ci sono progressi più recenti, da un altro dispositivo.</p>
    <div className="study-actions"><button type="button" disabled={sync.busy} onClick={() => account.run({ apply: true })}>Aggiorna questa pagina</button></div></div>
}

export default function AccountPage({ account }) {
  return <main className="study-page study-text">
    <header className="study-header"><h1>Account</h1></header>
    {account.recovering ? <Form title="Scegli una password nuova" fields={['new']} action="Salva la password" onSubmit={({ password }) => account.changePassword(password)} />
      : account.user === undefined ? <p role="status">Controllo l’accesso…</p>
        : account.user ? <SignedIn account={account} /> : <SignedOut account={account} />}
  </main>
}
