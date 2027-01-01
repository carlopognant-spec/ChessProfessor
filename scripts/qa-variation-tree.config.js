import config from '../playwright.config.js'
process.env.PGN_QA_PHASE = 'phase2b'

export default { ...config, testDir: '../tests/browser', expect: { ...config.expect, timeout: 10000 },
  testMatch: ['variation-tree.spec.js', 'variant-integrity-checkpoint.spec.js', 'pgn-rav.spec.js', 'pgn-import-modal.spec.js', 'game-exploration.spec.js', 'review-practice.spec.js'] }
