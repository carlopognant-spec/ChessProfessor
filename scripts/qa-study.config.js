import config from './qa-opening-browser.config.js'
// These pages are checked as visitors see them: real build, no laboratory tools.
export default { ...config, testMatch: ['study-pages.spec.js', 'recall.spec.js'], timeout: 120000, outputDir: '../.cache/study-results',
  webServer: { command: 'npx vite build --config scripts/qa-no-env-build.config.js && npx vite preview --config scripts/qa-no-env-build.config.js --host 127.0.0.1 --port 4178 --strictPort',
    cwd: '..', url: 'http://127.0.0.1:4178/ChessProfessor/', reuseExistingServer: true, timeout: 120000 } }
