import { expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createMoveAudio, moveSoundKind, MOVE_AUDIO_KINDS } from '../src/lib/moveAudio.js'

function setup(fetchAudio = vi.fn(async url => ({ ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer }))) {
  const voices = [], gains = []
  let context
  class Context {
    constructor() { context = this; this.currentTime = 0; this.state = 'suspended'; this.destination = {} }
    resume() { this.state = 'running'; return Promise.resolve() }
    close() { this.state = 'closed'; return Promise.resolve() }
    decodeAudioData(bytes) { return Promise.resolve({ sample: new TextDecoder().decode(bytes) }) }
    createBufferSource() {
      const source = { connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }
      voices.push(source); return source
    }
    createGain() {
      const gain = { gain: { setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }
      gains.push(gain); return gain
    }
  }
  return { audio: createMoveAudio(Context, fetchAudio), voices, gains, fetchAudio, context: () => context }
}

it('routes one sound per SAN with check priority and preserves boolean callers', () => {
  for (const [san, kind] of [['e4', 'move'], ['Nxf7', 'capture'], ['Qxf7#', 'check'], ['O-O', 'castle'], ['O-O-O+', 'check'], ['0-0', 'castle'], [true, 'capture'], [false, 'move']]) {
    expect(moveSoundKind(san)).toBe(kind)
  }
  for (const kind of MOVE_AUDIO_KINDS) expect(moveSoundKind(kind)).toBe(kind)
})

it('loads samples once, plays rapid distinct moves and stops the previous voice instead of overlapping', async () => {
  const { audio, voices, gains, fetchAudio, context } = setup()
  expect(audio.play()).toBe(false); expect(fetchAudio).not.toHaveBeenCalled()
  expect(await audio.unlock()).toBe(true)
  expect(await audio.unlock()).toBe(true)
  expect(fetchAudio).toHaveBeenCalledTimes(4)
  expect(audio.play('e4')).toBe(true)
  expect(audio.play('Nxf7')).toBe(true)
  expect(voices).toHaveLength(2)
  for (const san of ['Qh5+', 'O-O']) {
    expect(audio.play(san)).toBe(true)
  }
  expect(voices.map(source => source.buffer.sample.match(/chess-(.+)\.ogg/)[1])).toEqual(MOVE_AUDIO_KINDS)
  expect(gains.every(gain => gain.gain.setValueAtTime.mock.calls[0][0] === .4)).toBe(true)
  expect(voices[0].stop).toHaveBeenCalledOnce()
  expect(voices[0].disconnect).toHaveBeenCalledOnce()
  expect(voices.slice(0, -1).every(source => source.stop.mock.calls.length === 1 && source.disconnect.mock.calls.length === 1)).toBe(true)
  voices.at(-1).onended()
  audio.close(); expect(context().state).toBe('closed')
  expect(audio.play()).toBe(false)
  expect(await audio.unlock()).toBe(false)
})

it('stops the current source immediately without replaying it later', async () => {
  const { audio, voices } = setup()
  await audio.unlock(); audio.play('e4'); audio.stop(); audio.stop()
  expect(voices).toHaveLength(1)
  expect(voices[0].stop).toHaveBeenCalledOnce()
  expect(voices[0].onended).toBeNull()
})

it('handles browser denial and sample-loading errors without oscillators or playback', async () => {
  class Denied { constructor() { throw Error('denied') } }
  const denied = createMoveAudio(Denied)
  expect(await denied.unlock()).toBe(false)
  expect(denied.play()).toBe(false)
  const { audio, voices } = setup(vi.fn(async () => ({ ok: false })))
  expect(await audio.unlock()).toBe(false)
  expect(audio.play()).toBe(false)
  expect(voices).toHaveLength(0)
})

it('closing while samples load cannot re-enable or replay audio', async () => {
  let finish
  const response = new Promise(resolve => { finish = resolve })
  const { audio, voices } = setup(() => response)
  const unlocking = audio.unlock()
  await Promise.resolve()
  audio.close()
  finish({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })
  expect(audio.play('e4')).toBe(false)
  expect(voices).toHaveLength(0)
  expect(await audio.unlock()).toBe(false)
  expect(await unlocking).toBe(false)
})

it('ships distinct short Vorbis recordings with source hashes and the original CC0 license', () => {
  const provenance = readFileSync(new URL('../public/audio/PROVENANCE.md', import.meta.url), 'utf8')
  const hashes = new Set()
  for (const kind of MOVE_AUDIO_KINDS) {
    const bytes = readFileSync(new URL(`../public/audio/chess-${kind}.ogg`, import.meta.url))
    expect(bytes.subarray(0, 4).toString()).toBe('OggS')
    expect(bytes.includes(Buffer.from('vorbis'))).toBe(true)
    const hash = createHash('sha256').update(bytes).digest('hex')
    expect(provenance).toContain(hash); hashes.add(hash)
    const identification = bytes.indexOf(Buffer.from([1, ...Buffer.from('vorbis')]))
    const rate = bytes.readUInt32LE(identification + 12)
    let last = 0n
    for (let offset = bytes.indexOf('OggS'); offset >= 0; offset = bytes.indexOf('OggS', offset + 4)) {
      const granule = bytes.readBigUInt64LE(offset + 6)
      if (granule < 2n ** 63n) last = granule
    }
    expect(Number(last) / rate).toBeGreaterThan(.1)
    expect(Number(last) / rate).toBeLessThan(.4)
  }
  expect(hashes.size).toBe(4)
  expect(readFileSync(new URL('../public/audio/KENNEY-LICENSE.txt', import.meta.url), 'utf8')).toContain('Creative Commons Zero, CC0')
})
