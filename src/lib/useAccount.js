import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CLOUD_ENABLED, CloudError, cloudClient, cloudMessage, createRemote } from './cloud.js'
import { clearLocalData, GAMES_EVENT, syncAccount } from './cloudSync.js'
import { createGameArchive } from './gameArchive.js'

const EVERY = 3 * 60 * 1000
// Two tabs must not synchronise at the same moment.
const alone = work => navigator.locks ? navigator.locks.request('chessprofessor-sync', work) : work()

export function useAccount() {
  const [user, setUser] = useState(CLOUD_ENABLED ? undefined : null) // undefined while checking
  const [recovering, setRecovering] = useState(false)
  const [sync, setSync] = useState({ busy: false, at: null, error: '', question: null, waiting: false })
  const archive = useMemo(() => createGameArchive(), [])
  const running = useRef(null)
  const userId = user?.id

  useEffect(() => {
    if (!CLOUD_ENABLED) return
    let live = true, subscription
    cloudClient().then(supabase => {
      if (!live) return
      subscription = supabase.auth.onAuthStateChange((event, session) => {
        if (!live) return
        if (event === 'PASSWORD_RECOVERY') { setRecovering(true); window.location.hash = '#account' }
        setUser(previous => previous?.id === session?.user?.id && previous ? previous : session?.user ?? null)
      }).data.subscription
    }).catch(() => { if (live) setUser(null) })
    return () => { live = false; subscription?.unsubscribe() }
  }, [])

  const run = useCallback(({ choice = null, apply = false } = {}) => {
    if (!userId) return Promise.resolve()
    if (running.current) return running.current
    setSync(state => ({ ...state, busy: true, error: '' }))
    const work = alone(async () => {
      const result = await syncAccount({ userId, remote: createRemote(await cloudClient(), userId), storage: localStorage, archive, choice, apply })
      if (result.status === 'other-owner') { setSync(state => ({ ...state, busy: false, question: 'owner' })); return }
      if (result.gamesChanged) window.dispatchEvent(new Event(GAMES_EVENT))
      // The pages read progress when they open: new progress needs a fresh start.
      if (apply && result.downloaded > result.gamesChanged) { window.location.reload(); return }
      setSync({ busy: false, at: new Date(), question: result.conflicts.length ? 'conflict' : null, waiting: result.pending > 0,
        error: result.skipped ? `${result.skipped === 1 ? 'Una partita' : `${result.skipped} partite`} dell’account non si può leggere con questa versione del sito.` : '' })
    }).catch(error => setSync(state => ({ ...state, busy: false, error: cloudMessage(error) })))
      .finally(() => { running.current = null })
    return running.current = work
  }, [userId, archive])

  useEffect(() => {
    if (!userId) return
    void run()
    const visible = () => { void run() }
    const timer = setInterval(() => { if (!document.hidden) void run() }, EVERY)
    document.addEventListener('visibilitychange', visible)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', visible) }
  }, [userId, run])

  const auth = async work => {
    try {
      const { data, error } = await work((await cloudClient()).auth)
      if (error) throw error
      return data
    } catch (error) { throw new CloudError(cloudMessage(error)) }
  }
  const back = () => window.location.origin + window.location.pathname
  return {
    enabled: CLOUD_ENABLED, user, sync, recovering, run,
    signIn: (email, password) => auth(client => client.signInWithPassword({ email, password })),
    // Without a session the address still has to be confirmed by email.
    signUp: async (email, password) => Boolean((await auth(client => client.signUp({ email, password, options: { emailRedirectTo: back() } }))).session),
    resetPassword: email => auth(client => client.resetPasswordForEmail(email, { redirectTo: back() })),
    changePassword: async password => { await auth(client => client.updateUser({ password })); setRecovering(false) },
    async signOut() {
      await run()
      await auth(client => client.signOut({ scope: 'local' }))
      setSync({ busy: false, at: null, error: '', question: null, waiting: false })
    },
    // The data of another account leave this browser before those of this one arrive.
    async replaceLocal() { await running.current; await clearLocalData({ storage: localStorage, archive }); await run({ apply: true }); window.location.reload() },
    async deleteAccount() {
      const { error } = await (await cloudClient()).rpc('delete_my_account')
      if (error) throw new CloudError(cloudMessage(error))
      localStorage.removeItem('chessprofessor.cloud-sync.v1')
      await (await cloudClient()).auth.signOut({ scope: 'local' }).catch(() => {})
      setUser(null)
    },
  }
}
