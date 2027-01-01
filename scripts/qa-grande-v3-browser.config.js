import config from '../playwright.config.js'

export default {
  ...config,
  testDir: '../tests/browser',
  testMatch: 'grande-v3-smoke.spec.js',
  webServer: { env: { VITE_DIAGNOSTICS: '1' },
    command: 'npm run preview -- --config scripts/qa-no-env-build.config.js --host 127.0.0.1 --port 4176 --strictPort',
    url: 'http://127.0.0.1:4176/ChessProfessor/',
    reuseExistingServer: false,
  },
}
