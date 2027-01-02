// Joins the engine parts while they download, then starts the original Stockfish worker unchanged.
const stem = '__STEM__', parts = Number('__PARTS__'), bytes = Number('__BYTES__')
const originalFetch = self.fetch.bind(self)
const wasmUrl = new URL(stem + '.wasm', self.location.href).href
self.fetch = (input, options) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? input, self.location.href).href
  if (url !== wasmUrl) return originalFetch(input, options)
  let index = 0, reader = null, received = 0
  const body = new ReadableStream({
    async pull(controller) {
      try {
        for (;;) {
          if (!reader) {
            if (index === parts) {
              if (received !== bytes) throw new Error('Engine download incomplete')
              return controller.close()
            }
            const response = await originalFetch(`${wasmUrl}.part${index++}`)
            if (!response.ok || response.headers.get('Content-Type')?.startsWith('text/html')) throw new Error('Engine part unavailable')
            reader = response.body.getReader()
          }
          const { done, value } = await reader.read()
          if (done) { reader = null; continue }
          received += value.byteLength
          return controller.enqueue(value)
        }
      } catch (error) { controller.error(error) }
    },
  })
  return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(bytes) } }))
}
importScripts(`${stem}-engine.js`)
