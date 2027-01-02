import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENGINE_CONFIG } from '../src/lib/engineConfig.js'

const root = fileURLToPath(new URL('../', import.meta.url))
// Cloudflare Pages refuses files over 25 MiB: there the engine is served in parts and joined by the worker.
export const ENGINE_PART_BYTES = 24 * 1024 * 1024
export const engineStem = ENGINE_CONFIG.engine.workerFile.replace(/\.js$/, '')
export const enginePartCount = size => Math.ceil(size / ENGINE_PART_BYTES)
export const engineParts = bytes => Array.from({ length: enginePartCount(bytes.length) },
  (_, index) => bytes.subarray(index * ENGINE_PART_BYTES, (index + 1) * ENGINE_PART_BYTES))

export function stockfishAssets({ split = false } = {}) {
  const packageRoot = path.join(root, 'node_modules/stockfish')
  const assets = new Map([
    [ENGINE_CONFIG.engine.workerFile, path.join(packageRoot, 'bin/stockfish-19-single.js')],
    [ENGINE_CONFIG.engine.wasmFile, path.join(packageRoot, 'bin/stockfish-19-single.wasm')],
    ['stockfish-Copying.txt', path.join(packageRoot, 'Copying.txt')],
    ['engine-cache-sw.js', path.join(root, 'public/engine-cache-sw.js')],
  ])
  function validate() {
    const info = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'))
    if (info.version !== ENGINE_CONFIG.engine.packageVersion) throw new Error('Versione npm Stockfish diversa dalla configurazione')
    for (const filename of assets.values()) if (fs.statSync(filename).size > 100000000) throw new Error('Asset Stockfish oltre 100 MB')
  }
  return {
    name: 'stockfish-assets',
    buildStart: validate,
    config: () => split ? { define: { 'import.meta.env.VITE_ENGINE_PARTS':
      JSON.stringify(String(enginePartCount(fs.statSync(assets.get(ENGINE_CONFIG.engine.wasmFile)).size))) } } : undefined,
    configureServer(server) {
      validate()
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url, 'http://localhost').pathname
        const name = pathname.startsWith(server.config.base) ? pathname.slice(server.config.base.length) : pathname.slice(1)
        const filename = assets.get(name)
        if (!filename || !['GET', 'HEAD'].includes(request.method)) return next()
        response.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.js') ? 'text/javascript' : 'text/plain')
        response.setHeader('Content-Length', fs.statSync(filename).size)
        response.setHeader('Cache-Control', name === 'engine-cache-sw.js' ? 'no-cache' : 'public, max-age=31536000, immutable')
        if (request.method === 'HEAD') return response.end()
        const stream = fs.createReadStream(filename)
        stream.on('error', error => response.destroy(error))
        stream.pipe(response)
      })
    },
    generateBundle() {
      const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source })
      for (const [fileName, filename] of assets) {
        const source = fs.readFileSync(filename)
        if (!split || !fileName.startsWith(engineStem)) emit(fileName, source)
        else if (fileName.endsWith('.wasm')) engineParts(source).forEach((part, index) => emit(`${fileName}.part${index}`, part))
        else {
          // The original worker stays untouched next to the small loader that joins the parts.
          emit(`${engineStem}-engine.js`, source)
          const size = fs.statSync(assets.get(ENGINE_CONFIG.engine.wasmFile)).size
          emit(fileName, fs.readFileSync(path.join(root, 'scripts/engine-parts-worker.js'), 'utf8')
            .replace('__STEM__', engineStem).replace('__PARTS__', enginePartCount(size)).replace('__BYTES__', size))
        }
      }
    },
  }
}
