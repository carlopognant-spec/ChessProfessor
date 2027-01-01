import { useEffect, useRef, useState } from 'react'
import { createMoveAudio } from '../lib/moveAudio.js'

const preference = 'chessprofessor-move-sound'
const readEnabled = () => { try { return localStorage.getItem(preference) === 'on' } catch { return false } }
export default function MoveSound({ moves = [], timeline = [], rapid = false, editing = false, event, active = true }) {
  const [enabled, setEnabled] = useState(readEnabled)
  const [notice, setNotice] = useState('')
  const audio = useRef(null)
  const previous = useRef({ moves, timeline, event })
  useEffect(() => { if (active) setEnabled(readEnabled()) }, [active])
  useEffect(() => {
    if (!enabled || !active) return
    const unlock = () => { audio.current ??= createMoveAudio(); void audio.current.unlock() }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock) }
  }, [enabled, active])
  useEffect(() => {
    const old = previous.current
    previous.current = { moves, timeline, event }
    if (!enabled || !active || rapid || editing) { audio.current?.stop(); return }
    if (event !== undefined) {
      if (event?.id != null && event.id !== old.event?.id && typeof event.san === 'string') audio.current?.play(event.san)
      return
    }
    const forward = moves.length === old.moves.length + 1 && old.moves.every((san, i) => moves[i] === san)
    const appended = timeline.length === old.timeline.length + 1 && old.timeline.every((san, i) => timeline[i] === san)
    if (forward && appended) audio.current?.play(moves.at(-1))
  }, [moves, timeline, event, rapid, editing, enabled, active])
  useEffect(() => () => { audio.current?.close(); audio.current = null }, [])
  return <div className="move-sound-control"><button type="button" aria-pressed={enabled} onClick={async () => {
    if (enabled) { audio.current?.stop(); setEnabled(false); try { localStorage.setItem(preference, 'off') } catch { setNotice('Preferenza audio non salvata.') }; return }
    audio.current ??= createMoveAudio()
    if (!await audio.current.unlock()) { setNotice('Audio non disponibile o bloccato dal browser.'); return }
    setEnabled(true); setNotice('')
    try { localStorage.setItem(preference, 'on') } catch { setNotice('Preferenza audio non salvata.') }
  }}>Suoni: {enabled ? 'attivi' : 'disattivati'}</button>
  {notice && <span role="status">{notice}</span>}</div>
}
