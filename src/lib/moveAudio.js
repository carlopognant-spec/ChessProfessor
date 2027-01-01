import moveUrl from '../../public/audio/chess-move.ogg?url'
import captureUrl from '../../public/audio/chess-capture.ogg?url'
import checkUrl from '../../public/audio/chess-check.ogg?url'
import castleUrl from '../../public/audio/chess-castle.ogg?url'

export const MOVE_AUDIO_KINDS = ['move', 'capture', 'check', 'castle']
const sampleUrls = { move: moveUrl, capture: captureUrl, check: checkUrl, castle: castleUrl }

export function moveSoundKind(move) {
  if (MOVE_AUDIO_KINDS.includes(move)) return move
  if (typeof move === 'boolean') return move ? 'capture' : 'move'
  const san = typeof move === 'string' ? move : ''
  if (/[+#]/.test(san)) return 'check'
  if (/^(?:O-O|0-0)/.test(san)) return 'castle'
  return san.includes('x') ? 'capture' : 'move'
}

export function createMoveAudio(Context = globalThis.AudioContext ?? globalThis.webkitAudioContext, fetchAudio = globalThis.fetch) {
  let context, voice, loading, buffers, closed = false
  const stop = () => {
    if (!voice) return
    const previous = voice; voice = null
    previous.source.onended = null
    try { previous.source.stop() } catch { /* The short sample may already have ended. */ }
    previous.source.disconnect(); previous.gain.disconnect()
  }
  return {
    async unlock() {
      if (!Context || closed) return false
      try {
        context ??= new Context()
        const current = context
        await current.resume()
        loading ??= Promise.all(MOVE_AUDIO_KINDS.map(async kind => {
          const response = await fetchAudio(sampleUrls[kind])
          if (!response.ok) throw Error('Campione audio non disponibile')
          return [kind, await current.decodeAudioData(await response.arrayBuffer())]
        })).then(entries => { if (!closed && context === current) buffers = Object.fromEntries(entries) })
        await loading
        return !closed && context === current && current.state === 'running' && Boolean(buffers)
      } catch { loading = null; return false }
    },
    play(move = false) {
      const kind = moveSoundKind(move)
      if (closed || context?.state !== 'running' || !buffers?.[kind]) return false
      stop()
      const started = context.currentTime
      const source = context.createBufferSource(), gain = context.createGain()
      source.buffer = buffers[kind]
      gain.gain.setValueAtTime(.4, started)
      source.connect(gain); gain.connect(context.destination)
      voice = { source, gain }
      source.onended = () => {
        source.disconnect(); gain.disconnect()
        if (voice?.source === source) voice = null
      }
      source.start(started)
      return true
    },
    stop,
    close() { closed = true; stop(); context?.close().catch(() => {}); context = null; buffers = null },
  }
}
