import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { stockfishAssets } from './stockfish-assets.js'
import { checkPublicSettings } from './public-settings.js'

const file = name => fileURLToPath(new URL(`../cloudflare/${name}`, import.meta.url))
// Site for Cloudflare Pages: served from the root, with the engine split in parts.
// Everything that starts with VITE_ ends up in the public code, so only the two public Supabase settings are accepted.
checkPublicSettings(process.env)
export default {
  plugins: [react(), stockfishAssets({ split: true }), {
    name: 'cloudflare-files',
    generateBundle() {
      for (const fileName of ['_headers', '404.html']) this.emitFile({ type: 'asset', fileName, source: fs.readFileSync(file(fileName)) })
    },
  }],
  publicDir: false,
  envDir: fileURLToPath(new URL('./qa-empty-env/', import.meta.url)),
  base: '/',
  build: { outDir: 'dist-cloudflare' },
}
