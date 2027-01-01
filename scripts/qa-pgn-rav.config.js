import config from '../playwright.config.js'

export default { ...config, expect: { ...config.expect, timeout: 10000 }, testDir: '../tests/browser',
  testMatch: ['pgn-rav.spec.js', 'pgn-import-modal.spec.js', 'variant-integrity-checkpoint.spec.js', 'game-exploration.spec.js', 'review-practice.spec.js'] }
