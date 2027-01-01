import config from './qa-long-game-stability.config.js'

export default { ...config, testMatch: ['long-game-stability.spec.js', 'p0-resource-lifecycle.spec.js', 'game-exploration.spec.js', 'variant-integrity-checkpoint.spec.js'],
  expect: { ...config.expect, timeout: 10000 } }
