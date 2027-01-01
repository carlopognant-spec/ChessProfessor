import config from '../playwright.config.js'
process.env.PGN_QA_PHASE = 'phase2c'

export default { ...config, testDir: '../tests/browser', expect: { ...config.expect, timeout: 10000 },
  testMatch: ['branch-engine.spec.js', 'variation-tree.spec.js', 'pgn-rav.spec.js', 'pgn-import-modal.spec.js', 'game-exploration.spec.js', 'review-practice.spec.js'] }
