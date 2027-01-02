import config from './qa-opening-browser.config.js'

// The site as Cloudflare Pages would publish it, with a pretend Supabase project answered by the tests.
const command = 'vite --config scripts/cloudflare-build.config.js'
export default { ...config, testMatch: 'cloud-account.spec.js', timeout: 120000, outputDir: '../.cache/cloud-results',
  webServer: { command: `npx ${command.replace('vite', 'vite build')} && npx ${command.replace('vite', 'vite preview')} --host 127.0.0.1 --port 4179 --strictPort`,
    env: { VITE_SUPABASE_URL: 'https://prova.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_prova' },
    cwd: '..', url: 'http://127.0.0.1:4179/', reuseExistingServer: true, timeout: 120000 } }
